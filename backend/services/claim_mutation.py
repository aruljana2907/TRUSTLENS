"""
TRUSTLENS - Claim Mutation & Manipulation Service
=================================================
This service orchestrates the full Claim Mutation & Manipulation pipeline:
- Compares an "original" (baseline/earlier) version of a claim against a "mutated"
  (later/circulating) version to identify linguistic drift, distortions, and escalation.
- Runs deterministic, regex-based checks first via services.mutation_diff (no LLM).
- Uses ONE structured call to Google Gemini to anchor semantic equivalence and extract
  new named entities introduced in the circulating claim.
- Grounds all extracted entities in Python: any entity not an exact substring of the
  mutated text is dropped.
- Conditionally queries the evidence retrieval engine if certainty was escalated.
- Computes the final verdict_label and plain-English explanation deterministically in
  Python code — Gemini NEVER decides the verdict_label.
"""

from typing import List, Optional
from fastapi import HTTPException
from pydantic import BaseModel, Field

from schemas import (
    Claim,
    MutationFlag,
    MutationRequest,
    MutationResponse,
)
from services.evidence import retrieve_evidence_for_claims
from services.gemini_client import generate_structured_content
from services.mutation_diff import run_mutation_diff


# ==============================================================================
# Internal Schemas for Gemini Structured Output
# ==============================================================================

class _LLMMutationAnchor(BaseModel):
    """
    Internal schema for structured output from Gemini evaluating the semantic relationship
    and new entities between original and mutated claim versions.
    """
    same_underlying_claim: bool = Field(
        ...,
        description="True if both texts describe the same underlying claim or event, even if worded differently."
    )
    similarity_note: str = Field(
        ...,
        description="One sentence explaining the semantic relationship between the two versions."
    )
    new_entities: List[str] = Field(
        default_factory=list,
        description="Named entities, organizations, people, or places mentioned in mutated_text that are NOT mentioned in original_text."
    )


# ==============================================================================
# Internal Helper Functions
# ==============================================================================

def _check_semantic_anchor(original: str, mutated: str) -> _LLMMutationAnchor:
    """
    Calls Gemini to evaluate whether original and mutated texts describe the same
    underlying claim, and extracts newly introduced named entities.
    Strictly grounds extracted entities against the mutated text.
    """
    prompt = f"""You are an objective linguistic analysis assistant for a misinformation forensics engine.
Compare the following two statements: an 'Original' baseline version and a 'Mutated' (later/circulating) version.

Original Text:
\"\"\"
{original}
\"\"\"

Mutated Text:
\"\"\"
{mutated}
\"\"\"

Your task has TWO specific objectives:
1. SAME UNDERLYING CLAIM:
   - Determine whether both texts refer to the same core claim, event, or subject matter (same_underlying_claim: true/false).
   - Even if the mutated version exaggerates, distorts, adds emotional tone, or changes certainty, if it is based on the same underlying claim or event, mark same_underlying_claim as true.
   - Mark same_underlying_claim as false ONLY if the two texts discuss completely unrelated subjects or events.
   - Provide a single, neutral sentence explaining their semantic relationship (similarity_note).

2. NEW ENTITIES:
   - List any specific named entities (people, organizations, agencies, specific places, or factual source names) mentioned in the Mutated Text that do NOT appear in the Original Text.
   - Each entity string MUST be copied verbatim as an exact substring from the Mutated Text.
   - Do NOT list common adjectives, verbs, or generic nouns.
   - If no new named entities are introduced, return an empty list [].

CRITICAL CONSTRAINTS:
- Do NOT judge the factual truthfulness or accuracy of either text.
- Do NOT assign any credibility or misinformation scores.
- Only compare the linguistic and factual contents of the two texts against each other.
"""

    raw_anchor: _LLMMutationAnchor = generate_structured_content(
        prompt=prompt,
        response_schema=_LLMMutationAnchor,
        temperature=0.1,
    )

    # Ground new_entities: strictly keep only substrings that literally appear in mutated_text
    grounded_entities: List[str] = []
    mutated_lower = mutated.lower()
    for ent in raw_anchor.new_entities:
        clean_ent = ent.strip()
        if clean_ent and clean_ent.lower() in mutated_lower:
            grounded_entities.append(clean_ent)

    return _LLMMutationAnchor(
        same_underlying_claim=raw_anchor.same_underlying_claim,
        similarity_note=raw_anchor.similarity_note,
        new_entities=grounded_entities,
    )


def _build_new_entity_flags(entities: List[str], mutated_text: str) -> List[MutationFlag]:
    """
    Converts grounded new entities into MutationFlag objects.
    Returns a single detected=False flag if no new entities are present.
    """
    if not entities:
        return [
            MutationFlag(
                type="new_entity_introduced",
                detected=False,
                detail="No new named entities, organizations, or individuals were introduced.",
                evidence_snippet="",
            )
        ]

    return [
        MutationFlag(
            type="new_entity_introduced",
            detected=True,
            detail=f"'{entity}' appears in the circulating version but not in the original.",
            evidence_snippet=entity,
        )
        for entity in entities
    ]


def _check_evidence_support(mutated_text: str, certainty_increased: bool) -> tuple[bool, Optional[bool]]:
    """
    Conditionally checks external web evidence for the mutated claim if certainty escalated.
    Returns (evidence_checked, evidence_supports).
    """
    if not certainty_increased:
        return (False, None)

    synthetic_claim = Claim(
        id="mut1",
        text=mutated_text,
        type="fact",
        checkworthy=True,
        reason="Mutation check",
        search_query=mutated_text[:120],
    )

    evidence_resp = retrieve_evidence_for_claims([synthetic_claim])
    if not evidence_resp or not evidence_resp.results:
        return (True, False)

    first_result = evidence_resp.results[0]
    evidence_supports = (
        first_result.supporting_count > first_result.contradicting_count
        and not first_result.no_relevant_evidence
    )
    return (True, evidence_supports)


def _compose_explanation(
    same_claim: bool,
    flags: List[MutationFlag],
    evidence_checked: bool,
    evidence_supports: Optional[bool],
) -> tuple[str, List[str]]:
    """
    Deterministically computes the verdict_label and plain-English explanation bullets
    from the detected mutation flags and evidence results.
    """
    # 1. Base cases: different claims or zero detected flags
    if not same_claim:
        return (
            "no_mutation",
            ["The two texts describe different underlying claims or events; no mutation comparison is applicable."],
        )

    detected_flags = [f for f in flags if f.detected]
    if not detected_flags:
        return (
            "no_mutation",
            ["The circulating statement faithfully reflects the original claim with no linguistic distortion or mutation detected."],
        )

    certainty_increased = any(f.type == "certainty_increased" for f in detected_flags)

    # 2. Check for unsupported escalation
    if certainty_increased and evidence_checked and evidence_supports is False:
        verdict_label = "unsupported_escalation"
        explanation = [
            "The later version is semantically similar to the original but contains a stronger certainty claim that is not supported by the retrieved evidence."
        ]
        for f in detected_flags:
            if f.detail not in explanation:
                explanation.append(f.detail)
        return (verdict_label, explanation)

    # 3. Check for significant mutation vs minor drift
    has_significant_trigger = any(
        f.type in ("certainty_increased", "new_entity_introduced", "quantifier_changed")
        for f in detected_flags
    )
    if has_significant_trigger:
        verdict_label = "significant_mutation"
    else:
        verdict_label = "minor_drift"

    # 4. Build standard explanation bullets
    explanation = []
    for f in detected_flags:
        if f.detail not in explanation:
            explanation.append(f.detail)

    if evidence_checked:
        if evidence_supports is True:
            explanation.append("Retrieved independent evidence supports the escalated certainty of the mutated claim.")
        elif evidence_supports is False:
            explanation.append("Retrieved external evidence does not corroborate the stronger assertions in the mutated claim.")

    return (verdict_label, explanation)


# ==============================================================================
# Public API Function
# ==============================================================================

def analyze_mutation(request: MutationRequest) -> MutationResponse:
    """
    Executes the full Claim Mutation & Manipulation detection pipeline:
    1. Validates input bounds.
    2. Runs deterministic rule-based diffs (negation, certainty, quantifiers, attribution).
    3. Runs semantic anchor check and entity extraction via Gemini.
    4. Grounds extracted entities and appends entity mutation flags.
    5. Conditionally verifies web evidence if certainty escalated.
    6. Synthesizes explainable verdict and bullets deterministically in code.
    """
    orig = (request.original_text or "").strip()
    mut = (request.mutated_text or "").strip()

    if not orig:
        raise HTTPException(status_code=400, detail="Original text cannot be empty.")
    if len(orig) > 1000:
        raise HTTPException(status_code=400, detail="Original text exceeds maximum limit of 1000 characters.")

    if not mut:
        raise HTTPException(status_code=400, detail="Mutated text cannot be empty.")
    if len(mut) > 1000:
        raise HTTPException(status_code=400, detail="Mutated text exceeds maximum limit of 1000 characters.")

    # 1. Deterministic linguistic diffing
    flags = run_mutation_diff(orig, mut)

    # 2. Semantic anchor & new entity analysis via Gemini
    anchor = _check_semantic_anchor(orig, mut)

    # 3. Append grounded new entity flags
    flags += _build_new_entity_flags(anchor.new_entities, mut)

    # 4. Conditional evidence verification on certainty escalation
    certainty_increased = any(f.type == "certainty_increased" and f.detected for f in flags)
    evidence_checked, evidence_supports = _check_evidence_support(mut, certainty_increased)

    # 5. Deterministic verdict and explanation composition in Python
    verdict_label, explanation = _compose_explanation(
        anchor.same_underlying_claim,
        flags,
        evidence_checked,
        evidence_supports,
    )

    return MutationResponse(
        same_underlying_claim=anchor.same_underlying_claim,
        similarity_note=anchor.similarity_note,
        flags=flags,
        evidence_checked=evidence_checked,
        evidence_supports_mutation=evidence_supports,
        verdict_label=verdict_label,
        explanation=explanation,
    )
