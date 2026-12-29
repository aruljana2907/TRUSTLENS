import React, { useState } from 'react';
import {
  FileText,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ShieldAlert,
  ShieldCheck,
  AlertTriangle,
  HelpCircle,
  Layers,
  Network,
} from 'lucide-react';

export default function ClaimsBreakdown({
  claims = [],
  claimVerdicts = [],
  evidenceList = [],
  sourcesList = [],
}) {
  // Track open/collapsed state of each claim card
  const [expandedClaims, setExpandedClaims] = useState({});

  const toggleClaim = (claimId) => {
    setExpandedClaims((prev) => ({
      ...prev,
      [claimId]: !prev[claimId],
    }));
  };

  // Helper for verdict styling
  const getVerdictBadge = (verdict) => {
    switch (verdict) {
      case 'supported':
        return {
          label: 'Supported',
          color: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-mono uppercase tracking-wider',
          glow: 'hud-glow-emerald',
        };
      case 'contradicted':
        return {
          label: 'Contradicted',
          color: 'bg-rose-500/15 border-rose-500/40 text-rose-300 font-mono uppercase tracking-wider',
          glow: 'hud-glow-rose',
        };
      case 'disputed':
        return {
          label: 'Disputed',
          color: 'bg-amber-500/15 border-amber-500/40 text-amber-300 font-mono uppercase tracking-wider',
          glow: 'hud-glow-amber',
        };
      case 'overstated':
        return {
          label: 'Overstated',
          color: 'bg-orange-500/15 border-orange-500/40 text-orange-300 font-mono uppercase tracking-wider',
          glow: 'hud-glow-amber',
        };
      case 'mixed':
        return {
          label: 'Mixed Evidence',
          color: 'bg-indigo-500/15 border-indigo-500/40 text-indigo-300 font-mono uppercase tracking-wider',
          glow: '',
        };
      case 'unverified':
      default:
        return {
          label: 'Unverified',
          color: 'bg-slate-700/40 border-slate-600/50 text-slate-300 font-mono uppercase tracking-wider',
          glow: '',
        };
    }
  };

  // Helper for stance chip styling
  const getStanceChip = (stance) => {
    switch (stance) {
      case 'supports':
        return {
          label: 'Supports',
          color: 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 font-mono uppercase tracking-wider',
        };
      case 'contradicts':
        return {
          label: 'Contradicts',
          color: 'bg-rose-950/60 border-rose-500/40 text-rose-300 font-mono uppercase tracking-wider',
        };
      case 'partially_supports':
        return {
          label: 'Partial Support',
          color: 'bg-blue-950/60 border-blue-500/40 text-blue-300 font-mono uppercase tracking-wider',
        };
      case 'neutral':
      default:
        return {
          label: 'Neutral / Context',
          color: 'bg-slate-800/60 border-slate-700/50 text-slate-400 font-mono uppercase tracking-wider',
        };
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <FileText className="w-5 h-5 text-rose-500" />
          <h2 className="text-xl font-bold text-white tracking-tight">
            Claim-by-Claim Evidential Breakdown
          </h2>
        </div>
        <span className="text-xs text-slate-400 font-mono">
          {claims.length} {claims.length === 1 ? 'Atomic Claim' : 'Atomic Claims'} Extracted
        </span>
      </div>

      <div className="space-y-3.5">
        {claims.map((claim) => {
          const verdictInfo = claimVerdicts.find((v) => v.claim_id === claim.id);
          const evidenceEntry = evidenceList.find((e) => e.claim_id === claim.id);
          const sourcesEntry = sourcesList.find((s) => s.claim_id === claim.id);

          const verdict = verdictInfo ? verdictInfo.verdict : 'unverified';
          const claimScore = verdictInfo ? Math.round(verdictInfo.claim_score) : 30;
          const badge = getVerdictBadge(verdict);
          const isExpanded = expandedClaims[claim.id] ?? false;
          const isCheckworthy = Boolean(claim.checkworthy) && claim.checkworthy !== 'false';
          const isNotChecked = Boolean(verdictInfo?.not_checked);

          const evidenceItems = evidenceEntry ? evidenceEntry.items || [] : [];
          const echoWarnings = sourcesEntry ? sourcesEntry.echo_warnings || [] : [];
          const sourceCredMap = new Map();
          if (sourcesEntry && sourcesEntry.sources) {
            sourcesEntry.sources.forEach((s) => sourceCredMap.set(s.domain, s));
          }

          return (
            <div
              key={claim.id}
              className={`bg-navy-900/95 rounded-lg border border-white/10 overflow-hidden shadow-lg transition-all backdrop-blur-sm hud-card ${badge.glow || ''}`}
            >
              {/* Header / Summary Row */}
              <div
                onClick={() => toggleClaim(claim.id)}
                className="p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cursor-pointer hover:bg-navy-850/60 transition-colors"
              >
                <div className="flex-1 space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-300 bg-navy-950 px-2 py-0.5 rounded border border-white/10">
                      {claim.id.toUpperCase()}
                    </span>
                    {isCheckworthy ? (
                      isNotChecked ? (
                        <span className="px-2.5 py-0.5 rounded text-xs font-mono font-semibold border bg-slate-800/60 border-slate-700/50 text-slate-400">
                          Not checked (per-run limit)
                        </span>
                      ) : (
                        <span className={`px-2.5 py-0.5 rounded text-xs font-semibold border ${badge.color}`}>
                          {badge.label}
                        </span>
                      )
                    ) : null}
                    <span className="text-[11px] text-slate-400 uppercase tracking-wider font-mono">
                      Type: {claim.type}
                    </span>
                  </div>

                  <p className="text-sm font-medium text-slate-100 leading-snug">
                    "{claim.text}"
                  </p>

                  {/* Short rationale snippet */}
                  {isNotChecked ? (
                    <p className="text-xs text-slate-400 italic font-mono">
                      Not checked (per-run limit)
                    </p>
                  ) : verdictInfo && verdictInfo.reasons && verdictInfo.reasons.length > 0 ? (
                    <p className="text-xs text-slate-400 italic">
                      {verdictInfo.reasons[0]}
                    </p>
                  ) : claim.reason ? (
                    <p className="text-xs text-slate-400 italic">
                      {claim.reason}
                    </p>
                  ) : null}
                </div>

                {/* Score & Toggle */}
                <div className="flex items-center gap-4 self-end sm:self-center flex-shrink-0">
                  {isCheckworthy ? (
                    isNotChecked ? (
                      <div className="text-right">
                        <span className="inline-block text-xs font-mono font-medium text-slate-400 bg-navy-950/90 px-3 py-1.5 rounded-lg border border-white/10 text-right leading-snug">
                          Not checked (per-run limit)
                        </span>
                      </div>
                    ) : (
                      <div className="text-right">
                        <div className="text-[10px] uppercase font-mono tracking-wider text-slate-400 font-semibold">
                          Claim Score
                        </div>
                        <div className="text-xl font-bold font-mono text-slate-100">
                          {claimScore}
                          <span className="text-xs text-slate-500 font-normal"> / 100</span>
                        </div>
                      </div>
                    )
                  ) : (
                    <div className="text-right">
                      <span className="inline-block text-xs font-mono font-medium text-slate-400 bg-navy-950/90 px-3 py-1.5 rounded-lg border border-white/10 text-right leading-snug">
                        Not fact-checkable (opinion or call to action)
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    className="p-1.5 rounded-lg bg-navy-800 text-slate-400 hover:text-white border border-white/10"
                  >
                    {isExpanded ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </button>
                </div>
              </div>

              {/* Expandable Details Body */}
              {isExpanded && (
                <div className="px-4 pb-5 pt-1 border-t border-navy-800/80 bg-navy-950/50 space-y-4">
                  {/* Ambiguous Person or Special Rationale Banner */}
                  {verdictInfo && verdictInfo.reasons && verdictInfo.reasons.length > 1 && (
                    <div className="p-3 rounded-lg bg-navy-900 border border-navy-800 text-xs text-slate-300 space-y-1">
                      <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                        <HelpCircle className="w-3.5 h-3.5 text-amber-400" />
                        Verification Details:
                      </div>
                      <ul className="list-disc list-inside space-y-0.5 text-slate-400">
                        {verdictInfo.reasons.slice(1).map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Echo Warnings if present */}
                  {echoWarnings.length > 0 && (
                    <div className="p-3 rounded-lg bg-rose-950/30 border border-rose-800/40 text-xs text-rose-300 space-y-1">
                      <div className="font-semibold text-rose-200 flex items-center gap-1.5">
                        <Network className="w-3.5 h-3.5 text-rose-400" />
                        Syndication Echo Detected:
                      </div>
                      <ul className="list-disc list-inside space-y-0.5 text-rose-200/90">
                        {echoWarnings.map((w, i) => (
                          <li key={i}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Evidence List */}
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                        <Layers className="w-3.5 h-3.5 text-slate-500" />
                        Retrieved Evidence ({evidenceItems.length})
                      </span>
                      {verdictInfo && (
                        <span className="text-[11px] font-mono text-slate-400">
                          {verdictInfo.independent_sources_used} independent clusters used for verdict
                        </span>
                      )}
                    </div>

                    {evidenceItems.length === 0 ? (
                      <p className="text-xs text-slate-500 italic py-2 font-mono">
                        {isNotChecked
                          ? 'Not checked (per-run limit).'
                          : 'No external evidence retrieved for this statement.'}
                      </p>
                    ) : (
                      <div className="space-y-2.5">
                        {evidenceItems.map((item) => {
                          const stanceChip = getStanceChip(item.stance);
                          const credInfo = sourceCredMap.get(item.domain);
                          const credScore = credInfo ? Math.round(credInfo.credibility_score * 100) : 50;
                          const sourceType = credInfo ? credInfo.source_type : 'web';
                          const isClustered = credInfo && credInfo.cluster_id && !credInfo.is_cluster_origin;

                          return (
                            <div
                              key={item.id}
                              className="p-3.5 rounded-lg bg-navy-950/80 border border-white/10 space-y-2 hover:border-slate-500 transition-colors hud-card"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <a
                                    href={item.url}
                                    target="_blank"
                                    rel="noreferrer noopener"
                                    className="text-xs font-mono font-semibold text-slate-200 hover:text-rose-400 transition-colors flex items-center gap-1 group"
                                  >
                                    <span>{item.domain}</span>
                                    <ExternalLink className="w-3 h-3 text-slate-500 group-hover:text-rose-400" />
                                  </a>

                                  <span className="text-[10px] px-2 py-0.5 rounded bg-navy-900 text-slate-300 border border-white/10 font-mono uppercase tracking-wider">
                                    {sourceType}
                                  </span>

                                  {isClustered && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-rose-950/60 border border-rose-800/40 text-rose-300 font-mono font-medium uppercase tracking-wider">
                                      Echo (Clustered)
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-3">
                                  {/* Credibility score bar */}
                                  <div className="flex items-center gap-1.5 text-[11px] text-slate-400 font-mono">
                                    <span className="uppercase text-[10px] tracking-wider text-slate-500">Cred:</span>
                                    <div className="w-14 h-1.5 bg-navy-900 rounded-full overflow-hidden border border-white/5">
                                      <div
                                        className={`h-full rounded-full ${
                                          credScore >= 75
                                            ? 'bg-emerald-500'
                                            : credScore >= 50
                                            ? 'bg-amber-500'
                                            : 'bg-rose-500'
                                        }`}
                                        style={{ width: `${credScore}%` }}
                                      />
                                    </div>
                                    <span className="font-mono text-[10px] font-bold text-slate-200">
                                      {credScore}%
                                    </span>
                                  </div>

                                  {/* Stance chip */}
                                  <span
                                    className={`text-[10px] px-2.5 py-0.5 rounded border font-semibold ${stanceChip.color}`}
                                  >
                                    {stanceChip.label}
                                  </span>
                                </div>
                              </div>

                              {/* Title & Snippet */}
                              <div className="text-xs text-slate-300">
                                <span className="font-medium text-slate-200 block mb-0.5">
                                  {item.title}
                                </span>
                                <p className="text-slate-400 line-clamp-2 text-[11px] leading-relaxed">
                                  {item.snippet}
                                </p>
                              </div>

                              {/* Stance Reason */}
                              {item.stance_reason && (
                                <div className="text-[11px] text-slate-300 bg-navy-900/90 px-2.5 py-1.5 rounded border border-white/10 font-mono">
                                  <span className="text-slate-400 uppercase text-[10px] tracking-wider font-semibold">Stance rationale:</span>{' '}
                                  <span className="font-sans text-slate-300">{item.stance_reason}</span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
