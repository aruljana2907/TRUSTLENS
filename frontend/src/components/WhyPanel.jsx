import React from 'react';
import { HelpCircle, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react';

export default function WhyPanel({ explanations = [], manipulationScore = 0 }) {
  if (!explanations || explanations.length === 0) {
    return null;
  }

  return (
    <div className="bg-navy-900/95 rounded-xl border border-white/10 p-6 md:p-7 shadow-2xl backdrop-blur-sm hud-card">
      <div className="flex items-center gap-2.5 mb-4 text-white">
        <HelpCircle className="w-5 h-5 text-rose-500" />
        <h2 className="text-lg font-bold tracking-tight">Why This Verdict?</h2>
        <span className="font-mono text-xs text-slate-400 uppercase tracking-wider">
          — Plain-English Investigation Summary
        </span>
      </div>

      <ul className="space-y-3">
        {explanations.map((item, index) => {
          const lower = item.toLowerCase();
          const isToneAnalysis =
            lower.startsWith('tone analysis') ||
            lower.includes('tone analysis') ||
            lower.startsWith('psychological manipulation') ||
            lower.includes('psychological manipulation');

          let itemStyle = 'bg-navy-950/80 border-white/10 text-slate-300';
          let arrowColor = 'text-slate-400';

          if (isToneAnalysis) {
            // Dynamic coloring based on manipulation score
            if (manipulationScore < 20) {
              itemStyle = 'bg-emerald-950/25 border-emerald-800/40 text-emerald-200';
              arrowColor = 'text-emerald-400';
            } else if (manipulationScore < 60) {
              itemStyle = 'bg-amber-950/25 border-amber-800/40 text-amber-200';
              arrowColor = 'text-amber-400';
            } else {
              itemStyle = 'bg-rose-950/25 border-rose-800/40 text-rose-200';
              arrowColor = 'text-rose-400';
            }
          } else {
            const isNegative =
              lower.includes('contradict') ||
              lower.includes('avoid') ||
              lower.includes('penalty');
            const isPositive =
              lower.includes('support') ||
              lower.includes('corroborat') ||
              lower.includes('backed by');

            if (isNegative) {
              itemStyle = 'bg-rose-950/20 border-rose-800/40 text-slate-200';
              arrowColor = 'text-rose-400';
            } else if (isPositive) {
              itemStyle = 'bg-emerald-950/20 border-emerald-800/40 text-slate-200';
              arrowColor = 'text-emerald-400';
            }
          }

          return (
            <li
              key={index}
              className={`flex items-start gap-3 p-3.5 rounded-lg border text-sm leading-relaxed transition-all ${itemStyle}`}
            >
              <ArrowRight className={`w-4 h-4 mt-0.5 flex-shrink-0 ${arrowColor}`} />
              <span className="flex-1 font-sans">{item}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
