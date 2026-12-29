import React, { useState } from 'react';
import {
  Bot,
  Sparkles,
  AlertCircle,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  FileText,
  RotateCcw,
  Layers,
  ArrowRight,
} from 'lucide-react';
import { analyzeAITextIndicators } from '../api';

export default function AITextPanel() {
  const [text, setText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [result, setResult] = useState(null);

  const charCount = text.length;
  const isOverLimit = charCount > 5000;

  const handleCheckText = async () => {
    const trimmed = text.trim();
    if (!trimmed) {
      setErrorMessage('Please enter text to evaluate for stylometric AI indicators.');
      return;
    }

    if (isOverLimit) {
      setErrorMessage('Input text exceeds the 5,000 character limit.');
      return;
    }

    setIsLoading(true);
    setErrorMessage(null);
    setResult(null);

    try {
      const data = await analyzeAITextIndicators(trimmed);
      setResult(data);
    } catch (err) {
      setErrorMessage(err.message || 'Failed to analyze text for AI indicators.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    setText('');
    setResult(null);
    setErrorMessage(null);
  };

  // Verdict configuration for the AI likelihood indicator label
  const getLikelihoodConfig = (label) => {
    switch (label) {
      case 'several_indicators':
        return {
          title: 'Several Stylometric Indicators',
          badgeClass: 'bg-rose-500/20 border-rose-500/50 text-rose-300 hud-glow-rose',
          glowClass: 'hud-glow-rose',
          icon: AlertTriangle,
          summary: 'All evaluated stylometric heuristics met thresholds associated with synthetic prose.',
        };
      case 'some_indicators':
        return {
          title: 'Some Stylometric Indicators',
          badgeClass: 'bg-amber-500/20 border-amber-500/50 text-amber-300 hud-glow-amber',
          glowClass: 'hud-glow-amber',
          icon: AlertCircle,
          summary: 'A subset of stylistic heuristics matched patterns common in machine-generated writing.',
        };
      case 'low_indicators':
      default:
        return {
          title: 'Low / No Stylometric Indicators',
          badgeClass: 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300',
          glowClass: '',
          icon: CheckCircle2,
          summary: 'Few or no stylometric signals were observed; phrasing demonstrates natural human variation.',
        };
    }
  };

  // Signal human-readable metadata
  const getSignalMeta = (type) => {
    switch (type) {
      case 'uniform_sentence_length':
        return {
          name: 'Sentence Length Cadence',
          description: 'Checks for abnormally uniform sentence word counts (lack of human burstiness).',
          unit: 'word stddev',
        };
      case 'low_contraction_usage':
        return {
          name: 'Contraction Usage',
          description: 'Measures presence of conversational contractions vs. rigidly formal prose.',
          unit: 'rate/sentence',
        };
      case 'formulaic_transition_density':
        return {
          name: 'Formulaic Transition Density',
          description: 'Flags heavy density of canned discourse transitions (e.g. "moreover", "in conclusion").',
          unit: 'phrases/sentence',
        };
      case 'repetitive_sentence_openers':
        return {
          name: 'Sentence Opener Variety',
          description: 'Detects disproportionate repetition of the same initial word across sentences.',
          unit: '% frequency',
        };
      default:
        return {
          name: type.replace(/_/g, ' '),
          description: '',
          unit: 'metric',
        };
    }
  };

  const likelihoodConfig = result ? getLikelihoodConfig(result.ai_likelihood_label) : null;
  const detectedCount = result?.signals?.filter((s) => s.detected).length || 0;

  return (
    <div
      className={`bg-navy-900/95 rounded-xl border border-white/10 p-6 md:p-8 shadow-2xl backdrop-blur-sm space-y-6 hud-card ${
        likelihoodConfig?.glowClass || ''
      }`}
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-navy-950 border border-white/10 text-rose-500">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white tracking-tight">
              AI Text Stylometric Heuristics
            </h2>
            <p className="text-xs text-slate-400">
              Deterministic stylometric analysis surfacing surface-level linguistic markers commonly associated with AI writing.
            </p>
          </div>
        </div>

        {result && (
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-navy-950 hover:bg-navy-800 text-slate-300 hover:text-white border border-white/10 text-xs font-mono transition-colors cursor-pointer self-start sm:self-auto"
          >
            <RotateCcw className="w-3.5 h-3.5 text-rose-400" />
            <span>Check Another Text</span>
          </button>
        )}
      </div>

      {/* Input Section */}
      <div className="space-y-3">
        <div className="flex items-center justify-between text-xs">
          <label className="font-mono text-slate-300 uppercase tracking-wider font-semibold">
            Passage to Inspect:
          </label>
          <span
            className={`font-mono ${
              isOverLimit
                ? 'text-rose-400 font-bold'
                : charCount > 4000
                ? 'text-amber-400'
                : 'text-slate-500'
            }`}
          >
            {charCount.toLocaleString()} / 5,000 characters
          </span>
        </div>

        <textarea
          rows={6}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (errorMessage) setErrorMessage(null);
          }}
          placeholder="Paste or type an article excerpt, essay paragraph, or statement to evaluate for stylometric AI markers..."
          className="w-full bg-navy-950/90 border border-white/10 rounded-lg p-4 text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-rose-500/50 focus:border-rose-500/70 transition-all text-sm font-sans leading-relaxed resize-y"
        />

        {/* Action button & error */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
          <span className="text-xs text-slate-400 font-sans hidden sm:inline">
            Analyzes sentence length rhythm, contraction rates, transition density, and opening words.
          </span>

          <button
            type="button"
            onClick={handleCheckText}
            disabled={isLoading || !text.trim() || isOverLimit}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3 rounded-lg font-semibold text-sm transition-all duration-200 ${
              isLoading || !text.trim() || isOverLimit
                ? 'bg-navy-800 text-slate-500 border border-navy-750 cursor-not-allowed opacity-60'
                : 'bg-gradient-to-r from-rose-600 to-red-600 text-white hover:from-rose-500 hover:to-red-500 hud-btn-primary shadow-lg cursor-pointer'
            }`}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin text-white" />
                <span>Running Stylometric Pass...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-white" />
                <span>Check Text</span>
              </>
            )}
          </button>
        </div>

        {errorMessage && (
          <div className="p-3.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2.5 font-mono">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Results View */}
      {result && (
        <div className="space-y-6 pt-4 border-t border-white/10 animate-in fade-in duration-300">
          {/* PROMINENT DISCLAIMER (Crucial for transparency) */}
          <div className="p-4 sm:p-5 rounded-lg bg-amber-500/10 border border-amber-500/30 flex items-start gap-3.5 hud-card shadow-md">
            <ShieldAlert className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="space-y-1.5 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-mono font-bold uppercase tracking-wider text-amber-300">
                  Forensic Heuristic Disclaimer
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/30 font-semibold uppercase">
                  Exploratory Diagnostic — Not Proof
                </span>
              </div>
              <p className="text-xs text-amber-200/90 leading-relaxed font-sans font-normal">
                {result.disclaimer}
              </p>
            </div>
          </div>

          {/* Indicator Verdict Banner */}
          {likelihoodConfig && (
            <div className="p-5 rounded-lg bg-navy-950/90 border border-white/10 space-y-3 hud-card">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-md text-xs font-mono font-bold uppercase tracking-wider border ${likelihoodConfig.badgeClass}`}
                  >
                    <likelihoodConfig.icon className="w-4 h-4 flex-shrink-0" />
                    <span>{likelihoodConfig.title}</span>
                  </div>

                  <span className="text-xs text-slate-400 font-mono">
                    {detectedCount} of 4 signals flagged
                  </span>
                </div>

                <span className="text-[11px] font-mono text-slate-500 uppercase">
                  Rule-based Deterministic Check
                </span>
              </div>

              <p className="text-sm text-slate-200 leading-relaxed font-sans">
                {likelihoodConfig.summary}
              </p>
            </div>
          )}

          {/* Detailed Signals Cards */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-mono font-semibold text-slate-400 uppercase tracking-wider">
                Evaluated Stylometric Signals:
              </span>
              <span className="text-[11px] font-mono text-slate-500">
                Threshold-based metrics
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {result.signals.map((sig, idx) => {
                const meta = getSignalMeta(sig.type);
                return (
                  <div
                    key={idx}
                    className={`p-4 rounded-lg border transition-all space-y-2.5 hud-card ${
                      sig.detected
                        ? 'bg-navy-950/90 border-amber-500/40 text-slate-200'
                        : 'bg-navy-950/50 border-white/10 text-slate-400'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <span className="text-xs font-mono font-bold uppercase tracking-wider text-slate-200">
                          {meta.name}
                        </span>
                        {meta.description && (
                          <p className="text-[11px] text-slate-400 leading-tight">
                            {meta.description}
                          </p>
                        )}
                      </div>

                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase tracking-wider flex-shrink-0 border ${
                          sig.detected
                            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                            : 'bg-slate-800/80 text-slate-400 border-slate-700/60'
                        }`}
                      >
                        {sig.detected ? 'Indicator Met' : 'Normal'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 text-xs font-mono pt-0.5">
                      <span className="text-slate-500 text-[10px] uppercase">Measured Value:</span>
                      <span className="text-slate-200 font-bold bg-navy-900 px-2 py-0.5 rounded border border-white/5">
                        {sig.metric_value} {meta.unit}
                      </span>
                    </div>

                    <p className="text-xs text-slate-300 leading-relaxed font-sans pt-1 border-t border-white/5">
                      {sig.detail}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Plain-English Explanation Summary */}
          {result.explanation && result.explanation.length > 0 && (
            <div className="p-5 rounded-lg bg-navy-950/80 border border-white/10 space-y-3 hud-card">
              <div className="flex items-center gap-2 text-white">
                <FileText className="w-4 h-4 text-rose-500" />
                <h3 className="text-sm font-bold tracking-tight">Stylometric Summary</h3>
                <span className="font-mono text-xs text-slate-400 uppercase tracking-wider">
                  — Analytical Findings
                </span>
              </div>

              <ul className="space-y-2.5">
                {result.explanation.map((item, idx) => (
                  <li
                    key={idx}
                    className="flex items-start gap-3 p-3 rounded-lg bg-navy-900/80 border border-white/10 text-xs leading-relaxed text-slate-200"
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
