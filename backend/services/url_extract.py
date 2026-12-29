"""
TRUSTLENS Backend - URL Extraction Service
==========================================
This module safely fetches and extracts clean article text and metadata from user-provided URLs.
It implements robust defensive controls:
1. Scheme & Port Enforcement: Only http:// and https:// allowed; only ports 80 and 443 permitted.
2. SSRF Guard: Resolves hostnames and blocks loopback, private, link-local, multicast,
   reserved, unspecified, and non-global IP addresses (including IPv4-mapped IPv6 unwrapping).
3. Manual Redirection: Follows up to 3 redirects manually, re-checking SSRF rules on every hop.
4. Download Constraints: 10-second total timeout across all hops, max 2 MB response size cap.
5. Content Extraction: Uses Trafilatura for article body and title extraction.
6. Sentence-Boundary Truncation: Truncates text exceeding 5,000 characters cleanly.
7. Domain Credibility: Integrates with Source Analysis credibility scoring.
"""

import ipaddress
import re
import socket
import time
import urllib.parse
from typing import Optional, Tuple, Union

import httpx
import trafilatura

from schemas import SourceType, UrlExtractResponse
from services.source_analysis import get_domain_credibility

# Operational constraints
MAX_REDIRECTS = 3
TOTAL_TIMEOUT_SECONDS = 10.0
MAX_RESPONSE_BYTES = 2 * 1024 * 1024  # 2 Megabytes
MAX_TEXT_CHARACTERS = 5000
MIN_TEXT_CHARACTERS = 200


# ==============================================================================
# Custom Exceptions for Error Handling and HTTP Status Mapping
# ==============================================================================

class UrlValidationError(Exception):
    """Raised when URL syntax, scheme, or port is invalid (Maps to HTTP 400)."""
    pass


class SSRFSecurityError(Exception):
    """Raised when URL targets an internal, private, or prohibited address (Maps to HTTP 400)."""
    pass


class UrlFetchError(Exception):
    """Raised when remote connection, DNS, or server response fails (Maps to HTTP 502)."""
    pass


class UrlTimeoutError(Exception):
    """Raised when fetching exceeds the 10-second total timeout (Maps to HTTP 504)."""
    pass


class ContentExtractionError(Exception):
    """Raised when content is unreadable, unsupported type, or < 200 chars (Maps to HTTP 422)."""
    pass


# ==============================================================================
# SSRF & IP Validation Logic
# ==============================================================================

# SSRF & DNS Rebinding Note (Known Limitation):
# In an ideal zero-trust environment, the application resolves DNS once, validates
# all returned IPs against SSRF rules, and initiates the socket connection directly
# to the validated IP while passing the original hostname for HTTP Host and TLS SNI.
# With high-level HTTP client libraries like httpx/httpcore, overriding the socket
# connection target for HTTPS while preserving SNI and TLS certificate validation
# requires a custom connection pool transport that bypasses standard connection logic.
# Here, we validate all resolved A and AAAA records immediately before initiating the
# request on each hop. While this mitigates typical SSRF and localhost/private network
# access, extremely rapid TTL-zero DNS rebinding between resolution and request remains
# a theoretical edge case.

def _verify_ip_is_safe(ip_obj: Union[ipaddress.IPv4Address, ipaddress.IPv6Address]) -> None:
    """
    Validates that an IP address is a safe, publicly routable global address.
    Rejects private networks, loopback, link-local (cloud metadata), multicast, etc.
    """
    # Unwrap IPv4-mapped IPv6 addresses (e.g., ::ffff:127.0.0.1 -> 127.0.0.1)
    if isinstance(ip_obj, ipaddress.IPv6Address) and ip_obj.ipv4_mapped:
        ip_obj = ip_obj.ipv4_mapped

    # Strict SSRF condition:
    # 1. Address must have is_global == True
    # 2. Must not trigger any prohibited category
    if (
        not ip_obj.is_global
        or ip_obj.is_loopback
        or ip_obj.is_private
        or ip_obj.is_link_local
        or ip_obj.is_multicast
        or ip_obj.is_reserved
        or ip_obj.is_unspecified
    ):
        raise SSRFSecurityError(
            f"Access to IP address '{ip_obj}' is blocked for security reasons (non-global or restricted address)."
        )


def validate_hostname_ssrf(hostname: str, port: int) -> None:
    """
    Resolves the target hostname using socket.getaddrinfo and inspects every returned
    IP address against SSRF rules before allowing any HTTP connection.
    """
    clean_host = hostname.strip().strip("[]")

    # If the hostname is already an IP address literal (e.g. 127.0.0.1 or ::1)
    try:
        ip_obj = ipaddress.ip_address(clean_host)
        _verify_ip_is_safe(ip_obj)
        return
    except ValueError:
        # Not a literal IP; proceed to DNS resolution
        pass

    # Resolve all IPv4 and IPv6 addresses for the host
    try:
        addr_info = socket.getaddrinfo(clean_host, port, proto=socket.IPPROTO_TCP)
    except socket.gaierror as err:
        raise UrlFetchError(f"Could not resolve domain name '{clean_host}': {err}")

    if not addr_info:
        raise UrlFetchError(f"No IP addresses found for domain '{clean_host}'.")

    # Validate EVERY resolved IP address
    for item in addr_info:
        sockaddr = item[4]
        ip_str = sockaddr[0]
        try:
            ip_obj = ipaddress.ip_address(ip_str)
            _verify_ip_is_safe(ip_obj)
        except ValueError:
            raise SSRFSecurityError(f"Invalid IP address returned for host: '{ip_str}'")


# ==============================================================================
# URL Sanitization & Port Validation
# ==============================================================================

def validate_and_parse_url(url: str) -> Tuple[str, str, int]:
    """
    Validates the URL scheme (http/https only) and port (80 or 443 only).
    Returns (normalized_scheme, hostname, port).
    """
    stripped = (url or "").strip()
    if not stripped:
        raise UrlValidationError("The URL provided is empty. Please enter a valid web link.")

    try:
        parsed = urllib.parse.urlsplit(stripped)
    except Exception as err:
        raise UrlValidationError(f"Malformed URL structure: {err}")

    scheme = (parsed.scheme or "").lower()
    if scheme not in ("http", "https"):
        raise UrlValidationError(
            f"Unsupported URL scheme '{parsed.scheme}'. Only 'http://' and 'https://' are supported."
        )

    hostname = parsed.hostname
    if not hostname:
        raise UrlValidationError("Invalid URL: missing valid domain or hostname.")

    # Check explicit port if provided
    try:
        explicit_port = parsed.port
    except ValueError:
        raise UrlValidationError("Invalid port in URL (must be numeric).")

    if explicit_port is not None and explicit_port not in (80, 443):
        raise UrlValidationError(
            f"Port {explicit_port} is not allowed. Only standard web ports (80, 443) are permitted."
        )

    target_port = explicit_port if explicit_port is not None else (443 if scheme == "https" else 80)
    return scheme, hostname, target_port


# ==============================================================================
# Fetch Pipeline with Manual Redirection & Size Capping
# ==============================================================================

def fetch_url_content(initial_url: str) -> Tuple[bytes, str]:
    """
    Fetches the web page content safely:
    - Follows up to 3 HTTP redirects manually.
    - Re-validates SSRF on every hop.
    - Enforces a 10s cumulative timeout.
    - Enforces a 2 MB size cap.
    - Never sends cookies or authorization headers.
    - Verifies content-type is text/html or text/plain.

    Returns:
        (body_bytes, final_url)
    """
    current_url = initial_url
    start_time = time.monotonic()

    # Browser-like headers to avoid bot rejections, with NO credentials or cookies
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 (TrustLens/1.0)",
        "Accept": "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
    }

    for hop in range(MAX_REDIRECTS + 1):
        # 1. Calculate remaining timeout budget
        elapsed = time.monotonic() - start_time
        remaining = TOTAL_TIMEOUT_SECONDS - elapsed
        if remaining <= 0:
            raise UrlTimeoutError("Request timed out (exceeded 10-second total limit across redirect hops).")

        # 2. Validate scheme, port, and SSRF for current URL
        scheme, hostname, port = validate_and_parse_url(current_url)
        validate_hostname_ssrf(hostname, port)

        # 3. Perform the HTTP request with redirect following DISABLED
        try:
            with httpx.Client(follow_redirects=False, cookies=None) as client:
                with client.stream("GET", current_url, headers=headers, timeout=remaining) as response:
                    status = response.status_code

                    # Handle HTTP Redirects (301, 302, 303, 307, 308)
                    if status in (301, 302, 303, 307, 308):
                        if hop >= MAX_REDIRECTS:
                            raise UrlValidationError("Too many redirects (maximum 3 allowed).")

                        location = response.headers.get("location")
                        if not location:
                            raise UrlFetchError("Redirect response was received without a 'Location' header.")

                        # Resolve relative redirect URLs against the current URL
                        current_url = urllib.parse.urljoin(current_url, location)
                        continue  # Next hop in redirect chain

                    # Non-redirect response: handle HTTP error codes
                    if status >= 400:
                        raise UrlFetchError(f"Target web server returned an error (HTTP {status}).")

                    # Check Content-Type
                    content_type = response.headers.get("content-type", "").lower()
                    if not any(ct in content_type for ct in ("text/html", "text/plain", "application/xhtml+xml")):
                        raise ContentExtractionError(
                            f"Unsupported content type: '{content_type}'. Only HTML and plain text pages are supported."
                        )

                    # Check Content-Length header if provided
                    content_length = response.headers.get("content-length")
                    if content_length and content_length.isdigit():
                        if int(content_length) > MAX_RESPONSE_BYTES:
                            raise UrlValidationError("The web page exceeds the maximum download limit of 2 MB.")

                    # Safely stream chunks while tracking byte total
                    chunks = []
                    downloaded_bytes = 0
                    for chunk in response.iter_bytes():
                        downloaded_bytes += len(chunk)
                        if downloaded_bytes > MAX_RESPONSE_BYTES:
                            raise UrlValidationError("The web page exceeds the maximum download limit of 2 MB.")
                        chunks.append(chunk)

                    return b"".join(chunks), current_url

        except httpx.TimeoutException:
            raise UrlTimeoutError("Request timed out while connecting to the target server (10-second limit).")
        except httpx.RequestError as req_err:
            raise UrlFetchError(f"Network error while fetching the webpage: {req_err}")

    raise UrlValidationError("Too many redirects (maximum 3 allowed).")


# ==============================================================================
# Text Extraction & Sentence Truncation
# ==============================================================================

def extract_article_content(html_or_text_bytes: bytes) -> Tuple[str, str, Optional[str]]:
    """
    Extracts the article title, main body text, and publication date using Trafilatura.

    Returns:
        (title, text, published_date)
    """
    # Attempt extraction via trafilatura
    extracted_text = trafilatura.extract(
        html_or_text_bytes,
        include_comments=False,
        include_links=False,
        include_tables=False,
    )

    metadata = trafilatura.extract_metadata(html_or_text_bytes)
    title = (metadata.title if metadata and metadata.title else "").strip()
    published_date = metadata.date if metadata and metadata.date else None

    # Fallback title extraction from <title> tag if metadata missed it
    if not title:
        try:
            decoded_snippet = html_or_text_bytes[:10000].decode("utf-8", errors="ignore")
            title_match = re.search(r"<title[^>]*>(.*?)</title>", decoded_snippet, re.IGNORECASE | re.DOTALL)
            if title_match:
                title = re.sub(r"\s+", " ", title_match.group(1)).strip()
        except Exception:
            pass

    # Fallback if raw text (e.g. text/plain) was fetched
    if not extracted_text:
        try:
            decoded = html_or_text_bytes.decode("utf-8", errors="ignore").strip()
            # If plain text without HTML tags
            if not ("<html" in decoded.lower() or "<body" in decoded.lower()):
                extracted_text = decoded
        except Exception:
            pass

    clean_text = (extracted_text or "").strip()

    # Delete any "(" or "[" left dangling at the end of a line or the end of the text
    clean_text = re.sub(r"[ \t]*[(\[]+[ \t]*\r?$", "", clean_text, flags=re.MULTILINE).strip()

    # Minimum length requirement
    if len(clean_text) < MIN_TEXT_CHARACTERS:
        raise ContentExtractionError(
            "Couldn't read the article text from this link (it may be paywalled or need JavaScript). Paste the text instead."
        )

    return title or "Untitled Article", clean_text, published_date


def truncate_at_sentence_boundary(text: str, max_chars: int = MAX_TEXT_CHARACTERS) -> Tuple[str, bool]:
    """
    Truncates text to max_chars characters.
    Looks backward for the last full stop (.), question mark (?), or exclamation mark (!)
    before the limit, so sentences are not cut mid-phrase (not at a newline).

    Returns:
        (truncated_text, is_truncated)
    """
    if len(text) <= max_chars:
        return text, False

    candidate = text[:max_chars]

    # Look backward for the last full stop (.), question mark (?), or exclamation mark (!)
    last_period = candidate.rfind(".")
    last_question = candidate.rfind("?")
    last_exclamation = candidate.rfind("!")
    boundary = max(last_period, last_question, last_exclamation)

    # Only trim to the boundary if it preserves a substantial portion of text
    if boundary >= MIN_TEXT_CHARACTERS:
        final_text = candidate[:boundary + 1].strip()
    else:
        final_text = candidate.strip()

    # Delete any "(" or "[" left dangling at the end of a line or the end of the text
    final_text = re.sub(r"[ \t]*[(\[]+[ \t]*\r?$", "", final_text, flags=re.MULTILINE).strip()

    return final_text, True


# ==============================================================================
# Main Orchestrator Function
# ==============================================================================

def extract_from_url(url: str) -> UrlExtractResponse:
    """
    Main entry point for extracting article text and domain credibility from a URL.
    Coordinates validation, safe fetching, extraction, truncation, and credibility scoring.
    """
    # 1. Fetch raw webpage bytes with SSRF and redirect defenses
    body_bytes, final_url = fetch_url_content(url)

    # 2. Extract article title, body text, and publication date
    title, full_text, published_date = extract_article_content(body_bytes)

    # 3. Truncate text cleanly at sentence boundary if exceeding 5000 characters
    processed_text, is_truncated = truncate_at_sentence_boundary(full_text, MAX_TEXT_CHARACTERS)

    # 4. Extract canonical domain from final_url
    parsed_final = urllib.parse.urlsplit(final_url)
    domain = (parsed_final.hostname or "").lower()

    # 5. Evaluate domain credibility using existing Step 4 service
    source_type, cred_score, cred_reason = get_domain_credibility(domain)

    return UrlExtractResponse(
        url=url,
        final_url=final_url,
        domain=domain,
        title=title,
        text=processed_text,
        truncated=is_truncated,
        published_date=published_date,
        source_type=source_type,
        credibility_score=cred_score,
        credibility_reason=cred_reason,
    )
