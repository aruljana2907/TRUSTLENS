"""
TRUSTLENS Backend - Main Application
====================================
This is the entry point for the TRUSTLENS FastAPI application.
It provides:
- A health check endpoint (GET /health)
- Claim DNA extraction endpoint (POST /claims/extract) using Google Gemini
- Evidence Intelligence endpoint (POST /evidence/retrieve) using Tavily Search & Gemini
- Source & Provenance Analysis endpoint (POST /sources/analyze) using deterministic credibility & clustering
- Manipulation Intelligence endpoint (POST /manipulation/analyze) using deterministic rules & Gemini
- Unified Investigation pipeline endpoint (POST /investigate) running the full end-to-end analysis
- CORS middleware so the frontend web app (e.g. running on localhost:5173) can talk to this backend
- Automatic interactive documentation at /docs and /redoc
"""

import os
import urllib.parse
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

# Import Pydantic schemas
from schemas import (
    AITextRequest,
    AITextResponse,
    ClaimExtractionRequest,
    ClaimExtractionResponse,
    EvidenceRequest,
    EvidenceResponse,
    ImageAnalyzeResponse,
    InvestigateRequest,
    InvestigateResponse,
    ManipulationRequest,
    ManipulationResponse,
    MutationRequest,
    MutationResponse,
    SourceAnalysisRequest,
    SourceAnalysisResponse,
    UrlExtractRequest,
    UrlExtractResponse,
)

# Import business logic services
from services.ai_text_heuristics import run_ai_text_heuristics
from services.claim_dna import extract_claims
from services.claim_mutation import analyze_mutation
from services.evidence import retrieve_evidence_for_claims
from services.image_analysis import analyze_image
from services.manipulation import analyze_manipulation
from services.source_analysis import analyze_sources_for_claims
from services.trust_engine import compute_trust_report
from services.url_extract import (
    ContentExtractionError,
    SSRFSecurityError,
    UrlFetchError,
    UrlTimeoutError,
    UrlValidationError,
    extract_from_url,
)

# 1. Load environment variables from the .env file if present
load_dotenv()

# 2. Initialize the FastAPI application
app = FastAPI(
    title="TRUSTLENS API",
    description="Explainable Misinformation-Investigation Platform Backend",
    version="0.3.0"
)

# 3. Configure CORS (Cross-Origin Resource Sharing)
# In web development, browsers block requests between different ports (e.g. 5173 to 8000)
# for security reasons unless the backend explicitly permits it via CORS headers.
origins = [
    "http://localhost:5173",  # Default Vite development server URL
    "http://127.0.0.1:5173",  # Loopback IP alternative for Vite
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,            # Allowed origins
    allow_credentials=True,           # Allow cookies / authentication headers
    allow_methods=["*"],              # Allow all standard HTTP methods (GET, POST, etc.)
    allow_headers=["*"],              # Allow all HTTP headers
)


# 4. Root Endpoint (Provides a quick confirmation that the server is alive)
@app.get("/")
def read_root():
    """
    Root welcome endpoint.
    Points beginners and developers to the interactive Swagger documentation.
    """
    return {
        "message": "Welcome to the TRUSTLENS API!",
        "docs_url": "/docs",
        "health_check": "/health"
    }


# 5. Health Check Endpoint
@app.get("/health")
def health_check():
    """
    Health check endpoint used by frontends and monitoring systems
    to verify the service is running and responsive.
    """
    return {"status": "ok"}


# 6. Claim DNA Extraction Endpoint (Step 2)
@app.post(
    "/claims/extract",
    response_model=ClaimExtractionResponse,
    summary="Extract and classify atomic claims (Claim DNA)",
    description=(
        "Accepts raw text or an article snippet, breaks it down into atomic, "
        "self-contained claims, classifies each by type ('fact', 'opinion', 'assumption', 'unsupported'), "
        "determines checkworthiness, and provides an explanation."
    )
)
def extract_claims_endpoint(request: ClaimExtractionRequest) -> ClaimExtractionResponse:
    """
    Deconstructs input text into atomic verifiable claims using Google Gemini.
    """
    return extract_claims(request.text)


# 7. Evidence Intelligence Retrieval Endpoint (Step 3)
@app.post(
    "/evidence/retrieve",
    response_model=EvidenceResponse,
    summary="Retrieve web evidence and analyze stances (Evidence Intelligence)",
    description=(
        "Takes a list of extracted claims, filters for checkworthy claims (capped at 5), "
        "searches the live web via Tavily, and uses Gemini to analyze the stance "
        "('supports', 'contradicts', or 'neutral') of each retrieved source."
    )
)
def retrieve_evidence_endpoint(request: EvidenceRequest) -> EvidenceResponse:
    """
    Investigates checkworthy claims using web search and AI stance classification.
    """
    return retrieve_evidence_for_claims(request.claims)


# 8. Source & Provenance Analysis Endpoint (Step 4)
@app.post(
    "/sources/analyze",
    response_model=SourceAnalysisResponse,
    summary="Analyze source credibility and detect echo chambers (Source & Provenance Analysis)",
    description=(
        "Takes the output of /evidence/retrieve, evaluates domain credibility for each source "
        "using a verified domain database and hierarchical subdomain matching, and clusters "
        "evidence items by shared root domains or snippet text near-duplicates to detect "
        "echo chambers and provenance diversity."
    )
)
def analyze_sources_endpoint(request: SourceAnalysisRequest) -> SourceAnalysisResponse:
    """
    Evaluates source credibility and detects echoing across retrieved evidence items.
    Operates completely locally with zero external API calls.
    """
    return analyze_sources_for_claims(request.results)


# 9. Manipulation Intelligence Analysis Endpoint (Step 5)
@app.post(
    "/manipulation/analyze",
    response_model=ManipulationResponse,
    summary="Detect psychological manipulation tactics (Manipulation Intelligence)",
    description=(
        "Analyzes source text for persuasion and psychological manipulation tactics "
        "across 7 categories (urgency, fear, false authority, social pressure, sensationalism, "
        "conspiracy framing, unverifiable attribution) using deterministic pattern checking, "
        "a single structured Gemini call, exact quote grounding validation, and code-computed scoring."
    )
)
def analyze_manipulation_endpoint(request: ManipulationRequest) -> ManipulationResponse:
    """
    Evaluates psychological manipulation signals and linguistic red flags in input text.
    """
    return analyze_manipulation(request.text)


# 10. Unified End-to-End Investigation Endpoint (Step 6)
@app.post(
    "/investigate",
    response_model=InvestigateResponse,
    summary="Run full explainable misinformation investigation pipeline (One-Call)",
    description=(
        "Executes the entire TRUSTLENS pipeline in a single call: "
        "1. Extracts and classifies atomic claims (Claim DNA). "
        "2. Searches web evidence and evaluates stances via Tavily & Gemini (Evidence Intelligence). "
        "3. Evaluates domain credibility and clusters echo chambers (Source Analysis). "
        "4. Detects psychological manipulation tactics and linguistic flags (Manipulation Intelligence). "
        "5. Synthesizes a deterministic Trust Score, claim verdicts, and explanations (Trust Engine)."
    )
)
def investigate_endpoint(request: InvestigateRequest) -> InvestigateResponse:
    """
    Executes the comprehensive, multi-layered investigation pipeline for a given text snippet.
    """
    cleaned_text = (request.text or "").strip()
    if not cleaned_text:
        raise HTTPException(
            status_code=400,
            detail="Input text cannot be empty. Please provide text to investigate."
        )

    if len(cleaned_text) > 5000:
        raise HTTPException(
            status_code=400,
            detail=f"Input text exceeds the 5000 character limit (received {len(cleaned_text)} characters)."
        )

    # 1. Extract atomic claims
    extraction_res = extract_claims(cleaned_text)
    claims = extraction_res.claims

    # 2. Retrieve web evidence for checkworthy claims (if any exist)
    checkworthy_claims = [c for c in claims if c.checkworthy]
    if checkworthy_claims:
        evidence_res = retrieve_evidence_for_claims(claims)
        evidence_list = evidence_res.results
    else:
        evidence_list = []

    # 3. Analyze source credibility, domain provenance, and echo clusters
    sources_res = analyze_sources_for_claims(evidence_list)
    sources_list = sources_res.results

    # 4. Detect psychological manipulation signals and compute manipulation score
    manipulation_res = analyze_manipulation(cleaned_text)

    # 5. Compute calibrated Trust Score, claim verdicts, and plain-English explanations
    trust_report = compute_trust_report(
        claims=claims,
        claim_sources=sources_list,
        manipulation=manipulation_res,
        evidence=evidence_list,
    )

    return InvestigateResponse(
        claims=claims,
        evidence=evidence_list,
        sources=sources_list,
        manipulation=manipulation_res,
        trust=trust_report,
    )


# 11. URL Article Extraction Endpoint (Step 8a)
@app.post(
    "/url/extract",
    response_model=UrlExtractResponse,
    summary="Extract article text and domain credibility from a URL",
    description=(
        "Safely fetches and extracts article headline, body text, and domain credibility "
        "from a user-submitted web URL with strict SSRF defense, manual redirect following, "
        "and a 10-second timeout."
    )
)
def extract_url_endpoint(request: UrlExtractRequest) -> UrlExtractResponse:
    """
    Extracts readable article content from a web URL for investigation.

    Defensive behaviors:
    - Rejects non-HTTP/HTTPS URLs and explicit ports other than 80 and 443 (HTTP 400).
    - Protects against Server-Side Request Forgery (SSRF) by blocking internal,
      loopback, private, link-local, and non-global IP addresses across all redirect hops (HTTP 400).
    - Ensures extracted article text is at least 200 characters (HTTP 422 for paywalls/JS-only).
    - Maps target network/fetch failures to HTTP 502 and timeouts to HTTP 504.
    - Strips query strings before logging to protect user privacy.
    """
    # Privacy rule: never log full URLs with query strings or sensitive parameters
    try:
        parsed_req = urllib.parse.urlsplit(request.url)
        sanitized_url = urllib.parse.urlunsplit((parsed_req.scheme, parsed_req.netloc, parsed_req.path, "", ""))
    except Exception:
        sanitized_url = "[unparseable URL]"

    print(f"INFO: [POST /url/extract] Processing URL: {sanitized_url}")

    try:
        return extract_from_url(request.url)
    except (UrlValidationError, SSRFSecurityError) as err:
        # Invalid URL syntax, forbidden port, or SSRF blocked target
        raise HTTPException(status_code=400, detail=str(err))
    except ContentExtractionError as err:
        # Paywalled, JS-required, unreadable text, or unsupported content-type
        raise HTTPException(status_code=422, detail=str(err))
    except UrlTimeoutError as err:
        # Fetch exceeded the 10-second cumulative timeout
        raise HTTPException(status_code=504, detail=str(err))
    except UrlFetchError as err:
        # Remote connection error, DNS failure, or 5xx from target site
        raise HTTPException(status_code=502, detail=str(err))
    except Exception as err:
        # Unexpected server error
        print(f"ERROR: [POST /url/extract] Unexpected failure: {err}")
        raise HTTPException(
            status_code=500,
            detail="An unexpected internal error occurred while extracting content from this URL."
        )


# 12. Image Analysis & OCR Endpoint (Step 9a)
@app.post(
    "/image/analyze",
    response_model=ImageAnalyzeResponse,
    summary="Analyze image upload, inspect metadata, and extract text (Image Input)",
    description=(
        "Accepts an uploaded image file (JPEG, PNG, WEBP, max 5 MB) via multipart/form-data. "
        "Performs in-memory byte verification, decompression bomb prevention, safe EXIF metadata "
        "inspection (camera make, model, software, capture date, and GPS presence without coordinates), "
        "and Google Gemini Vision OCR with neutral visual description."
    )
)
async def analyze_image_endpoint(
    file: UploadFile = File(..., description="Uploaded image file (JPEG, PNG, or WEBP, max 5 MB)")
) -> ImageAnalyzeResponse:
    """
    Processes an uploaded image to extract readable text, EXIF forensics, and a neutral description.

    Defensive behaviors:
    - Enforces 5 MB size limit and strict format whitelist (JPEG, PNG, WEBP) (HTTP 400).
    - Protects against decompression bombs by capping resolution at 25 megapixels (HTTP 400).
    - Returns HTTP 422 if image bytes are damaged, corrupted, or unreadable.
    - Maps upstream Gemini busy / exhausted retries to HTTP 503.
    - Privacy rule: never logs file contents, image bytes, or metadata values.
    """
    # Defensive size verification while reading into memory
    try:
        file_bytes = await file.read()
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="Failed to read uploaded image data stream."
        )

    return analyze_image(file_bytes)


# 13. Claim Mutation & Manipulation Analysis Endpoint
@app.post(
    "/claims/mutation",
    response_model=MutationResponse,
    summary="Detect claim mutation between an original and circulating version",
    description=(
        "Compares an original claim against a later/circulating version using "
        "deterministic linguistic diffing (negation, certainty shifts, new numbers, "
        "dropped attribution), a single grounded Gemini call to confirm both texts "
        "describe the same underlying claim and surface new entities, and reuses "
        "the Evidence Intelligence engine to check whether escalated claims are "
        "actually supported by retrieved evidence."
    )
)
def analyze_mutation_endpoint(request: MutationRequest) -> MutationResponse:
    return analyze_mutation(request)


# 14. AI Text Stylometric Indicators Endpoint
@app.post(
    "/text/ai-indicators",
    response_model=AITextResponse,
    summary="Surface stylistic indicators associated with AI-generated text",
    description=(
        "Runs deterministic stylometric heuristics (sentence-length uniformity, "
        "contraction usage, formulaic transition density, repetitive sentence "
        "openers) to surface patterns often associated with AI-generated writing. "
        "This is an explanatory heuristic, not a classifier, and always returns a "
        "disclaimer alongside its findings."
    )
)
def ai_text_indicators_endpoint(request: AITextRequest) -> AITextResponse:
    cleaned = (request.text or "").strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Text cannot be empty.")
    if len(cleaned) > 5000:
        raise HTTPException(status_code=400, detail="Text exceeds the 5000 character limit.")
    return run_ai_text_heuristics(cleaned)

