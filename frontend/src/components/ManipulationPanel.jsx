import React, { useMemo } from 'react';
import { AlertOctagon, Flame, ShieldAlert, Sparkles, AlertTriangle } from 'lucide-react';

export default function ManipulationPanel({ manipulationData, originalText = '' }) {
  const {
    manipulation_score = 0,
    summary = 'No manipulation signals detected.',
    signals = [],
    rule_based_flags = [],
  } = manipulationData || {};

  const detectedSignals = useMemo(() => {
    return signals.filter((s) => s.detected);
  }, [signals]);

  // Compute text segments with highlighted quotes from detected signals
  const { segments: highlightedSegments, matchCount } = useMemo(() => {
    if (!originalText || detectedSignals.length === 0) {
      return { segments: [{ text: originalText, isHighlighted: false }], matchCount: 0 };
    }

    // Collect all quote matches with start and end indices
    const matches = [];
    const textLower = originalText.toLowerCase();

    detectedSignals.forEach((sig) => {
      if (!sig.quote || !sig.quote.trim()) return;
      let cleanQuote = sig.quote.trim();
      // Strip outer enclosing quotes if present
      if (
        (cleanQuote.startsWith('"') && cleanQuote.endsWith('"')) ||
        (cleanQuote.startsWith("'") && cleanQuote.endsWith("'"))
      ) {
        cleanQuote = cleanQuote.slice(1, -1).trim();
      }
      if (!cleanQuote) return;

      const quoteLower = cleanQuote.toLowerCase();
      let startIndex = 0;
      while ((startIndex = textLower.indexOf(quoteLower, startIndex)) !== -1) {
        matches.push({
          start: startIndex,
          end: startIndex + quoteLower.length,
          signalType: sig.type,
          severity: sig.severity,
          quote: cleanQuote,
          explanation: sig.explanation,
        });
        startIndex += quoteLower.length;
      }
    });

    if (matches.length === 0) {
      return { segments: [{ text: originalText, isHighlighted: false }], matchCount: 0 };
    }

    // Sort matches by start index
    matches.sort((a, b) => a.start - b.start);

    // Merge overlapping or adjacent matches
    const merged = [];
    matches.forEach((curr) => {
      if (merged.length === 0) {
        merged.push(curr);
      } else {
        const prev = merged[merged.length - 1];
        if (curr.start < prev.end) {
          // Overlapping: extend end if necessary
          if (curr.end > prev.end) {
            prev.end = curr.end;
            prev.signalType += ` / ${curr.signalType}`;
          }
        } else {
          merged.push(curr);
        }
      }
    });

    // Build segments
    const segments = [];
    let lastIdx = 0;

    merged.forEach((m) => {
      if (m.start > lastIdx) {
        segments.push({
          text: originalText.substring(lastIdx, m.start),
          isHighlighted: false,
        });
      }
      segments.push({
        text: originalText.substring(m.start, m.end),
        isHighlighted: true,
        signalType: m.signalType,
        severity: m.severity,
        explanation: m.explanation,
      });
      lastIdx = m.end;
    });

    if (lastIdx < originalText.length) {
      segments.push({
        text: originalText.substring(lastIdx),
        isHighlighted: false,
      });
    }

    return { segments, matchCount: merged.length };
  }, [originalText, detectedSignals]);

  // Manipulation gauge styling
  const getScoreColor = (score) => {
    if (score >= 60) return { text: 'text-rose-400', bar: 'bg-rose-500', label: 'High Manipulation' };
    if (score >= 30) return { text: 'text-amber-400', bar: 'bg-amber-500', label: 'Moderate Manipulation' };
    return { text: 'text-emerald-400', bar: 'bg-emerald-500', label: 'Clean / Informational' };
  };

  const scoreTheme = getScoreColor(manipulation_score);

  const manipulationGlow =
    manipulation_score >= 60
      ? 'hud-glow-rose'
      : manipulation_score >= 30
      ? 'hud-glow-amber'
      : '';

  return (
    <div className={`bg-navy-900/95 rounded-xl border border-white/10 p-6 md:p-8 shadow-2xl backdrop-blur-sm space-y-6 hud-card ${manipulationGlow}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-center gap-2.5">
          <AlertOctagon className="w-5 h-5 text-rose-500" />
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight">
              Manipulation & Persuasion Intelligence
            </h2>
            <p className="text-xs text-slate-400">
              Scans psychological framing, manufactured urgency, fear appeal, and deceptive attribution.
            </p>
          </div>
        </div>

        {/* Manipulation score indicator */}
        <div className="flex items-center gap-3 bg-navy-950/90 px-4 py-2 rounded-lg border border-white/10 self-start sm:self-auto hud-card">
          <Flame className={`w-5 h-5 ${scoreTheme.text}`} />
          <div>
            <div className="text-[10px] uppercase font-mono font-bold tracking-wider text-slate-400">
              Manipulation Index
            </div>
            <div className="flex items-baseline gap-1">
              <span className={`text-2xl font-extrabold font-mono ${scoreTheme.text}`}>
                {manipulation_score}
              </span>
              <span className="text-xs text-slate-500 font-mono">/ 100</span>
              <span className="text-xs font-mono font-semibold ml-2 text-slate-300">
                ({scoreTheme.label})
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Summary sentence */}
      <div className="p-4 rounded-lg bg-navy-950/80 border border-white/10 text-sm leading-relaxed text-slate-200">
        <span className="font-mono text-xs uppercase tracking-wider font-semibold text-rose-400 mr-2">Analysis Summary:</span>
        {summary}
      </div>

      {/* Rule-based triggers if present */}
      {rule_based_flags && rule_based_flags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-slate-400 font-medium mr-1 uppercase tracking-wider">Syntactic Flags:</span>
          {rule_based_flags.map((flag, idx) => (
            <span
              key={idx}
              className="text-xs px-2.5 py-1 rounded-md bg-navy-950/80 border border-white/10 text-slate-300 font-mono"
            >
              {flag}
            </span>
          ))}
        </div>
      )}

      {/* Highlighted Original Text Box */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-wider font-mono">
          <span>Source Text (Persuasion Highlights)</span>
          {matchCount > 0 ? (
            <span className="text-rose-400 font-normal normal-case flex items-center gap-1 font-sans">
              <span className="w-2 h-2 rounded-full bg-rose-500 inline-block" />
              {matchCount} manipulative {matchCount === 1 ? 'phrase' : 'phrases'} highlighted in red
            </span>
          ) : (
            <span className="text-slate-500 font-normal normal-case font-sans">
              Exact text from input (no matching manipulation quotes)
            </span>
          )}
        </div>

        <div className="p-4 rounded-lg bg-navy-950/90 border border-white/10 font-normal text-sm leading-relaxed text-slate-200 selection:bg-rose-500/30 whitespace-pre-wrap">
          {highlightedSegments.map((seg, idx) => {
            if (!seg.isHighlighted) {
              return <span key={idx}>{seg.text}</span>;
            }

            return (
              <mark
                key={idx}
                title={`${seg.signalType?.toUpperCase()} (Severity ${seg.severity}/3): ${seg.explanation || ''}`}
                className="bg-rose-500/25 text-rose-100 border-b-2 border-rose-500 px-1 py-0.5 rounded font-medium cursor-help transition-colors hover:bg-rose-500/40"
              >
                {seg.text}
              </mark>
            );
          })}
        </div>
      </div>

      {/* Detected Signals Cards */}
      <div className="space-y-3">
        <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-400 block">
          Detected Psychological Signals ({detectedSignals.length})
        </span>

        {detectedSignals.length === 0 ? (
          <div className="p-4 rounded-lg bg-emerald-950/20 border border-emerald-900/40 text-emerald-300 text-xs font-mono flex items-center gap-2">
            <span>No deceptive framing or high-severity psychological manipulation cues were detected.</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {detectedSignals.map((sig, idx) => {
              const severityColor =
                sig.severity >= 3
                  ? 'bg-rose-500 text-white'
                  : sig.severity === 2
                  ? 'bg-rose-600/80 text-white'
                  : 'bg-amber-600/80 text-white';

              return (
                <div
                  key={idx}
                  className="p-3.5 rounded-lg bg-navy-950/90 border border-white/10 space-y-2 hover:border-white/20 transition-colors hud-card"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-300 bg-rose-950/60 px-2 py-0.5 rounded border border-rose-900/50">
                      {sig.type.replace(/_/g, ' ')}
                    </span>
                    <span
                      className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full ${severityColor}`}
                    >
                      Severity {sig.severity}/3
                    </span>
                  </div>

                  {sig.quote && (
                    <div className="text-xs text-rose-200/90 font-mono bg-navy-900/90 p-2 rounded border border-white/10">
                      "{sig.quote}"
                    </div>
                  )}

                  <p className="text-xs text-slate-400 leading-normal font-sans">
                    {sig.explanation}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
