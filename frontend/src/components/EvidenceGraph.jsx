import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  Network,
  Filter,
  ExternalLink,
  X,
  RotateCcw,
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Layers,
  Plus,
  Minus,
  Maximize2,
} from 'lucide-react';

// Verdict color mapping
const VERDICT_COLORS = {
  supported: '#22c55e',       // Green
  overstated: '#f59e0b',      // Amber
  mixed: '#f59e0b',           // Amber
  disputed: '#f97316',        // Orange
  contradicted: '#ef4444',    // Red
  unverified: '#64748b',      // Slate gray
  non_checkworthy: '#475569', // Dark slate
};

// Stance edge color mapping
const STANCE_COLORS = {
  supports: '#22c55e',           // Green
  partially_supports: '#3b82f6', // Blue
  contradicts: '#ef4444',        // Red
  neutral: '#64748b',            // Gray
};

export default function EvidenceGraph({
  claims = [],
  evidence = [],
  sources = [],
  trust = {},
}) {
  const [hideNeutral, setHideNeutral] = useState(false);
  const [showAllClaims, setShowAllClaims] = useState(false); // Default to showing only claims with evidence
  const [hovered, setHovered] = useState(null); // { type: 'claim'|'source', id: string }
  const [selectedNode, setSelectedNode] = useState(null);

  // Zoom & Pan state (clamped between 0.4x and 3.0x)
  const [transform, setTransform] = useState({ zoom: 1.0, panX: 0, panY: 0 });
  const [isDraggingState, setIsDraggingState] = useState(false);

  // Refs for tracking drag/pan interactions
  const containerRef = useRef(null);
  const isDraggingRef = useRef(false);
  const hasDraggedRef = useRef(false);
  const dragStartRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const touchStateRef = useRef(null);

  // Helper to check whether a claim has retrieved evidence items
  const claimHasEvidence = (claimId) => {
    const sourceEntry = sources.find((s) => s.claim_id === claimId);
    const rawItems = sourceEntry ? (sourceEntry.items || sourceEntry.sources || []) : [];
    if (rawItems.length > 0) return true;
    const evEntry = evidence.find((e) => e.claim_id === claimId);
    return Boolean(evEntry && evEntry.evidence && evEntry.evidence.length > 0);
  };

  const claimsWithEvidence = useMemo(() => {
    return claims.filter((c) => claimHasEvidence(c.id));
  }, [claims, sources, evidence]);

  const hiddenClaimsCount = claims.length - claimsWithEvidence.length;

  // By default show only claims that have evidence, unless showAllClaims is toggled
  const displayedClaims = useMemo(() => {
    if (showAllClaims) return claims;
    if (claimsWithEvidence.length === 0) return claims;
    return claimsWithEvidence;
  }, [showAllClaims, claims, claimsWithEvidence]);

  // SVG Geometry constants
  const SVG_WIDTH = 960;
  const CLAIM_X = 24;
  const CLAIM_WIDTH = 300;
  const CLAIM_HEIGHT = 68;
  const CLAIM_SMALL_HEIGHT = 44;

  const SOURCE_X = 620;
  const SOURCE_WIDTH = 310;
  const SOURCE_HEIGHT = 50;
  const SOURCE_GAP = 12;
  const GROUP_MARGIN = 44;
  const PADDING_TOP = 28;

  // Build the hierarchical layout model from the investigation response
  const layout = useMemo(() => {
    const claimVerdicts = trust?.claim_verdicts || [];
    const verdictMap = new Map();
    claimVerdicts.forEach((v) => verdictMap.set(v.claim_id, v));

    let currentY = PADDING_TOP;
    const claimGroups = [];
    const allLinks = [];
    const allSourceBoxes = [];

    displayedClaims.forEach((claim) => {
      const isCheckworthy = Boolean(claim.checkworthy) && claim.checkworthy !== 'false';
      const vInfo = verdictMap.get(claim.id);
      const isNotChecked = Boolean(vInfo?.not_checked);
      const verdict = isCheckworthy
        ? (isNotChecked ? 'not_checked' : (vInfo ? vInfo.verdict : 'unverified'))
        : 'non_checkworthy';
      const claimColor = isNotChecked
        ? '#64748b'
        : (VERDICT_COLORS[verdict] || VERDICT_COLORS.unverified);

      // Find sources matching this claim
      const sourceEntry = sources.find((s) => s.claim_id === claim.id);
      let rawItems = sourceEntry ? (sourceEntry.items || sourceEntry.sources || []) : [];

      // Filter out neutral sources if toggled
      if (hideNeutral) {
        rawItems = rawItems.filter((it) => it.stance !== 'neutral');
      }

      // Sort sources by relevance_score descending, but keep cluster items grouped
      const clusterCounts = {};
      rawItems.forEach((it) => {
        if (it.cluster_id) {
          clusterCounts[it.cluster_id] = (clusterCounts[it.cluster_id] || 0) + 1;
        }
      });

      // Sort: clustered items grouped together, then by relevance_score
      const sortedItems = [...rawItems].sort((a, b) => {
        const aClustered = a.cluster_id && clusterCounts[a.cluster_id] > 1;
        const bClustered = b.cluster_id && clusterCounts[b.cluster_id] > 1;
        if (aClustered && bClustered) {
          if (a.cluster_id !== b.cluster_id) return a.cluster_id.localeCompare(b.cluster_id);
          return (b.relevance_score || 0) - (a.relevance_score || 0);
        }
        if (aClustered && !bClustered) return -1;
        if (!aClustered && bClustered) return 1;
        return (b.relevance_score || 0) - (a.relevance_score || 0);
      });

      // Calculate vertical space needed for this claim's sources
      const thisClaimHeight = isCheckworthy ? CLAIM_HEIGHT : CLAIM_SMALL_HEIGHT;
      let clusterEnvelopes = [];
      let sourcesGroupHeight = 0;

      if (sortedItems.length === 0) {
        sourcesGroupHeight = SOURCE_HEIGHT; // Space for empty "No evidence found" box
      } else {
        // Group items for clusters to draw dashed outlines
        let runningY = currentY;
        let activeClusterId = null;
        let clusterStartY = 0;
        let clusterDomains = [];

        sortedItems.forEach((item, idx) => {
          const itemY = runningY;
          const isClustered = item.cluster_id && clusterCounts[item.cluster_id] > 1;

          // Check if entering or continuing cluster
          if (isClustered) {
            if (activeClusterId !== item.cluster_id) {
              // Flush previous if any
              if (activeClusterId && clusterDomains.length > 1) {
                clusterEnvelopes.push({
                  clusterId: activeClusterId,
                  y: clusterStartY - 6,
                  height: itemY - clusterStartY + 6,
                  domains: clusterDomains,
                });
              }
              activeClusterId = item.cluster_id;
              clusterStartY = itemY;
              clusterDomains = [item.domain];
            } else {
              clusterDomains.push(item.domain);
            }
          } else {
            if (activeClusterId && clusterDomains.length > 1) {
              clusterEnvelopes.push({
                clusterId: activeClusterId,
                y: clusterStartY - 6,
                height: itemY - clusterStartY + 6,
                domains: clusterDomains,
              });
            }
            activeClusterId = null;
            clusterDomains = [];
          }

          // Move down
          runningY += SOURCE_HEIGHT + SOURCE_GAP;
        });

        // Flush any trailing cluster
        if (activeClusterId && clusterDomains.length > 1) {
          clusterEnvelopes.push({
            clusterId: activeClusterId,
            y: clusterStartY - 6,
            height: runningY - SOURCE_GAP - clusterStartY + 12,
            domains: clusterDomains,
          });
        }

        sourcesGroupHeight = runningY - currentY - SOURCE_GAP;
      }

      // Group height is the max of the claim box or its sources list
      const contentHeight = Math.max(thisClaimHeight, sourcesGroupHeight);

      // Claim vertical center
      const claimY = currentY + (contentHeight - thisClaimHeight) / 2;

      // Claim Node object
      const claimNode = {
        id: claim.id,
        text: claim.text,
        shortText: claim.text.length > 62 ? `${claim.text.slice(0, 60)}…` : claim.text,
        type: claim.type,
        checkworthy: isCheckworthy,
        not_checked: isNotChecked,
        verdict,
        color: claimColor,
        claimScore: isCheckworthy && !isNotChecked ? (vInfo ? Math.round(vInfo.claim_score) : 30) : null,
        reasons: isNotChecked ? ['Not checked (per-run limit)'] : (vInfo?.reasons || (claim.reason ? [claim.reason] : [])),
        x: CLAIM_X,
        y: claimY,
        width: CLAIM_WIDTH,
        height: thisClaimHeight,
      };

      // Construct source boxes and curved lines
      const sourceBoxes = [];
      let sourceRunningY = currentY;

      if (sortedItems.length === 0) {
        // Empty box
        sourceBoxes.push({
          id: `empty_${claim.id}`,
          claimId: claim.id,
          isEmpty: true,
          x: SOURCE_X,
          y: currentY + (contentHeight - SOURCE_HEIGHT) / 2,
          width: SOURCE_WIDTH,
          height: SOURCE_HEIGHT,
        });
      } else {
        sortedItems.forEach((item, idx) => {
          const sY = sourceRunningY;
          const sId = `${claim.id}_${item.domain}_${idx}`;
          const isClustered = item.cluster_id && clusterCounts[item.cluster_id] > 1;

          const sBox = {
            id: sId,
            claimId: claim.id,
            domain: item.domain,
            sourceType: item.source_type || 'web',
            credibilityScore: typeof item.credibility_score === 'number' ? item.credibility_score : 0.5,
            credibilityReason: item.credibility_reason || '',
            stance: item.stance || 'neutral',
            stanceReason: item.stance_reason || '',
            snippet: item.snippet || '',
            url: item.url || '',
            title: item.title || '',
            relevanceScore: typeof item.relevance_score === 'number' ? item.relevance_score : 0.5,
            isClustered,
            clusterId: item.cluster_id,
            x: SOURCE_X,
            y: sY,
            width: SOURCE_WIDTH,
            height: SOURCE_HEIGHT,
          };
          sourceBoxes.push(sBox);
          allSourceBoxes.push(sBox);

          // Build smooth cubic Bezier edge
          const x1 = CLAIM_X + CLAIM_WIDTH;
          const y1 = claimY + thisClaimHeight / 2;
          const x2 = SOURCE_X;
          const y2 = sY + SOURCE_HEIGHT / 2;
          const dx = (x2 - x1) * 0.45;

          const pathD = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;

          allLinks.push({
            id: `link_${sId}`,
            claimId: claim.id,
            sourceId: sId,
            domain: item.domain,
            stance: item.stance || 'neutral',
            color: STANCE_COLORS[item.stance] || STANCE_COLORS.neutral,
            width: Math.max(1.2, (item.relevance_score || 0.5) * 3.5),
            relevanceScore: item.relevance_score || 0.5,
            pathD,
          });

          sourceRunningY += SOURCE_HEIGHT + SOURCE_GAP;
        });
      }

      claimGroups.push({
        claim: claimNode,
        sourceBoxes,
        clusterEnvelopes,
        topY: currentY,
        contentHeight,
      });

      currentY += contentHeight + GROUP_MARGIN;
    });

    const totalHeight = Math.max(520, currentY);

    return {
      claimGroups,
      allLinks,
      allSourceBoxes,
      totalHeight,
    };
  }, [displayedClaims, sources, trust, hideNeutral]);

  // Fits graph inside the container (clamped between 0.4x and 3.0x)
  const fitGraph = () => {
    if (!containerRef.current) return;
    const { clientWidth, clientHeight } = containerRef.current;
    const containerW = clientWidth || 960;
    const containerH = clientHeight || 560;

    const graphW = SVG_WIDTH;
    const graphH = layout.totalHeight || 560;

    // Scale to fit both dimensions comfortably with margins
    const scaleW = (containerW - 48) / graphW;
    const scaleH = (containerH - 48) / graphH;
    let fitScale = Math.min(scaleW, scaleH, 1.0);
    fitScale = Math.min(3.0, Math.max(0.4, fitScale));

    const panX = Math.max(12, (containerW - graphW * fitScale) / 2);
    const panY = Math.max(16, (containerH - graphH * fitScale) / 2);

    setTransform({ zoom: fitScale, panX, panY });
  };

  // Zoom centered on viewport center (for + and - buttons)
  const zoomAtCenter = (factor) => {
    if (!containerRef.current) return;
    const { clientWidth, clientHeight } = containerRef.current;
    const centerX = (clientWidth || 960) / 2;
    const centerY = (clientHeight || 560) / 2;

    setTransform((prev) => {
      const newZoom = Math.min(3.0, Math.max(0.4, prev.zoom * factor));
      if (newZoom === prev.zoom) return prev;
      const ratio = newZoom / prev.zoom;
      const newPanX = centerX - (centerX - prev.panX) * ratio;
      const newPanY = centerY - (centerY - prev.panY) * ratio;
      return {
        zoom: newZoom,
        panX: newPanX,
        panY: newPanY,
      };
    });
  };

  // Attach wheel listener with { passive: false } and preventDefault to zoom toward cursor
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheel = (e) => {
      e.preventDefault();
      const rect = container.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      // Negative deltaY is zoom in, positive is zoom out
      const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;

      setTransform((prev) => {
        const newZoom = Math.min(3.0, Math.max(0.4, prev.zoom * zoomFactor));
        if (newZoom === prev.zoom) return prev;

        const ratio = newZoom / prev.zoom;
        const newPanX = mouseX - (mouseX - prev.panX) * ratio;
        const newPanY = mouseY - (mouseY - prev.panY) * ratio;

        return {
          zoom: newZoom,
          panX: newPanX,
          panY: newPanY,
        };
      });
    };

    container.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      container.removeEventListener('wheel', handleWheel);
    };
  }, []);

  // Recalculate fit whenever layout height or displayed claims change
  useEffect(() => {
    fitGraph();
  }, [layout.totalHeight, displayedClaims.length]);

  // Mouse pan handlers
  const handleMouseDown = (e) => {
    if (e.button !== 0) return;
    if (e.target.closest && e.target.closest('.drawer-panel')) return;

    isDraggingRef.current = true;
    hasDraggedRef.current = false;
    setIsDraggingState(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: transform.panX,
      panY: transform.panY,
    };
  };

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isDraggingRef.current) return;
      const dx = e.clientX - dragStartRef.current.x;
      const dy = e.clientY - dragStartRef.current.y;
      if (Math.hypot(dx, dy) > 4) {
        hasDraggedRef.current = true;
      }
      setTransform((prev) => ({
        ...prev,
        panX: dragStartRef.current.panX + dx,
        panY: dragStartRef.current.panY + dy,
      }));
    };

    const handleMouseUp = () => {
      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        setIsDraggingState(false);
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, []);

  // Double click resets zoom & pan to initial fit
  const handleDoubleClick = (e) => {
    if (e.target.closest && e.target.closest('.drawer-panel')) return;
    fitGraph();
  };

  // Touch handlers for mobile pan & pinch-zoom
  const handleTouchStart = (e) => {
    if (e.target.closest && e.target.closest('.drawer-panel')) return;

    if (e.touches.length === 1) {
      touchStateRef.current = {
        type: 'pan',
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        panX: transform.panX,
        panY: transform.panY,
      };
    } else if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const rect = containerRef.current ? containerRef.current.getBoundingClientRect() : { left: 0, top: 0 };
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top;

      touchStateRef.current = {
        type: 'pinch',
        dist,
        zoom: transform.zoom,
        midX,
        midY,
        panX: transform.panX,
        panY: transform.panY,
      };
    }
  };

  const handleTouchMove = (e) => {
    if (!touchStateRef.current) return;

    if (e.touches.length === 1 && touchStateRef.current.type === 'pan') {
      const dx = e.touches[0].clientX - touchStateRef.current.x;
      const dy = e.touches[0].clientY - touchStateRef.current.y;
      setTransform((prev) => ({
        ...prev,
        panX: touchStateRef.current.panX + dx,
        panY: touchStateRef.current.panY + dy,
      }));
    } else if (e.touches.length === 2 && touchStateRef.current.type === 'pinch') {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      if (touchStateRef.current.dist > 0) {
        const scaleFactor = dist / touchStateRef.current.dist;
        const newZoom = Math.min(3.0, Math.max(0.4, touchStateRef.current.zoom * scaleFactor));
        const ratio = newZoom / touchStateRef.current.zoom;
        const midX = touchStateRef.current.midX;
        const midY = touchStateRef.current.midY;

        setTransform({
          zoom: newZoom,
          panX: midX - (midX - touchStateRef.current.panX) * ratio,
          panY: midY - (midY - touchStateRef.current.panY) * ratio,
        });
      }
    }
  };

  const handleTouchEnd = () => {
    touchStateRef.current = null;
  };

  // Determine if a link or box is highlighted or dimmed
  const getHighlightStatus = (type, id, claimId = null) => {
    if (!hovered) return 'normal';

    if (hovered.type === 'claim') {
      if (type === 'claim') return hovered.id === id ? 'active' : 'dimmed';
      if (type === 'source') return claimId === hovered.id ? 'active' : 'dimmed';
      if (type === 'link') return claimId === hovered.id ? 'active' : 'dimmed';
    }

    if (hovered.type === 'source') {
      if (type === 'source') return hovered.id === id ? 'active' : 'dimmed';
      if (type === 'claim') return id === claimId ? 'active' : 'dimmed';
      if (type === 'link') return id === hovered.id ? 'active' : 'dimmed';
    }

    return 'normal';
  };

  return (
    <div className="bg-navy-900/90 rounded-2xl border border-navy-750 overflow-hidden shadow-2xl backdrop-blur-sm relative">
      {/* Top Header Bar */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-6 py-4 border-b border-navy-800 bg-navy-950/60">
        <div className="flex items-center gap-2.5">
          <Network className="w-5 h-5 text-rose-500" />
          <div>
            <h2 className="text-lg font-bold text-white tracking-tight">
              Claim-Source Evidence Graph
            </h2>
            <p className="text-xs text-slate-400">
              Direct evidential links: Extracted Claims (Left) connected to Verified Sources (Right)
            </p>
          </div>
        </div>

        {/* Filter Toggles */}
        <div className="flex items-center gap-2.5 flex-wrap self-end sm:self-auto">
          {hiddenClaimsCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAllClaims(!showAllClaims)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                showAllClaims
                  ? 'bg-navy-800 text-slate-200 border-slate-600'
                  : 'bg-navy-850 text-slate-400 border-navy-700 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5 text-slate-400" />
              <span>
                {showAllClaims
                  ? 'Show only claims with evidence'
                  : `Show all claims (${hiddenClaimsCount} hidden)`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setHideNeutral(!hideNeutral)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
              hideNeutral
                ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                : 'bg-navy-850 text-slate-400 border-navy-700 hover:text-slate-200'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{hideNeutral ? 'Showing Contesting Only' : 'Hide Neutral Sources'}</span>
          </button>
        </div>
      </div>

      {/* Hint line & Zoom toolbar bar */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-6 py-2.5 bg-navy-950/80 border-b border-navy-800/80 text-xs">
        {/* Hint line */}
        <div className="flex items-center gap-2 text-slate-400 text-[11px]">
          <span className="w-1.5 h-1.5 rounded-full bg-rose-500/80 inline-block" />
          <span>Scroll to zoom · drag to pan · click a box for details</span>
        </div>

        {/* Zoom Controls Toolbar */}
        <div className="flex items-center gap-1 bg-navy-900 border border-navy-750 p-1 rounded-xl shadow-sm">
          <button
            type="button"
            onClick={() => zoomAtCenter(1.25)}
            className="w-6 h-6 flex items-center justify-center rounded text-slate-300 hover:text-white hover:bg-navy-800 text-xs font-bold transition-colors cursor-pointer"
            title="Zoom in (+)"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => zoomAtCenter(0.8)}
            className="w-6 h-6 flex items-center justify-center rounded text-slate-300 hover:text-white hover:bg-navy-800 text-xs font-bold transition-colors cursor-pointer"
            title="Zoom out (-)"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <div className="w-[1px] h-3.5 bg-navy-800 mx-0.5" />
          <button
            type="button"
            onClick={fitGraph}
            className="px-2 h-6 flex items-center justify-center rounded text-slate-300 hover:text-white hover:bg-navy-800 text-[11px] font-semibold transition-colors cursor-pointer"
            title="Fit graph to viewport"
          >
            <Maximize2 className="w-3 h-3 mr-1 text-slate-400" />
            <span>Fit</span>
          </button>
          <span className="text-[10px] font-mono text-slate-500 px-1 select-none">
            {Math.round(transform.zoom * 100)}%
          </span>
        </div>
      </div>

      {/* Fixed-Height SVG Canvas Container (560px) */}
      <div
        ref={containerRef}
        className={`relative w-full h-[560px] overflow-hidden bg-navy-950 select-none ${
          isDraggingState ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        onMouseDown={handleMouseDown}
        onDoubleClick={handleDoubleClick}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        <svg className="w-full h-full block">
          <defs>
            {/* Soft shadow filter for nodes */}
            <filter id="box-glow" x="-10%" y="-10%" width="120%" height="120%">
              <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#000000" floodOpacity="0.4" />
            </filter>
            <filter id="active-glow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="5" floodColor="#ef4444" floodOpacity="0.5" />
            </filter>
          </defs>

          {/* Transparent background to capture drag/pan events anywhere */}
          <rect id="canvas-bg" width="100%" height="100%" fill="transparent" />

          {/* Pan & Zoom Transform Group */}
          <g transform={`translate(${transform.panX}, ${transform.panY}) scale(${transform.zoom})`}>

          {/* 1. Echo Chamber Envelopes (Dashed containers behind sources) */}
          {layout.claimGroups.map((group) =>
            group.clusterEnvelopes.map((env, eIdx) => (
              <g key={`env_${group.claim.id}_${eIdx}`}>
                <rect
                  x={SOURCE_X - 6}
                  y={env.y}
                  width={SOURCE_WIDTH + 12}
                  height={env.height}
                  rx="10"
                  fill="rgba(239, 68, 68, 0.04)"
                  stroke="#ef4444"
                  strokeWidth="1.2"
                  strokeDasharray="4 4"
                  className="transition-all duration-200"
                />
                <text
                  x={SOURCE_X}
                  y={env.y - 4}
                  fill="#f87171"
                  fontSize="9.5"
                  fontWeight="600"
                  fontFamily="Inter, sans-serif"
                >
                  ⚡ Echo: same origin (counted once)
                </text>
              </g>
            ))
          )}

          {/* 2. Curved Stance Edges */}
          {layout.allLinks.map((link) => {
            const status = getHighlightStatus('link', link.sourceId, link.claimId);
            const isNeutral = link.stance === 'neutral';
            const baseOpacity = isNeutral ? 0.35 : 0.75;
            const opacity = status === 'active' ? 1.0 : status === 'dimmed' ? 0.08 : baseOpacity;
            const strokeWidth = status === 'active' ? link.width + 1.5 : link.width;

            return (
              <path
                key={link.id}
                d={link.pathD}
                fill="none"
                stroke={link.color}
                strokeWidth={strokeWidth}
                strokeOpacity={opacity}
                strokeLinecap="round"
                className="transition-all duration-200"
              />
            );
          })}

          {/* 3. Claim Boxes (Left Column) */}
          {layout.claimGroups.map((group) => {
            const c = group.claim;
            const status = getHighlightStatus('claim', c.id);
            const opacity = status === 'dimmed' ? 0.35 : 1.0;

            return (
              <g
                key={`claim_${c.id}`}
                transform={`translate(${c.x}, ${c.y})`}
                opacity={opacity}
                className="cursor-pointer transition-opacity duration-200"
                onMouseEnter={() => setHovered({ type: 'claim', id: c.id })}
                onMouseLeave={() => setHovered(null)}
                onClick={() => {
                  if (!hasDraggedRef.current) {
                    setSelectedNode({
                      type: 'claim',
                      id: c.id,
                      text: c.text,
                      checkworthy: c.checkworthy,
                      not_checked: c.not_checked,
                      verdict: c.verdict,
                      claimScore: c.claimScore,
                      reasons: c.reasons,
                      color: c.color,
                    });
                  }
                }}
              >
                <title>{`${c.id.toUpperCase()}: ${c.text}`}</title>
                {/* Background Box */}
                <rect
                  width={c.width}
                  height={c.height}
                  rx="10"
                  fill="#0c1324"
                  stroke={status === 'active' ? '#f43f5e' : c.checkworthy ? '#1e2942' : '#172033'}
                  strokeWidth={status === 'active' ? 2 : 1}
                  filter="url(#box-glow)"
                />

                {/* Claim ID & Type */}
                <rect
                  x="12"
                  y="12"
                  width="28"
                  height="18"
                  rx="4"
                  fill="#060a12"
                  stroke="#1e2942"
                  strokeWidth="1"
                />
                <text
                  x="26"
                  y="25"
                  fill="#94a3b8"
                  fontSize="10"
                  fontWeight="bold"
                  fontFamily="monospace"
                  textAnchor="middle"
                >
                  {c.id.toUpperCase()}
                </text>

                {/* Verdict Badge */}
                {c.checkworthy ? (
                  c.not_checked ? (
                    <g transform="translate(48, 12)">
                      <rect
                        width="142"
                        height="18"
                        rx="9"
                        fill="#1e293b"
                        stroke="#334155"
                        strokeWidth="1"
                      />
                      <text
                        x="71"
                        y="13"
                        fill="#94a3b8"
                        fontSize="9"
                        fontWeight="600"
                        fontFamily="Inter, sans-serif"
                        textAnchor="middle"
                      >
                        Not checked (per-run limit)
                      </text>
                    </g>
                  ) : (
                    <g transform="translate(48, 12)">
                      <rect
                        width="80"
                        height="18"
                        rx="9"
                        fill={`${c.color}20`}
                        stroke={c.color}
                        strokeWidth="1"
                      />
                      <text
                        x="40"
                        y="13"
                        fill={c.color}
                        fontSize="9.5"
                        fontWeight="bold"
                        fontFamily="Inter, sans-serif"
                        textAnchor="middle"
                        className="capitalize"
                      >
                        {c.verdict}
                      </text>
                    </g>
                  )
                ) : (
                  <g transform="translate(48, 12)">
                    <rect
                      width="120"
                      height="18"
                      rx="9"
                      fill="#1e293b"
                      stroke="#334155"
                      strokeWidth="1"
                    />
                    <text
                      x="60"
                      y="13"
                      fill="#94a3b8"
                      fontSize="9"
                      fontWeight="600"
                      fontFamily="Inter, sans-serif"
                      textAnchor="middle"
                    >
                      Not fact-checkable
                    </text>
                  </g>
                )}

                {/* Score badge if checkworthy */}
                {c.checkworthy && !c.not_checked && c.claimScore !== null && (
                  <text
                    x={c.width - 14}
                    y="25"
                    fill="#cbd5e1"
                    fontSize="11"
                    fontWeight="bold"
                    fontFamily="monospace"
                    textAnchor="end"
                  >
                    {c.claimScore}
                    <tspan fill="#64748b" fontSize="9" fontWeight="normal">/100</tspan>
                  </text>
                )}

                {/* Shortened Claim Text */}
                {c.checkworthy ? (
                  <text
                    x="12"
                    y="50"
                    fill="#e2e8f0"
                    fontSize="11.5"
                    fontFamily="Inter, sans-serif"
                    fontWeight="500"
                  >
                    "{c.shortText}"
                  </text>
                ) : null}
              </g>
            );
          })}

          {/* 4. Source Boxes & Empty States (Right Column) */}
          {layout.claimGroups.map((group) =>
            group.sourceBoxes.map((s) => {
              if (s.isEmpty) {
                return (
                  <g key={s.id} transform={`translate(${s.x}, ${s.y})`}>
                    <rect
                      width={s.width}
                      height={s.height}
                      rx="8"
                      fill="rgba(15, 23, 42, 0.4)"
                      stroke="#334155"
                      strokeWidth="1"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={s.width / 2}
                      y={s.height / 2 + 4}
                      fill="#64748b"
                      fontSize="11"
                      fontStyle="italic"
                      fontFamily="Inter, sans-serif"
                      textAnchor="middle"
                    >
                      {group.claim.not_checked ? 'Not checked (per-run limit)' : 'No evidence found'}
                    </text>
                  </g>
                );
              }

              const status = getHighlightStatus('source', s.id, s.claimId);
              const isNeutral = s.stance === 'neutral';
              const baseOpacity = isNeutral ? 0.65 : 1.0;
              const opacity = status === 'dimmed' ? 0.35 : status === 'active' ? 1.0 : baseOpacity;
              const stanceColor = STANCE_COLORS[s.stance] || STANCE_COLORS.neutral;
              const credPct = Math.round(s.credibilityScore * 100);

              return (
                <g
                  key={s.id}
                  transform={`translate(${s.x}, ${s.y})`}
                  opacity={opacity}
                  className="cursor-pointer transition-opacity duration-200"
                  onMouseEnter={() => setHovered({ type: 'source', id: s.id, claimId: s.claimId })}
                  onMouseLeave={() => setHovered(null)}
                  onClick={() => {
                    if (!hasDraggedRef.current) {
                      setSelectedNode({
                        type: 'source',
                        id: s.id,
                        domain: s.domain,
                        sourceType: s.sourceType,
                        credibilityScore: s.credibilityScore,
                        credibilityReason: s.credibilityReason,
                        stance: s.stance,
                        stanceReason: s.stanceReason,
                        snippet: s.snippet,
                        url: s.url,
                        title: s.title,
                        isClustered: s.isClustered,
                        claimId: s.claimId,
                      });
                    }
                  }}
                >
                  <title>{`${s.domain} (${s.stance}): ${s.title || s.snippet}`}</title>
                  {/* Background Box */}
                  <rect
                    width={s.width}
                    height={s.height}
                    rx="8"
                    fill="#0f172a"
                    stroke={status === 'active' ? '#f43f5e' : '#1e2942'}
                    strokeWidth={status === 'active' ? 1.8 : 1}
                    filter="url(#box-glow)"
                  />

                  {/* Domain Name */}
                  <text
                    x="12"
                    y="22"
                    fill="#f1f5f9"
                    fontSize="11.5"
                    fontWeight="600"
                    fontFamily="Inter, sans-serif"
                  >
                    {s.domain.length > 22 ? `${s.domain.slice(0, 20)}…` : s.domain}
                  </text>

                  {/* Small source_type badge */}
                  <rect
                    x="12"
                    y="31"
                    width={s.sourceType.length * 6 + 10}
                    height="13"
                    rx="3"
                    fill="#1e293b"
                  />
                  <text
                    x="17"
                    y="40.5"
                    fill="#94a3b8"
                    fontSize="8.5"
                    fontWeight="500"
                    fontFamily="monospace"
                  >
                    {s.sourceType}
                  </text>

                  {/* Credibility mini bar */}
                  <g transform={`translate(${12 + s.sourceType.length * 6 + 18}, 33)`}>
                    <text x="0" y="7" fill="#64748b" fontSize="8" fontFamily="Inter, sans-serif">
                      Cred:
                    </text>
                    <rect x="24" y="1" width="38" height="6" rx="3" fill="#1e293b" />
                    <rect
                      x="24"
                      y="1"
                      width={(38 * credPct) / 100}
                      height="6"
                      rx="3"
                      fill={credPct >= 75 ? '#22c55e' : credPct >= 50 ? '#f59e0b' : '#ef4444'}
                    />
                    <text
                      x="66"
                      y="7"
                      fill="#cbd5e1"
                      fontSize="8"
                      fontFamily="monospace"
                      fontWeight="bold"
                    >
                      {credPct}%
                    </text>
                  </g>

                  {/* Stance Chip on right */}
                  <g transform={`translate(${s.width - 82}, 14)`}>
                    <rect
                      width="72"
                      height="20"
                      rx="10"
                      fill={`${stanceColor}18`}
                      stroke={stanceColor}
                      strokeWidth="1"
                    />
                    <text
                      x="36"
                      y="14"
                      fill={stanceColor}
                      fontSize="9"
                      fontWeight="bold"
                      fontFamily="Inter, sans-serif"
                      textAnchor="middle"
                      className="capitalize"
                    >
                      {s.stance.replace(/_/g, ' ')}
                    </text>
                  </g>
                </g>
              );
            })
          )}
          </g>
        </svg>

        {/* Side Panel Drawer for Node Details */}
        {selectedNode && (
          <div className="drawer-panel absolute top-0 right-0 bottom-0 w-80 md:w-96 bg-navy-900/95 border-l border-navy-750 p-5 shadow-2xl backdrop-blur-md overflow-y-auto z-20 space-y-4 animate-in slide-in-from-right duration-200">
            <div className="flex items-center justify-between border-b border-navy-800 pb-3">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-navy-950 text-slate-300 border border-navy-800">
                  {selectedNode.type === 'claim' ? 'CLAIM INSPECTION' : 'SOURCE INSPECTION'}
                </span>
                {selectedNode.type === 'claim' && selectedNode.checkworthy && (
                  <span
                    className="text-xs font-bold px-2.5 py-0.5 rounded-full border capitalize"
                    style={{
                      borderColor: selectedNode.not_checked ? '#64748b' : selectedNode.color,
                      color: selectedNode.not_checked ? '#94a3b8' : selectedNode.color,
                      backgroundColor: selectedNode.not_checked ? '#1e293b' : `${selectedNode.color}15`,
                    }}
                  >
                    {selectedNode.not_checked ? 'Not checked (per-run limit)' : selectedNode.verdict.replace(/_/g, ' ')}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedNode(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-navy-800 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* CLAIM INSPECTION DETAILS */}
            {selectedNode.type === 'claim' && (
              <div className="space-y-4">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block mb-1">
                    Full Claim Statement
                  </span>
                  <p className="text-sm font-medium text-slate-100 leading-snug">
                    "{selectedNode.text}"
                  </p>
                </div>

                {selectedNode.checkworthy ? (
                  selectedNode.not_checked ? (
                    <div className="p-2.5 rounded-xl bg-navy-950 border border-navy-800 text-xs text-slate-400">
                      Not checked (per-run limit)
                    </div>
                  ) : (
                    <div className="p-3 rounded-xl bg-navy-950 border border-navy-800 flex items-center justify-between">
                      <span className="text-xs text-slate-400 font-medium">Claim Score</span>
                      <span className="text-lg font-bold font-mono text-slate-200">
                        {selectedNode.claimScore} <span className="text-xs text-slate-500 font-normal">/ 100</span>
                      </span>
                    </div>
                  )
                ) : (
                  <div className="p-2.5 rounded-xl bg-navy-950 border border-navy-800 text-xs text-slate-400">
                    Not fact-checkable (opinion or call to action)
                  </div>
                )}

                {selectedNode.reasons && selectedNode.reasons.length > 0 && (
                  <div className="space-y-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                      Verdict Rationale
                    </span>
                    <ul className="space-y-1.5 text-xs text-slate-300">
                      {selectedNode.reasons.map((r, i) => (
                        <li key={i} className="p-2.5 rounded-lg bg-navy-950/60 border border-navy-800/60 leading-relaxed">
                          {r}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* SOURCE INSPECTION DETAILS */}
            {selectedNode.type === 'source' && (
              <div className="space-y-4">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-base font-bold text-white tracking-tight">
                      {selectedNode.domain}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-navy-850 text-slate-400 border border-navy-750 uppercase font-mono">
                      {selectedNode.sourceType}
                    </span>
                  </div>
                  {selectedNode.isClustered && (
                    <span className="inline-block text-[10px] font-bold text-rose-300 bg-rose-950/50 border border-rose-800/50 px-2 py-0.5 rounded">
                      Echo: shares cluster origin (counted once)
                    </span>
                  )}
                </div>

                {/* Credibility */}
                <div className="p-3 rounded-xl bg-navy-950 border border-navy-800 space-y-1.5">
                  <div className="flex justify-between items-center text-xs">
                    <span className="text-slate-400">Domain Credibility</span>
                    <span className="font-mono font-bold text-slate-200">
                      {Math.round(selectedNode.credibilityScore * 100)}%
                    </span>
                  </div>
                  <div className="w-full h-2 bg-navy-800 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        selectedNode.credibilityScore >= 0.75
                          ? 'bg-emerald-500'
                          : selectedNode.credibilityScore >= 0.5
                          ? 'bg-amber-500'
                          : 'bg-rose-500'
                      }`}
                      style={{ width: `${selectedNode.credibilityScore * 100}%` }}
                    />
                  </div>
                  {selectedNode.credibilityReason && (
                    <p className="text-[11px] text-slate-400 mt-1 italic leading-tight">
                      {selectedNode.credibilityReason}
                    </p>
                  )}
                </div>

                {/* Stance & Rationale */}
                <div className="p-3 rounded-xl bg-navy-950 border border-navy-800 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] text-slate-400 uppercase">
                      Linked to Claim {selectedNode.claimId?.toUpperCase()}
                    </span>
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full capitalize"
                      style={{
                        color: STANCE_COLORS[selectedNode.stance],
                        backgroundColor: `${STANCE_COLORS[selectedNode.stance]}20`,
                      }}
                    >
                      {selectedNode.stance.replace(/_/g, ' ')}
                    </span>
                  </div>

                  {selectedNode.stanceReason && (
                    <p className="text-slate-300 leading-normal">
                      <span className="font-semibold text-slate-200">Stance explanation:</span>{' '}
                      {selectedNode.stanceReason}
                    </p>
                  )}

                  {selectedNode.snippet && (
                    <div className="pt-1">
                      <span className="text-[10px] text-slate-500 uppercase font-bold block mb-1">
                        Evidence Snippet
                      </span>
                      <p className="text-slate-400 italic bg-navy-900 p-2.5 rounded border border-navy-800 leading-relaxed text-[11px]">
                        "{selectedNode.snippet}"
                      </p>
                    </div>
                  )}

                  {selectedNode.url && (
                    <a
                      href={selectedNode.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-rose-400 hover:text-rose-300 font-medium transition-colors pt-2"
                    >
                      <span>Open primary source article</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Compact Legend Row Below Graph */}
      <div className="px-6 py-3.5 border-t border-navy-800 bg-navy-950/70 flex flex-wrap items-center justify-between gap-4 text-xs">
        {/* Left: Verdict chips */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <span className="text-slate-500 font-semibold text-[11px] uppercase tracking-wider">
            Verdicts:
          </span>
          <span className="flex items-center gap-1 text-[11px] text-emerald-300">
            <span className="w-2 h-2 rounded-full bg-emerald-500" /> Supported
          </span>
          <span className="flex items-center gap-1 text-[11px] text-amber-300">
            <span className="w-2 h-2 rounded-full bg-amber-500" /> Overstated / Mixed
          </span>
          <span className="flex items-center gap-1 text-[11px] text-orange-300">
            <span className="w-2 h-2 rounded-full bg-orange-500" /> Disputed
          </span>
          <span className="flex items-center gap-1 text-[11px] text-rose-300">
            <span className="w-2 h-2 rounded-full bg-rose-500" /> Contradicted
          </span>
          <span className="flex items-center gap-1 text-[11px] text-slate-400">
            <span className="w-2 h-2 rounded-full bg-slate-500" /> Unverified
          </span>
        </div>

        {/* Right: Edge stances & Echo */}
        <div className="flex items-center gap-3 flex-wrap">
          <span className="text-slate-500 font-semibold text-[11px] uppercase tracking-wider">
            Lines:
          </span>
          <span className="flex items-center gap-1 text-[11px] text-emerald-400">
            <span className="w-3.5 h-0.5 bg-emerald-500" /> Supports
          </span>
          <span className="flex items-center gap-1 text-[11px] text-blue-400">
            <span className="w-3.5 h-0.5 bg-blue-500" /> Partial
          </span>
          <span className="flex items-center gap-1 text-[11px] text-rose-400">
            <span className="w-3.5 h-0.5 bg-rose-500" /> Contradicts
          </span>
          <span className="flex items-center gap-1 text-[11px] text-slate-400">
            <span className="w-3.5 h-0.5 bg-slate-500" /> Neutral
          </span>
          <span className="flex items-center gap-1 text-[11px] text-rose-300 font-semibold border border-dashed border-rose-500/60 px-1.5 py-0.5 rounded bg-rose-950/30">
            Echo: same origin
          </span>
        </div>
      </div>
    </div>
  );
}
