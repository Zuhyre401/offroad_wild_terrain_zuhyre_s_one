import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Compass,
  EyeOff,
  GripHorizontal,
  Map as MapIcon,
  Maximize2,
  Minimize2,
  Navigation,
  ZoomIn,
} from 'lucide-react';
import {
  BRIDGE_SPECS,
  getRiverCenterX,
  HALF_WORLD,
  MOUNTAIN_TRAIL_WAYPOINTS,
  TRAIL_ROUTES,
  WATERFALL_SPEC,
  WORLD_SIZE,
} from '../../terrain/TerrainSampler';
import { HIGHLAND_LANDMARKS } from '../../missions/locations';
import { MissionRuntimeSnapshot } from '../../missions/types';
import { buildTopoCanvases, CustomWaypoint } from './HighlandTopoMap';

interface FloatingMiniMapProps {
  posX: number;
  posZ: number;
  headingDeg: number;
  altitudeM: number;
  missionSnapshot: MissionRuntimeSnapshot;
  customWaypoint: CustomWaypoint | null;
  discoveredLocationIds: string[];
  variant: 'desktop' | 'mobile';
  isTablet?: boolean;
  ultraCompact?: boolean;
  defaultCollapsed?: boolean;
  onSwapSide?: () => void;
  onOpenFullMap: () => void;
}

const ZOOM_PRESETS = [
  { label: '1x', pxPerMeter: 0.16 },
  { label: '2x', pxPerMeter: 0.3 },
  { label: '0.5x', pxPerMeter: 0.09 },
];

function fmtDist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m}m`;
}

export const FloatingMiniMap: React.FC<FloatingMiniMapProps> = React.memo(({
  posX,
  posZ,
  headingDeg,
  altitudeM,
  missionSnapshot,
  customWaypoint,
  discoveredLocationIds,
  variant,
  isTablet = false,
  ultraCompact = false,
  defaultCollapsed = false,
  onSwapSide,
  onOpenFullMap,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [expandedSize, setExpandedSize] = useState(false);
  const [headingUp, setHeadingUp] = useState(false);
  const [zoomIdx, setZoomIdx] = useState(0);

  useEffect(() => {
    setCollapsed(defaultCollapsed);
    if (defaultCollapsed) setExpandedSize(false);
  }, [defaultCollapsed]);

  // Draggable offset for desktop floating window
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const dragStateRef = useRef<{
    pointerId: number;
    startClientX: number;
    startClientY: number;
    origX: number;
    origY: number;
  } | null>(null);

  const topoCanvases = useMemo(() => buildTopoCanvases(), []);

  const mapSize =
    variant === 'desktop'
      ? expandedSize
        ? 220
        : 156
      : isTablet
        ? expandedSize
          ? 148
          : 108
        : ultraCompact
          ? 74
          : expandedSize
            ? 108
            : 82;

  const scale = ZOOM_PRESETS[zoomIdx].pxPerMeter;

  const summitWp = MOUNTAIN_TRAIL_WAYPOINTS[MOUNTAIN_TRAIL_WAYPOINTS.length - 1];
  const distToSummit = Math.round(Math.hypot(summitWp.x - posX, summitWp.z - posZ));
  const customWpDist = customWaypoint
    ? Math.round(Math.hypot(customWaypoint.x - posX, customWaypoint.z - posZ))
    : 0;

  useEffect(() => {
    if (collapsed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(mapSize * dpr);
    canvas.height = Math.round(mapSize * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = mapSize;
    const h = mapSize;
    const cx = w / 2;
    const cy = h / 2;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Base dark slate background
    ctx.fillStyle = '#0d100e';
    ctx.fillRect(0, 0, w, h);

    const worldMapPx = WORLD_SIZE * scale;
    const playerNormX = (HALF_WORLD - posX) / WORLD_SIZE;
    const playerNormY = (HALF_WORLD - posZ) / WORLD_SIZE;

    ctx.save();
    ctx.translate(cx, cy);
    if (headingUp) {
      ctx.rotate((-headingDeg * Math.PI) / 180);
    }

    // Draw cached topographic relief centered on vehicle
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      topoCanvases.relief,
      -playerNormX * worldMapPx,
      -playerNormY * worldMapPx,
      worldMapPx,
      worldMapPx,
    );

    const toLocal = (wx: number, wz: number): [number, number] => [
      -(wx - posX) * scale,
      -(wz - posZ) * scale,
    ];

    // River overlay across 2048m valley
    ctx.strokeStyle = 'rgba(72, 168, 194, 0.72)';
    ctx.lineWidth = Math.max(2, 12 * scale);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let z = -850; z <= 850; z += 24) {
      const rx = getRiverCenterX(z);
      const [lx, ly] = toLocal(rx, z);
      if (z === -850) ctx.moveTo(lx, ly);
      else ctx.lineTo(lx, ly);
    }
    ctx.stroke();

    // Waterfall tarn & pool highlight
    const [utx, uty] = toLocal(WATERFALL_SPEC.upperLakeX, WATERFALL_SPEC.upperLakeZ);
    const [plx, ply] = toLocal(WATERFALL_SPEC.poolX, WATERFALL_SPEC.poolZ);
    ctx.fillStyle = 'rgba(72, 168, 194, 0.72)';
    ctx.beginPath();
    ctx.arc(utx, uty, Math.max(3, WATERFALL_SPEC.upperLakeRadius * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(plx, ply, Math.max(2.5, WATERFALL_SPEC.poolRadius * scale), 0, Math.PI * 2);
    ctx.fill();

    // All 4 connected off-road trail routes
    for (const route of TRAIL_ROUTES) {
      ctx.strokeStyle = 'rgba(222, 182, 114, 0.9)';
      ctx.lineWidth = Math.max(1.5, 6 * scale);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      route.waypoints.forEach((wp, i) => {
        const [lx, ly] = toLocal(wp.x, wp.z);
        if (i === 0) ctx.moveTo(lx, ly);
        else ctx.lineTo(lx, ly);
      });
      ctx.stroke();
    }

    // Timber bridge icons
    for (const b of BRIDGE_SPECS) {
      const [bx, by] = toLocal(b.x, b.z);
      ctx.fillStyle = '#c28b4e';
      ctx.fillRect(bx - Math.max(4, b.length * scale * 0.5), by - Math.max(2, b.width * scale * 0.5), Math.max(8, b.length * scale), Math.max(4, b.width * scale));
    }

    // Landmarks markers
    HIGHLAND_LANDMARKS.forEach((lm) => {
      const [lx, ly] = toLocal(lm.x, lm.z);
      if (Math.abs(lx) > cx + 10 || Math.abs(ly) > cy + 10) return;
      const discovered = discoveredLocationIds.includes(lm.id);
      ctx.fillStyle = '#101311';
      ctx.beginPath();
      ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = discovered ? '#A5C96B' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(lx, ly, 2.7, 0, Math.PI * 2);
      ctx.fill();
    });

    // Helper to clamp marker onto radar edge when out of view
    const clampToEdge = (lx: number, ly: number, pad = 9): [number, number] => {
      const maxR = Math.min(cx, cy) - pad;
      const dist = Math.hypot(lx, ly);
      if (dist <= maxR || dist < 1e-4) return [lx, ly];
      return [(lx / dist) * maxR, (ly / dist) * maxR];
    };

    // Active Mission objective
    if (missionSnapshot.active) {
      const [mx, my] = toLocal(missionSnapshot.nextCheckpointX, missionSnapshot.nextCheckpointZ);
      const [ex, ey] = clampToEdge(mx, my);
      ctx.strokeStyle = 'rgba(165, 201, 107, 0.75)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#101311';
      ctx.beginPath();
      ctx.arc(ex, ey, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#A5C96B';
      ctx.beginPath();
      ctx.arc(ex, ey, 4.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (!customWaypoint) {
      const [sx, sy] = toLocal(summitWp.x, summitWp.z);
      const [ex, ey] = clampToEdge(sx, sy);
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.arc(ex, ey, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Custom GPS waypoint
    if (customWaypoint) {
      const [wx, wy] = toLocal(customWaypoint.x, customWaypoint.z);
      const [ex, ey] = clampToEdge(wx, wy);
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.8)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(ex, ey);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#101311';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ex, ey - 5.5);
      ctx.lineTo(ex + 5, ey);
      ctx.lineTo(ex, ey + 5.5);
      ctx.lineTo(ex - 5, ey);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // Subtle radar range ring
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.min(cx, cy) * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    // Player directional sight cone & center vehicle arrow
    const arrowAngle = headingUp ? 0 : (headingDeg * Math.PI) / 180;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(arrowAngle);

    const coneGrad = ctx.createRadialGradient(0, -10, 1, 0, -10, 22);
    coneGrad.addColorStop(0, 'rgba(165, 201, 107, 0.34)');
    coneGrad.addColorStop(1, 'rgba(165, 201, 107, 0)');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-10, -24);
    ctx.lineTo(10, -24);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#101311';
    ctx.beginPath();
    ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#A5C96B';
    ctx.strokeStyle = '#F3F4EF';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 2.5);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Floating North badge position
    if (headingUp) {
      const nAngle = (-headingDeg * Math.PI) / 180 - Math.PI / 2;
      const nR = Math.min(cx, cy) - 11;
      const nx = cx + Math.cos(nAngle) * nR;
      const ny = cy + Math.sin(nAngle) * nR;
      ctx.fillStyle = 'rgba(16, 19, 17, 0.85)';
      ctx.beginPath();
      ctx.arc(nx, ny, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#A5C96B';
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('N', nx, ny + 0.5);
    }

    ctx.restore();
  }, [
    collapsed,
    mapSize,
    scale,
    posX,
    posZ,
    headingDeg,
    headingUp,
    missionSnapshot.active,
    missionSnapshot.nextCheckpointX,
    missionSnapshot.nextCheckpointZ,
    customWaypoint,
    discoveredLocationIds,
    topoCanvases,
    summitWp.x,
    summitWp.z,
  ]);

  const handleDragDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (variant !== 'desktop') return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStateRef.current = {
      pointerId: e.pointerId,
      startClientX: e.clientX,
      startClientY: e.clientY,
      origX: dragOffset.x,
      origY: dragOffset.y,
    };
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current || dragStateRef.current.pointerId !== e.pointerId) return;
    const dx = e.clientX - dragStateRef.current.startClientX;
    const dy = e.clientY - dragStateRef.current.startClientY;
    setDragOffset({
      x: Math.max(-40, Math.min(window.innerWidth - 280, dragStateRef.current.origX + dx)),
      y: Math.max(-(window.innerHeight - 280), Math.min(40, dragStateRef.current.origY + dy)),
    });
  };

  const handleDragUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragStateRef.current || dragStateRef.current.pointerId !== e.pointerId) return;
    dragStateRef.current = null;
  };

  if (collapsed) {
    return (
      <button
        type="button"
        onClick={() => (ultraCompact ? onOpenFullMap() : setCollapsed(false))}
        aria-label={ultraCompact ? 'Open expedition map' : 'Show mini radar'}
        className={`pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#101311]/72 px-2.5 text-[11px] font-semibold text-[#F3F4EF] active:scale-95 cursor-pointer ${
          variant === 'mobile' ? 'min-h-[44px]' : 'h-10'
        }`}
      >
        <MapIcon className="h-3.5 w-3.5 text-[#A5C96B]" />
        <span>Radar</span>
        <span className="font-mono-num text-[10px] text-[#A5C96B]">
          {missionSnapshot.active
            ? fmtDist(missionSnapshot.distanceToNextM)
            : customWaypoint
              ? fmtDist(customWpDist)
              : fmtDist(distToSummit)}
        </span>
      </button>
    );
  }

  return (
    <div
      className={`pointer-events-auto flex flex-col rounded-xl border border-white/[0.14] shadow-xl ${
        variant === 'mobile' ? 'bg-[#101311]/72 p-1.5' : 'bg-[#101311]/92 p-2 shadow-2xl'
      }`}
      style={
        variant === 'desktop'
          ? { transform: `translate(${dragOffset.x}px, ${dragOffset.y}px)` }
          : undefined
      }
    >
      {/* Floating Header Bar: Drag Grip + Controls */}
      <div className="mb-1.5 flex items-center justify-between gap-1">
        <div
          onPointerDown={handleDragDown}
          onPointerMove={handleDragMove}
          onPointerUp={handleDragUp}
          onPointerCancel={handleDragUp}
          onDoubleClick={() => setDragOffset({ x: 0, y: 0 })}
          title={variant === 'desktop' ? 'Drag to reposition · Double-click to reset' : undefined}
          className={`flex items-center gap-1 text-[10px] font-bold tracking-wider text-[#A5C96B] select-none ${
            variant === 'desktop' ? 'cursor-grab active:cursor-grabbing touch-none pr-1' : ''
          }`}
        >
          {variant === 'desktop' && <GripHorizontal className="h-3 w-3 text-[#A3AAA0]" />}
          <span className="font-mono-num">
            {variant === 'mobile' && !isTablet ? `${altitudeM}m` : `${headingUp ? 'HDG' : 'N-UP'} · ${altitudeM}m`}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoomIdx((i) => (i + 1) % ZOOM_PRESETS.length)}
            title="Cycle radar zoom"
            aria-label="Cycle floating map zoom"
            className="flex h-7 min-w-[28px] items-center justify-center gap-0.5 rounded border border-white/12 bg-[#181D19] px-1 text-[10px] font-mono-num font-semibold text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
          >
            <ZoomIn className="h-2.5 w-2.5 text-[#A5C96B]" />
            <span>{ZOOM_PRESETS[zoomIdx].label}</span>
          </button>

          {(variant === 'desktop' || isTablet) && (
            <button
              type="button"
              onClick={() => setHeadingUp((v) => !v)}
              title={headingUp ? 'Switch to North-Up' : 'Switch to Heading-Up'}
              aria-label="Toggle map orientation"
              className={`flex h-7 w-7 items-center justify-center rounded border transition-colors cursor-pointer ${
                headingUp
                  ? 'border-[#A5C96B]/60 bg-[#182018] text-[#A5C96B]'
                  : 'border-white/12 bg-[#181D19] text-[#A3AAA0] hover:text-[#F3F4EF]'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
            </button>
          )}

          {!ultraCompact && (variant === 'desktop' || isTablet) && (
            <button
              type="button"
              onClick={() => setExpandedSize((v) => !v)}
              title={expandedSize ? 'Shrink floating map' : 'Enlarge floating map'}
              aria-label={expandedSize ? 'Shrink floating map' : 'Enlarge floating map'}
              className="flex h-7 w-7 items-center justify-center rounded border border-white/12 bg-[#181D19]/80 text-[#A3AAA0] hover:border-[#A5C96B] hover:text-[#F3F4EF] cursor-pointer"
            >
              {expandedSize ? (
                <Minimize2 className="h-3 w-3" />
              ) : (
                <Maximize2 className="h-3 w-3" />
              )}
            </button>
          )}

          {onSwapSide && (variant === 'desktop' || isTablet) && (
            <button
              type="button"
              onClick={onSwapSide}
              title="Move map to opposite side"
              aria-label="Move map to opposite side"
              className="flex h-7 w-7 items-center justify-center rounded border border-white/12 bg-[#181D19] text-[#A3AAA0] hover:border-[#A5C96B] hover:text-[#F3F4EF] cursor-pointer"
            >
              <ArrowLeftRight className="h-3 w-3" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed(true)}
            title="Hide floating map"
            aria-label="Hide floating map"
            className="flex h-7 w-7 items-center justify-center rounded border border-white/12 bg-[#181D19] text-[#A3AAA0] hover:border-white/30 hover:text-[#F3F4EF] cursor-pointer"
          >
            <EyeOff className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Live Topographic Canvas (tap/click to open fullscreen map) */}
      <button
        type="button"
        onClick={onOpenFullMap}
        title="Open Full Expedition Map (N)"
        className="relative overflow-hidden rounded border border-white/[0.1] bg-[#0d100e] cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#A5C96B]"
        style={{ width: `${mapSize}px`, height: `${mapSize}px` }}
      >
        <canvas
          ref={canvasRef}
          className="block h-full w-full"
        />
        {!headingUp && (
          <span className="pointer-events-none absolute left-1.5 top-1 rounded bg-[#101311]/78 px-1 text-[9px] font-mono-num font-bold text-[#A5C96B]">
            N
          </span>
        )}
        <span className="pointer-events-none absolute right-1.5 bottom-1 rounded bg-[#101311]/82 px-1.5 py-0.5 text-[9px] font-semibold text-[#F3F4EF]">
          {variant === 'desktop' ? 'FULL (N)' : 'MAP'}
        </span>
      </button>

      {/* Live Distance Footer */}
      <div className="mt-1.5 flex items-center justify-between gap-2 px-0.5 text-[10px]">
        <span className="flex items-center gap-1 text-[#A5C96B] min-w-0">
          <Navigation className="h-2.5 w-2.5 shrink-0" />
          <span className="truncate">
            {missionSnapshot.active
              ? 'Objective'
              : customWaypoint
                ? 'GPS Pin'
                : 'Summit'}
          </span>
        </span>
        <span className="font-mono-num shrink-0 font-bold text-[#F3F4EF]">
          {missionSnapshot.active
            ? fmtDist(missionSnapshot.distanceToNextM)
            : customWaypoint
              ? fmtDist(customWpDist)
              : fmtDist(distToSummit)}
        </span>
      </div>
    </div>
  );
});
