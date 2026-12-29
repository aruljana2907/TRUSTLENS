"""
TRUSTLENS - Explainable Trust Engine
====================================
This module synthesizes extracted claims, de-biased evidence clusters, source credibility,
and psychological manipulation signals into an explainable Trust Report:
- All calculations are 100% deterministic and computed in code (ZERO LLM calls).
- Echo Chamber Neutralization: Keeps only ONE highest-weighted evidence item per cluster.
- Net Stance & Confidence: Computes weighted stance balance and scales by evidence volume.
- Claim-Level Verdicts: 'supported', 'contradicted', 'overstated', 'mixed', or 'unverified'.
- Manipulation Penalty: Deducts up to 40% of the evidence score based on emotional manipulation.
- Safety Overrides: Demotes recommendations when authoritative contradictions exist.
- Explainability: Produces plain-English templated explanation bullets with no jargon.
"""

from typing import Dict, List, Optional, Tuple
import datetime
from datetime import timezone
import re
from schemas import (
    Claim,
    ClaimEvidence,
    ClaimSources,
    ClaimVerdict,
    ManipulationResponse,
    RecommendationType,
    SourcedEvidence,
    TrustReport,
    VerdictType,
)

# ==============================================================================
# Recency Weighting Constants (Step 6d)
# ==============================================================================
RECENCY_FULL_WEIGHT_YEARS = 2  # Evidence this age or newer gets full weight (1.0)
RECENCY_MIN_WEIGHT = 0.6       # Weight floor for very old evidence, never goes below this
RECENCY_MAX_PENALTY_YEARS = 8  # Evidence this age or older is capped at RECENCY_MIN_WEIGHT


# ==============================================================================
# Helper Functions
# ==============================================================================

def _parse_published_date(published_date: Optional[str]) -> Optional[datetime.datetime]:
    """
    Safely parses a publication date string into a UTC naive datetime.
    Supports ISO 8601 strings, standard formats, and year extraction.
    Never raises an exception; returns None if unparseable.
    """
    if not published_date or not isinstance(published_date, str):
        return None
    s = published_date.strip()
    if not s:
        return None

    # Handle trailing Z or timezone offsets
    clean_s = s.replace("Z", "+00:00")
    try:
        dt = datetime.datetime.fromisoformat(clean_s)
        if dt.tzinfo is not None:
            dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
        return dt
    except Exception:
        pass

    # Common date formats
    for fmt in (
        "%Y-%m-%d",
        "%Y/%m/%d",
        "%d-%m-%Y",
        "%d/%m/%Y",
        "%b %d, %Y",
        "%B %d, %Y",
        "%Y-%m-%d %H:%M:%S",
    ):
        try:
            return datetime.datetime.strptime(s, fmt)
        except Exception:
            continue

    # Regex search for YYYY-MM-DD
    match = re.search(r"\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})\b", s)
    if match:
        try:
            year, month, day = int(match.group(1)), int(match.group(2)), int(match.group(3))
            return datetime.datetime(year, month, day)
        except Exception:
            pass

    # Regex search for 4-digit year as fallback
    match_year = re.search(r"\b(19\d\d|20\d\d)\b", s)
    if match_year:
        try:
            year = int(match_year.group(1))
            return datetime.datetime(year, 1, 1)
        except Exception:
            pass

    return None


def recency_multiplier(
    published_date: Optional[str],
    now: Optional[datetime.datetime] = None,
) -> float:
    """
    Calculates the recency weight multiplier for an evidence item.
    - Missing or unparseable date: returns 1.0 (no penalty).
    - age_years <= RECENCY_FULL_WEIGHT_YEARS: returns 1.0.
    - age_years >= RECENCY_MAX_PENALTY_YEARS: returns RECENCY_MIN_WEIGHT (0.6).
    - Otherwise linearly interpolates between 1.0 and RECENCY_MIN_WEIGHT over [2, 8] years.
    - Never raises an exception on bad input.
    """
    if not published_date:
        return 1.0

    try:
        dt = _parse_published_date(published_date)
        if dt is None:
            return 1.0

        if now is None:
            now = datetime.datetime.now(timezone.utc).replace(tzinfo=None)
        elif now.tzinfo is not None:
            now = now.astimezone(timezone.utc).replace(tzinfo=None)

        age_days = (now - dt).total_seconds() / 86400.0
        age_years = max(0.0, age_days / 365.25)

        if age_years <= RECENCY_FULL_WEIGHT_YEARS:
            return 1.0
        if age_years >= RECENCY_MAX_PENALTY_YEARS:
            return RECENCY_MIN_WEIGHT

        span = RECENCY_MAX_PENALTY_YEARS - RECENCY_FULL_WEIGHT_YEARS
        fraction = (age_years - RECENCY_FULL_WEIGHT_YEARS) / span
        multiplier = 1.0 - fraction * (1.0 - RECENCY_MIN_WEIGHT)
        return round(multiplier, 4)
    except Exception:
        return 1.0

def _detect_ambiguous_person(claim_text: str) -> Optional[str]:
    """
    Detects if the claim text mentions a person ONLY by title plus a single surname
    (e.g., "Dr. Sharma" not followed by a given name or initial), EVEN IF the claim
    also names an institution (e.g. "affiliated with Harvard"), since an institution
    is the assertion being verified and not a unique personal identifier.

    Only treats the person as identified if the claim contains a given name or
    initial plus the surname (like "Anita Sharma" or "A. Sharma").

    Returns the matched title + surname string (e.g. 'Dr. Sharma') if ambiguous, else None.
    """
    # 1. Match title followed by a single capitalized surname
    title_pattern = r"\b(Dr\.?|Doctor|Prof\.?|Professor|Mr\.?|Mrs\.?|Ms\.?)\s+([A-Z][a-z]+)\b"
    matches = list(re.finditer(title_pattern, claim_text))
    if not matches:
        return None

    matched_full_title_surname = matches[0].group(0)  # e.g. "Dr. Sharma"
    title = matches[0].group(1)                       # e.g. "Dr."
    surname = matches[0].group(2)                     # e.g. "Sharma"

    # 2. Check if title + given name/initial + surname exists (e.g. "Dr. Anita Sharma", "Dr. A. Sharma")
    full_title_pattern = rf"\b(Dr\.?|Doctor|Prof\.?|Professor|Mr\.?|Mrs\.?|Ms\.?)\s+(?:[A-Z][a-z]+|[A-Z]\.?)\s+{re.escape(surname)}\b"
    if re.search(full_title_pattern, claim_text):
        return None

    # 3. Check if a given name or initial precedes this surname anywhere in the claim (e.g. "Anita Sharma" or "A. Sharma")
    identified_pattern = rf"\b(?:[A-Z][a-z]+|[A-Z]\.?)\s+{re.escape(surname)}\b"
    for id_match in re.finditer(identified_pattern, claim_text):
        candidate_prefix = id_match.group(0).split()[0].rstrip(".")
        clean_title = title.rstrip(".")
        # If the word before surname is NOT the title itself, a given name or initial was provided
        if candidate_prefix.lower() != clean_title.lower() and candidate_prefix.lower() not in {
            "dr", "doctor", "prof", "professor", "mr", "mrs", "ms"
        }:
            return None

    # Person is named solely by title + surname (ambiguous person)
    return matched_full_title_surname


# ==============================================================================
# Central Configuration & Tunable Constants
# ==============================================================================
TRUST_ENGINE_CONFIG = {
    # Numerical weights assigned to each stance classification
    "STANCE_WEIGHTS": {
        "supports": 1.0,
        "partially_supports": 0.15,
        "neutral": 0.0,
        "contradicts": -1.0,
    },
    # Evidence confidence divisor (accumulated weight needed to reach full 1.0 confidence)
    "CONFIDENCE_DIVISOR": 0.8,
    # Net stance thresholds for verdict determination
    "CONTRADICTED_THRESHOLD": -0.4,
    "SUPPORTED_THRESHOLD": 0.6,
    "HIGH_CREDIBILITY_THRESHOLD": 0.7,
    # Base and default scores
    "UNVERIFIED_CLAIM_SCORE": 30.0,
    "DEFAULT_EVIDENCE_SCORE_NO_CLAIMS": 50.0,
    # Score caps
    "CONTRADICTED_SCORE_CAP": 25.0,
    "OVERSTATED_SCORE_CAP": 45.0,
    "UNSUPPORTED_TYPE_SCORE_CAP": 35.0,
    # Manipulation penalty factor (scales up to 40% reduction)
    "MANIPULATION_PENALTY_FACTOR": 0.4,
    # Baseline recommendation thresholds
    "RECOMMENDATION_THRESHOLDS": {
        "TRUST": 70,
        "VERIFY": 40,
    },
    # Severe manipulation threshold for escalation override
    "HIGH_MANIPULATION_THRESHOLD": 60.0,
    # Recency weighting tunables (Step 6d)
    "RECENCY_FULL_WEIGHT_YEARS": RECENCY_FULL_WEIGHT_YEARS,
    "RECENCY_MIN_WEIGHT": RECENCY_MIN_WEIGHT,
    "RECENCY_MAX_PENALTY_YEARS": RECENCY_MAX_PENALTY_YEARS,
}


def compute_trust_report(
    claims: List[Claim],
    claim_sources: List[ClaimSources],
    manipulation: ManipulationResponse,
    evidence: Optional[List[ClaimEvidence]] = None,
    now: Optional[datetime.datetime] = None,
) -> TrustReport:
    """
    Computes a composite, explainable Trust Report for an analyzed text.

    Args:
        claims: The list of claims extracted from Claim DNA (Step 2).
        claim_sources: Source credibility and cluster metrics from Step 4.
        manipulation: Psychological manipulation findings from Step 5.
        evidence: Optional list of raw evidence results from Step 3.
        now: Optional reference datetime for recency calculations (defaults to current UTC).

    Returns:
        TrustReport: Final Trust Score, recommendation, claim verdicts, and explanations.
    """
    cfg = TRUST_ENGINE_CONFIG
    if now is None:
        now = datetime.datetime.now(timezone.utc).replace(tzinfo=None)
    elif now.tzinfo is not None:
        now = now.astimezone(timezone.utc).replace(tzinfo=None)

    sources_by_claim_id: Dict[str, ClaimSources] = {
        cs.claim_id: cs for cs in (claim_sources or [])
    }

    # Identify claims skipped due to per-run evidence limit
    not_checked_claim_ids = {
        cs.claim_id for cs in (claim_sources or []) if getattr(cs, "not_checked", False)
    }
    if evidence:
        for ev in evidence:
            if getattr(ev, "not_checked", False):
                not_checked_claim_ids.add(ev.claim_id)

    claim_verdicts: List[ClaimVerdict] = []
    kept_items_by_claim: Dict[str, List[SourcedEvidence]] = {}

    # 1. Process checkworthy claims only
    checkworthy_claims = [c for c in (claims or []) if c.checkworthy]
    ambiguous_person_claims: List[Tuple[Claim, str]] = []

    for claim in checkworthy_claims:
        # Check if claim was skipped due to per-request limit
        if claim.id in not_checked_claim_ids:
            claim_verdicts.append(
                ClaimVerdict(
                    claim_id=claim.id,
                    claim_text=claim.text,
                    verdict="unverified",
                    claim_score=0.0,
                    net_stance=0.0,
                    independent_sources_used=0,
                    not_checked=True,
                    reasons=["Not checked (per-run limit)"],
                )
            )
            kept_items_by_claim[claim.id] = []
            continue

        # Check for ambiguous person claim before scoring
        ambiguous_person = _detect_ambiguous_person(claim.text)
        if ambiguous_person:
            # 1. Ignore the stance of every evidence item (treat them as neutral).
            # 2. verdict = "unverified", claim_score = 30, reasons = ["The post names the person only by surname ('Dr. Sharma'), so evidence about people who share that surname cannot be tied to this person."]
            # 3. Do not count these items as independent sources used (independent_sources_used = 0).
            claim_verdicts.append(
                ClaimVerdict(
                    claim_id=claim.id,
                    claim_text=claim.text,
                    verdict="unverified",
                    claim_score=cfg["UNVERIFIED_CLAIM_SCORE"],
                    net_stance=0.0,
                    independent_sources_used=0,
                    reasons=[
                        f"The post names the person only by surname ('{ambiguous_person}'), so evidence about people who share that surname cannot be tied to this person."
                    ],
                )
            )
            kept_items_by_claim[claim.id] = []
            ambiguous_person_claims.append((claim, ambiguous_person))
            continue

        cs = sources_by_claim_id.get(claim.id)
        raw_items = cs.items if cs else []

        # If claim has no evidence items at all
        if not raw_items:
            claim_verdicts.append(
                ClaimVerdict(
                    claim_id=claim.id,
                    claim_text=claim.text,
                    verdict="unverified",
                    claim_score=cfg["UNVERIFIED_CLAIM_SCORE"],
                    net_stance=0.0,
                    independent_sources_used=0,
                    reasons=["No external web evidence could be retrieved for this assertion."],
                )
            )
            kept_items_by_claim[claim.id] = []
            continue

        # Rule a: Keep only ONE evidence item per cluster_id (highest w = relevance x credibility)
        cluster_groups: Dict[str, List[SourcedEvidence]] = {}
        for item in raw_items:
            cluster_groups.setdefault(item.cluster_id, []).append(item)

        kept_items: List[SourcedEvidence] = []
        for cluster_id, items_in_cluster in cluster_groups.items():
            # Pick the item with the highest weight in each cluster (including recency decay)
            best_item = max(
                items_in_cluster,
                key=lambda it: it.relevance_score * it.credibility_score * recency_multiplier(it.published_date, now=now)
            )
            kept_items.append(best_item)

        kept_items_by_claim[claim.id] = kept_items
        independent_count = len(kept_items)

        # Check average age of kept evidence items for recency warning
        kept_ages: List[float] = []
        for it in kept_items:
            dt = _parse_published_date(it.published_date)
            if dt is not None:
                age_days = (now - dt).total_seconds() / 86400.0
                kept_ages.append(max(0.0, age_days / 365.25))

        recency_reason: Optional[str] = None
        if kept_ages:
            avg_age = sum(kept_ages) / len(kept_ages)
            if avg_age > RECENCY_FULL_WEIGHT_YEARS:
                recency_reason = (
                    f"Most of the evidence for this claim is over {int(avg_age)} years old — verify it hasn't changed since."
                )

        # Rule c: Filter to NON-neutral kept items
        non_neutral_items = [it for it in kept_items if it.stance != "neutral"]

        # Rule d: If no non-neutral items exist
        if not non_neutral_items:
            reasons = ["All retrieved independent sources were neutral or general context without directly confirming or refuting the claim."]
            if recency_reason:
                reasons.append(recency_reason)
            claim_verdicts.append(
                ClaimVerdict(
                    claim_id=claim.id,
                    claim_text=claim.text,
                    verdict="unverified",
                    claim_score=cfg["UNVERIFIED_CLAIM_SCORE"],
                    net_stance=0.0,
                    independent_sources_used=independent_count,
                    reasons=reasons,
                )
            )
            continue

        # Calculate weight w = relevance_score * credibility_score * recency_multiplier for non-neutral items
        weights = [
            it.relevance_score * it.credibility_score * recency_multiplier(it.published_date, now=now)
            for it in non_neutral_items
        ]
        sum_w = sum(weights)

        if sum_w <= 0.0:
            reasons = ["Retrieved sources have negligible relevance or credibility."]
            if recency_reason:
                reasons.append(recency_reason)
            claim_verdicts.append(
                ClaimVerdict(
                    claim_id=claim.id,
                    claim_text=claim.text,
                    verdict="unverified",
                    claim_score=cfg["UNVERIFIED_CLAIM_SCORE"],
                    net_stance=0.0,
                    independent_sources_used=independent_count,
                    reasons=reasons,
                )
            )
            continue

        # Rule c: Calculate net stance and confidence
        w_stance_sum = sum(
            w * cfg["STANCE_WEIGHTS"].get(it.stance, 0.0)
            for w, it in zip(weights, non_neutral_items)
        )
        net = round(w_stance_sum / sum_w, 3)
        conf = min(1.0, sum_w / cfg["CONFIDENCE_DIVISOR"])
        raw_score = 50.0 + (50.0 * net * conf)

        # Rule e: Verdict Determination
        has_high_cred_support = any(
            it.stance == "supports" and it.credibility_score >= cfg["HIGH_CREDIBILITY_THRESHOLD"]
            for it in kept_items
        )
        has_any_support = any(
            it.stance == "supports"
            for it in kept_items
        )

        if net <= cfg["CONTRADICTED_THRESHOLD"]:
            # Contradicted requires at least 2 kept non-neutral items OR one with high credibility (>= 0.7)
            has_sufficient_contradiction = (
                len(non_neutral_items) >= 2 or
                any(it.credibility_score >= cfg["HIGH_CREDIBILITY_THRESHOLD"] for it in non_neutral_items)
            )
            if has_sufficient_contradiction:
                verdict: VerdictType = "contradicted"
            else:
                verdict: VerdictType = "disputed"
        elif net >= cfg["SUPPORTED_THRESHOLD"] and has_high_cred_support:
            verdict = "supported"
        elif net > 0 and not has_any_support:
            verdict = "overstated"
        else:
            verdict = "mixed"

        # Rule e Caps:
        claim_score = raw_score
        if verdict == "contradicted":
            claim_score = min(claim_score, cfg["CONTRADICTED_SCORE_CAP"])

        if verdict == "overstated":
            claim_score = min(claim_score, cfg["OVERSTATED_SCORE_CAP"])

        if claim.type == "unsupported" and verdict != "supported":
            claim_score = min(claim_score, cfg["UNSUPPORTED_TYPE_SCORE_CAP"])

        claim_score = max(0.0, min(100.0, round(claim_score, 1)))

        # Build specific reason bullets for this claim
        reasons: List[str] = [
            f"Evaluated {independent_count} independent source cluster(s) with net stance {net:+.2f}."
        ]
        if verdict == "contradicted":
            reasons.append("Claim is directly contradicted by independent evidence.")
        elif verdict == "disputed":
            reasons.append("Only limited or low-credibility evidence disputes this claim.")
        elif verdict == "supported":
            reasons.append("Claim is backed by high-credibility source(s) with strong consensus.")
        elif verdict == "overstated":
            reasons.append("Evidence indicates related positive effects, but does not support the absolute or curative claim as stated.")
        elif verdict == "mixed":
            if net >= cfg["SUPPORTED_THRESHOLD"]:
                reasons.append("Evidence supports this claim, but lacks confirmation from high-credibility authoritative sources.")
            elif net <= cfg["CONTRADICTED_THRESHOLD"]:
                reasons.append("Evidence disputes this claim, but lacks sufficient authoritative confirmation.")
            else:
                reasons.append("Independent sources reflect conflicting or inconclusive evidence.")

        if recency_reason:
            reasons.append(recency_reason)

        claim_verdicts.append(
            ClaimVerdict(
                claim_id=claim.id,
                claim_text=claim.text,
                verdict=verdict,
                claim_score=claim_score,
                net_stance=net,
                independent_sources_used=independent_count,
                reasons=reasons,
            )
        )

    # Rule f: Mean evidence score over checkworthy claims (50.0 if none)
    # Claims with not_checked=true must NOT count toward the score
    scored_verdicts = [cv for cv in claim_verdicts if not getattr(cv, "not_checked", False)]
    if scored_verdicts:
        evidence_score = round(
            sum(cv.claim_score for cv in scored_verdicts) / len(scored_verdicts),
            1
        )
    else:
        evidence_score = cfg["DEFAULT_EVIDENCE_SCORE_NO_CLAIMS"]

    # Rule g: Manipulation Penalty & Final Trust Score
    manip_score = manipulation.manipulation_score if manipulation else 0.0
    manipulation_penalty = cfg["MANIPULATION_PENALTY_FACTOR"] * (manip_score / 100.0)
    manipulation_penalty_pct = round(manipulation_penalty * 100.0, 1)

    trust_score = max(0, min(100, round(evidence_score * (1.0 - manipulation_penalty))))

    # Rule h: Base Recommendation
    if trust_score >= cfg["RECOMMENDATION_THRESHOLDS"]["TRUST"]:
        recommendation: RecommendationType = "Trust"
    elif trust_score >= cfg["RECOMMENDATION_THRESHOLDS"]["VERIFY"]:
        recommendation = "Verify"
    else:
        recommendation = "Avoid Sharing"

    # Rule h Overrides:
    # Check if any claim is contradicted by a kept item with credibility >= 0.7
    has_high_cred_contradiction = False
    for cv in scored_verdicts:
        if cv.verdict == "contradicted":
            items_for_c = kept_items_by_claim.get(cv.claim_id, [])
            if any(it.stance == "contradicts" and it.credibility_score >= cfg["HIGH_CREDIBILITY_THRESHOLD"] for it in items_for_c):
                has_high_cred_contradiction = True
                break

    if has_high_cred_contradiction:
        if recommendation == "Trust":
            recommendation = "Verify"
        if manip_score >= cfg["HIGH_MANIPULATION_THRESHOLD"]:
            recommendation = "Avoid Sharing"

    # Rule i: Plain-English Explanations from templates (NO LLM)
    explanation_bullets: List[str] = []

    # 1. Line per checkworthy claim with verdict and why
    for cv in claim_verdicts:
        if getattr(cv, "not_checked", False):
            explanation_bullets.append(
                f"Claim [{cv.claim_id}] \"{cv.claim_text}\" — Not checked (per-run limit)."
            )
            continue
        why = " ".join(cv.reasons)
        explanation_bullets.append(
            f"Claim [{cv.claim_id}] \"{cv.claim_text}\" — Verdict: {cv.verdict.upper()} (Claim Score: {int(cv.claim_score)}/100). {why}"
        )

    # 2. Line if any claim had echo_detected (excluding discarded ambiguous person claims and not_checked claims)
    ambiguous_claim_ids = {c.id for c, _ in ambiguous_person_claims}
    echo_claims = [
        cs for cs in (claim_sources or [])
        if cs.echo_detected and cs.claim_id not in ambiguous_claim_ids and cs.claim_id not in not_checked_claim_ids
    ]
    if echo_claims:
        echoed_texts = [
            f"'{cs.claim_text[:40]}...'" if len(cs.claim_text) > 40 else f"'{cs.claim_text}'"
            for cs in echo_claims
        ]
        explanation_bullets.append(
            f"Echo Chamber Detected: Evidence for {', '.join(echoed_texts)} originated from repeated parent sources or cloned content rather than diverse independent reporting."
        )

    # 3. Line for ambiguous person claims
    if ambiguous_person_claims:
        for ap_claim, ap_person in ambiguous_person_claims:
            explanation_bullets.append(
                f"Person Verification: The person mentioned in claim [{ap_claim.id}] ('{ap_person}') could not be identified because the post provides only a surname without a full name, institution, or source link."
            )

    # 4. Line listing claims with no relevant evidence ("could not be verified")
    unverified_claims = [
        cv for cv in claim_verdicts
        if cv.verdict == "unverified"
        and cv.claim_id not in ambiguous_claim_ids
        and not getattr(cv, "not_checked", False)
    ]
    if unverified_claims:
        unverified_texts = [
            f"'{cv.claim_text[:40]}...'" if len(cv.claim_text) > 40 else f"'{cv.claim_text}'"
            for cv in unverified_claims
        ]
        explanation_bullets.append(
            f"Unverified Claims: External evidence searches could not verify: {', '.join(unverified_texts)}."
        )

    # 4. Line naming strongest manipulation signals with their quotes
    if manipulation and manipulation.signals:
        detected_signals = sorted(
            [s for s in manipulation.signals if s.detected and s.severity > 0],
            key=lambda s: s.severity,
            reverse=True
        )
        if detected_signals:
            sig_strs = [
                f"{s.type.replace('_', ' ').capitalize()} (severity {s.severity}/3" + (f', quote: "{s.quote}"' if s.quote else "") + ")"
                for s in detected_signals[:3]
            ]
            explanation_bullets.append(
                f"Psychological Manipulation Tactics: {'; '.join(sig_strs)}."
            )
        elif manip_score == 0:
            explanation_bullets.append(
                "Tone Analysis: The text uses neutral, objective language with no detected manipulation techniques."
            )

    return TrustReport(
        trust_score=trust_score,
        recommendation=recommendation,
        evidence_score=evidence_score,
        manipulation_penalty_pct=manipulation_penalty_pct,
        claim_verdicts=claim_verdicts,
        explanation=explanation_bullets,
    )
