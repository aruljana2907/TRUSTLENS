"""
TRUSTLENS - Deterministic Claim Mutation & Distortion Diff Engine
=================================================================
This module provides a pure Python, zero-API-call linguistic mutation diffing
engine that compares an "original" (baseline) claim against a "mutated"
(later/circulating) version.

It serves as the fast, deterministic "spine" of the mutation detector:
- No LLM / Gemini calls
- No network requests
- Completely reproducible and explainable
- Sub-millisecond execution with zero hallucination risk

Checks performed:
1. Negation change (addition or removal of negating particles)
2. Certainty shift (hedging reduction or booster escalation)
3. Quantifier change (introduction of false-precision numbers, fractions, or %)
4. Attribution dropped (omission of original sources or researcher citations)
"""

import re
from typing import List, Set

from schemas import MutationFlag


# ==============================================================================
# Module-Level Word Lists and Patterns
# ==============================================================================

NEGATION_WORDS: Set[str] = {
    "not", "no", "never", "isn't", "doesn't", "won't", "cannot",
    "can't", "none", "neither",
}

HEDGE_WORDS: Set[str] = {
    "may", "might", "could", "possibly", "reportedly", "allegedly",
    "appears to", "suggests", "some", "a few", "preliminary",
}

BOOSTER_WORDS: Set[str] = {
    "will", "definitely", "proven", "confirmed", "always", "all",
    "guaranteed", "100%", "certainly", "undeniably", "fact",
}

ATTRIBUTION_CUES: Set[str] = {
    "according to", "says", "said", "study by", "researchers at",
    "reported by", "data from",
}

# Regex for matching numeric quantifiers, percentages, and fractions
_QUANTIFIER_REGEX = re.compile(
    r"\b\d+(?:\.\d+)?%|\b\d+\s+out\s+of\s+\d+|\b\d+/\d+|\b\d+(?:\.\d+)?\b",
    re.IGNORECASE,
)


# ==============================================================================
# Helper Functions
# ==============================================================================

def _find_matches(text: str, word_set: Set[str]) -> List[str]:
    """
    Finds all occurrences of words/phrases from word_set within text using
    case-insensitive word boundary matching.
    Returns matched substrings as they appear in text.
    """
    if not text:
        return []

    matches: List[str] = []
    # Sort phrases by length descending to match multi-word expressions first
    for phrase in sorted(word_set, key=len, reverse=True):
        pattern = r"\b" + re.escape(phrase) + (r"\b" if re.search(r"\w$", phrase) else r"(?!\w)")
        for m in re.finditer(pattern, text, re.IGNORECASE):
            matches.append(m.group())

    return matches


def _extract_sentence(text: str, target: str) -> str:
    """
    Extracts the complete sentence from text that contains the target substring.
    Falls back to the entire trimmed text if no punctuation boundaries are found.
    """
    if not text:
        return ""

    clean_text = text.strip()
    sentences = re.split(r"(?<=[.!?])\s+", clean_text)
    low_target = target.lower()

    for sent in sentences:
        if low_target in sent.lower():
            return sent.strip()

    return clean_text


# ==============================================================================
# Deterministic Mutation Detection Functions
# ==============================================================================

def detect_negation_change(original: str, mutated: str) -> MutationFlag:
    """
    Compares the count of negation words between the original and mutated claim.
    Flags detected=True if negation is added or removed.
    """
    orig_matches = _find_matches(original, NEGATION_WORDS)
    mut_matches = _find_matches(mutated, NEGATION_WORDS)

    orig_count = len(orig_matches)
    mut_count = len(mut_matches)

    if mut_count > orig_count:
        snippet = _extract_sentence(mutated, mut_matches[0]) if mut_matches else ""
        return MutationFlag(
            type="negation_changed",
            detected=True,
            detail="A negation was added compared to the original.",
            evidence_snippet=snippet,
        )
    elif mut_count < orig_count:
        snippet = _extract_sentence(original, orig_matches[0]) if orig_matches else ""
        return MutationFlag(
            type="negation_changed",
            detected=True,
            detail="A negation was removed compared to the original.",
            evidence_snippet=snippet,
        )

    return MutationFlag(
        type="negation_changed",
        detected=False,
        detail="Negation status remained consistent between claim versions.",
        evidence_snippet="",
    )


def detect_certainty_shift(original: str, mutated: str) -> MutationFlag:
    """
    Evaluates shifts in certainty by comparing hedge and booster word counts.
    Flags 'certainty_increased' if mutated has more boosters or fewer hedges.
    Flags 'certainty_decreased' if mutated has more hedges or fewer boosters.
    """
    orig_hedges = _find_matches(original, HEDGE_WORDS)
    mut_hedges = _find_matches(mutated, HEDGE_WORDS)
    orig_boosters = _find_matches(original, BOOSTER_WORDS)
    mut_boosters = _find_matches(mutated, BOOSTER_WORDS)

    booster_diff = len(mut_boosters) - len(orig_boosters)
    hedge_diff = len(mut_hedges) - len(orig_hedges)

    # Net certainty metric: positive = increased certainty, negative = decreased
    certainty_shift = booster_diff - hedge_diff

    if certainty_shift > 0:
        strongest = mut_boosters[0] if mut_boosters else (mut_hedges[0] if mut_hedges else "")
        snippet = _extract_sentence(mutated, strongest) if strongest else _extract_sentence(mutated, mutated)
        return MutationFlag(
            type="certainty_increased",
            detected=True,
            detail="Certainty increased: mutated claim uses stronger booster language and/or fewer hedging terms.",
            evidence_snippet=snippet,
        )
    elif certainty_shift < 0:
        strongest = mut_hedges[0] if mut_hedges else (mut_boosters[0] if mut_boosters else "")
        snippet = _extract_sentence(mutated, strongest) if strongest else _extract_sentence(mutated, mutated)
        return MutationFlag(
            type="certainty_decreased",
            detected=True,
            detail="Certainty decreased: mutated claim adds hedging language or softens assertions.",
            evidence_snippet=snippet,
        )

    return MutationFlag(
        type="certainty_increased",
        detected=False,
        detail="Certainty and hedging levels remained consistent between versions.",
        evidence_snippet="",
    )


def detect_quantifier_change(original: str, mutated: str) -> MutationFlag:
    """
    Extracts numbers, percentages, and fractions from both texts.
    Flags detected=True if mutated introduces numeric quantifiers not present in original.
    """
    orig_quantifiers = set(q.lower() for q in _QUANTIFIER_REGEX.findall(original or ""))
    mut_all = _QUANTIFIER_REGEX.findall(mutated or "")

    new_quantifiers = [q for q in mut_all if q.lower() not in orig_quantifiers]

    if new_quantifiers:
        first_new = new_quantifiers[0]
        return MutationFlag(
            type="quantifier_changed",
            detected=True,
            detail=f"Mutated claim introduced new numeric quantifier(s) not in the original: {', '.join(dict.fromkeys(new_quantifiers))}.",
            evidence_snippet=first_new,
        )

    return MutationFlag(
        type="quantifier_changed",
        detected=False,
        detail="No new quantifiers, percentages, or statistics were introduced.",
        evidence_snippet="",
    )


def detect_attribution_dropped(original: str, mutated: str) -> MutationFlag:
    """
    Checks if source attribution phrases appear in the original text but are
    omitted in the circulating mutated version.
    """
    orig_cues = _find_matches(original, ATTRIBUTION_CUES)
    mut_cues = _find_matches(mutated, ATTRIBUTION_CUES)

    if orig_cues and not mut_cues:
        first_cue = orig_cues[0]
        return MutationFlag(
            type="attribution_dropped",
            detected=True,
            detail="Source attribution present in the original statement was dropped in the circulating version.",
            evidence_snippet=first_cue,
        )

    return MutationFlag(
        type="attribution_dropped",
        detected=False,
        detail="Source attribution was not dropped in the mutated text.",
        evidence_snippet="",
    )


def run_mutation_diff(original: str, mutated: str) -> List[MutationFlag]:
    """
    Executes all deterministic linguistic mutation checks between original and mutated claims.
    Returns a combined list of MutationFlag instances.
    """
    return [
        detect_negation_change(original, mutated),
        detect_certainty_shift(original, mutated),
        detect_quantifier_change(original, mutated),
        detect_attribution_dropped(original, mutated),
    ]
