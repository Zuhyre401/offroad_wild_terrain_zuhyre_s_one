import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Layers,
  LocateFixed,
  MapPin,
  Mountain,
  Navigation,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BRIDGE_SPECS,
  getRiverCenterX,
  getRiverDistance,
  getTerrainHeight,
  getTerrainNormal,
  getTerrainSurfaceType,
  getWaterSurfaceLevelAt,
  HALF_WORLD,
  SURFACE_FRICTION_PARAMS,
  TRAIL_ROUTES,
  WATER_LEVEL,
  WATERFALL_SPEC,
  WORLD_SIZE,
} from '../../terrain/TerrainSampler';
import {
  getLandmarkElevationAndSlope,
  HIGHLAND_LANDMARKS,
  HighlandLandmark,
} from '../../missions/locations';

export interface CustomWaypoint {
  x: number;
  z: number;
  label: string;
}

export interface MapPlayerPosition {
  x: number;
  z: number;
  headingDeg: number;
  altitudeM: number;
  speedKmh: number;
  locationLabel: string;
}

export interface MapMissionOverlay {
  active: boolean;
  title: string;
  nextCheckpointLabel: string;
  nextCheckpointX: number;
  nextCheckpointZ: number;
  distanceToNextM: number;
}

interface HighlandTopoMapProps {
  playerPos?: MapPlayerPosition | null;
  discoveredLocationIds: string[];
  missionOverlay?: MapMissionOverlay | null;
  customWaypoint: CustomWaypoint | null;
  onSetCustomWaypoint: (wp: CustomWaypoint | null) => void;
  compact?: boolean;
}

export const TOPO_RES = 256;
let cachedReliefCanvas: HTMLCanvasElement | null = null;
let cachedFlatCanvas: HTMLCanvasElement | null = null;

function worldToNorm(wx: number, wz: number): { nx: number; ny: number } {
  return {
    nx: (HALF_WORLD - wx) / WORLD_SIZE,
    ny: (HALF_WORLD - wz) / WORLD_SIZE,
  };
}

function normToWorld(nx: number, ny: number): { wx: number; wz: number } {
  return {
    wx: HALF_WORLD - nx * WORLD_SIZE,
    wz: HALF_WORLD - ny * WORLD_SIZE,
  };
}

function getBaseRgb(
  surface: ReturnType<typeof getTerrainSurfaceType>,
  h: number,
  wx: number,
  wz: number,
): [number, number, number] {
  const waterSurfaceY = getWaterSurfaceLevelAt(wx, wz);
  if (waterSurfaceY !== null && h < waterSurfaceY) {
    const depth = Math.min(1, (waterSurfaceY - h) / 2.2);
    return [
      Math.round(56 - depth * 18),
      Math.round(122 - depth * 28),
      Math.round(142 - depth * 24),
    ];
  }
  switch (surface) {
    case 'asphalt':
      return [68, 74, 70];
    case 'mud':
      return [78, 63, 45];
    case 'sand':
      return [154, 138, 102];
    case 'dirt':
      return [122, 95, 65];
    case 'gravel':
      return [108, 110, 100];
    case 'snow':
      return [205, 214, 218];
    case 'rock':
      return [88, 92, 92];
    case 'grass':
    default:
      return [62, 86, 53];
  }
}

export function buildTopoCanvases(): { relief: HTMLCanvasElement; flat: HTMLCanvasElement } {
  if (cachedReliefCanvas && cachedFlatCanvas) {
    return { relief: cachedReliefCanvas, flat: cachedFlatCanvas };
  }

  const relief = document.createElement('canvas');
  relief.width = TOPO_RES;
  relief.height = TOPO_RES;
  const rCtx = relief.getContext('2d')!;

  const flat = document.createElement('canvas');
  flat.width = TOPO_RES;
  flat.height = TOPO_RES;
  const fCtx = flat.getContext('2d')!;

  const rImg = rCtx.createImageData(TOPO_RES, TOPO_RES);
  const fImg = fCtx.createImageData(TOPO_RES, TOPO_RES);
  const heights = new Float32Array(TOPO_RES * TOPO_RES);

  const cellMeters = WORLD_SIZE / TOPO_RES;

  for (let iy = 0; iy < TOPO_RES; iy++) {
    const ny = (iy + 0.5) / TOPO_RES;
    const wz = HALF_WORLD - ny * WORLD_SIZE;
    for (let ix = 0; ix < TOPO_RES; ix++) {
      const nx = (ix + 0.5) / TOPO_RES;
      const wx = HALF_WORLD - nx * WORLD_SIZE;
      heights[iy * TOPO_RES + ix] = getTerrainHeight(wx, wz);
    }
  }

  for (let iy = 0; iy < TOPO_RES; iy++) {
    const ny = (iy + 0.5) / TOPO_RES;
    const wz = HALF_WORLD - ny * WORLD_SIZE;
    const iyPrev = Math.max(0, iy - 1);
    const iyNext = Math.min(TOPO_RES - 1, iy + 1);

    for (let ix = 0; ix < TOPO_RES; ix++) {
      const idx = iy * TOPO_RES + ix;
      const nx = (ix + 0.5) / TOPO_RES;
      const wx = HALF_WORLD - nx * WORLD_SIZE;

      const ixPrev = Math.max(0, ix - 1);
      const ixNext = Math.min(TOPO_RES - 1, ix + 1);

      const h = heights[idx];
      const hL = heights[iy * TOPO_RES + ixPrev];
      const hR = heights[iy * TOPO_RES + ixNext];
      const hU = heights[iyPrev * TOPO_RES + ix];
      const hD = heights[iyNext * TOPO_RES + ix];

      const surface = getTerrainSurfaceType(wx, wz);
      const [br, bg, bb] = getBaseRgb(surface, h, wx, wz);

      // Compute directional hillshade using canvas slope vector
      const dhdx = (hR - hL) / (2 * cellMeters);
      const dhdy = (hD - hU) / (2 * cellMeters);
      const invLen = 1 / Math.sqrt(dhdx * dhdx + dhdy * dhdy + 1);
      const nxSlope = -dhdx * invLen;
      const nySlope = -dhdy * invLen;
      const nzSlope = invLen;
      // Northwest illumination vector
      const lightDot = nxSlope * -0.58 + nySlope * -0.52 + nzSlope * 0.63;
      const shade = 0.62 + Math.max(0, lightDot) * 0.62;

      // Topographic contour isolines every 10m (stronger every 30m)
      const band10 = Math.floor(h / 10);
      const isContour10 =
        Math.floor(hR / 10) !== band10 ||
        Math.floor(hD / 10) !== band10;
      const band30 = Math.floor(h / 30);
      const isContour30 =
        Math.floor(hR / 30) !== band30 ||
        Math.floor(hD / 30) !== band30;

      const contourFactor = isContour30 ? 0.66 : isContour10 ? 0.84 : 1.0;

      const p = idx * 4;
      rImg.data[p] = Math.min(255, Math.max(0, Math.round(br * shade * contourFactor)));
      rImg.data[p + 1] = Math.min(255, Math.max(0, Math.round(bg * shade * contourFactor)));
      rImg.data[p + 2] = Math.min(255, Math.max(0, Math.round(bb * shade * contourFactor)));
      rImg.data[p + 3] = 255;

      fImg.data[p] = br;
      fImg.data[p + 1] = bg;
      fImg.data[p + 2] = bb;
      fImg.data[p + 3] = 255;
    }
  }

  rCtx.putImageData(rImg, 0, 0);
  fCtx.putImageData(fImg, 0, 0);
  cachedReliefCanvas = relief;
  cachedFlatCanvas = flat;
  return { relief, flat };
}

function getBearingDeg(fromX: number, fromZ: number, toX: number, toZ: number): number {
  const rad = Math.atan2(-(toX - fromX), toZ - fromZ);
  return (Math.round((rad * 180) / Math.PI) + 360) % 360;
}

function getCardinal(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

interface InspectedPoint {
  x: number;
  z: number;
  altitudeM: number;
  slopeDeg: number;
  surfaceLabel: string;
  landmark?: HighlandLandmark;
}

export const HighlandTopoMap: React.FC<HighlandTopoMapProps> = ({
  playerPos,
  discoveredLocationIds,
  missionOverlay,
  customWaypoint,
  onSetCustomWaypoint,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const initialFocus = playerPos
    ? worldToNorm(playerPos.x, playerPos.z)
    : worldToNorm(40, 55);

  const [centerNorm, setCenterNorm] = useState<{ nx: number; ny: number }>(initialFocus);
  const [zoom, setZoom] = useState<number>(compact ? 1.15 : 1.35);
  const [showRelief, setShowRelief] = useState(true);
  const [showTrail, setShowTrail] = useState(true);
  const [showLandmarks, setShowLandmarks] = useState(true);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(
    HIGHLAND_LANDMARKS[0].id,
  );
  const [inspectedPoint, setInspectedPoint] = useState<InspectedPoint | null>(null);
  const [canvasSize, setCanvasSize] = useState<{ w: number; h: number }>({ w: 720, h: 480 });

  // Multi-touch / mouse pan+pinch refs
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const prevPinchDistRef = useRef<number | null>(null);

  const topoCanvases = useMemo(() => buildTopoCanvases(), []);

  const landmarkMeta = useMemo(
    () =>
      HIGHLAND_LANDMARKS.map((lm) => ({
        ...lm,
        ...getLandmarkElevationAndSlope(lm),
        discovered: discoveredLocationIds.includes(lm.id),
      })),
    [discoveredLocationIds],
  );

  // Sync initial selected inspection
  useEffect(() => {
    if (!inspectedPoint && selectedLandmarkId) {
      const lm = landmarkMeta.find((l) => l.id === selectedLandmarkId);
      if (lm) {
        setInspectedPoint({
          x: lm.x,
          z: lm.z,
          altitudeM: lm.altitudeM,
          slopeDeg: lm.slopeDeg,
          surfaceLabel: SURFACE_FRICTION_PARAMS[getTerrainSurfaceType(lm.x, lm.z)].label,
          landmark: lm,
        });
      }
    }
  }, [inspectedPoint, selectedLandmarkId, landmarkMeta]);

  // Observe container dimensions cleanly
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 40 && rect.height > 40) {
        setCanvasSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const getMapMetrics = useCallback(() => {
    const minDim = Math.min(canvasSize.w, canvasSize.h);
    const mapPx = minDim * zoom;
    const originX = canvasSize.w / 2 - centerNorm.nx * mapPx;
    const originY = canvasSize.h / 2 - centerNorm.ny * mapPx;
    return { mapPx, originX, originY };
  }, [canvasSize.w, canvasSize.h, zoom, centerNorm.nx, centerNorm.ny]);

  const worldToScreen = useCallback(
    (wx: number, wz: number): [number, number] => {
      const { mapPx, originX, originY } = getMapMetrics();
      const { nx, ny } = worldToNorm(wx, wz);
      return [originX + nx * mapPx, originY + ny * mapPx];
    },
    [getMapMetrics],
  );

  const screenToWorld = useCallback(
    (sx: number, sy: number): { wx: number; wz: number } => {
      const { mapPx, originX, originY } = getMapMetrics();
      const nx = (sx - originX) / mapPx;
      const ny = (sy - originY) / mapPx;
      return normToWorld(nx, ny);
    },
    [getMapMetrics],
  );

  // Draw topographic canvas & overlays
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(canvasSize.w * dpr);
    canvas.height = Math.round(canvasSize.h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Outer map frame background
    ctx.fillStyle = '#0d100e';
    ctx.fillRect(0, 0, canvasSize.w, canvasSize.h);

    const { mapPx, originX, originY } = getMapMetrics();

    // Draw cached terrain relief or flat biome map
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(
      showRelief ? topoCanvases.relief : topoCanvases.flat,
      originX,
      originY,
      mapPx,
      mapPx,
    );

    // Subtle 200m survey grid across [-800..800]
    ctx.strokeStyle = 'rgba(243, 244, 239, 0.08)';
    ctx.lineWidth = 1;
    for (let g = -800; g <= 800; g += 200) {
      const [gx] = worldToScreen(g, 0);
      const [, gy] = worldToScreen(0, g);
      ctx.beginPath();
      ctx.moveTo(gx, originY);
      ctx.lineTo(gx, originY + mapPx);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(originX, gy);
      ctx.lineTo(originX + mapPx, gy);
      ctx.stroke();
    }

    // Playable perimeter border (-820m..+820m valley rim)
    const [bLeft, bTop] = worldToScreen(820, 820);
    const [bRight, bBottom] = worldToScreen(-820, -820);
    ctx.strokeStyle = 'rgba(165, 201, 107, 0.22)';
    ctx.setLineDash([6, 6]);
    ctx.lineWidth = 1.25;
    ctx.strokeRect(bLeft, bTop, bRight - bLeft, bBottom - bTop);
    ctx.setLineDash([]);

    // River, waterfall tarn/pool, bridges, and all 4 connected trail corridors
    if (showTrail) {
      ctx.strokeStyle = 'rgba(72, 168, 194, 0.6)';
      ctx.lineWidth = Math.max(2.5, (14 / WORLD_SIZE) * mapPx);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let z = -850; z <= 850; z += 22) {
        const rx = getRiverCenterX(z);
        const [sx, sy] = worldToScreen(rx, z);
        if (z === -850) ctx.moveTo(sx, sy);
        else ctx.lineTo(sx, sy);
      }
      ctx.stroke();

      // Upper tarn & lower plunge pool discs
      const [utx, uty] = worldToScreen(WATERFALL_SPEC.upperLakeX, WATERFALL_SPEC.upperLakeZ);
      const [plx, ply] = worldToScreen(WATERFALL_SPEC.poolX, WATERFALL_SPEC.poolZ);
      ctx.fillStyle = 'rgba(72, 168, 194, 0.65)';
      ctx.beginPath();
      ctx.arc(utx, uty, Math.max(4, (WATERFALL_SPEC.upperLakeRadius / WORLD_SIZE) * mapPx), 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(plx, ply, Math.max(3.5, (WATERFALL_SPEC.poolRadius / WORLD_SIZE) * mapPx), 0, Math.PI * 2);
      ctx.fill();

      // Draw all 4 trail corridors
      for (const route of TRAIL_ROUTES) {
        ctx.strokeStyle = 'rgba(218, 178, 112, 0.92)';
        ctx.lineWidth = Math.max(1.8, (7 / WORLD_SIZE) * mapPx);
        ctx.lineJoin = 'round';
        ctx.beginPath();
        route.waypoints.forEach((wp, i) => {
          const [sx, sy] = worldToScreen(wp.x, wp.z);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();

        ctx.strokeStyle = 'rgba(32, 39, 32, 0.6)';
        ctx.lineWidth = 1;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Timber bridge deck markers
      for (const b of BRIDGE_SPECS) {
        const [bx, by] = worldToScreen(b.x, b.z);
        const bw = Math.max(9, (b.length / WORLD_SIZE) * mapPx);
        const bh = Math.max(4, (b.width / WORLD_SIZE) * mapPx);
        ctx.fillStyle = '#c28b4e';
        ctx.strokeStyle = '#101311';
        ctx.lineWidth = 1.2;
        ctx.fillRect(bx - bw * 0.5, by - bh * 0.5, bw, bh);
        ctx.strokeRect(bx - bw * 0.5, by - bh * 0.5, bw, bh);
      }
    }

    // Active mission objective vector & marker
    if (missionOverlay?.active) {
      const [mx, my] = worldToScreen(missionOverlay.nextCheckpointX, missionOverlay.nextCheckpointZ);
      if (playerPos) {
        const [px, py] = worldToScreen(playerPos.x, playerPos.z);
        ctx.strokeStyle = 'rgba(165, 201, 107, 0.85)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(mx, my);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.strokeStyle = '#A5C96B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(mx, my, 12, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#A5C96B';
      ctx.beginPath();
      ctx.arc(mx, my, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Custom GPS Waypoint pin & route vector
    if (customWaypoint) {
      const [wx, wy] = worldToScreen(customWaypoint.x, customWaypoint.z);
      if (playerPos) {
        const [px, py] = worldToScreen(playerPos.x, playerPos.z);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.78)';
        ctx.lineWidth = 1.75;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(wx, wy);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Pin diamond + label
      ctx.fillStyle = '#38bdf8';
      ctx.strokeStyle = '#101311';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(wx, wy - 9);
      ctx.lineTo(wx + 7, wy);
      ctx.lineTo(wx, wy + 9);
      ctx.lineTo(wx - 7, wy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.font = '600 10px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#bae6fd';
      ctx.fillText(customWaypoint.label, wx, wy - 13);
    }

    // Landmarks
    if (showLandmarks) {
      landmarkMeta.forEach((lm) => {
        const [lx, ly] = worldToScreen(lm.x, lm.z);
        const isSelected = selectedLandmarkId === lm.id;
        const fill = lm.discovered ? '#A5C96B' : '#f59e0b';

        if (isSelected) {
          ctx.strokeStyle = '#F3F4EF';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(lx, ly, 10, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = '#101311';
        ctx.beginPath();
        ctx.arc(lx, ly, 6.5, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(lx, ly, 4.2, 0, Math.PI * 2);
        ctx.fill();

        if (zoom >= 1.2 || isSelected) {
          ctx.font = isSelected
            ? '700 11px "Plus Jakarta Sans", sans-serif'
            : '500 10px "Plus Jakarta Sans", sans-serif';
          const textW = ctx.measureText(lm.name).width;
          ctx.fillStyle = 'rgba(16, 19, 17, 0.82)';
          ctx.fillRect(lx - textW / 2 - 4, ly + 9, textW + 8, 15);
          ctx.fillStyle = isSelected ? '#F3F4EF' : '#cbd3c7';
          ctx.textAlign = 'center';
          ctx.fillText(lm.name, lx, ly + 20);
        }
      });
    }

    // Player live vehicle icon & heading cone
    if (playerPos) {
      const [px, py] = worldToScreen(playerPos.x, playerPos.z);
      const rad = (playerPos.headingDeg * Math.PI) / 180;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(rad);

      // Subtle directional cone
      const grad = ctx.createRadialGradient(0, -18, 2, 0, -18, 28);
      grad.addColorStop(0, 'rgba(165, 201, 107, 0.36)');
      grad.addColorStop(1, 'rgba(165, 201, 107, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-14, -34);
      ctx.lineTo(14, -34);
      ctx.closePath();
      ctx.fill();

      // Outer halo
      ctx.fillStyle = '#101311';
      ctx.beginPath();
      ctx.arc(0, 0, 10, 0, Math.PI * 2);
      ctx.fill();

      // Chevron
      ctx.fillStyle = '#A5C96B';
      ctx.strokeStyle = '#F3F4EF';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -8);
      ctx.lineTo(6.5, 6.5);
      ctx.lineTo(0, 3);
      ctx.lineTo(-6.5, 6.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      ctx.restore();
    }

    ctx.restore();
  }, [
    canvasSize,
    getMapMetrics,
    worldToScreen,
    topoCanvases,
    showRelief,
    showTrail,
    showLandmarks,
    landmarkMeta,
    selectedLandmarkId,
    playerPos,
    missionOverlay,
    customWaypoint,
    zoom,
  ]);

  const clampCenter = (nx: number, ny: number) => ({
    nx: Math.max(0.05, Math.min(0.95, nx)),
    ny: Math.max(0.05, Math.min(0.95, ny)),
  });

  const handleInspectAtScreen = (sx: number, sy: number) => {
    // Hit-test landmarks first within 18px radius
    let nearestLm: HighlandLandmark | null = null;
    let nearestPx = 18;
    if (showLandmarks) {
      for (const lm of HIGHLAND_LANDMARKS) {
        const [lx, ly] = worldToScreen(lm.x, lm.z);
        const dist = Math.hypot(lx - sx, ly - sy);
        if (dist < nearestPx) {
          nearestPx = dist;
          nearestLm = lm;
        }
      }
    }

    if (nearestLm) {
      setSelectedLandmarkId(nearestLm.id);
      const meta = getLandmarkElevationAndSlope(nearestLm);
      setInspectedPoint({
        x: nearestLm.x,
        z: nearestLm.z,
        altitudeM: meta.altitudeM,
        slopeDeg: meta.slopeDeg,
        surfaceLabel: SURFACE_FRICTION_PARAMS[getTerrainSurfaceType(nearestLm.x, nearestLm.z)].label,
        landmark: nearestLm,
      });
      return;
    }

    // Otherwise inspect arbitrary terrain coordinates
    const { wx, wz } = screenToWorld(sx, sy);
    const clampedX = Math.max(-880, Math.min(880, Math.round(wx)));
    const clampedZ = Math.max(-880, Math.min(880, Math.round(wz)));
    const alt = Math.round(getTerrainHeight(clampedX, clampedZ));
    const n = getTerrainNormal(clampedX, clampedZ);
    const slopeDeg = Math.round((Math.acos(Math.max(-1, Math.min(1, n.y))) * 180) / Math.PI);
    const surf = SURFACE_FRICTION_PARAMS[getTerrainSurfaceType(clampedX, clampedZ)].label;

    setSelectedLandmarkId(null);
    setInspectedPoint({
      x: clampedX,
      z: clampedZ,
      altitudeM: alt,
      slopeDeg,
      surfaceLabel: surf,
    });
  };

  // Pointer pan, pinch-zoom & click handling
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      dragStartRef.current = { x: e.clientX, y: e.clientY, moved: false };
      prevPinchDistRef.current = null;
    } else if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      prevPinchDistRef.current = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      dragStartRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const prev = activePointersRef.current.get(e.pointerId);
    if (!prev) return;

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePointersRef.current.size === 1) {
      if (dragStartRef.current) {
        const totalMove = Math.hypot(
          e.clientX - dragStartRef.current.x,
          e.clientY - dragStartRef.current.y,
        );
        if (totalMove > 6) dragStartRef.current.moved = true;
      }
      const { mapPx } = getMapMetrics();
      setCenterNorm((c) => clampCenter(c.nx - dx / mapPx, c.ny - dy / mapPx));
    } else if (activePointersRef.current.size === 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      if (prevPinchDistRef.current && dist > 10) {
        const factor = dist / prevPinchDistRef.current;
        setZoom((z) => Math.max(0.85, Math.min(6, Number((z * factor).toFixed(3)))));
      }
      prevPinchDistRef.current = dist;
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const wasTap =
      activePointersRef.current.size === 1 &&
      dragStartRef.current !== null &&
      !dragStartRef.current.moved;

    activePointersRef.current.delete(e.pointerId);
    if (activePointersRef.current.size < 2) {
      prevPinchDistRef.current = null;
    }

    if (wasTap) {
      const rect = e.currentTarget.getBoundingClientRect();
      handleInspectAtScreen(e.clientX - rect.left, e.clientY - rect.top);
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      setZoom((z) => Math.max(0.85, Math.min(6, Number((z * factor).toFixed(3)))));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, []);

  const focusPoint = (wx: number, wz: number, targetZoom?: number) => {
    setCenterNorm(worldToNorm(wx, wz));
    if (targetZoom) setZoom(targetZoom);
  };

  // Dynamic scale bar calculation
  const { mapPx } = getMapMetrics();
  const pxPerMeter = mapPx / WORLD_SIZE;
  const scaleMeters = zoom >= 3.0 ? 100 : zoom >= 1.6 ? 200 : 400;
  const scaleBarPx = Math.round(scaleMeters * pxPerMeter);

  const distFromPlayer =
    playerPos && inspectedPoint
      ? Math.round(Math.hypot(inspectedPoint.x - playerPos.x, inspectedPoint.z - playerPos.z))
      : null;
  const bearingFromPlayer =
    playerPos && inspectedPoint
      ? getBearingDeg(playerPos.x, playerPos.z, inspectedPoint.x, inspectedPoint.z)
      : null;

  return (
    <div className="flex h-full flex-col gap-3 lg:grid lg:grid-cols-[1fr_320px] lg:gap-4">
      {/* Interactive Topographic Canvas Stage */}
      <div
        ref={containerRef}
        className={`relative overflow-hidden rounded-lg border border-white/[0.1] bg-[#0d100e] ${
          compact
            ? 'h-[300px] sm:h-[420px]'
            : 'h-[245px] sm:h-[360px] lg:h-full lg:min-h-[400px] lg:flex-1'
        }`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="block h-full w-full cursor-grab active:cursor-grabbing touch-none select-none"
        />

        {/* Top-Left Layer Controls */}
        <div className="pointer-events-auto absolute left-3 top-3 flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowRelief((v) => !v)}
            className={`flex min-h-[40px] items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              showRelief
                ? 'border-[#A5C96B]/60 bg-[#182018]/92 text-[#A5C96B]'
                : 'border-white/15 bg-[#101311]/90 text-[#A3AAA0]'
            }`}
          >
            <Mountain className="h-3.5 w-3.5" />
            <span>Contours</span>
          </button>
          <button
            type="button"
            onClick={() => setShowTrail((v) => !v)}
            className={`flex min-h-[40px] items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              showTrail
                ? 'border-[#A5C96B]/60 bg-[#182018]/92 text-[#A5C96B]'
                : 'border-white/15 bg-[#101311]/90 text-[#A3AAA0]'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            <span>Trails & River</span>
          </button>
          <button
            type="button"
            onClick={() => setShowLandmarks((v) => !v)}
            className={`flex min-h-[40px] items-center gap-1.5 rounded border px-2.5 text-[11px] font-semibold transition-colors cursor-pointer ${
              showLandmarks
                ? 'border-[#A5C96B]/60 bg-[#182018]/92 text-[#A5C96B]'
                : 'border-white/15 bg-[#101311]/90 text-[#A3AAA0]'
            }`}
          >
            <MapPin className="h-3.5 w-3.5" />
            <span>Landmarks</span>
          </button>
        </div>

        {/* Top-Right Compass Rose */}
        <div className="pointer-events-none absolute right-3 top-3 flex h-10 w-10 flex-col items-center justify-center rounded-full border border-white/15 bg-[#101311]/90 font-mono-num text-[11px] font-bold text-[#A5C96B]">
          <span>N</span>
          <span className="h-1.5 w-0.5 bg-[#A5C96B]" />
        </div>

        {/* Bottom-Left Scale Bar & Legend */}
        <div className="pointer-events-none absolute bottom-3 left-3 flex flex-col gap-1.5 rounded border border-white/12 bg-[#101311]/88 px-3 py-2 text-[10px] text-[#A3AAA0]">
          <div className="flex items-center gap-2 font-mono-num">
            <div
              className="h-1.5 border-b-2 border-l-2 border-r-2 border-[#F3F4EF]"
              style={{ width: `${Math.max(28, Math.min(120, scaleBarPx))}px` }}
            />
            <span className="font-semibold text-[#F3F4EF]">{scaleMeters}m</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-[#A5C96B]" />
              Discovered
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-amber-400" />
              Uncharted
            </span>
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rotate-45 bg-sky-400" />
              GPS Pin
            </span>
          </div>
        </div>

        {/* Bottom-Right Zoom & Center Controls */}
        <div className="pointer-events-auto absolute bottom-3 right-3 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(6, Number((z * 1.3).toFixed(2))))}
            aria-label="Zoom in map"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 bg-[#101311]/92 text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
          >
            <ZoomIn className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.85, Number((z / 1.3).toFixed(2))))}
            aria-label="Zoom out map"
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-white/15 bg-[#101311]/92 text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
          >
            <ZoomOut className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() =>
              playerPos
                ? focusPoint(playerPos.x, playerPos.z, 1.8)
                : focusPoint(40, 55, 1.2)
            }
            aria-label={playerPos ? 'Center on vehicle' : 'Reset map view'}
            title={playerPos ? 'Center on vehicle' : 'Reset map view'}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-[#A5C96B]/45 bg-[#182018]/95 text-[#A5C96B] hover:border-[#A5C96B] cursor-pointer"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Side Inspector & Landmarks Directory */}
      <aside className="flex flex-col gap-3 overflow-y-auto lg:max-h-full">
        {/* Selected Point / Landmark Telemetry Card */}
        {inspectedPoint && (
          <div className="rounded-lg border border-white/[0.09] bg-[#181D19] p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold tracking-wider text-[#A5C96B]">
                  {inspectedPoint.landmark ? inspectedPoint.landmark.zone.toUpperCase() : 'SURVEY COORDINATES'}
                </div>
                <h3 className="mt-0.5 font-display text-base font-bold text-[#F3F4EF]">
                  {inspectedPoint.landmark
                    ? inspectedPoint.landmark.name
                    : `Grid (${inspectedPoint.x}, ${inspectedPoint.z})`}
                </h3>
              </div>
              {inspectedPoint.landmark && (
                <span
                  className={`text-[10px] font-bold tracking-wider ${
                    discoveredLocationIds.includes(inspectedPoint.landmark.id)
                      ? 'text-[#A5C96B]'
                      : 'text-amber-300'
                  }`}
                >
                  {discoveredLocationIds.includes(inspectedPoint.landmark.id)
                    ? 'DISCOVERED'
                    : inspectedPoint.landmark.difficulty.toUpperCase()}
                </span>
              )}
            </div>

            {inspectedPoint.landmark && (
              <p className="mt-1.5 text-xs text-[#A3AAA0] leading-relaxed">
                {inspectedPoint.landmark.terrainNote}
              </p>
            )}

            <div className="mt-3 grid grid-cols-3 gap-2 border-t border-white/[0.08] pt-3 text-xs font-mono-num">
              <div>
                <div className="text-[10px] text-[#A3AAA0]">ALTITUDE</div>
                <div className="font-bold text-[#F3F4EF]">{inspectedPoint.altitudeM}m</div>
              </div>
              <div>
                <div className="text-[10px] text-[#A3AAA0]">GRADE</div>
                <div className="font-bold text-[#F3F4EF]">{inspectedPoint.slopeDeg}°</div>
              </div>
              <div>
                <div className="text-[10px] text-[#A3AAA0]">SURFACE</div>
                <div className="font-sans font-semibold text-[#F3F4EF] truncate">
                  {inspectedPoint.surfaceLabel}
                </div>
              </div>
            </div>

            {distFromPlayer !== null && bearingFromPlayer !== null && (
              <div className="mt-2.5 flex items-center justify-between border-t border-white/[0.08] pt-2.5 text-xs font-mono-num text-[#A3AAA0]">
                <span className="flex items-center gap-1.5">
                  <Compass className="h-3.5 w-3.5 text-[#A5C96B]" />
                  Bearing {String(bearingFromPlayer).padStart(3, '0')}° ({getCardinal(bearingFromPlayer)})
                </span>
                <span className="font-bold text-[#A5C96B]">
                  {distFromPlayer >= 1000
                    ? `${(distFromPlayer / 1000).toFixed(2)} km away`
                    : `${distFromPlayer}m away`}
                </span>
              </div>
            )}

            <div className="mt-3 flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  onSetCustomWaypoint({
                    x: inspectedPoint.x,
                    z: inspectedPoint.z,
                    label: inspectedPoint.landmark
                      ? inspectedPoint.landmark.name
                      : `Pin (${inspectedPoint.x}, ${inspectedPoint.z})`,
                  })
                }
                className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded bg-[#A5C96B] px-3 text-xs font-bold tracking-wider text-[#101311] hover:bg-[#b8da7f] cursor-pointer"
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>SET GPS WAYPOINT</span>
              </button>

              {customWaypoint && (
                <button
                  type="button"
                  onClick={() => onSetCustomWaypoint(null)}
                  aria-label="Clear custom GPS waypoint"
                  title="Clear GPS pin"
                  className="flex h-10 w-10 items-center justify-center rounded border border-white/15 bg-[#101311] text-[#A3AAA0] hover:border-red-400/50 hover:text-red-300 cursor-pointer"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Highland Landmarks Quick List */}
        <div className="flex flex-1 flex-col rounded-lg border border-white/[0.09] bg-[#181D19] p-3.5">
          <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
            <span className="text-xs font-bold tracking-wider text-[#F3F4EF]">
              HIGHLAND LANDMARKS
            </span>
            <span className="font-mono-num text-[11px] text-[#A5C96B]">
              {discoveredLocationIds.length}/{HIGHLAND_LANDMARKS.length}
            </span>
          </div>

          <div className="mt-2.5 space-y-1.5 overflow-y-auto max-h-[260px] lg:max-h-[340px] pr-1">
            {landmarkMeta.map((lm) => {
              const selected = selectedLandmarkId === lm.id;
              return (
                <button
                  key={lm.id}
                  type="button"
                  onClick={() => {
                    setSelectedLandmarkId(lm.id);
                    setInspectedPoint({
                      x: lm.x,
                      z: lm.z,
                      altitudeM: lm.altitudeM,
                      slopeDeg: lm.slopeDeg,
                      surfaceLabel:
                        SURFACE_FRICTION_PARAMS[getTerrainSurfaceType(lm.x, lm.z)].label,
                      landmark: lm,
                    });
                    focusPoint(lm.x, lm.z, Math.max(zoom, 1.8));
                  }}
                  className={`flex w-full items-center justify-between gap-2 rounded border px-3 py-2 text-left transition-colors cursor-pointer ${
                    selected
                      ? 'border-[#A5C96B] bg-[#202720]'
                      : 'border-white/[0.06] bg-[#101311]/70 hover:border-white/20'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      {lm.discovered ? (
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#A5C96B]" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                      )}
                      <span className="truncate text-xs font-semibold text-[#F3F4EF]">
                        {lm.name}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-[#A3AAA0] truncate">
                      {lm.zone} · {lm.difficulty}
                    </div>
                  </div>
                  <span className="font-mono-num shrink-0 text-[11px] font-semibold text-[#A3AAA0]">
                    {lm.altitudeM}m
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2.5 text-[11px] text-[#A3AAA0]">
            Tap anywhere on the terrain map to inspect elevation and drop a custom GPS pin.
          </p>
        </div>
      </aside>
    </div>
  );
};
