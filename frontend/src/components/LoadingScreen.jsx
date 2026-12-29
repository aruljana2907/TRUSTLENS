import React, { useState, useEffect, useRef } from 'react';
import { Loader2, CheckCircle2, Circle, Cpu } from 'lucide-react';

export const STAGES = [
  {
    label: "Extracting core claims...",
    detail: "Parsing grammatical statements and resolving ambiguous entities",
    durationMs: 3000,
  },
  {
    label: "Retrieving independent evidence...",
    detail: "Querying Tavily and authoritative fact-check repositories",
    durationMs: 35000,
  },
  {
    label: "Analyzing source provenance...",
    detail: "Scoring domain credibility and identifying syndicated echo clusters",
    durationMs: 2000,
  },
  {
    label: "Scanning manipulation signals...",
    detail: "Checking psychological pressure, urgency cues, and clickbait patterns",
    durationMs: 6000,
  },
  {
    label: "Computing explainable trust score...",
    detail: "Aggregating calibrated evidence weights and deterministic penalties",
    durationMs: 2000,
  },
];

export default function LoadingScreen({ currentStage = 0 }) {
  const isApiComplete = currentStage >= STAGES.length;
  const [simulatedStage, setSimulatedStage] = useState(0);
  const [isStillWorking, setIsStillWorking] = useState(false);
  const timeoutRef = useRef(null);

  useEffect(() => {
    if (isApiComplete) {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      return;
    }

    let stageIdx = 0;

    const scheduleNextStage = () => {
      const duration = STAGES[stageIdx]?.durationMs || 2000;
      timeoutRef.current = setTimeout(() => {
        if (stageIdx < STAGES.length - 1) {
          stageIdx += 1;
          setSimulatedStage(stageIdx);
          scheduleNextStage();
        } else {
          setIsStillWorking(true);
        }
      }, duration);
    };

    scheduleNextStage();

    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, [isApiComplete]);

  const activeStage = simulatedStage;

  return (
    <div className="max-w-2xl mx-auto px-4 py-16 md:py-24 text-center">
      {/* Investigative Radar Pulse Animation */}
      <div className="relative w-28 h-28 mx-auto mb-8 flex items-center justify-center">
        {/* Glowing concentric rings */}
        <div className="absolute inset-0 rounded-full border border-rose-500/20 animate-ping opacity-30" />
        <div className="absolute -inset-3 rounded-full border border-rose-500/10 animate-pulse" />
        <div className="w-20 h-20 rounded-xl bg-navy-950/90 border border-white/10 flex items-center justify-center shadow-xl shadow-rose-950/40 relative z-10 hud-card">
          <Cpu className="w-8 h-8 text-rose-500 animate-pulse" />
        </div>
      </div>

      <h2 className="text-2xl font-bold text-white mb-2">Investigating Information Integrity</h2>
      <p className="text-sm text-slate-400 mb-8 max-w-md mx-auto">
        Running TRUSTLENS multi-stage explainable pipeline across claims, evidence, and persuasion cues...
      </p>

      {/* Staged Checklist */}
      <div className="bg-navy-900/90 rounded-xl border border-white/10 p-6 text-left shadow-2xl backdrop-blur-sm space-y-4 hud-card">
        {STAGES.map((stage, idx) => {
          const isDone = isApiComplete || idx < activeStage;
          const isActive = !isApiComplete && idx === activeStage;

          return (
            <div
              key={idx}
              className={`flex items-start gap-3.5 p-3 rounded-lg transition-all duration-300 ${
                isActive
                  ? 'bg-navy-800/90 border border-rose-500/40 shadow-md shadow-rose-950/20 scale-[1.01]'
                  : isDone
                  ? 'bg-navy-950/50 border border-white/5 opacity-90'
                  : 'opacity-40 border border-transparent'
              }`}
            >
              <div className="mt-0.5 flex-shrink-0">
                {isDone ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 animate-in fade-in" />
                ) : isActive ? (
                  <Loader2 className="w-5 h-5 text-rose-400 animate-spin" />
                ) : (
                  <Circle className="w-5 h-5 text-slate-600" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`text-sm font-medium ${
                      isActive ? 'text-white font-semibold' : isDone ? 'text-slate-200' : 'text-slate-400'
                    }`}
                  >
                    {stage.label}
                  </span>
                  {isActive && (
                    isStillWorking && idx === STAGES.length - 1 ? (
                      <span className="text-[11px] normal-case font-medium tracking-normal px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 animate-pulse text-right font-mono">
                        Still working — live web search can take a while
                      </span>
                    ) : (
                      <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/30 font-mono">
                        Processing
                      </span>
                    )
                  )}
                  {isDone && (
                    <span className="text-[10px] uppercase font-semibold text-emerald-400 font-mono">
                      Done
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-0.5 truncate">{stage.detail}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Live investigation typical duration note */}
      <p className="mt-3 text-xs italic text-slate-400 text-center">
        Live investigations typically take 30-90 seconds depending on how many sources need to be checked.
      </p>

      <div className="mt-6 text-xs text-slate-500 flex items-center justify-center gap-2">
        <span className="inline-block w-2 h-2 rounded-full bg-rose-500 animate-ping" />
        <span>Synthesizing multi-source signals without LLM hallucination</span>
      </div>
    </div>
  );
}
