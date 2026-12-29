"""
TRUSTLENS Backend - Data Schemas
================================
This module defines the Pydantic data models used for requests, responses,
and internal data structures across the application.
Pydantic ensures data validation, auto-documentation in Swagger (/docs),
and type safety.
"""

from typing import List, Literal, Optional
from pydantic import BaseModel, Field

# Supported claim classifications
ClaimType = Literal["fact", "opinion", "assumption", "unsupported"]

# Supported evidence stances
StanceType = Literal["supports", "partially_supports", "contradicts", "neutral"]

# Supported source classification categories
SourceType = Literal[
    "fact_checker",
    "government",
    "academic_or_hospital",
    "news",
    "health_media",
    "trade_publication",
    "commercial",
    "social_media",
    "unknown",
]

# Supported manipulation signals
ManipulationSignalType = Literal[
    "urgency",
    "fear",
    "false_authority",
    "social_pressure",
    "sensationalism",
    "conspiracy_framing",
    "unverifiable_attribution",
]

# Supported claim verdicts
VerdictType = Literal["supported", "contradicted", "disputed", "overstated", "mixed", "unverified"]

# Supported overall recommendations
RecommendationType = Literal["Trust", "Verify", "Avoid Sharing"]


# ==============================================================================
# Step 2: Claim DNA Schemas
# ==============================================================================

class Claim(BaseModel):
    """
    Represents an atomic, self-contained claim extracted from source text.
    """
    id: str = Field(
        ...,
        description="Unique identifier for the claim (e.g., 'c1', 'c2')"
    )
    text: str = Field(
        ...,
        description="A single, self-contained claim sentence with all pronouns resolved to their explicit referents."
    )
    type: ClaimType = Field(
        ...,
        description="Classification of the claim: 'fact' (verifiable statement), 'opinion' (subjective belief/judgment), 'assumption' (unverified presupposition), or 'unsupported' (asserted without backing)."
    )
    checkworthy: bool = Field(
        ...,
        description="True ONLY if the claim is a verifiable factual claim worth checking with external evidence."
    )
    reason: str = Field(
        ...,
        description="A single short sentence explaining why this claim was given its type and checkworthiness classification."
    )
    search_query: str = Field(
        default="",
        description="A short web search query (5 to 12 words) that includes the topic context needed to find relevant evidence."
    )


class ClaimExtractionRequest(BaseModel):
    """
    Input request payload for claim extraction.
    """
    text: str = Field(
        ...,
        description="The source text or article content to analyze and extract claims from."
    )


class ClaimExtractionResponse(BaseModel):
    """
    Output response containing the extracted and classified claims.
    """
    claims: List[Claim] = Field(
        default_factory=list,
        description="The list of extracted atomic claims."
    )


# ==============================================================================
# Step 3: Evidence Intelligence Schemas
# ==============================================================================

class EvidenceItem(BaseModel):
    """
    An individual piece of web evidence retrieved from Tavily and labeled by Gemini.
    """
    id: str = Field(
        ...,
        description="Unique identifier for this evidence item (e.g., 'e1', 'e2')"
    )
    claim_id: str = Field(
        ...,
        description="The ID of the claim this evidence relates to (e.g., 'c1')"
    )
    title: str = Field(
        ...,
        description="Title of the webpage or article."
    )
    url: str = Field(
        ...,
        description="Direct URL to the source article."
    )
    domain: str = Field(
        ...,
        description="Extracted domain name of the source (e.g., 'reuters.com')."
    )
    snippet: str = Field(
        ...,
        description="Extracted text snippet from the webpage (max 300 characters)."
    )
    published_date: Optional[str] = Field(
        default=None,
        description="Publication date of the source if provided by Tavily."
    )
    relevance_score: float = Field(
        ...,
        description="Relevance confidence score returned by Tavily (0.0 to 1.0)."
    )
    stance: StanceType = Field(
        ...,
        description="How this evidence relates to the claim: 'supports', 'partially_supports', 'contradicts', or 'neutral'."
    )
    stance_reason: str = Field(
        ...,
        description="One short sentence in own words explaining the stance label without long quotes."
    )


class ClaimEvidence(BaseModel):
    """
    Aggregated evidence results and stance counts for a single checkworthy claim.
    """
    claim_id: str = Field(
        ...,
        description="The ID of the claim being investigated."
    )
    claim_text: str = Field(
        ...,
        description="The full text of the claim."
    )
    evidence: List[EvidenceItem] = Field(
        default_factory=list,
        description="List of retrieved and labeled evidence items for this claim."
    )
    supporting_count: int = Field(
        default=0,
        description="Number of evidence sources supporting the claim."
    )
    partial_count: int = Field(
        default=0,
        description="Number of evidence sources partially supporting the claim."
    )
    contradicting_count: int = Field(
        default=0,
        description="Number of evidence sources contradicting the claim."
    )
    neutral_count: int = Field(
        default=0,
        description="Number of neutral or context-only evidence sources."
    )
    search_query_used: str = Field(
        default="",
        description="The exact search query sent to Tavily for this claim."
    )
    no_relevant_evidence: bool = Field(
        default=False,
        description="True if all retrieved evidence items were dropped due to low relevance scores or if no results were found."
    )
    not_checked: bool = Field(
        default=False,
        description="True if this checkworthy claim was not searched due to the per-request evidence cap."
    )


class EvidenceRequest(BaseModel):
    """
    Input payload for evidence retrieval containing claims from Step 2.
    """
    claims: List[Claim] = Field(
        ...,
        description="List of claims extracted from the source text."
    )


class EvidenceResponse(BaseModel):
    """
    Output payload containing evidence investigations for all checkworthy claims.
    """
    results: List[ClaimEvidence] = Field(
        default_factory=list,
        description="Evidence analysis results for each checkworthy claim."
    )


# ==============================================================================
# Step 4: Source & Provenance Analysis Schemas
# ==============================================================================

class SourcedEvidence(EvidenceItem):
    """
    An individual piece of web evidence enriched with domain credibility scoring,
    source type classification, and echo/provenance cluster assignment.
    """
    source_type: SourceType = Field(
        ...,
        description="Category of the source (e.g., 'fact_checker', 'government', 'news', 'academic_or_hospital', 'commercial', 'social_media', 'unknown')."
    )
    credibility_score: float = Field(
        ...,
        description="Domain credibility rating from 0.0 (unverified/low trust) to 1.0 (authoritative institutional body)."
    )
    credibility_reason: str = Field(
        ...,
        description="A concise explanation for the assigned credibility score and source classification."
    )
    cluster_id: str = Field(
        ...,
        description="Cluster identifier (e.g., 'cl1', 'cl2') grouping near-duplicate snippets and shared origin domains."
    )


class ClaimSources(BaseModel):
    """
    Source credibility, provenance diversity, and echo chamber analysis for a single claim.
    """
    claim_id: str = Field(
        ...,
        description="The unique identifier of the claim."
    )
    claim_text: str = Field(
        ...,
        description="The full text of the claim."
    )
    items: List[SourcedEvidence] = Field(
        default_factory=list,
        description="List of retrieved evidence items enriched with credibility and cluster metadata."
    )
    total_source_count: int = Field(
        default=0,
        description="Total number of evidence sources analyzed for this claim."
    )
    independent_source_count: int = Field(
        default=0,
        description="Number of distinct, independent source clusters (lower than total indicates echoing)."
    )
    echo_detected: bool = Field(
        default=False,
        description="True if independent_source_count < total_source_count, indicating content copying or multiple reports from the same root source."
    )
    avg_credibility: float = Field(
        default=0.0,
        description="Average credibility score across all evidence sources for this claim (0.0 to 1.0; 0.0 if no items)."
    )
    high_credibility_count: int = Field(
        default=0,
        description="Count of evidence items with credibility_score >= 0.7."
    )
    not_checked: bool = Field(
        default=False,
        description="True if this checkworthy claim was not searched due to the per-request evidence cap."
    )


class SourceAnalysisRequest(BaseModel):
    """
    Input payload for source & provenance analysis, matching the output structure of /evidence/retrieve.
    """
    results: List[ClaimEvidence] = Field(
        ...,
        description="List of claim evidence results returned by /evidence/retrieve."
    )


class SourceAnalysisResponse(BaseModel):
    """
    Output payload containing source credibility and echo chamber analysis for all claims.
    """
    results: List[ClaimSources] = Field(
        default_factory=list,
        description="List of analyzed claims with source credibility and provenance metrics."
    )


# ==============================================================================
# Step 5: Manipulation Intelligence Schemas
# ==============================================================================

class ManipulationSignal(BaseModel):
    """
    A specific psychological manipulation or persuasion tactic detected in the text.
    """
    type: ManipulationSignalType = Field(
        ...,
        description="The manipulation category: 'urgency', 'fear', 'false_authority', 'social_pressure', 'sensationalism', 'conspiracy_framing', or 'unverifiable_attribution'."
    )
    detected: bool = Field(
        ...,
        description="True if this psychological manipulation technique is present in the source text."
    )
    severity: int = Field(
        ...,
        ge=0,
        le=3,
        description="Severity level of the detected signal: 0 (none), 1 (mild), 2 (moderate), 3 (severe/aggressive)."
    )
    quote: str = Field(
        default="",
        description="A short phrase copied exactly from the text (max 12 words) that demonstrates this signal, empty if not detected."
    )
    explanation: str = Field(
        ...,
        description="A single sentence explaining why this manipulation signal was or was not detected."
    )


class ManipulationRequest(BaseModel):
    """
    Input request payload for manipulation intelligence analysis.
    """
    text: str = Field(
        ...,
        description="The original source text or article content to analyze for manipulation patterns (max 5000 characters)."
    )


class ManipulationResponse(BaseModel):
    """
    Output payload containing detected psychological manipulation signals and overall manipulation score.
    """
    signals: List[ManipulationSignal] = Field(
        default_factory=list,
        description="List of evaluated manipulation signals across all 7 categories."
    )
    manipulation_score: float = Field(
        ...,
        ge=0.0,
        le=100.0,
        description="Overall psychological manipulation rating from 0 (completely neutral/objective) to 100 (extreme manipulation)."
    )
    summary: str = Field(
        ...,
        description="One or two sentences summarizing the overall manipulation and emotional tone found in the text."
    )
    rule_based_flags: List[str] = Field(
        default_factory=list,
        description="List of deterministic linguistic flags triggered (e.g. ALL CAPS words, excessive exclamation marks, clickbait phrases)."
    )


# ==============================================================================
# Step 6: Explainable Trust Engine & One-Call Pipeline Schemas
# ==============================================================================

class ClaimVerdict(BaseModel):
    """
    Explainable verdict and calibrated score for an individual checkworthy claim.
    """
    claim_id: str = Field(
        ...,
        description="The unique identifier of the claim."
    )
    claim_text: str = Field(
        ...,
        description="The statement evaluated."
    )
    verdict: VerdictType = Field(
        ...,
        description="The investigative verdict: 'supported', 'contradicted', 'disputed', 'overstated', 'mixed', or 'unverified'."
    )
    claim_score: float = Field(
        ...,
        ge=0.0,
        le=100.0,
        description="Calibrated claim confidence score from 0 (firmly debunked) to 100 (fully verified)."
    )
    net_stance: float = Field(
        ...,
        ge=-1.0,
        le=1.0,
        description="Weighted net stance across independent non-neutral sources (-1.0 to +1.0)."
    )
    independent_sources_used: int = Field(
        ...,
        description="Number of de-duplicated, independent evidence source clusters used in this verdict."
    )
    reasons: List[str] = Field(
        default_factory=list,
        description="Plain-English explanation points detailing the rationale for the verdict."
    )
    not_checked: bool = Field(
        default=False,
        description="True if this checkworthy claim was not searched due to the per-run limit."
    )


class TrustReport(BaseModel):
    """
    Final explainable trust synthesis report, including Trust Score, recommendation, and breakdown.
    """
    trust_score: int = Field(
        ...,
        ge=0,
        le=100,
        description="Final composite trust score (0 to 100) combining evidence verification and manipulation penalty."
    )
    recommendation: RecommendationType = Field(
        ...,
        description="Actionable user guidance: 'Trust' (>=70), 'Verify' (40-69), or 'Avoid Sharing' (<40 or severe contradiction)."
    )
    evidence_score: float = Field(
        ...,
        ge=0.0,
        le=100.0,
        description="Mean evidence verification score across all checkworthy claims before manipulation penalty."
    )
    manipulation_penalty_pct: float = Field(
        ...,
        ge=0.0,
        le=40.0,
        description="Percentage reduction applied to the evidence score due to psychological manipulation signals (0% to 40%)."
    )
    claim_verdicts: List[ClaimVerdict] = Field(
        default_factory=list,
        description="Detailed verdict and score breakdown for each checkworthy claim."
    )
    explanation: List[str] = Field(
        default_factory=list,
        description="Plain-English summary bullet points explaining the findings without jargon."
    )


class InvestigateRequest(BaseModel):
    """
    Input request for the unified, end-to-end investigation pipeline.
    """
    text: str = Field(
        ...,
        description="Raw article text, headline, or claim statement to investigate (max 5000 characters)."
    )


class InvestigateResponse(BaseModel):
    """
    Full diagnostic investigation payload combining all analysis stages into a single response.
    """
    claims: List[Claim] = Field(
        default_factory=list,
        description="Extracted atomic claims and their classifications from Claim DNA."
    )
    evidence: List[ClaimEvidence] = Field(
        default_factory=list,
        description="Retrieved web evidence items and stance classifications from Evidence Intelligence."
    )
    sources: List[ClaimSources] = Field(
        default_factory=list,
        description="Source credibility ratings, domain diversity, and echo chamber analysis."
    )
    manipulation: ManipulationResponse = Field(
        ...,
        description="Psychological manipulation tactics, quotes, and manipulation score."
    )
    trust: TrustReport = Field(
        ...,
        description="Explainable Trust Engine synthesis including Trust Score, recommendation, and verdicts."
    )


# ==============================================================================
# Step 8: URL Input Extraction Schemas
# ==============================================================================

class UrlExtractRequest(BaseModel):
    """
    Input request payload for extracting article content from a web URL.
    """
    url: str = Field(
        ...,
        description="The web URL of the article or page to fetch and analyze."
    )


class UrlExtractResponse(BaseModel):
    """
    Output payload containing extracted article text, metadata, and domain credibility.
    """
    url: str = Field(
        ...,
        description="The original input URL submitted for extraction."
    )
    final_url: str = Field(
        ...,
        description="The final destination URL after resolving all HTTP redirects."
    )
    domain: str = Field(
        ...,
        description="The canonical domain name extracted from the final destination URL."
    )
    title: str = Field(
        ...,
        description="The extracted webpage or article headline/title."
    )
    text: str = Field(
        ...,
        description="The clean extracted article body text (up to 5000 characters)."
    )
    truncated: bool = Field(
        default=False,
        description="True if the extracted text exceeded 5000 characters and was trimmed at a sentence boundary."
    )
    published_date: Optional[str] = Field(
        default=None,
        description="The publication date of the article if detected."
    )
    source_type: SourceType = Field(
        ...,
        description="The institutional classification of the source domain."
    )
    credibility_score: float = Field(
        ...,
        ge=0.0,
        le=1.0,
        description="The domain credibility score between 0.0 and 1.0."
    )
    credibility_reason: str = Field(
        ...,
        description="Explanation for why this credibility score was assigned to the domain."
    )


# ==============================================================================
# Step 9: Image Input Analysis Schemas
# ==============================================================================

class ImageMetadata(BaseModel):
    """
    Sanitized image file and EXIF metadata (GPS coordinates strictly omitted).
    """
    camera_make: Optional[str] = Field(
        default=None,
        description="Camera or device manufacturer (e.g. 'Apple', 'Canon')."
    )
    camera_model: Optional[str] = Field(
        default=None,
        description="Camera or device model name/number."
    )
    software: Optional[str] = Field(
        default=None,
        description="Software or firmware used to create or edit the image."
    )
    date_taken: Optional[str] = Field(
        default=None,
        description="Original capture date/time if recorded in EXIF."
    )
    gps_present: bool = Field(
        default=False,
        description="True if GPS location tags exist in EXIF (coordinates are never returned)."
    )
    width: int = Field(
        ...,
        description="Image width in pixels."
    )
    height: int = Field(
        ...,
        description="Image height in pixels."
    )
    format: str = Field(
        ...,
        description="Image format detected from file bytes (e.g. 'JPEG', 'PNG', 'WEBP')."
    )


# Supported image forensics verdicts
ImageForensicsVerdict = Literal[
    "no_strong_anomaly",
    "localized_anomaly_detected",
    "inconclusive_format",
]


class ImageForensics(BaseModel):
    """
    Error Level Analysis (ELA) compression artifact forensics for detecting localized image edits.
    """
    mean_error_level: float = Field(
        ...,
        description="Average pixel intensity difference (0-255) from the ELA pass."
    )
    hotspot_percentage: float = Field(
        ...,
        description="Percentage (0-100) of image blocks with abnormally high compression error relative to the rest of the image."
    )
    verdict: Literal["no_strong_anomaly", "localized_anomaly_detected", "inconclusive_format"] = Field(
        ...,
        description="Forensic assessment verdict based on localized compression anomalies."
    )
    ela_preview_data_uri: str = Field(
        ...,
        description="Base64 PNG data URI of the amplified error map for direct frontend rendering."
    )
    explanation: str = Field(
        ...,
        description="Plain-English explanation referencing the hotspot_percentage number."
    )
    limitation_note: str = Field(
        ...,
        description="Fixed honest caveat explaining ELA is a heuristic that flags regions for human review, is most reliable on JPEGs, and does not itself prove manipulation."
    )


class ImageAnalyzeResponse(BaseModel):
    """
    Output payload containing OCR text, short description, metadata, and plain-language flags.
    """
    extracted_text: str = Field(
        ...,
        description="All readable text extracted verbatim from the image."
    )
    has_text: bool = Field(
        ...,
        description="True if readable text was discovered in the image."
    )
    image_description: str = Field(
        ...,
        description="One short, neutral sentence describing the visible content of the image."
    )
    metadata: ImageMetadata = Field(
        ...,
        description="Technical and EXIF metadata (camera make, model, software, dimensions, date, GPS presence)."
    )
    forensics: ImageForensics = Field(
        ...,
        description="Error Level Analysis compression artifact forensics for detecting localized image editing."
    )
    flags: List[str] = Field(
        default_factory=list,
        description="Plain-language forensic and context observations."
    )


# ==============================================================================
# Step X: Claim Mutation & Manipulation Schemas
# ==============================================================================

# Supported mutation flag categories
MutationFlagType = Literal[
    "negation_changed",
    "certainty_increased",
    "certainty_decreased",
    "new_entity_introduced",
    "quantifier_changed",
    "attribution_dropped",
]

# Supported mutation verdicts
MutationVerdictType = Literal[
    "no_mutation",
    "minor_drift",
    "significant_mutation",
    "unsupported_escalation",
]


class MutationFlag(BaseModel):
    """
    Represents a specific linguistic mutation or distortion flag detected between claim versions.
    """
    type: MutationFlagType = Field(
        ...,
        description="The category of linguistic mutation or rhetorical shift detected."
    )
    detected: bool = Field(
        ...,
        description="Whether this specific mutation pattern was detected between the two versions."
    )
    detail: str = Field(
        ...,
        description="One plain-English sentence explaining what changed."
    )
    evidence_snippet: str = Field(
        default="",
        description="Exact substring copied from mutated_text proving the change; empty if not detected."
    )


class MutationRequest(BaseModel):
    """
    Input request payload for comparing an original claim against a mutated version.
    """
    original_text: str = Field(
        ...,
        max_length=1000,
        description="The earlier/baseline version of the claim (max 1000 characters)."
    )
    mutated_text: str = Field(
        ...,
        max_length=1000,
        description="The later/circulating version being checked (max 1000 characters)."
    )


class MutationResponse(BaseModel):
    """
    Output analysis payload detailing linguistic shifts, mutations, and evidence support between claim versions.
    """
    same_underlying_claim: bool = Field(
        ...,
        description="Whether both texts are about the same claim."
    )
    similarity_note: str = Field(
        ...,
        description="One sentence explaining the relationship between the two versions."
    )
    flags: List[MutationFlag] = Field(
        default_factory=list,
        description="List of detected mutation and manipulation flags."
    )
    evidence_checked: bool = Field(
        ...,
        description="Whether the evidence engine was run on the mutated claim."
    )
    evidence_supports_mutation: Optional[bool] = Field(
        default=None,
        description="Whether external evidence supports the mutated claim (None if not checked)."
    )
    verdict_label: Literal[
        "no_mutation",
        "minor_drift",
        "significant_mutation",
        "unsupported_escalation",
    ] = Field(
        ...,
        description="Overall verdict on the nature of the claim mutation: 'no_mutation', 'minor_drift', 'significant_mutation', or 'unsupported_escalation'."
    )
    explanation: List[str] = Field(
        default_factory=list,
        description="Plain-English summary bullet points explaining the findings."
    )


# ==============================================================================
# Step XI: AI-Generated Text Stylometric Heuristics Schemas
# ==============================================================================

# Supported AI text stylometric signal types
AITextSignalType = Literal[
    "uniform_sentence_length",
    "low_contraction_usage",
    "formulaic_transition_density",
    "repetitive_sentence_openers",
]

# Supported AI likelihood indicator levels
AILikelihoodLabel = Literal[
    "low_indicators",
    "some_indicators",
    "several_indicators",
]


class AITextSignal(BaseModel):
    """
    A lightweight stylometric heuristic indicator associated with AI-generated text patterns.
    """
    type: AITextSignalType = Field(
        ...,
        description="The category of stylometric signal measured."
    )
    detected: bool = Field(
        ...,
        description="Whether this stylometric heuristic indicator met the threshold."
    )
    metric_value: float = Field(
        ...,
        description="The raw measured number behind this signal, e.g. stddev of sentence length, or density percentage."
    )
    detail: str = Field(
        ...,
        description="One plain-English sentence explaining the measurement."
    )


class AITextRequest(BaseModel):
    """
    Input request payload for analyzing text with stylometric AI indicators.
    """
    text: str = Field(
        ...,
        max_length=5000,
        description="Input text to evaluate for stylometric AI markers (max 5000 characters)."
    )


class AITextResponse(BaseModel):
    """
    Output payload containing stylometric measurements, indicator signals, and an honest disclaimer.
    """
    signals: List[AITextSignal] = Field(
        default_factory=list,
        description="List of measured stylometric signals."
    )
    ai_likelihood_label: Literal[
        "low_indicators",
        "some_indicators",
        "several_indicators",
    ] = Field(
        ...,
        description="Categorical heuristic indicator level: 'low_indicators', 'some_indicators', or 'several_indicators'."
    )
    disclaimer: str = Field(
        ...,
        description="Mandatory disclaimer stating that stylometric heuristics are indicators for human review, not an AI classifier."
    )
    explanation: List[str] = Field(
        default_factory=list,
        description="Plain-English explanation bullet points detailing the stylometric observations."
    )


