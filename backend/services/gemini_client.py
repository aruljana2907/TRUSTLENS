"""
TRUSTLENS - Shared Gemini Client
================================
This module provides a unified interface for querying Google Gemini with:
- Structured JSON outputs mapped to Pydantic schemas
- Automatic retry on transient errors (HTTP 503 high demand & HTTP 429 rate limits) with backoff (2s, 4s)
- Automatic fallback to GEMINI_FALLBACK_MODEL if configured in .env
- Friendly error handling (HTTP 503 when busy, sanitized HTTP 502 on service errors)
- Strict security: API keys are never printed, logged, or leaked
"""

import os
import time
from typing import Type, TypeVar
from fastapi import HTTPException
from google import genai
from google.genai import types
from pydantic import BaseModel

# Generic type variable bound to Pydantic BaseModel
T = TypeVar("T", bound=BaseModel)


def _sanitize_error(message: str, key_to_hide: str | None = None) -> str:
    """
    Helper function to sanitize error messages so sensitive credentials
    are never leaked in exception responses or logs.
    """
    if key_to_hide and key_to_hide in message:
        message = message.replace(key_to_hide, "[REDACTED]")
    return message


def _is_transient_error(e: Exception) -> bool:
    """
    Identifies whether an error is transient (HTTP 503 Unavailable or HTTP 429 Rate Limit/Quota).
    """
    code = getattr(e, "code", None)
    if code in (429, 503):
        return True

    err_text = str(e).lower()
    transient_signals = [
        "503",
        "unavailable",
        "high demand",
        "429",
        "resource_exhausted",
        "rate limit",
        "quota",
    ]
    return any(signal in err_text for signal in transient_signals)


def generate_structured_content(
    prompt: str,
    response_schema: Type[T],
    temperature: float = 0.1,
    image_bytes: bytes | None = None,
    image_mime_type: str | None = None,
) -> T:
    """
    Executes a structured content generation request to Gemini with retry and fallback logic.

    Args:
        prompt: The complete prompt instruction to send to Gemini.
        response_schema: The Pydantic model class defining the desired JSON schema.
        temperature: Sampling temperature (default 0.1 for deterministic results).
        image_bytes: Optional raw bytes of an image to analyze with multimodal vision.
        image_mime_type: Optional MIME type of the image (e.g. 'image/jpeg', 'image/png').

    Returns:
        An instance of response_schema populated with Gemini's output.

    Raises:
        HTTPException(500): If GEMINI_API_KEY is missing or invalid.
        HTTPException(503): If Gemini is busy / rate-limited and retries are exhausted.
        HTTPException(502): If an upstream Gemini error occurs.
    """
    # 1. Retrieve and validate API key from environment
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise HTTPException(
            status_code=500,
            detail=(
                "GEMINI_API_KEY is not configured. Please add your valid "
                "Gemini API key to the .env file in the backend directory."
            )
        )

    # 2. Retrieve model names from environment variables
    primary_model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite").strip()
    fallback_model = os.getenv("GEMINI_FALLBACK_MODEL", "").strip()

    # 3. Initialize Gemini client (never log or print the api_key)
    client = genai.Client(api_key=api_key)

    # 4. Configure structured JSON output constrained by the Pydantic schema
    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=response_schema,
        temperature=temperature,
    )

    # 5. Build contents payload (multimodal image part + prompt, or text prompt only)
    if image_bytes and image_mime_type:
        contents = [
            types.Part.from_bytes(data=image_bytes, mime_type=image_mime_type),
            prompt,
        ]
    else:
        contents = prompt

    # 6. Retry logic: up to 3 attempts on 503 / 429, waiting 2s then 4s between tries
    delays = [2, 4]
    max_attempts = 3
    last_exception = None
    last_was_transient = False

    for attempt in range(max_attempts):
        try:
            response = client.models.generate_content(
                model=primary_model,
                contents=contents,
                config=config,
            )

            if not response.text:
                raise HTTPException(
                    status_code=502,
                    detail="Gemini returned an empty response."
                )

            # Validate and return parsed Pydantic response
            return response_schema.model_validate_json(response.text)

        except Exception as e:
            if isinstance(e, HTTPException):
                raise e

            last_exception = e
            if _is_transient_error(e):
                last_was_transient = True
                if attempt < len(delays):
                    time.sleep(delays[attempt])
                    continue
            else:
                clean_msg = _sanitize_error(str(e), api_key)
                raise HTTPException(
                    status_code=502,
                    detail=f"Gemini API service error: {clean_msg}"
                )

    # 6. If all primary retries failed, try ONE fallback model if configured
    if fallback_model and fallback_model != primary_model:
        try:
            response = client.models.generate_content(
                model=fallback_model,
                contents=contents,
                config=config,
            )

            if not response.text:
                raise HTTPException(
                    status_code=502,
                    detail="Gemini returned an empty response."
                )

            return response_schema.model_validate_json(response.text)

        except Exception as e:
            if isinstance(e, HTTPException):
                raise e

            last_exception = e
            if _is_transient_error(e):
                last_was_transient = True

    # 7. If all attempts (and fallback if configured) failed:
    if last_was_transient:
        raise HTTPException(
            status_code=503,
            detail="Gemini is busy right now. Please try again in a minute."
        )

    clean_msg = _sanitize_error(str(last_exception), api_key)
    raise HTTPException(
        status_code=502,
        detail=f"Gemini API request failed: {clean_msg}"
    )
