import React, { useState } from 'react';
import {
  GitCompare,
  ArrowRight,
  AlertCircle,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Flame,
  FileText,
  RotateCcw,
} from 'lucide-react';
import { analyzeMutation } from '../api';

export default function MutationPanel() {
  const [originalText, setOriginalText] = useState('');
  const [mutatedText, setMutatedText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [mutationResult, setMutationResult] = useState(null);

  const handleCompare = async () => {
    const orig = originalText.trim();
    const mut = mutatedText.trim();

    if (!orig || !mut) {
      setErrorMessage('Both the original claim and circulating version are required for comparison.');
      return;
    }

    if (orig.length > 1000 || mut.length > 1000) {
      setErrorMessage('Each text input must not exceed 1,000 characters.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setMutationResult(null);

    try {
      const data = await analyzeMutation(orig, mut);
      setMutationResult(data);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to analyze claim mutation.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setOriginalText('');
    setMutatedText('');
    setMutationResult(null);
    setErrorMessage(null);
  };

  // Verdict badge styling mapping
  const getVerdictConfig = (label) => {
    switch (label) {
      case 'unsupported_escalation':
        return {
          title: 'Unsupported Escalation',
          badgeClass: 'bg-rose-500/20 border-rose-500/50 text-rose-300 hud-glow-rose',
          glowClass: 'hud-glow-rose',
          icon: Flame,
          description: 'The claim escalated in certainty or claims without evidence backing.',
        };
      case 'significant_mutation':
        return {
          title: 'Significant Mutation',
          badgeClass: 'bg-orange-500/20 border-orange-500/50 text-orange-300 hud-glow-amber',
          glowClass: 'hud-glow-amber',
          icon: AlertTriangle,
          description: 'Key quantifiers, new entities, or certainty levels shifted significantly.',
        };
      case 'minor_drift':
        return {
          title: 'Minor Drift',
          badgeClass: 'bg-amber-500/20 border-amber-500/50 text-amber-300',
          glowClass: '',
          icon: AlertCircle,
          description: 'Subtle shifts in hedging, attribution, or phrasing occurred.',
        };
      case 'no_mutation':
      default:
        return {
          title: 'No Mutation',
          badgeClass: 'bg-slate-800/80 border-slate-700/60 text-slate-300',
          glowClass: '',
          icon: CheckCircle2,
          description: 'The circulating statement remains faithful to the original premise.',
        };
    }
  };

  const verdictConfig = mutationResult ? getVerdictConfig(mutationResult.verdict_label) : null;
  const detectedFlags = mutationResult?.flags?.filter((f) => f.detected) || [];

  return (
    <div className={`bg-navy-900/95 rounded-xl border border-white/10 p-6 md:p-8 shadow-2xl backdrop-blur-sm space-y-6 hud-card ${verdictConfig?.glowClass || ''}`}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-navy-950 border border-white/10 text-rose-500">
            <GitCompare className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight">
              Claim Mutation & Distortion Detection
            </h2>
            <p className="text-xs text-slate-400">
              Compares an original baseline claim against a circulating version to detect linguistic escalation.
            </p>
          </div>
        </div>

        {mutationResult && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-navy-950/80 hover:bg-navy-800 text-slate-400 hover:text-slate-200 border border-white/10 text-xs font-mono font-semibold uppercase tracking-wider transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Comparison</span>
          </button>
        )}
      </div>

      {/* Error alert banner if any */}
      {errorMessage && (
        <div className="p-4 rounded-lg bg-rose-950/60 border border-rose-600/40 text-rose-200 flex items-start gap-3 shadow-lg">
          <AlertCircle className="w-5 h-5 text-rose-400 flex-shrink-0 mt-0.5" />
          <div className="flex-1 text-sm">
            <span className="font-semibold text-rose-300">Comparison Error:</span> {errorMessage}
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-xs text-rose-400 hover:text-rose-200 underline font-medium cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Two Textareas Input Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* Left: Original Claim */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-slate-400" />
              Original Claim / Source Version
            </span>
            <span className={`text-[11px] font-mono ${originalText.length > 950 ? 'text-amber-400' : 'text-slate-500'}`}>
              {originalText.length} / 1,000
            </span>
          </div>
          <textarea
            rows={5}
            value={originalText}
            onChange={(e) => setOriginalText(e.target.value)}
            disabled={isLoading}
            placeholder="Paste the earlier, verified, or baseline version of the claim (e.g. 'Researchers at Oxford say regular exercise may improve mood.')..."
            className="w-full bg-navy-950/90 border border-white/10 rounded-lg p-3.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500/50 focus:border-rose-500/70 transition-all resize-y text-sm font-normal leading-relaxed"
          />
        </div>

        {/* Right: Mutated Claim */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-300 uppercase tracking-wider font-mono">
            <span className="flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500" />
              Circulating / Later Version
            </span>
            <span className={`text-[11px] font-mono ${mutatedText.length > 950 ? 'text-amber-400' : 'text-slate-500'}`}>
              {mutatedText.length} / 1,000
            </span>
          </div>
          <textarea
            rows={5}
            value={mutatedText}
            onChange={(e) => setMutatedText(e.target.value)}
            disabled={isLoading}
            placeholder="Paste the later, viral, or circulating version to check (e.g. 'Exercise will definitely cure depression with 100% success!')..."
            className="w-full bg-navy-950/90 border border-white/10 rounded-lg p-3.5 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500/50 focus:border-rose-500/70 transition-all resize-y text-sm font-normal leading-relaxed"
          />
        </div>
      </div>

      {/* Compare Action Button */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-1">
        <div className="text-xs text-slate-400 font-mono flex items-center gap-1.5">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
          <span>Cross-checks negation, certainty shifts, quantifiers, and external evidence backing</span>
        </div>

        <button
          type="button"
          onClick={handleCompare}
          disabled={isLoading || !originalText.trim() || !mutatedText.trim()}
          className={`w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-lg font-semibold text-sm transition-all duration-200 cursor-pointer ${
            isLoading || !originalText.trim() || !mutatedText.trim()
              ? 'bg-navy-800 text-slate-500 border border-navy-750 cursor-not-allowed opacity-60'
              : 'bg-gradient-to-r from-rose-600 to-red-600 text-white hover:from-rose-500 hover:to-red-500 hud-btn-primary active:scale-[0.99]'
          }`}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin text-rose-300" />
              <span>Analyzing Mutation...</span>
            </>
          ) : (
            <>
              <span>Compare Versions</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>

      {/* Results Display Card */}
      {mutationResult && (
        <div className="mt-8 pt-6 border-t border-white/10 space-y-6 animate-in fade-in duration-300">
          {/* Top Verdict & Semantic Relationship Banner */}
          <div className="p-4 sm:p-5 rounded-lg bg-navy-950/90 border border-white/10 space-y-3 hud-card">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-xs text-slate-400 uppercase tracking-wider font-semibold">
                  Mutation Verdict:
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-mono font-bold uppercase tracking-wider border ${verdictConfig.badgeClass}`}
                >
                  <verdictConfig.icon className="w-3.5 h-3.5" />
                  <span>{verdictConfig.title}</span>
                </span>

                {/* Evidence support status chip if checked */}
                {mutationResult.evidence_checked && (
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded text-[11px] font-mono font-semibold uppercase tracking-wider border ${
                      mutationResult.evidence_supports_mutation
                        ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                        : 'bg-rose-950/60 border-rose-500/40 text-rose-300'
                    }`}
                  >
                    Evidence {mutationResult.evidence_supports_mutation ? 'Supports' : 'Contradicts'}
                  </span>
                )}
              </div>

              <span className="text-[11px] font-mono text-slate-400">
                Underlying Claim:{' '}
                <span className={`font-semibold ${mutationResult.same_underlying_claim ? 'text-emerald-400' : 'text-amber-400'}`}>
                  {mutationResult.same_underlying_claim ? 'Equivalent' : 'Divergent'}
                </span>
              </span>
            </div>

            {/* Semantic Relationship Subtitle */}
            <div className="text-sm text-slate-300 font-sans leading-relaxed border-t border-white/5 pt-2.5">
              <span className="font-mono text-xs uppercase tracking-wider text-rose-400 mr-2 font-semibold">
                Relationship Note:
              </span>
              {mutationResult.similarity_note}
            </div>
          </div>

          {/* Detected Linguistic Mutation Flags */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-slate-400 block">
                Detected Mutation Flags ({detectedFlags.length})
              </span>
            </div>

            {detectedFlags.length === 0 ? (
              <div className="p-4 rounded-lg bg-emerald-950/20 border border-emerald-900/40 text-emerald-300 text-xs font-mono flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0 text-emerald-400" />
                <span>No linguistic mutations, ungrounded entities, or certainty escalations were detected.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {detectedFlags.map((flag, idx) => (
                  <div
                    key={idx}
                    className="p-3.5 rounded-lg bg-navy-950/90 border border-white/10 space-y-2.5 hover:border-white/20 transition-colors hud-card"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-300 bg-rose-950/60 px-2 py-0.5 rounded border border-rose-900/50">
                        {flag.type.replace(/_/g, ' ')}
                      </span>
                      <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30">
                        Detected
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-normal font-sans">
                      {flag.detail}
                    </p>

                    {flag.evidence_snippet && (
                      <div className="text-xs text-rose-200/90 font-mono bg-navy-900/90 p-2 rounded border border-white/10">
                        "{flag.evidence_snippet}"
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Plain-English Explanation Summary Bullets */}
          {mutationResult.explanation && mutationResult.explanation.length > 0 && (
            <div className="p-5 rounded-lg bg-navy-950/80 border border-white/10 space-y-3 hud-card">
              <div className="flex items-center gap-2 text-white">
                <FileText className="w-4 h-4 text-rose-500" />
                <h3 className="text-sm font-bold tracking-tight">Investigation Summary</h3>
                <span className="font-mono text-xs text-slate-400 uppercase tracking-wider">
                  — Key Forensic Findings
                </span>
              </div>

              <ul className="space-y-2.5">
                {mutationResult.explanation.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 p-3 rounded-lg bg-navy-900/80 border border-white/10 text-xs leading-relaxed text-slate-200 transition-all"
                  >
                    <ArrowRight className="w-3.5 h-3.5 mt-0.5 flex-shrink-0 text-rose-400" />
                    <span className="flex-1 font-sans">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
