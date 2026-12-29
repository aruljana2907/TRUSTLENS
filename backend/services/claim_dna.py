"""
TRUSTLENS - Claim DNA Service
=============================
This module analyzes raw text using Google Gemini to extract atomic, verifiable claims:
- Breaks compound text into self-contained propositions (resolves pronouns).
- Classifies claims by type: 'fact', 'opinion', 'assumption', or 'unsupported'.
- Determines 'checkworthy' (only True for factual, verifiable statements worth checking).
- Provides a short 1-sentence explanation for each classification.
- Uses shared Gemini client (services.gemini_client) for retry and fallback resilience.
"""

from fastapi import HTTPException
from schemas import ClaimExtractionResponse
from services.gemini_client import generate_structured_content


def extract_claims(text: str) -> ClaimExtractionResponse:
    """
    Extracts atomic, verifiable claims from the given text using Gemini.

    Args:
        text: The source text to analyze.

    Returns:
        ClaimExtractionResponse: A validated object containing the list of atomic claims.

    Raises:
        HTTPException(400): If text is empty or too long.
        HTTPException(500): If GEMINI_API_KEY is not configured in .env.
        HTTPException(503): If Gemini is busy / rate limited and retries are exhausted.
        HTTPException(502): If an upstream non-transient Gemini failure occurs.
    """
    # 1. Validate the input text
    if not text or not text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty.")

    if len(text) > 5000:
        raise HTTPException(
            status_code=400,
            detail="Text exceeds maximum limit of 5000 characters."
        )

    # 2. Build prompt with detailed instructions for the LLM
    prompt = f"""You are an expert fact-checking claim extraction engine.
Your task is to deconstruct the following source text into atomic, independent claims.

Source Text:
\"\"\"
{text}
\"\"\"

Follow these strict rules:
1. CLAIM BUDGET & PRIORITIZATION:
   - Extract AT MOST 6 claims in total.
   - Choose the most important checkworthy claims (type 'fact' or 'unsupported') first, prioritizing core assertions before peripheral or non-checkworthy statements.
   - Merge near-duplicates into a single atomic claim rather than producing multiple variations of the same underlying assertion.
2. TEXT'S OWN ASSERTIONS VS. REJECTED CLAIMS:
   - Extract what the text itself ASSERTS.
   - If the text only describes something others claim and then rejects it (for example "Online, it's claimed that X ... However, this is not supported by science"), do NOT extract X as a claim; extract the text's own conclusion instead (for example "There is no evidence that X").
   - Attributed claims that the text does not reject (like "Dr. X says ...") stay as they are.
3. ATOMIC CLAIMS & ATTRIBUTION:
   - Split compound or multi-clause sentences into distinct atomic claims. Each claim must contain exactly ONE checkable assertion.
   - Every claim must be a natural, grammatical sentence; reread each generated claim and rewrite it if awkward.
   - For a person's affiliation, write "Dr. X is affiliated with Y." (for example, "Dr. Sharma is affiliated with Harvard.") and NEVER write statements like "is a person" or "Dr. X is a person".
   - Keep the speaker in attributed statements that the text does not reject (for example, from "Dr. Sharma from Harvard says 9 out of 10 patients recovered in 2 weeks" produce two claims: "Dr. Sharma is affiliated with Harvard." and "Dr. Sharma says 9 out of 10 patients recovered in 2 weeks.").
4. STANDALONE REWRITE & CONTEXT INTEGRITY:
   - Every claim 'text' must make sense completely on its own.
   - Never use placeholder words like "this", "that", "it", "they", or "these" that point to another sentence (e.g., do not output "The government is hiding this from you"; instead state explicitly what is being hidden, such as "The government is hiding the diabetes cure from the public").
   - When making a claim stand alone, only resolve pronouns and references to things that are explicitly named in the text.
   - Still never add a disease, cause, or method that is not in that sentence (for example, if the source says "9 out of 10 patients recovered in 2 weeks", the claim must NOT add what they recovered from or how).
   - When a claim depends on context from another sentence, keep it as close to the original wording as possible instead of merging in details from elsewhere.
5. CLAIM TYPES: Classify each claim into exactly one of the following:
   - 'fact': An objective, empirical assertion that can be verified or falsified with evidence.
   - 'opinion': A subjective personal belief, emotion, moral judgment, preference, or call-to-action/urgency.
   - 'assumption': An implicit presupposition or speculative premise assumed without proof.
   - 'unsupported': An assertion made as if factual, but presented without evidence or context.
6. ALLEGATIONS OF HIDING & COVER-UPS: Allegations of hiding, cover-ups, or suppression are checkworthy=true with type "unsupported", NEVER checkworthy=false.
7. CALLS TO ACTION & URGENCY: Keep call-to-action or urgency statements (like "share before it gets deleted") as separate claims of type 'opinion' with checkworthy=false, if within the 6-claim limit.
8. CHECKWORTHINESS: Set 'checkworthy' to true ONLY if the claim is a verifiable factual statement or an allegation of cover-up/suppression. Opinions, personal beliefs, hyperbole, and social media calls-to-action must have checkworthy=false.
9. REASON: Provide a single, clear sentence explaining why the claim was classified with this type and checkworthiness.
10. NO FABRICATION: Never add causes, methods, or details that are not explicitly in the source text. Do NOT introduce or assume facts that are not directly present or referenced.
11. SEARCH QUERY GENERATION:
   - For each claim, generate a 'search_query': a short web search query (5 to 12 words) that includes the overarching topic context from the entire input text needed to find relevant evidence on search engines.
   - Example: For the claim "Dr. Sharma says 9 out of 10 patients recovered in 2 weeks" from a text discussing hot water and diabetes, the search_query should be "hot water diabetes cure Dr Sharma 9 out of 10 patients recovered 2 weeks".
   - STRICT CONSTRAINT: The claim 'text' itself must remain strictly faithful to its original sentence with nothing added; ONLY 'search_query' may incorporate extra topic context from other parts of the text.
12. CLAIM IDENTIFIERS: Number each claim sequentially as 'c1', 'c2', 'c3', etc.
"""

    # 3. Call the shared Gemini client with structured JSON output and retry/fallback
    response: ClaimExtractionResponse = generate_structured_content(
        prompt=prompt,
        response_schema=ClaimExtractionResponse,
        temperature=0.1
    )

    # 4. Enforce at most 6 claims, prioritizing checkworthy fact/unsupported claims
    if len(response.claims) > 6:
        def _claim_priority(c):
            if c.checkworthy and c.type in ("fact", "unsupported"):
                return 0
            if c.checkworthy:
                return 1
            return 2

        sorted_claims = sorted(response.claims, key=_claim_priority)
        response.claims = sorted_claims[:6]
        for idx, c in enumerate(response.claims, start=1):
            c.id = f"c{idx}"

    return response
