"""
TRUSTLENS - AI Text Stylometric Heuristics Engine
=================================================
This module provides a pure Python, zero-API-call stylometric analysis engine that
inspects text for linguistic patterns commonly associated with AI-generated text.

This is explicitly a heuristic inspection panel, NOT a classifier or proof of authorship.
All outputs carry an explicit disclaimer stating that human writing frequently displays
these same attributes, and modern language models can readily avoid them.

Heuristics measured:
1. Uniform sentence length (low standard deviation across sentence word counts)
2. Low contraction usage (rigidly formal, uncontracted prose)
3. Formulaic transition density (over-indexing on canned discourse markers)
4. Repetitive sentence openers (disproportionate repetition of the same opening word)
"""

from collections import Counter
import re
import statistics
from typing import List

from schemas import AITextResponse, AITextSignal


# Formulaic transition phrases commonly over-indexed in default machine text
AI_TRANSITION_PHRASES: List[str] = [
    "moreover",
    "furthermore",
    "in conclusion",
    "it is important to note",
    "it's important to note",
    "overall,",
    "additionally,",
    "on the other hand",
    "in today's world",
    "in the realm of",
    "it is worth noting",
    "in summary,",
]


def _split_sentences(text: str) -> List[str]:
    """
    Splits input text into individual sentences using standard punctuation boundaries.
    Strips trailing whitespace and filters out empty entries.
    """
    if not text or not text.strip():
        return []
    raw = re.split(r"[.!?]+\s+", text.strip())
    return [s.strip() for s in raw if s and s.strip()]


def _check_uniform_sentence_length(sentences: List[str]) -> AITextSignal:
    """
    Measures the standard deviation of sentence lengths in words. Machine-generated text
    frequently demonstrates a flat, uniform cadence compared to human burstiness.
    """
    if len(sentences) < 4:
        return AITextSignal(
            type="uniform_sentence_length",
            detected=False,
            metric_value=0.0,
            detail="Passage contains fewer than 4 sentences; insufficient sample to measure sentence length variation.",
        )

    word_counts = [len(re.findall(r"\b\w+\b", s)) for s in sentences]
    stddev = round(statistics.pstdev(word_counts), 2)
    detected = stddev < 4.0

    if detected:
        detail = (
            f"Sentences exhibit an unusually uniform length (standard deviation of "
            f"{stddev:.2f} words), suggesting an unnaturally consistent rhythmic cadence."
        )
    else:
        detail = (
            f"Sentence lengths show natural variation (standard deviation of "
            f"{stddev:.2f} words across {len(sentences)} sentences)."
        )

    return AITextSignal(
        type="uniform_sentence_length",
        detected=detected,
        metric_value=stddev,
        detail=detail,
    )


def _check_contraction_usage(text: str, sentence_count: int) -> AITextSignal:
    """
    Calculates the contraction rate per sentence. Models frequently generate formal,
    contraction-free sentences unless instructed otherwise.
    """
    contractions = re.findall(r"\b\w+'(?:t|re|ve|ll|d|s|m)\b", text, flags=re.IGNORECASE)
    count = len(contractions)
    rate = round(count / max(sentence_count, 1), 3)

    if sentence_count < 4:
        return AITextSignal(
            type="low_contraction_usage",
            detected=False,
            metric_value=rate,
            detail="Passage contains fewer than 4 sentences; insufficient sample to measure contraction usage.",
        )

    detected = sentence_count >= 4 and rate < 0.1

    if detected:
        detail = (
            f"Near-total absence of contractions ({count} contractions across {sentence_count} "
            f"sentences; rate: {rate:.2f}/sentence), reflecting rigidly formal synthetic prose."
        )
    else:
        detail = (
            f"Natural contraction usage observed ({count} contractions across {sentence_count} "
            f"sentences; rate: {rate:.2f}/sentence)."
        )

    return AITextSignal(
        type="low_contraction_usage",
        detected=detected,
        metric_value=rate,
        detail=detail,
    )


def _check_formulaic_transitions(text: str, sentence_count: int) -> AITextSignal:
    """
    Evaluates the density of formulaic discourse transitions commonly over-represented
    in AI-generated expository and informational text.
    """
    found_phrases: List[str] = []
    total_count = 0

    for phrase in AI_TRANSITION_PHRASES:
        base = phrase.rstrip(",").strip()
        pattern = r"\b" + re.escape(base) + r"\b"
        matches = re.findall(pattern, text, flags=re.IGNORECASE)
        if matches:
            total_count += len(matches)
            found_phrases.append(f'"{phrase}"')

    density = round(total_count / max(sentence_count, 1), 3)

    if sentence_count < 4:
        return AITextSignal(
            type="formulaic_transition_density",
            detected=False,
            metric_value=density,
            detail="Passage contains fewer than 4 sentences; insufficient sample to measure transition density.",
        )

    detected = sentence_count >= 4 and density > 0.15

    if detected:
        sample_phrases = ", ".join(found_phrases[:3])
        detail = (
            f"High concentration of formulaic transitions ({total_count} occurrences, "
            f"density: {density:.2f}/sentence), including: {sample_phrases}."
        )
    else:
        detail = (
            f"Low formulaic transition density ({total_count} occurrences across "
            f"{sentence_count} sentences; density: {density:.2f}/sentence)."
        )

    return AITextSignal(
        type="formulaic_transition_density",
        detected=detected,
        metric_value=density,
        detail=detail,
    )


def _check_repetitive_openers(sentences: List[str]) -> AITextSignal:
    """
    Checks if sentences repeatedly begin with the same initial word, a common
    structure in template-like or repetitive generative text.
    """
    if len(sentences) < 4:
        return AITextSignal(
            type="repetitive_sentence_openers",
            detected=False,
            metric_value=0.0,
            detail="Passage contains fewer than 4 sentences; insufficient sample to measure opener diversity.",
        )

    openers: List[str] = []
    for s in sentences:
        words = re.findall(r"\b\w+\b", s)
        if words:
            openers.append(words[0].lower())

    if not openers:
        return AITextSignal(
            type="repetitive_sentence_openers",
            detected=False,
            metric_value=0.0,
            detail="Could not extract words from sentences.",
        )

    counts = Counter(openers)
    most_common_word, most_common_count = counts.most_common(1)[0]
    rep_percentage = round((most_common_count / len(openers)) * 100.0, 1)
    detected = rep_percentage >= 40.0

    if detected:
        detail = (
            f'Repetitive sentence openings: the word "{most_common_word}" begins '
            f"{most_common_count} of {len(openers)} sentences ({rep_percentage:.1f}%)."
        )
    else:
        detail = (
            f'Sentence openers appear varied (most frequent word "{most_common_word}" '
            f"opens {most_common_count} of {len(openers)} sentences, {rep_percentage:.1f}%)."
        )

    return AITextSignal(
        type="repetitive_sentence_openers",
        detected=detected,
        metric_value=rep_percentage,
        detail=detail,
    )


def run_ai_text_heuristics(text: str) -> AITextResponse:
    """
    Executes all four deterministic stylometric checks over the input text, aggregates
    the detected signal count into an indicator label, and provides an honest disclaimer.
    """
    sentences = _split_sentences(text)

    signal_length = _check_uniform_sentence_length(sentences)
    signal_contractions = _check_contraction_usage(text, len(sentences))
    signal_transitions = _check_formulaic_transitions(text, len(sentences))
    signal_openers = _check_repetitive_openers(sentences)

    signals = [
        signal_length,
        signal_contractions,
        signal_transitions,
        signal_openers,
    ]

    detected_count = sum(1 for s in signals if s.detected)

    if detected_count == 4:
        ai_likelihood_label = "several_indicators"
    elif detected_count in (2, 3):
        ai_likelihood_label = "some_indicators"
    else:
        ai_likelihood_label = "low_indicators"

    disclaimer = (
        "These are stylistic heuristics, not proof of AI authorship. Human "
        "writing can show these same patterns, and AI-generated text can easily "
        "avoid them. Treat this as one input among many, not a verdict."
    )

    explanation = [s.detail for s in signals if s.detected]
    if not explanation:
        explanation.append("No prominent stylometric AI indicators met detection thresholds.")

    if ai_likelihood_label == "several_indicators":
        closing = "Stylometric analysis flagged several indicators (4 of 4) consistent with synthetic text formatting."
    elif ai_likelihood_label == "some_indicators":
        closing = f"Stylometric analysis flagged some indicators ({detected_count} of 4) consistent with synthetic text formatting."
    else:
        closing = f"Stylometric analysis observed low or no indicators ({detected_count} of 4) of synthetic text formatting."
    explanation.append(closing)

    return AITextResponse(
        signals=signals,
        ai_likelihood_label=ai_likelihood_label,
        disclaimer=disclaimer,
        explanation=explanation,
    )
