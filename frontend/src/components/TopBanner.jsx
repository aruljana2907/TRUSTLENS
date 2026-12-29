import React from 'react';
import { ShieldCheck, ShieldAlert, AlertTriangle, Info, Scale } from 'lucide-react';

export default function TopBanner({ trustReport }) {
  const {
    trust_score = 0,
    recommendation = "Verify",
    evidence_score = 0,
    manipulation_penalty_pct = 0,
    claim_verdicts = [],
  } = trustReport || {};

  // Tally line built from trust.claim_verdicts (e.g. "2 supported · 1 contradicted · 1 unverified")
  // Claims with not_checked=true must NOT count toward the tally
  const verdictCounts = (claim_verdicts || []).reduce((acc, curr) => {
    if (curr.not_checked) return acc;
    const v = curr.verdict || 'unverified';
    acc[v] = (acc[v] || 0) + 1;
    return acc;
  }, {});

  const order = ['supported', 'contradicted', 'disputed', 'overstated', 'mixed', 'unverified'];
  const tallyParts = order
    .filter((v) => (verdictCounts[v] || 0) > 0)
    .map((v) => `${verdictCounts[v]} ${v}`);
  const tallyString = tallyParts.join(' · ');
  const hasContradicted = (verdictCounts['contradicted'] || 0) > 0;

  // Color & Badge configuration using the API recommendation string as the source of truth
  const getRecommendationConfig = (rec) => {
    switch (rec) {
      case "Trust":
        return {
          label: "Trust",
          icon: ShieldCheck,
          badgeBg: "bg-emerald-500/15 border-emerald-500/40 text-emerald-300",
          scoreColor: "text-emerald-400",
          ringColor: "stroke-emerald-500",
          description: "High evidential backing from credible sources with minimal manipulation cues.",
        };
      case "Avoid Sharing":
        return {
          label: "Avoid Sharing",
          icon: ShieldAlert,
          badgeBg: "bg-rose-500/15 border-rose-500/40 text-rose-300",
          scoreColor: "text-rose-400",
          ringColor: "stroke-rose-500",
          description: "Significant contradiction by authoritative sources and/or heavy psychological manipulation.",
        };
      case "Verify":
      default:
        return {
          label: "Verify Before Sharing",
          icon: AlertTriangle,
          badgeBg: "bg-amber-500/15 border-amber-500/40 text-amber-300",
          scoreColor: "text-amber-400",
          ringColor: "stroke-amber-500",
          description: "Unverified claims, mixed credibility, or moderate emotional persuasion detected.",
        };
    }
  };

  const config = getRecommendationConfig(recommendation);
  const RecIcon = config.icon;

  // SVG Gauge calculation: heavier stroke and soft ambient backlight
  const radius = 55;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (trust_score / 100) * circumference;

  const glowClass =
    recommendation === "Avoid Sharing"
      ? "hud-glow-rose"
      : recommendation === "Trust"
      ? "hud-glow-emerald"
      : "hud-glow-amber";

  const gaugeGlowBg =
    recommendation === "Avoid Sharing"
      ? "bg-rose-500/35"
      : recommendation === "Trust"
      ? "bg-emerald-500/35"
      : "bg-amber-500/35";

  return (
    <div className={`bg-navy-900/95 rounded-xl border border-white/10 p-6 md:p-8 shadow-2xl backdrop-blur-sm hud-card ${glowClass}`}>
      <div className="flex flex-col lg:flex-row items-center justify-between gap-8">
        
        {/* Left: Trust Score Radial Gauge */}
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="relative w-36 h-36 flex-shrink-0 flex items-center justify-center">
            {/* Soft ambient glow behind the gauge circle matching recommendation */}
            <div className={`absolute inset-2 rounded-full blur-xl pointer-events-none opacity-60 ${gaugeGlowBg}`} />

            <svg className="w-full h-full -rotate-90 transform relative z-10" viewBox="0 0 140 140">
              {/* Background ring */}
              <circle
                cx="70"
                cy="70"
                r={radius}
                className="stroke-navy-800/90"
                strokeWidth="15"
                fill="transparent"
              />
              {/* Animated/filled ring with subtle pulse */}
              <circle
                cx="70"
                cy="70"
                r={radius}
                className={`${config.ringColor} transition-all duration-1000 ease-out animate-pulse`}
                strokeWidth="15"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                strokeLinecap="round"
                fill="transparent"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center z-20">
              <span className={`text-4xl font-extrabold font-mono tracking-tight ${config.scoreColor}`}>
                {Math.round(trust_score)}
              </span>
              <span className="text-[10px] uppercase font-mono font-bold tracking-wider text-slate-400">
                / 100
              </span>
            </div>
          </div>

          {/* Recommendation Info */}
          <div className="text-center sm:text-left space-y-2 max-w-sm">
            <div className="flex items-center justify-center sm:justify-start gap-2">
              <span className="text-xs uppercase font-mono font-bold tracking-wider text-slate-400">
                Synthesis Verdict
              </span>
            </div>

            <div className="inline-flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs font-mono font-bold uppercase tracking-wider shadow-sm backdrop-blur-md ${config.badgeBg}`}>
                <RecIcon className="w-4 h-4" />
                {config.label}
              </span>
            </div>

            {/* Tally line built from trust.claim_verdicts */}
            {tallyString && (
              <div
                className={`text-xs font-mono font-semibold tracking-wide flex items-center justify-center sm:justify-start gap-1.5 ${
                  hasContradicted ? 'text-rose-400' : 'text-slate-300'
                }`}
              >
                {hasContradicted && <span className="w-1.5 h-1.5 rounded-full bg-rose-500 inline-block" />}
                <span>{tallyString}</span>
              </div>
            )}

            <p className="text-xs text-slate-400 leading-relaxed">
              {config.description}
            </p>
          </div>
        </div>

        {/* Right: Sub-score Breakdown Bars */}
        <div className="w-full lg:w-96 bg-navy-950/80 border border-white/10 rounded-lg p-5 space-y-4 hud-card">
          <div className="flex items-center justify-between text-xs font-mono font-semibold text-slate-300 border-b border-white/10 pb-2">
            <span className="flex items-center gap-1.5 uppercase tracking-wider text-[11px]">
              <Scale className="w-3.5 h-3.5 text-slate-400" />
              Composite Score Engine
            </span>
            <span className="text-[10px] text-slate-400 uppercase tracking-wider font-mono">
              Deterministic
            </span>
          </div>

          {/* Evidence Base Score Bar */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-300 font-mono text-[11px] uppercase tracking-wider">Evidence Verification Base</span>
              <span className="font-mono text-slate-100 font-bold">
                {Math.round(evidence_score)} / 100
              </span>
            </div>
            <div className="w-full h-2 bg-navy-900 rounded-full overflow-hidden border border-white/5">
              <div
                className="h-full bg-gradient-to-r from-blue-500 to-emerald-500 rounded-full transition-all duration-700"
                style={{ width: `${Math.min(100, Math.max(0, evidence_score))}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Weighted net stance across independent, de-duplicated source clusters.
            </p>
          </div>

          {/* Manipulation Penalty Bar */}
          <div className="space-y-1.5 pt-1">
            <div className="flex justify-between items-center text-xs">
              <span className="text-slate-300 font-mono text-[11px] uppercase tracking-wider">Manipulation Penalty Applied</span>
              <span className={`font-mono font-bold ${manipulation_penalty_pct > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
                {manipulation_penalty_pct > 0 ? `-${Math.round(manipulation_penalty_pct)}%` : '0%'}
              </span>
            </div>
            <div className="w-full h-2 bg-navy-900 rounded-full overflow-hidden border border-white/5">
              <div
                className="h-full bg-rose-500 rounded-full transition-all duration-700"
                style={{ width: `${Math.min(100, (manipulation_penalty_pct / 40) * 100)}%` }}
              />
            </div>
            <p className="text-[11px] text-slate-500">
              Deduction (up to 40%) for urgency, fear, false authority, or clickbait framing.
            </p>
          </div>
        </div>

      </div>
    </div>
  );
}
