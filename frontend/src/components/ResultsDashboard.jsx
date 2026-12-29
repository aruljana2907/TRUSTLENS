import React from 'react';
import { ArrowLeft, RotateCcw, ShieldCheck, Download, Share2, Globe, ExternalLink, Image as ImageIcon } from 'lucide-react';
import TopBanner from './TopBanner';
import WhyPanel from './WhyPanel';
import ClaimsBreakdown from './ClaimsBreakdown';
import EvidenceGraph from './EvidenceGraph';
import ManipulationPanel from './ManipulationPanel';
import MutationPanel from './MutationPanel';
import AITextPanel from './AITextPanel';

export default function ResultsDashboard({
  investigationData,
  originalText,
  sourceUrlData,
  sourceImageData,
  onReset,
}) {
  if (!investigationData) {
    return null;
  }

  const {
    claims = [],
    evidence = [],
    sources = [],
    manipulation = {},
    trust = {},
  } = investigationData;

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-8 animate-in fade-in duration-300">
      {/* Top action / navigation bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onReset}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-navy-950/80 hover:bg-navy-800 text-slate-300 hover:text-white border border-white/10 text-xs font-semibold font-mono uppercase tracking-wider transition-colors shadow-sm cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Check another statement</span>
          </button>
          <span className="text-xs text-slate-500 hidden md:inline">|</span>
          <span className="text-xs text-slate-400 font-mono hidden md:inline">
            Audit ID: TL-{Math.abs(hashString(originalText || 'TL')).toString(16).slice(0, 8).toUpperCase()}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs px-2.5 py-1 rounded-md bg-navy-950 text-slate-400 border border-white/10 font-mono">
            Explainable Trust Engine v1.0
          </span>
        </div>
      </div>

      {/* Source page context chip (when investigation originated from a web link) */}
      {sourceUrlData && (
        <div className="bg-navy-900/90 border border-white/10 rounded-xl p-4 sm:p-5 shadow-xl backdrop-blur-sm space-y-2 hud-card">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-950/80 border border-white/10 text-xs text-slate-200">
                <Globe className="w-3.5 h-3.5 text-slate-400" />
                <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px] font-mono">Source page:</span>
                <span className="font-bold text-white font-mono">{sourceUrlData.domain}</span>
              </div>

              {/* Credibility badge */}
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-navy-950/80 border border-white/10 text-slate-200 font-mono">
                <span
                  className={`w-2 h-2 rounded-full ${
                    sourceUrlData.credibility_score >= 0.7
                      ? 'bg-emerald-400'
                      : sourceUrlData.credibility_score >= 0.4
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                  }`}
                />
                <span className="capitalize">{sourceUrlData.source_type?.replace(/_/g, ' ')}</span>
                <span className="text-slate-500">·</span>
                <span className="font-mono text-slate-100">
                  {Math.round((sourceUrlData.credibility_score || 0) * 100)}% Credibility
                </span>
              </span>

              {/* Link that opens the original page in a new tab */}
              <a
                href={sourceUrlData.final_url || sourceUrlData.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 transition-colors font-medium hover:underline ml-1"
              >
                <span>Open original page</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>

          {/* Context note */}
          <p className="text-xs text-slate-400 leading-relaxed font-sans">
            Publisher credibility is shown for context and is not part of the score.
          </p>
        </div>
      )}

      {/* Image source context chip (when investigation originated from an image upload) */}
      {sourceImageData && (
        <div className="bg-navy-900/90 border border-white/10 rounded-xl p-4 sm:p-5 shadow-xl backdrop-blur-sm space-y-3 hud-card">
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
            {sourceImageData.thumbnail && (
              <img
                src={sourceImageData.thumbnail}
                alt="Source preview"
                className="w-16 h-16 sm:w-20 sm:h-20 object-contain rounded-lg border border-white/10 bg-navy-950 shadow-md flex-shrink-0"
              />
            )}
            <div className="space-y-1.5 flex-1">
              <div className="flex items-center gap-2.5 flex-wrap">
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-950/80 border border-white/10 text-xs text-slate-200">
                  <ImageIcon className="w-3.5 h-3.5 text-rose-400" />
                  <span className="text-slate-400 font-semibold uppercase tracking-wider text-[10px] font-mono">
                    Image source
                  </span>
                </div>
                {sourceImageData.description && (
                  <span className="text-xs text-slate-300 font-medium">
                    {sourceImageData.description}
                  </span>
                )}
              </div>

              {/* Flags found */}
              {sourceImageData.flags && sourceImageData.flags.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  {sourceImageData.flags.map((flag, idx) => (
                    <span
                      key={idx}
                      className="text-[11px] font-mono px-2 py-0.5 rounded-md bg-navy-950 text-amber-300 border border-amber-500/30"
                    >
                      {flag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Context note */}
          <p className="text-xs text-slate-400 leading-relaxed border-t border-white/10 pt-2.5 font-sans">
            Image checks are for context only and are not part of the score.
          </p>
        </div>
      )}

      {/* 1. Top Banner: Trust score gauge, recommendation badge, evidence vs penalty */}
      <TopBanner trustReport={trust} />

      {/* 2. Plain-English "Why" explanations list */}
      <WhyPanel
        explanations={trust.explanation}
        manipulationScore={manipulation?.manipulation_score ?? 0}
      />

      {/* 3. Atomic Claims Breakdown & Expandable Sources */}
      <ClaimsBreakdown
        claims={claims}
        claimVerdicts={trust.claim_verdicts || []}
        evidenceList={evidence}
        sourcesList={sources}
      />

      {/* 4. Interactive Claim-Source Evidence Graph */}
      <EvidenceGraph
        claims={claims}
        evidence={evidence}
        sources={sources}
        trust={trust}
      />

      {/* 5. Manipulation Intelligence & Quote Highlighter */}
      <ManipulationPanel
        manipulationData={manipulation}
        originalText={originalText}
      />

      {/* 6. Claim Mutation & Linguistic Distortion Detector */}
      <MutationPanel />

      {/* 7. AI Text Stylometric Heuristics */}
      <AITextPanel />

      {/* Bottom return to input button */}
      <div className="pt-6 pb-12 text-center border-t border-white/10">
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-2.5 px-6 py-3 rounded-lg bg-navy-950/80 hover:bg-navy-800 text-slate-200 hover:text-white border border-white/10 text-xs font-semibold font-mono uppercase tracking-wider transition-all hover:border-white/20 shadow-lg cursor-pointer"
        >
          <RotateCcw className="w-4 h-4 text-rose-400" />
          <span>Investigate Another Claim</span>
        </button>
      </div>
    </div>
  );
}

// Utility function to generate a stable pseudo-random audit ID from input text
function hashString(str) {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}
