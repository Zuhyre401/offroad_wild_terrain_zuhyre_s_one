import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Anchor,
  ArrowDownToLine,
  ArrowUpFromLine,
  Camera,
  ChevronLeft,
  ChevronRight,
  Coins,
  Compass,
  Eye,
  EyeOff,
  Fuel,
  Gauge,
  Lightbulb,
  Lock,
  Map as MapIcon,
  Menu,
  Navigation,
  Pause,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Smartphone,
  Unlink,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { DriveMode, GearSelectionMode, VehicleTelemetry } from '../../vehicles/VehicleController';
import { CameraMode } from '../../camera/CameraManager';
import { MissionRuntimeSnapshot } from '../../missions/types';
import { TouchVehicleControls } from '../../controls/InputManager';
import { SteeringControlType } from '../../save/SaveManager';
import { DeviceProfile } from '../../utils/deviceDetection';
import { CustomWaypoint } from '../map/HighlandTopoMap';
import { FloatingMiniMap } from '../map/FloatingMiniMap';
import { AtmosphereSnapshot } from '../../engine/EnvironmentAtmosphere';

interface MobileDrivingHUDProps {
  telemetry: VehicleTelemetry;
  atmosphere?: AtmosphereSnapshot | null;
  vehicleName: string;
  cameraMode: CameraMode;
  isMuted: boolean;
  hudHidden: boolean;
  wildCoins: number;
  missionSnapshot: MissionRuntimeSnapshot;
  deviceProfile: DeviceProfile;
  steeringType: SteeringControlType;
  onToggleSteeringType: () => void;
  onTouchInput: (partial: Partial<TouchVehicleControls>) => void;
  onClearTouchInput: () => void;
  onHornChange: (active: boolean) => void;
  onToggleHud: () => void;
  onPause: () => void;
  onToggleCamera: () => void;
  onToggleDiffLock: () => void;
  onSetDriveMode: (mode: DriveMode) => void;
  onSetGearSelection?: (mode: GearSelectionMode) => void;
  onCycleGearSelection: () => void;
  onToggleHeadlights: () => void;
  onResetVehicle: () => void;
  onRepairVehicle: () => void;
  onToggleMute: () => void;
  onOpenMissionBoard: () => void;
  onOpenMap: () => void;
  customWaypoint: CustomWaypoint | null;
  discoveredLocationIds: string[];
  onClearCustomWaypoint: () => void;
  onCancelMission: () => void;
  onToggleWinchMode: () => void;
  onWinchAttachOrDetach: () => void;
  onWinchCycleAnchor: () => void;
  onWinchActionChange: (action: 'hold' | 'reel' | 'payout') => void;
}

type ActiveDrawer = 'none' | 'menu' | 'drive';

function getCardinalDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function fmtMobileDist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m}m`;
}

function fmtMobileClock(sec: number): string {
  if (sec < 120) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}m${String(rem).padStart(2, '0')}s`;
}

function safeSetPointerCapture(el: HTMLElement, pointerId: number): void {
  try {
    if (typeof el.setPointerCapture === 'function') {
      el.setPointerCapture(pointerId);
    }
  } catch {
    // Ignore for synthetic test pointers without active OS capture
  }
}

export const MobileDrivingHUD: React.FC<MobileDrivingHUDProps> = React.memo(({
  telemetry,
  atmosphere,
  vehicleName,
  cameraMode,
  isMuted,
  hudHidden,
  wildCoins,
  missionSnapshot,
  deviceProfile,
  steeringType,
  onToggleSteeringType,
  onTouchInput,
  onClearTouchInput,
  onHornChange,
  onToggleHud,
  onPause,
  onToggleCamera,
  onToggleDiffLock,
  onSetDriveMode,
  onSetGearSelection,
  onCycleGearSelection,
  onToggleHeadlights,
  onResetVehicle,
  onRepairVehicle,
  onToggleMute,
  onOpenMissionBoard,
  onOpenMap,
  customWaypoint,
  discoveredLocationIds,
  onClearCustomWaypoint,
  onCancelMission,
  onToggleWinchMode,
  onWinchAttachOrDetach,
  onWinchCycleAnchor,
  onWinchActionChange,
}) => {
  const [portraitNoticeDismissed, setPortraitNoticeDismissed] = useState(false);
  const [mapSide, setMapSide] = useState<'left' | 'right'>('left');
  const [openDrawer, setOpenDrawer] = useState<ActiveDrawer>('none');

  // Active button visual states + per-pointer tracking for simultaneous multi-touch
  const [steerLeftActive, setSteerLeftActive] = useState(false);
  const [steerRightActive, setSteerRightActive] = useState(false);
  const [wheelVisualSteer, setWheelVisualSteer] = useState(0);
  const [throttleActive, setThrottleActive] = useState(false);
  const [brakeActive, setBrakeActive] = useState(false);
  const [handbrakeActive, setHandbrakeActive] = useState(false);
  const [hornActive, setHornActive] = useState(false);
  const [winchReelActive, setWinchReelActive] = useState(false);
  const [winchPayoutActive, setWinchPayoutActive] = useState(false);

  const steerLeftPtrRef = useRef<number | null>(null);
  const steerRightPtrRef = useRef<number | null>(null);
  const wheelPtrRef = useRef<{ id: number; startX: number } | null>(null);
  const throttlePtrRef = useRef<number | null>(null);
  const brakePtrRef = useRef<number | null>(null);
  const handbrakePtrRef = useRef<number | null>(null);
  const hornPtrRef = useRef<number | null>(null);
  const winchReelPtrRef = useRef<number | null>(null);
  const winchPayoutPtrRef = useRef<number | null>(null);

  // Ref-backed touch callbacks so re-renders never trigger cleanup on held fingers
  const onTouchInputRef = useRef(onTouchInput);
  const onClearTouchInputRef = useRef(onClearTouchInput);
  const onHornChangeRef = useRef(onHornChange);
  const onWinchActionChangeRef = useRef(onWinchActionChange);
  onTouchInputRef.current = onTouchInput;
  onClearTouchInputRef.current = onClearTouchInput;
  onHornChangeRef.current = onHornChange;
  onWinchActionChangeRef.current = onWinchActionChange;

  const vw = deviceProfile.viewportWidth;
  const vh = deviceProfile.viewportHeight;
  const isTablet = deviceProfile.isTablet;
  const isPortrait = deviceProfile.isPortrait;
  const isShortLandscape = !isPortrait && !isTablet && vh <= 430;
  const isNarrowPortrait = isPortrait && !isTablet && vw < 360;
  const showWideTopButtons = vw >= 540;
  // On phones, keep mini radar as a compact edge Radar pill by default so the 3D vehicle & trail stay wide open
  const collapseMiniMapByDefault = !isTablet;

  const clearAllActiveTouch = useCallback(() => {
    steerLeftPtrRef.current = null;
    steerRightPtrRef.current = null;
    wheelPtrRef.current = null;
    throttlePtrRef.current = null;
    brakePtrRef.current = null;
    handbrakePtrRef.current = null;
    hornPtrRef.current = null;
    winchReelPtrRef.current = null;
    winchPayoutPtrRef.current = null;

    setSteerLeftActive(false);
    setSteerRightActive(false);
    setWheelVisualSteer(0);
    setThrottleActive(false);
    setBrakeActive(false);
    setHandbrakeActive(false);
    setHornActive(false);
    setWinchReelActive(false);
    setWinchPayoutActive(false);

    onClearTouchInputRef.current();
    onHornChangeRef.current(false);
    onWinchActionChangeRef.current('hold');
  }, []);

  const syncSteerFromButtons = (leftHeld: boolean, rightHeld: boolean) => {
    const val = (leftHeld ? 1 : 0) - (rightHeld ? 1 : 0);
    onTouchInputRef.current({ steer: val });
  };

  // Lifecycle safety: release specific orphaned pointers on window pointerup/cancel, and clear all on blur/visibility/unmount
  useEffect(() => {
    const handleWindowPointerEnd = (e: PointerEvent) => {
      const pid = e.pointerId;
      if (steerLeftPtrRef.current === pid) {
        steerLeftPtrRef.current = null;
        setSteerLeftActive(false);
        syncSteerFromButtons(false, steerRightPtrRef.current !== null);
      }
      if (steerRightPtrRef.current === pid) {
        steerRightPtrRef.current = null;
        setSteerRightActive(false);
        syncSteerFromButtons(steerLeftPtrRef.current !== null, false);
      }
      if (wheelPtrRef.current && wheelPtrRef.current.id === pid) {
        wheelPtrRef.current = null;
        setWheelVisualSteer(0);
        onTouchInputRef.current({ steer: 0 });
      }
      if (throttlePtrRef.current === pid) {
        throttlePtrRef.current = null;
        setThrottleActive(false);
        onTouchInputRef.current({ throttle: 0 });
      }
      if (brakePtrRef.current === pid) {
        brakePtrRef.current = null;
        setBrakeActive(false);
        onTouchInputRef.current({ brake: 0 });
      }
      if (handbrakePtrRef.current === pid) {
        handbrakePtrRef.current = null;
        setHandbrakeActive(false);
        onTouchInputRef.current({ handbrake: false });
      }
      if (hornPtrRef.current === pid) {
        hornPtrRef.current = null;
        setHornActive(false);
        onHornChangeRef.current(false);
      }
      if (winchReelPtrRef.current === pid) {
        winchReelPtrRef.current = null;
        setWinchReelActive(false);
        onWinchActionChangeRef.current(winchPayoutPtrRef.current !== null ? 'payout' : 'hold');
      }
      if (winchPayoutPtrRef.current === pid) {
        winchPayoutPtrRef.current = null;
        setWinchPayoutActive(false);
        onWinchActionChangeRef.current(winchReelPtrRef.current !== null ? 'reel' : 'hold');
      }
    };
    const handleVisibility = () => {
      if (document.hidden) clearAllActiveTouch();
    };
    window.addEventListener('pointerup', handleWindowPointerEnd);
    window.addEventListener('pointercancel', handleWindowPointerEnd);
    window.addEventListener('blur', clearAllActiveTouch);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pointerup', handleWindowPointerEnd);
      window.removeEventListener('pointercancel', handleWindowPointerEnd);
      window.removeEventListener('blur', clearAllActiveTouch);
      document.removeEventListener('visibilitychange', handleVisibility);
      clearAllActiveTouch();
    };
  }, [clearAllActiveTouch]);

  // Steering pad handlers
  const handleLeftDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    steerLeftPtrRef.current = e.pointerId;
    setSteerLeftActive(true);
    syncSteerFromButtons(true, steerRightPtrRef.current !== null);
  };

  const handleLeftUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (steerLeftPtrRef.current !== e.pointerId) return;
    steerLeftPtrRef.current = null;
    setSteerLeftActive(false);
    syncSteerFromButtons(false, steerRightPtrRef.current !== null);
  };

  const handleRightDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    steerRightPtrRef.current = e.pointerId;
    setSteerRightActive(true);
    syncSteerFromButtons(steerLeftPtrRef.current !== null, true);
  };

  const handleRightUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (steerRightPtrRef.current !== e.pointerId) return;
    steerRightPtrRef.current = null;
    setSteerRightActive(false);
    syncSteerFromButtons(steerLeftPtrRef.current !== null, false);
  };

  // Virtual steering wheel handlers
  const handleWheelDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    safeSetPointerCapture(e.currentTarget, e.pointerId);
    wheelPtrRef.current = { id: e.pointerId, startX: e.clientX };
    setWheelVisualSteer(0);
    onTouchInputRef.current({ steer: 0 });
  };

  const handleWheelMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wheelPtrRef.current || wheelPtrRef.current.id !== e.pointerId) return;
    const dx = e.clientX - wheelPtrRef.current.startX;
    const maxDrag = isTablet ? 86 : 64;
    const steerVal = Math.max(-1, Math.min(1, -dx / maxDrag));
    setWheelVisualSteer(steerVal);
    onTouchInputRef.current({ steer: steerVal });
  };

  const handleWheelUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!wheelPtrRef.current || wheelPtrRef.current.id !== e.pointerId) return;
    wheelPtrRef.current = null;
    setWheelVisualSteer(0);
    onTouchInputRef.current({ steer: 0 });
  };

  // Hold button factory (throttle, brake/reverse, handbrake, horn)
  const makeHoldHandlers = (
    ptrRef: React.MutableRefObject<number | null>,
    setActive: (val: boolean) => void,
    onChange: (active: boolean) => void,
  ) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      safeSetPointerCapture(e.currentTarget, e.pointerId);
      ptrRef.current = e.pointerId;
      setActive(true);
      onChange(true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (ptrRef.current !== e.pointerId) return;
      ptrRef.current = null;
      setActive(false);
      onChange(false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (ptrRef.current !== e.pointerId) return;
      ptrRef.current = null;
      setActive(false);
      onChange(false);
    },
    onLostPointerCapture: (e: React.PointerEvent<HTMLButtonElement>) => {
      if (ptrRef.current !== e.pointerId) return;
      ptrRef.current = null;
      setActive(false);
      onChange(false);
    },
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  });

  const throttleHandlers = makeHoldHandlers(throttlePtrRef, setThrottleActive, (active) =>
    onTouchInputRef.current({ throttle: active ? 1 : 0 }),
  );
  const brakeHandlers = makeHoldHandlers(brakePtrRef, setBrakeActive, (active) =>
    onTouchInputRef.current({ brake: active ? 1 : 0 }),
  );
  const handbrakeHandlers = makeHoldHandlers(handbrakePtrRef, setHandbrakeActive, (active) =>
    onTouchInputRef.current({ handbrake: active }),
  );
  const hornHandlers = makeHoldHandlers(hornPtrRef, setHornActive, (active) =>
    onHornChangeRef.current(active),
  );
  const winchReelHandlers = makeHoldHandlers(winchReelPtrRef, setWinchReelActive, (active) =>
    onWinchActionChangeRef.current(active ? 'reel' : 'hold'),
  );
  const winchPayoutHandlers = makeHoldHandlers(winchPayoutPtrRef, setWinchPayoutActive, (active) =>
    onWinchActionChangeRef.current(active ? 'payout' : 'hold'),
  );

  const rpmRatio = Math.max(0, Math.min(1, (telemetry.rpm - 700) / 4300));
  const rpmBars = 10;
  const activeBars = Math.round(rpmRatio * rpmBars);
  const needsRepair =
    telemetry.bodyHealthPct < 90 || telemetry.tireConditionPct < 90 || telemetry.overheated;

  const customWpDist = customWaypoint
    ? Math.round(Math.hypot(customWaypoint.x - telemetry.posX, customWaypoint.z - telemetry.posZ))
    : 0;
  const customWpBearingDeg = customWaypoint
    ? ((Math.atan2(-(customWaypoint.x - telemetry.posX), customWaypoint.z - telemetry.posZ) * 180) /
        Math.PI -
        telemetry.headingDeg +
        540) %
        360 -
      180
    : 0;

  const gearBadge: Record<GearSelectionMode, string> = {
    AUTO: 'AUTO',
    R: 'REV',
    '1': 'L1',
    '2': 'L2',
    '3': 'M3',
  };

  if (hudHidden) {
    return (
      <div className="driving-surface mobile-hud-root pointer-events-none fixed inset-0 z-10 flex items-start justify-start gap-2">
        {atmosphere?.camUnderwater && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 -z-10 bg-gradient-to-b from-[#0b3946]/35 via-[#0e4d5c]/28 to-[#072630]/45"
          />
        )}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleHud}
            className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#101311]/75 px-3 text-xs font-semibold text-[#F3F4EF] active:scale-95"
          >
            <Eye className="h-4 w-4 text-[#A5C96B]" />
            <span>Show Controls</span>
          </button>
          <button
            type="button"
            onClick={onPause}
            aria-label="Pause simulation"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-white/15 bg-[#101311]/75 px-3 text-xs font-semibold text-[#F3F4EF] active:scale-95"
          >
            <Pause className="h-4 w-4 text-[#A5C96B]" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="mobile-hud"
      className="driving-surface mobile-hud-root pointer-events-none fixed inset-0 z-10 flex flex-col justify-between"
      onContextMenu={(e) => e.preventDefault()}
    >
      {atmosphere?.camUnderwater && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 bg-gradient-to-b from-[#0b3946]/35 via-[#0e4d5c]/28 to-[#072630]/45"
        />
      )}

      {/* Backdrop to dismiss open HUD drawers without stealing driving controls */}
      {openDrawer !== 'none' && (
        <div
          aria-hidden="true"
          onPointerDown={() => setOpenDrawer('none')}
          className="pointer-events-auto fixed inset-0 z-20 bg-black/25"
        />
      )}

      {/* TOP EDGE HUD ZONE: Minimal corner buttons + compact speedo */}
      <div className="relative z-30 flex flex-col gap-1.5">
        {isPortrait && !isTablet && !portraitNoticeDismissed && (
          <div className="pointer-events-auto mx-auto flex max-w-sm items-center justify-between gap-2 rounded-lg border border-amber-400/35 bg-[#181b15]/82 px-2.5 py-1 text-[10px] text-amber-100">
            <div className="flex items-center gap-1.5 min-w-0">
              <Smartphone className="h-3.5 w-3.5 shrink-0 rotate-90 text-amber-300" />
              <span className="truncate">Rotate to landscape for wider trail view</span>
            </div>
            <button
              type="button"
              onClick={() => setPortraitNoticeDismissed(true)}
              aria-label="Dismiss rotation hint"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded border border-white/15 text-[#A3AAA0] active:scale-95"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        )}

        <div className="relative flex items-start justify-between gap-[var(--hud-gap)]">
          {/* TOP-LEFT CORNER: Essential Pause / Camera / Menu (+ quick Missions/Map on wider viewports) */}
          <div className="flex min-w-0 flex-col items-start gap-1">
            <div className="pointer-events-auto flex items-center gap-[var(--hud-gap)]">
              <button
                type="button"
                onClick={() => {
                  setOpenDrawer('none');
                  onPause();
                }}
                aria-label="Pause simulation"
                className="flex h-[var(--hud-btn-size)] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#101311]/72 px-2 text-xs font-semibold text-[#F3F4EF] active:scale-95"
              >
                <Pause className="h-4 w-4 text-[#A5C96B]" />
                {isTablet && <span>Pause</span>}
              </button>

              <button
                type="button"
                onClick={onToggleCamera}
                aria-label="Switch camera view"
                className="flex h-[var(--hud-btn-size)] min-w-[44px] items-center justify-center gap-1 rounded-xl border border-white/15 bg-[#101311]/72 px-1.5 text-xs font-semibold text-[#F3F4EF] active:scale-95"
              >
                <Camera className="h-4 w-4 text-[#A5C96B]" />
                <span className="font-mono-num text-[10px] text-[#A3AAA0]">
                  {isTablet ? (cameraMode === 'third-person' ? 'Chase' : 'Cockpit') : cameraMode === 'third-person' ? '3P' : '1P'}
                </span>
              </button>

              {showWideTopButtons && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setOpenDrawer('none');
                      onOpenMissionBoard();
                    }}
                    aria-label="Open missions"
                    className="flex h-[var(--hud-btn-size)] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#A5C96B]/40 bg-[#182018]/78 px-2.5 text-[11px] font-semibold text-[#A5C96B] active:scale-95"
                  >
                    <Compass className="h-4 w-4" />
                    {vw >= 660 && <span>Missions</span>}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setOpenDrawer('none');
                      onOpenMap();
                    }}
                    aria-label="Open expedition map"
                    className="flex h-[var(--hud-btn-size)] min-w-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#101311]/72 px-2.5 text-[11px] font-semibold text-[#F3F4EF] active:scale-95"
                  >
                    <MapIcon className="h-4 w-4 text-[#A5C96B]" />
                    {vw >= 660 && <span>Map</span>}
                  </button>
                </>
              )}

              <button
                type="button"
                aria-label="Open utilities menu"
                aria-expanded={openDrawer === 'menu'}
                onClick={() => setOpenDrawer((d) => (d === 'menu' ? 'none' : 'menu'))}
                className={`relative flex h-[var(--hud-btn-size)] min-w-[44px] items-center justify-center gap-1 rounded-xl border px-2 text-[11px] font-semibold active:scale-95 ${
                  openDrawer === 'menu'
                    ? 'border-[#A5C96B] bg-[#182018]/90 text-[#A5C96B]'
                    : 'border-white/15 bg-[#101311]/72 text-[#F3F4EF]'
                }`}
              >
                <Menu className="h-4 w-4" />
                {needsRepair && (
                  <span
                    aria-hidden="true"
                    className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-400"
                  />
                )}
              </button>
            </div>

            {/* Slim Compass & Wild Coins pill (hidden on ultra-short landscape so center height stays maximal) */}
            {!isShortLandscape && (
              <div className="flex items-center gap-1.5 rounded-lg border border-white/[0.1] bg-[#101311]/65 px-2 py-0.5 text-[10px] font-mono-num">
                <span className="flex items-center gap-1 font-bold text-[#F3F4EF]">
                  <Compass className="h-2.5 w-2.5 text-[#A5C96B]" />
                  {getCardinalDirection(telemetry.headingDeg)} {String(telemetry.headingDeg).padStart(3, '0')}°
                </span>
                <span className="text-white/25">·</span>
                <span className="flex items-center gap-1 font-bold text-[#A5C96B]">
                  <Coins className="h-2.5 w-2.5" />
                  {wildCoins.toLocaleString()} WC
                </span>
                {vw >= 430 && (
                  <>
                    <span className="text-white/25">·</span>
                    <span className="max-w-[120px] truncate font-sans text-[#D5D8D0]">
                      {telemetry.locationLabel}
                    </span>
                  </>
                )}
              </div>
            )}

            {telemetry.waterWarning && (
              <div className="rounded-lg border border-amber-400/55 bg-amber-950/85 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                DEEP WATER ({telemetry.waterDepthCm}cm)
              </div>
            )}

            {/* Compact Mission Objective Tracker */}
            {missionSnapshot.active && missionSnapshot.mission && (
              <div className="pointer-events-auto flex max-w-[196px] sm:max-w-[260px] flex-col gap-1 rounded-xl border border-[#A5C96B]/45 bg-[#101311]/76 px-2.5 py-1.5 text-[10px]">
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <div
                      className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-[#A5C96B]/50 bg-[#181D19]"
                      style={{ transform: `rotate(${missionSnapshot.relativeBearingDeg}deg)` }}
                    >
                      <Navigation className="h-2.5 w-2.5 text-[#A5C96B]" />
                    </div>
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-[#F3F4EF]">
                        {missionSnapshot.mission.title}
                      </div>
                      <div className="truncate text-[9px] text-[#A3AAA0] font-mono-num">
                        Gate {missionSnapshot.currentCheckpointIdx + 1}/{missionSnapshot.totalCheckpoints} ·{' '}
                        <span className="font-bold text-[#A5C96B]">
                          {fmtMobileDist(missionSnapshot.distanceToNextM)}
                        </span>
                        {missionSnapshot.timeRemainingSec !== null && (
                          <span
                            className={
                              missionSnapshot.timeRemainingSec <= 15
                                ? ' ml-1 font-bold text-red-400'
                                : ' ml-1'
                            }
                          >
                            · {fmtMobileClock(missionSnapshot.timeRemainingSec)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onCancelMission}
                    aria-label="Cancel active mission"
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/15 text-[#A3AAA0] active:scale-95"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
                {missionSnapshot.mission.cargoFragile && (
                  <div className="flex items-center gap-1.5 text-[9px] text-amber-300">
                    <ShieldAlert className="h-2.5 w-2.5 shrink-0" />
                    <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full ${
                          missionSnapshot.cargoIntegrityPct < 55 ? 'bg-amber-400' : 'bg-[#A5C96B]'
                        }`}
                        style={{ width: `${missionSnapshot.cargoIntegrityPct}%` }}
                      />
                    </div>
                    <span className="font-mono-num font-bold text-[#F3F4EF]">
                      {missionSnapshot.cargoIntegrityPct}%
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Compact Custom GPS Pin Pill */}
            {customWaypoint && (
              <div className="pointer-events-auto flex max-w-[196px] sm:max-w-[240px] items-center justify-between gap-1.5 rounded-xl border border-sky-400/45 bg-[#101311]/76 px-2.5 py-1 text-[10px]">
                <div className="flex min-w-0 items-center gap-1.5">
                  <div
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-sky-400/45 bg-[#121a20]"
                    style={{ transform: `rotate(${customWpBearingDeg}deg)` }}
                  >
                    <Navigation className="h-2.5 w-2.5 text-sky-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-[#F3F4EF]">{customWaypoint.label}</div>
                    <div className="text-[9px] font-mono-num text-[#A3AAA0]">
                      GPS · {fmtMobileDist(customWpDist)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onClearCustomWaypoint}
                  aria-label="Clear custom GPS waypoint"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-white/15 text-[#A3AAA0] active:scale-95"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            )}
          </div>

          {/* TOP-RIGHT CORNER: Compact Speedo + 4x4 Drivetrain Drawer Toggle */}
          <div className="pointer-events-auto flex shrink-0 items-start gap-[var(--hud-gap)]">
            {showWideTopButtons && (
              <button
                type="button"
                {...hornHandlers}
                aria-label="Horn"
                className={`driving-surface flex h-[var(--hud-btn-size)] min-w-[44px] items-center justify-center rounded-xl border px-2.5 text-[10px] font-bold transition-transform ${
                  hornActive
                    ? 'scale-95 border-[#A5C96B] bg-[#A5C96B] text-[#101311]'
                    : 'border-white/15 bg-[#101311]/72 text-[#F3F4EF]'
                }`}
              >
                HORN
              </button>
            )}

            {!isNarrowPortrait && (
              <button
                type="button"
                aria-label="Toggle Electric Winch"
                onClick={() => {
                  setOpenDrawer('none');
                  onToggleWinchMode();
                }}
                className={`flex h-[var(--hud-btn-size)] min-w-[44px] flex-col items-center justify-center rounded-xl border px-1.5 text-[9px] font-bold active:scale-95 ${
                  telemetry.winch.attached
                    ? 'border-orange-400/80 bg-orange-950/85 text-orange-200'
                    : telemetry.winch.modeActive
                      ? 'border-[#A5C96B] bg-[#182418]/88 text-[#A5C96B]'
                      : 'border-white/15 bg-[#101311]/72 text-[#F3F4EF]'
                }`}
              >
                <Anchor className="h-3.5 w-3.5" />
                <span className="leading-none mt-0.5">WINCH</span>
              </button>
            )}

            <button
              type="button"
              aria-label="Open 4x4 drivetrain and vehicle controls"
              aria-expanded={openDrawer === 'drive'}
              onClick={() => setOpenDrawer((d) => (d === 'drive' ? 'none' : 'drive'))}
              className={`flex h-[var(--hud-btn-size)] min-w-[44px] flex-col items-center justify-center rounded-xl border px-2 text-[10px] font-mono-num font-bold active:scale-95 ${
                openDrawer === 'drive' || telemetry.diffLock || telemetry.driveMode === '4L'
                  ? 'border-[#A5C96B] bg-[#182018]/85 text-[#A5C96B]'
                  : 'border-white/15 bg-[#101311]/72 text-[#F3F4EF]'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              <span className="leading-none mt-0.5 text-[9px]">{telemetry.driveMode}</span>
            </button>

            {/* Compact Speedometer Readout Card (tap gear to quick-shift) */}
            <div className="rounded-xl border border-white/[0.14] bg-[#101311]/76 px-2 py-1 sm:px-2.5 sm:py-1.5 text-right">
              <div className="flex items-baseline justify-end gap-1.5 sm:gap-2">
                <div>
                  <span className="font-display font-mono-num text-lg sm:text-2xl font-bold leading-none text-[#F3F4EF]">
                    {telemetry.speedKmh}
                  </span>
                  <span className="ml-0.5 text-[8px] sm:text-[9px] font-semibold text-[#A3AAA0]">KM/H</span>
                </div>
                <button
                  type="button"
                  onClick={onCycleGearSelection}
                  aria-label={`Gear ${telemetry.gearLabel}, tap to cycle gear mode`}
                  className="border-l border-white/15 pl-1.5 sm:pl-2 text-right active:scale-95"
                >
                  <span className="text-[8px] sm:text-[9px] text-[#A3AAA0]">G</span>
                  <span
                    className={`ml-0.5 font-display font-mono-num text-sm sm:text-lg font-bold leading-none ${
                      telemetry.gearLabel === 'R' ? 'text-amber-300' : 'text-[#A5C96B]'
                    }`}
                  >
                    {telemetry.gearLabel}
                  </span>
                </button>
              </div>

              {/* Micro RPM bar */}
              <div className="mt-1 flex w-20 sm:w-28 items-center gap-0.5" aria-label="RPM Gauge">
                {Array.from({ length: rpmBars }).map((_, i) => {
                  const active = i < activeBars;
                  const isRedline = i >= rpmBars - 2;
                  return (
                    <div
                      key={i}
                      className={`h-1 flex-1 rounded-xs ${
                        active ? (isRedline ? 'bg-red-500' : 'bg-[#A5C96B]') : 'bg-white/10'
                      }`}
                    />
                  );
                })}
              </div>

              <div className="mt-0.5 flex items-center justify-end gap-1 text-[8px] sm:text-[9px] font-mono-num text-[#A3AAA0]">
                <span className={telemetry.diffLock ? 'font-bold text-[#A5C96B]' : ''}>
                  {telemetry.diffLock ? 'DIFF LK' : gearBadge[telemetry.gearSelection]}
                </span>
                <span className="text-white/20">·</span>
                <span className="flex items-center gap-0.5 text-[#F3F4EF]">
                  <Fuel className="h-2.5 w-2.5 text-[#A5C96B]" />
                  {telemetry.fuelPct}%
                </span>
              </div>
            </div>
          </div>

        {/* EXPANDABLE LEFT UTILITIES DRAWER */}
        {openDrawer === 'menu' && (
          <div
            role="region"
            aria-label="Mobile utilities menu"
            className="pointer-events-auto absolute left-0 top-[48px] z-40 w-[min(272px,calc(100vw-20px))] max-h-[calc(100dvh-132px)] overflow-y-auto rounded-2xl border border-white/15 bg-[#101311]/94 p-3 shadow-2xl"
          >
            <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
              <div>
                <div className="text-[11px] font-bold tracking-wider text-[#F3F4EF]">
                  FIELD CONTROLS
                </div>
                <div className="text-[10px] font-mono-num text-[#A5C96B]">
                  {wildCoins.toLocaleString()} WC · {telemetry.locationLabel}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenDrawer('none')}
                aria-label="Close utilities menu"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-[#A3AAA0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setOpenDrawer('none');
                  onOpenMissionBoard();
                }}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-[#A5C96B]/40 bg-[#182018] px-2.5 text-xs font-semibold text-[#A5C96B] active:scale-95"
              >
                <Compass className="h-4 w-4 shrink-0" />
                <span>Missions</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenDrawer('none');
                  onOpenMap();
                }}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#181D19] px-2.5 text-xs font-semibold text-[#F3F4EF] active:scale-95"
              >
                <MapIcon className="h-4 w-4 shrink-0 text-[#A5C96B]" />
                <span>Full Map</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onResetVehicle();
                  setOpenDrawer('none');
                }}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#181D19] px-2.5 text-xs font-medium text-[#F3F4EF] active:scale-95"
              >
                <RotateCcw className="h-4 w-4 shrink-0 text-[#A3AAA0]" />
                <span>Recover</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onRepairVehicle();
                  setOpenDrawer('none');
                }}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-2.5 text-xs font-semibold active:scale-95 ${
                  needsRepair
                    ? 'border-amber-400/55 bg-[#272013] text-amber-200'
                    : 'border-white/15 bg-[#181D19] text-[#F3F4EF]'
                }`}
              >
                <Wrench className="h-4 w-4 shrink-0 text-amber-300" />
                <span>Repair</span>
              </button>

              <button
                type="button"
                onClick={onToggleSteeringType}
                className="col-span-2 flex min-h-[44px] items-center justify-between rounded-xl border border-white/15 bg-[#181D19] px-3 text-xs font-medium text-[#F3F4EF] active:scale-95"
              >
                <span>Steering Control</span>
                <span className="font-mono-num font-bold text-[#A5C96B]">
                  {steeringType === 'buttons' ? 'Left / Right Pads' : 'Virtual Wheel'}
                </span>
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#181D19] px-2.5 text-xs font-medium text-[#F3F4EF] active:scale-95"
              >
                {isMuted ? (
                  <VolumeX className="h-4 w-4 shrink-0 text-[#A3AAA0]" />
                ) : (
                  <Volume2 className="h-4 w-4 shrink-0 text-[#A5C96B]" />
                )}
                <span>{isMuted ? 'Unmute' : 'Mute'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setOpenDrawer('none');
                  onToggleHud();
                }}
                className="flex min-h-[44px] items-center gap-2 rounded-xl border border-white/15 bg-[#181D19] px-2.5 text-xs font-medium text-[#F3F4EF] active:scale-95"
              >
                <EyeOff className="h-4 w-4 shrink-0 text-[#A3AAA0]" />
                <span>Hide HUD</span>
              </button>
            </div>

            <div className="mt-2.5 flex items-center justify-between border-t border-white/10 pt-2 text-[10px] text-[#A3AAA0]">
              <span className="truncate">{vehicleName}</span>
              <span className="shrink-0 font-mono-num">
                {atmosphere ? `${atmosphere.weatherLabel} · ${atmosphere.formattedClock}` : ''}
              </span>
            </div>
          </div>
        )}

        {/* EXPANDABLE RIGHT 4x4 DRIVETRAIN & UTILITY DRAWER */}
        {openDrawer === 'drive' && (
          <div
            role="region"
            aria-label="4x4 drivetrain and vehicle controls"
            className="pointer-events-auto absolute right-0 top-[48px] z-40 w-[min(256px,calc(100vw-20px))] max-h-[calc(100dvh-132px)] overflow-y-auto rounded-2xl border border-white/15 bg-[#101311]/94 p-3 shadow-2xl"
          >
            <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
              <div>
                <div className="text-[11px] font-bold tracking-wider text-[#F3F4EF]">
                  4×4 DRIVETRAIN
                </div>
                <div className="text-[10px] font-mono-num text-[#A3AAA0]">
                  {telemetry.inWater ? `Ford ${telemetry.waterDepthCm}cm` : telemetry.surface} ·{' '}
                  {telemetry.rpm} RPM
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpenDrawer('none')}
                aria-label="Close drivetrain controls"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 text-[#A3AAA0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2">
              <div>
                <div className="mb-1 text-[10px] font-semibold text-[#A3AAA0]">TRANSFER CASE</div>
                <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-white/12 bg-[#181D19] p-1">
                  {(['2H', '4H', '4L'] as DriveMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => onSetDriveMode(mode)}
                      className={`min-h-[44px] rounded-lg text-xs font-mono-num font-bold transition-colors active:scale-95 ${
                        telemetry.driveMode === mode
                          ? 'bg-[#A5C96B] text-[#101311]'
                          : 'text-[#A3AAA0]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between text-[10px] font-semibold text-[#A3AAA0]">
                  <span className="flex items-center gap-1">
                    <Gauge className="h-3 w-3 text-[#A5C96B]" />
                    GEAR SELECTOR
                  </span>
                  <span className="font-mono-num text-[#A5C96B]">{gearBadge[telemetry.gearSelection]}</span>
                </div>
                <div className="grid grid-cols-5 gap-1 rounded-xl border border-white/12 bg-[#181D19] p-1">
                  {(['AUTO', 'R', '1', '2', '3'] as GearSelectionMode[]).map((gMode) => (
                    <button
                      key={gMode}
                      type="button"
                      onClick={() =>
                        onSetGearSelection ? onSetGearSelection(gMode) : onCycleGearSelection()
                      }
                      aria-label={`Select gear ${gMode}`}
                      className={`min-h-[40px] rounded-lg text-[11px] font-mono-num font-bold transition-colors active:scale-95 ${
                        telemetry.gearSelection === gMode
                          ? gMode === 'R'
                            ? 'bg-amber-400 text-[#101311]'
                            : 'bg-[#A5C96B] text-[#101311]'
                          : 'text-[#A3AAA0]'
                      }`}
                    >
                      {gMode}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onToggleDiffLock}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold active:scale-95 ${
                    telemetry.diffLock
                      ? 'border-[#A5C96B] bg-[#738C4A] text-[#F3F4EF]'
                      : 'border-white/15 bg-[#181D19] text-[#A3AAA0]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  <span>{telemetry.diffLock ? 'DIFF ON' : 'DIFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleHeadlights}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2.5 text-xs font-bold active:scale-95 ${
                    telemetry.headlightsOn
                      ? 'border-amber-400/50 bg-[#272215] text-amber-200'
                      : 'border-white/15 bg-[#181D19] text-[#A3AAA0]'
                  }`}
                >
                  <Lightbulb className="h-4 w-4" />
                  <span>Lights</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  {...hornHandlers}
                  className={`driving-surface flex min-h-[44px] items-center justify-center rounded-xl border text-xs font-bold tracking-wider transition-transform ${
                    hornActive
                      ? 'scale-95 border-[#A5C96B] bg-[#A5C96B] text-[#101311]'
                      : 'border-white/15 bg-[#181D19] text-[#F3F4EF]'
                  }`}
                >
                  HOLD HORN
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onToggleWinchMode();
                    setOpenDrawer('none');
                  }}
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border text-xs font-bold active:scale-95 ${
                    telemetry.winch.attached
                      ? 'border-orange-400/80 bg-orange-950/80 text-orange-200'
                      : telemetry.winch.modeActive
                        ? 'border-[#A5C96B] bg-[#182418] text-[#A5C96B]'
                        : 'border-white/15 bg-[#181D19] text-[#F3F4EF]'
                  }`}
                >
                  <Anchor className="h-3.5 w-3.5" />
                  <span>{telemetry.winch.modeActive ? 'Winch ON' : 'Winch'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
        </div>

        {/* COMPACT TOP-EDGE WINCH ACTION BAR (never covers center vehicle) */}
        {telemetry.winch.modeActive && (
          <div
            data-testid="mobile-winch-bar"
            className="pointer-events-auto mx-auto flex max-w-[calc(100vw-8px)] flex-wrap items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#101311]/86 px-2 py-1 text-[10px]"
          >
            <div className="flex items-center gap-1.5 px-1">
              <Anchor
                className={`h-3.5 w-3.5 shrink-0 ${
                  telemetry.winch.attached ? 'text-orange-400' : 'text-[#A5C96B]'
                }`}
              />
              <span className="max-w-[115px] truncate font-semibold text-[#F3F4EF]">
                {telemetry.winch.selectedAnchorLabel ?? 'No anchor'}
              </span>
              {telemetry.winch.selectedAnchorLabel && (
                <span className="font-mono-num text-[#A3AAA0]">
                  {telemetry.winch.selectedAnchorDistM.toFixed(0)}m
                </span>
              )}
              {telemetry.winch.selectedAnchorBlocked && (
                <span className="rounded bg-red-500/25 px-1 py-0.5 text-[9px] font-bold text-red-200">
                  BLOCKED
                </span>
              )}
              {telemetry.winch.attached && (
                <span className="rounded bg-orange-500/20 px-1 py-0.5 font-mono-num text-[9px] font-bold text-orange-300">
                  {telemetry.winch.tensionPct}%
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={onWinchAttachOrDetach}
              className={`flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold active:scale-95 ${
                telemetry.winch.attached
                  ? 'border-orange-400/75 bg-orange-950/85 text-orange-200'
                  : 'border-[#A5C96B]/65 bg-[#182418] text-[#A5C96B]'
              }`}
            >
              {telemetry.winch.attached ? <Unlink className="h-3.5 w-3.5" /> : <Anchor className="h-3.5 w-3.5" />}
              <span>{telemetry.winch.attached ? 'DETACH' : 'HOOK'}</span>
            </button>

            <button
              type="button"
              onClick={onWinchCycleAnchor}
              aria-label="Next winch anchor"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg border border-white/15 bg-[#181D19] px-2 text-[11px] font-semibold text-[#F3F4EF] active:scale-95"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>NEXT</span>
            </button>

            {telemetry.winch.attached && (
              <>
                <button
                  type="button"
                  {...winchReelHandlers}
                  className={`driving-surface flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-transform ${
                    winchReelActive
                      ? 'scale-95 border-[#A5C96B] bg-[#A5C96B] text-[#101311]'
                      : 'border-white/15 bg-[#181D19] text-[#F3F4EF]'
                  }`}
                >
                  <ArrowDownToLine className="h-3.5 w-3.5" />
                  <span>REEL</span>
                </button>
                <button
                  type="button"
                  {...winchPayoutHandlers}
                  className={`driving-surface flex min-h-[44px] items-center gap-1 rounded-lg border px-2.5 text-[11px] font-bold transition-transform ${
                    winchPayoutActive
                      ? 'scale-95 border-sky-400 bg-sky-400 text-[#101311]'
                      : 'border-white/15 bg-[#181D19] text-[#F3F4EF]'
                  }`}
                >
                  <ArrowUpFromLine className="h-3.5 w-3.5" />
                  <span>OUT</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={onToggleWinchMode}
              aria-label="Close winch controls"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-white/15 text-[#A3AAA0] active:scale-95"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* MIDDLE EDGE ZONE: Compact side radar docked cleanly at upper outer edge so center vehicle stays 100% open */}
      <div
        className={`min-h-0 flex-1 flex items-start pt-1.5 ${
          mapSide === 'left' ? 'justify-start' : 'justify-end'
        }`}
      >
        <FloatingMiniMap
          posX={telemetry.posX}
          posZ={telemetry.posZ}
          headingDeg={telemetry.headingDeg}
          altitudeM={telemetry.altitudeM}
          missionSnapshot={missionSnapshot}
          customWaypoint={customWaypoint}
          discoveredLocationIds={discoveredLocationIds}
          variant="mobile"
          isTablet={isTablet}
          ultraCompact={isShortLandscape || isNarrowPortrait}
          defaultCollapsed={collapseMiniMapByDefault}
          onSwapSide={() => setMapSide((s) => (s === 'left' ? 'right' : 'left'))}
          onOpenFullMap={onOpenMap}
        />
      </div>

      {/* BOTTOM CORNER CONTROL ZONES: Steering Left | Open Center Road | Handbrake + Brake/Rev + Gas Right */}
      <div className="relative z-10 flex items-end justify-between gap-2">
        {/* BOTTOM-LEFT: Compact Steering Pads or Virtual Steering Wheel */}
        <div className="pointer-events-auto flex items-end">
          {steeringType === 'buttons' ? (
            <div className="flex items-center gap-[var(--hud-gap)]">
              <button
                type="button"
                aria-label="Steer Left"
                onPointerDown={handleLeftDown}
                onPointerUp={handleLeftUp}
                onPointerCancel={handleLeftUp}
                onLostPointerCapture={handleLeftUp}
                onContextMenu={(e) => e.preventDefault()}
                className={`driving-surface flex h-[var(--ctrl-pad-h)] w-[var(--ctrl-pad-w)] items-center justify-center rounded-2xl border transition-transform ${
                  steerLeftActive
                    ? 'scale-95 border-[#A5C96B] bg-[#A5C96B]/40 text-[#F3F4EF] shadow-[0_0_14px_rgba(165,201,107,0.35)]'
                    : 'border-white/20 bg-[#101311]/68 text-[#F3F4EF]'
                }`}
              >
                <ChevronLeft className="h-7 w-7 sm:h-8 sm:w-8" />
              </button>

              <button
                type="button"
                aria-label="Steer Right"
                onPointerDown={handleRightDown}
                onPointerUp={handleRightUp}
                onPointerCancel={handleRightUp}
                onLostPointerCapture={handleRightUp}
                onContextMenu={(e) => e.preventDefault()}
                className={`driving-surface flex h-[var(--ctrl-pad-h)] w-[var(--ctrl-pad-w)] items-center justify-center rounded-2xl border transition-transform ${
                  steerRightActive
                    ? 'scale-95 border-[#A5C96B] bg-[#A5C96B]/40 text-[#F3F4EF] shadow-[0_0_14px_rgba(165,201,107,0.35)]'
                    : 'border-white/20 bg-[#101311]/68 text-[#F3F4EF]'
                }`}
              >
                <ChevronRight className="h-7 w-7 sm:h-8 sm:w-8" />
              </button>
            </div>
          ) : (
            <div
              role="slider"
              aria-label="Virtual Steering Wheel"
              aria-valuemin={-100}
              aria-valuemax={100}
              aria-valuenow={Math.round(wheelVisualSteer * 100)}
              onPointerDown={handleWheelDown}
              onPointerMove={handleWheelMove}
              onPointerUp={handleWheelUp}
              onPointerCancel={handleWheelUp}
              onLostPointerCapture={handleWheelUp}
              onContextMenu={(e) => e.preventDefault()}
              className="driving-surface relative flex h-[var(--ctrl-wheel-size)] w-[var(--ctrl-wheel-size)] items-center justify-center rounded-full border border-white/20 bg-[#101311]/68"
            >
              <svg
                viewBox="0 0 120 120"
                className="h-[88%] w-[88%] transition-transform duration-75"
                style={{ transform: `rotate(${-wheelVisualSteer * 110}deg)` }}
              >
                <circle
                  cx="60"
                  cy="60"
                  r="48"
                  fill="none"
                  stroke="#A5C96B"
                  strokeWidth="8"
                  strokeOpacity="0.88"
                />
                <circle cx="60" cy="60" r="14" fill="#202720" stroke="#F3F4EF" strokeWidth="3" />
                <line x1="14" y1="60" x2="46" y2="60" stroke="#F3F4EF" strokeWidth="7" strokeLinecap="round" />
                <line x1="74" y1="60" x2="106" y2="60" stroke="#F3F4EF" strokeWidth="7" strokeLinecap="round" />
                <line x1="60" y1="74" x2="60" y2="106" stroke="#F3F4EF" strokeWidth="7" strokeLinecap="round" />
                <rect x="55" y="6" width="10" height="12" rx="2" fill="#f59e0b" />
              </svg>
            </div>
          )}
        </div>

        {/* BOTTOM-RIGHT: Compact 2-Column Corner Stack (H-Brake + Brake/Rev | Tall Accelerator) */}
        <div className="pointer-events-auto flex items-end gap-[var(--hud-gap)]">
          <div className="flex flex-col items-stretch gap-[var(--hud-gap)]">
            <button
              type="button"
              aria-label="Handbrake"
              {...handbrakeHandlers}
              className={`driving-surface flex h-[var(--pedal-hbrk-h)] w-[var(--pedal-brake-w)] items-center justify-center rounded-xl border text-[10px] font-bold tracking-wider transition-transform ${
                handbrakeActive
                  ? 'scale-95 border-amber-400 bg-amber-500/40 text-amber-100'
                  : 'border-white/20 bg-[#101311]/68 text-[#F3F4EF]'
              }`}
            >
              H-BRK
            </button>

            <button
              type="button"
              aria-label="Brake and Reverse"
              {...brakeHandlers}
              className={`driving-surface flex h-[var(--pedal-brake-h)] w-[var(--pedal-brake-w)] flex-col items-center justify-end rounded-2xl border pb-1.5 transition-transform ${
                brakeActive
                  ? 'scale-95 border-red-400 bg-red-600/45 text-white'
                  : 'border-white/20 bg-[#181414]/68 text-[#F3F4EF]'
              }`}
            >
              <div className="mb-auto mt-1.5 h-1 w-6 rounded-full bg-red-400/80" />
              <span className="text-[9px] font-bold leading-none tracking-wider">BRAKE</span>
              <span className="text-[8px] font-medium leading-none text-[#A3AAA0]">REV</span>
            </button>
          </div>

          <button
            type="button"
            aria-label="Accelerate"
            {...throttleHandlers}
            className={`driving-surface flex h-[var(--pedal-gas-h)] w-[var(--pedal-gas-w)] flex-col items-center justify-end rounded-2xl border pb-2.5 transition-transform ${
              throttleActive
                ? 'scale-95 border-[#A5C96B] bg-[#A5C96B]/45 text-white shadow-[0_0_16px_rgba(165,201,107,0.35)]'
                : 'border-[#A5C96B]/55 bg-[#182218]/72 text-[#F3F4EF]'
            }`}
          >
            <div className="mb-auto mt-2.5 flex flex-col gap-1">
              <span className="h-1 w-6 sm:w-7 rounded-full bg-[#A5C96B]/90" />
              <span className="h-1 w-6 sm:w-7 rounded-full bg-[#A5C96B]/55" />
            </div>
            <span className="text-[11px] font-bold tracking-wider text-[#A5C96B]">GAS</span>
          </button>
        </div>
      </div>
    </div>
  );
});
