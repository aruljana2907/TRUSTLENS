"""
TRUSTLENS - Source & Provenance Analysis Service
================================================
This module evaluates the credibility and provenance diversity of evidence sources:
- Uses a local knowledge base (backend/data/source_credibility.json) of known domains.
- Performs hierarchical subdomain matching (e.g. news.asu.edu -> asu.edu).
- Applies deterministic TLD fallback rules (.gov, .gov.in, .edu, .ac.in).
- Detects echoing / unoriginal reporting by clustering evidence items using:
    1. Shared registrable root domains (e.g. uk.reuters.com and reuters.com).
    2. Snippet near-duplicate detection via Jaccard similarity of lowercase word 3-grams
       exceeding SIMILARITY_THRESHOLD (default 0.5).
- Zero external API dependencies: operates entirely locally with no LLM or Tavily calls.
"""

import json
import os
import re
from typing import Dict, List, Set, Tuple
from fastapi import HTTPException

from schemas import (
    ClaimEvidence,
    ClaimSources,
    SourcedEvidence,
    SourceAnalysisResponse,
    SourceType,
)

# Multi-part country code second-level domains for registrable domain extraction
_TWO_PART_TLDS = {
    "co.uk", "gov.uk", "ac.uk", "org.uk", "net.uk",
    "gov.in", "ac.in", "co.in", "net.in", "org.in", "nic.in",
    "com.au", "edu.au", "gov.au", "org.au",
    "co.nz", "com.br", "co.za", "co.jp",
}

# Cache for the loaded credibility database
_CREDIBILITY_MAP: Dict[str, dict] = {}


def _load_credibility_data() -> Dict[str, dict]:
    """
    Loads domain credibility data from backend/data/source_credibility.json.
    Caches the dictionary in memory after initial read.
    """
    global _CREDIBILITY_MAP
    if _CREDIBILITY_MAP:
        return _CREDIBILITY_MAP

    current_dir = os.path.dirname(os.path.abspath(__file__))
    data_path = os.path.join(os.path.dirname(current_dir), "data", "source_credibility.json")

    if not os.path.exists(data_path):
        # Fallback to empty map if file is somehow missing
        return {}

    try:
        with open(data_path, "r", encoding="utf-8") as f:
            _CREDIBILITY_MAP = json.load(f)
    except Exception:
        _CREDIBILITY_MAP = {}

    return _CREDIBILITY_MAP


def extract_registrable_domain(domain: str) -> str:
    """
    Extracts the registrable root domain name using standard library only.
    Examples:
        'news.asu.edu'     -> 'asu.edu'
        'uk.reuters.com'   -> 'reuters.com'
        'news.bbc.co.uk'   -> 'bbc.co.uk'
        'mohfw.gov.in'     -> 'mohfw.gov.in'
    """
    clean = (domain or "").lower().strip()
    if clean.startswith("www."):
        clean = clean[4:]

    parts = clean.split(".")
    if len(parts) <= 2:
        return clean

    # Check if the last two parts represent a recognized multi-part ccTLD (e.g. .co.uk, .gov.in)
    last_two = f"{parts[-2]}.{parts[-1]}"
    if last_two in _TWO_PART_TLDS and len(parts) >= 3:
        return f"{parts[-3]}.{last_two}"

    return f"{parts[-2]}.{parts[-1]}"


def get_domain_credibility(domain: str) -> Tuple[SourceType, float, str]:
    """
    Determines credibility metrics for a domain using:
    1. Exact match in knowledge base (e.g., 'factcheck.afp.com').
    2. Subdomain fallback hierarchy (e.g., 'news.asu.edu' -> 'asu.edu').
    3. TLD rule fallbacks:
       - .gov, .gov.in -> 'government', 0.85
       - .edu, .ac.in -> 'academic_or_hospital', 0.85
    4. Unlisted default:
       - 'unknown', 0.4

    Returns:
        (source_type, credibility_score, credibility_reason)
    """
    cred_map = _load_credibility_data()
    clean = (domain or "").lower().strip()
    if clean.startswith("www."):
        clean = clean[4:]

    # 1. Direct match
    if clean in cred_map:
        info = cred_map[clean]
        return info["source_type"], float(info["credibility_score"]), info["reason"]

    # 2. Subdomain matching: strip leading labels one by one
    parts = clean.split(".")
    for i in range(1, len(parts) - 1):
        parent_domain = ".".join(parts[i:])
        if parent_domain in cred_map:
            info = cred_map[parent_domain]
            return (
                info["source_type"],
                float(info["credibility_score"]),
                f"Matched parent domain {parent_domain}: {info['reason']}"
            )

    # 3. Deterministic TLD Fallbacks
    if clean.endswith(".gov") or clean.endswith(".gov.in"):
        return (
            "government",
            0.85,
            "Recognized official government institution domain."
        )

    if clean.endswith(".edu") or clean.endswith(".ac.in"):
        return (
            "academic_or_hospital",
            0.85,
            "Accredited academic or educational institution domain."
        )

    # 4. Default unlisted domain
    return (
        "unknown",
        0.40,
        "General or unlisted web domain not present in verified credibility index."
    )


def extract_word_trigrams(text: str) -> Set[Tuple[str, str, str]]:
    """
    Tokenizes text into lowercase words and extracts consecutive word 3-grams (trigrams).
    Punctuation is stripped cleanly.
    """
    words = re.findall(r"\b\w+\b", (text or "").lower())
    if len(words) < 3:
        return {tuple(words)} if words else set()
    return {tuple(words[i:i+3]) for i in range(len(words) - 2)}


def calculate_jaccard_trigram_similarity(text1: str, text2: str) -> float:
    """
    Calculates Jaccard similarity coefficient between word 3-grams of two texts:
    J(A, B) = |A ∩ B| / |A ∪ B|
    """
    grams1 = extract_word_trigrams(text1)
    grams2 = extract_word_trigrams(text2)
    if not grams1 or not grams2:
        return 0.0

    intersection = len(grams1 & grams2)
    union = len(grams1 | grams2)
    return intersection / union if union > 0 else 0.0


class _DisjointSetUnion:
    """
    Standard Disjoint Set Union (DSU) / Union-Find data structure
    used to cluster connected components of evidence items.
    """
    def __init__(self, n: int):
        self.parent = list(range(n))

    def find(self, i: int) -> int:
        if self.parent[i] == i:
            return i
        self.parent[i] = self.find(self.parent[i])
        return self.parent[i]

    def union(self, i: int, j: int):
        root_i = self.find(i)
        root_j = self.find(j)
        if root_i != root_j:
            self.parent[root_j] = root_i


def cluster_evidence_items(
    items: List[dict],
    similarity_threshold: float
) -> List[str]:
    """
    Groups evidence items into clusters:
    Two items share a cluster if:
      - They share a registrable domain, OR
      - Their snippets have word 3-gram Jaccard similarity >= similarity_threshold.

    Returns a list of cluster IDs ('cl1', 'cl2', etc.) corresponding to each item.
    """
    n = len(items)
    if n == 0:
        return []

    dsu = _DisjointSetUnion(n)

    # Pre-extract registrable domains and word 3-grams for performance
    domains = [extract_registrable_domain(item["domain"]) for item in items]
    snippets = [item["snippet"] for item in items]

    # Pairwise comparison to find connected components
    for i in range(n):
        for j in range(i + 1, n):
            # Check 1: Shared registrable domain
            same_domain = bool(domains[i] and domains[i] == domains[j])

            # Check 2: Near-duplicate snippet similarity
            similar_snippets = False
            if not same_domain:
                sim = calculate_jaccard_trigram_similarity(snippets[i], snippets[j])
                if sim >= similarity_threshold:
                    similar_snippets = True

            if same_domain or similar_snippets:
                dsu.union(i, j)

    # Assign sequential, human-friendly cluster IDs: 'cl1', 'cl2', ...
    cluster_label_map: Dict[int, str] = {}
    next_cluster_num = 1
    cluster_ids: List[str] = []

    for i in range(n):
        root = dsu.find(i)
        if root not in cluster_label_map:
            cluster_label_map[root] = f"cl{next_cluster_num}"
            next_cluster_num += 1
        cluster_ids.append(cluster_label_map[root])

    return cluster_ids


def analyze_sources_for_claims(claims_evidence: List[ClaimEvidence]) -> SourceAnalysisResponse:
    """
    Analyzes domain credibility, source types, and provenance diversity/echoing
    for each claim in the request payload.

    Args:
        claims_evidence: List of ClaimEvidence items (typically from /evidence/retrieve).

    Returns:
        SourceAnalysisResponse: Comprehensive credibility and echo chamber metrics per claim.
    """
    if claims_evidence is None:
        raise HTTPException(
            status_code=400,
            detail="Request body cannot be empty. Please provide claim evidence results."
        )

    # Read similarity threshold from environment (defaults to 0.5)
    try:
        similarity_threshold = float(os.getenv("SIMILARITY_THRESHOLD", "0.5"))
    except ValueError:
        similarity_threshold = 0.5

    claim_sources_results: List[ClaimSources] = []

    for ce in claims_evidence:
        # Handle claims with not_checked=True (skipped due to cap)
        if getattr(ce, "not_checked", False):
            claim_sources_results.append(
                ClaimSources(
                    claim_id=ce.claim_id,
                    claim_text=ce.claim_text,
                    items=[],
                    total_source_count=0,
                    independent_source_count=0,
                    echo_detected=False,
                    avg_credibility=0.0,
                    high_credibility_count=0,
                    not_checked=True,
                )
            )
            continue

        # Handle claims with no evidence or no relevant evidence
        if not ce.evidence or ce.no_relevant_evidence:
            claim_sources_results.append(
                ClaimSources(
                    claim_id=ce.claim_id,
                    claim_text=ce.claim_text,
                    items=[],
                    total_source_count=0,
                    independent_source_count=0,
                    echo_detected=False,
                    avg_credibility=0.0,
                    high_credibility_count=0,
                    not_checked=False,
                )
            )
            continue

        # Prepare evidence item dictionaries for clustering
        evidence_dicts = [
            {"domain": item.domain, "snippet": item.snippet}
            for item in ce.evidence
        ]

        # Compute cluster IDs
        cluster_ids = cluster_evidence_items(evidence_dicts, similarity_threshold)

        sourced_items: List[SourcedEvidence] = []
        for idx, item in enumerate(ce.evidence):
            source_type, cred_score, cred_reason = get_domain_credibility(item.domain)
            cluster_id = cluster_ids[idx]

            sourced_item = SourcedEvidence(
                id=item.id,
                claim_id=item.claim_id,
                title=item.title,
                url=item.url,
                domain=item.domain,
                snippet=item.snippet,
                published_date=item.published_date,
                relevance_score=item.relevance_score,
                stance=item.stance,
                stance_reason=item.stance_reason,
                source_type=source_type,
                credibility_score=cred_score,
                credibility_reason=cred_reason,
                cluster_id=cluster_id,
            )
            sourced_items.append(sourced_item)

        total_count = len(sourced_items)
        distinct_clusters = len(set(cluster_ids))
        echo_detected = distinct_clusters < total_count

        avg_credibility = round(
            sum(si.credibility_score for si in sourced_items) / total_count,
            2
        ) if total_count > 0 else 0.0

        high_cred_count = sum(1 for si in sourced_items if si.credibility_score >= 0.7)

        claim_sources_results.append(
            ClaimSources(
                claim_id=ce.claim_id,
                claim_text=ce.claim_text,
                items=sourced_items,
                total_source_count=total_count,
                independent_source_count=distinct_clusters,
                echo_detected=echo_detected,
                avg_credibility=avg_credibility,
                high_credibility_count=high_cred_count,
            )
        )

    return SourceAnalysisResponse(results=claim_sources_results)
