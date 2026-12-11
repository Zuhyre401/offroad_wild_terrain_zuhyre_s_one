import React from 'react';
import {
  Anchor,
  ArrowDownToLine,
  ArrowUpFromLine,
  Camera,
  CloudSun,
  Coins,
  Compass,
  Eye,
  EyeOff,
  Flame,
  Fuel,
  Lightbulb,
  Lock,
  Map as MapIcon,
  Navigation,
  Pause,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Unlink,
  Volume2,
  VolumeX,
  Wrench,
  X,
} from 'lucide-react';
import { DriveMode, VehicleTelemetry } from '../../vehicles/VehicleController';
import { CameraMode } from '../../camera/CameraManager';
import { MissionRuntimeSnapshot } from '../../missions/types';
import { CustomWaypoint } from '../map/HighlandTopoMap';
import { FloatingMiniMap } from '../map/FloatingMiniMap';
import { AtmosphereSnapshot } from '../../engine/EnvironmentAtmosphere';

interface GameHUDProps {
  telemetry: VehicleTelemetry;
  atmosphere?: AtmosphereSnapshot | null;
  vehicleName: string;
  cameraMode: CameraMode;
  isMuted: boolean;
  hudHidden: boolean;
  wildCoins: number;
  missionSnapshot: MissionRuntimeSnapshot;
  customWaypoint: CustomWaypoint | null;
  discoveredLocationIds: string[];
  onToggleHud: () => void;
  onPause: () => void;
  onToggleCamera: () => void;
  onToggleDiffLock: () => void;
  onSetDriveMode: (mode: DriveMode) => void;
  onToggleHeadlights: () => void;
  onResetVehicle: () => void;
  onRepairVehicle: () => void;
  onToggleMute: () => void;
  onOpenMissionBoard: () => void;
  onOpenMap: () => void;
  onClearCustomWaypoint: () => void;
  onCancelMission: () => void;
  onToggleWinchMode: () => void;
  onWinchAttachOrDetach: () => void;
  onWinchCycleAnchor: () => void;
  onWinchActionChange: (action: 'hold' | 'reel' | 'payout') => void;
}

function getCardinalDirection(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return dirs[Math.round(deg / 45) % 8];
}

function formatHudDist(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${m}m`;
}

function formatHudTime(sec: number): string {
  if (sec < 120) return `${sec}s left`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}m ${String(rem).padStart(2, '0')}s left`;
}

export const GameHUD: React.FC<GameHUDProps> = React.memo(({
  telemetry,
  atmosphere,
  vehicleName,
  cameraMode,
  isMuted,
  hudHidden,
  wildCoins,
  missionSnapshot,
  customWaypoint,
  discoveredLocationIds,
  onToggleHud,
  onPause,
  onToggleCamera,
  onToggleDiffLock,
  onSetDriveMode,
  onToggleHeadlights,
  onResetVehicle,
  onRepairVehicle,
  onToggleMute,
  onOpenMissionBoard,
  onOpenMap,
  onClearCustomWaypoint,
  onCancelMission,
  onToggleWinchMode,
  onWinchAttachOrDetach,
  onWinchCycleAnchor,
  onWinchActionChange,
}) => {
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

  if (hudHidden) {
    return (
      <div className="pointer-events-none fixed inset-0 z-10 p-4 sm:p-6">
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
            className="flex h-9 items-center gap-2 rounded border border-white/15 bg-[#101311]/90 px-3 text-xs font-medium text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5 text-[#A5C96B]" />
            <span>Show HUD (H)</span>
          </button>
          <button
            type="button"
            onClick={onPause}
            className="flex h-9 items-center gap-1.5 rounded border border-white/15 bg-[#101311]/90 px-3 text-xs font-medium text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
          >
            <Pause className="h-3.5 w-3.5 text-[#A5C96B]" />
            <span>Pause</span>
          </button>
        </div>
      </div>
    );
  }

  const rpmRatio = Math.max(0, Math.min(1, (telemetry.rpm - 700) / 4300));
  const rpmBars = 18;
  const activeBars = Math.round(rpmRatio * rpmBars);
  const needsRepair =
    telemetry.bodyHealthPct < 90 || telemetry.tireConditionPct < 90 || telemetry.overheated;

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-4 sm:p-6">
      {atmosphere?.camUnderwater && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 -z-10 bg-gradient-to-b from-[#0b3946]/35 via-[#0e4d5c]/28 to-[#072630]/45"
        />
      )}
      {/* TOP ROW */}
      <div className="flex items-start justify-between gap-4">
        {/* TOP LEFT: Telemetry, Quick Actions, Active Mission Tracker */}
        <div className="space-y-2 max-w-md">
          <div className="rounded-lg border border-white/[0.09] bg-[#101311]/92 px-4 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-1.5 font-mono-num">
                <Compass className="h-3.5 w-3.5 text-[#A5C96B]" />
                <span className="font-bold text-[#F3F4EF]">
                  {getCardinalDirection(telemetry.headingDeg)}
                </span>
                <span className="text-[#A3AAA0]">{String(telemetry.headingDeg).padStart(3, '0')}°</span>
              </div>
              <span className="text-white/20">·</span>
              <span className="font-semibold text-[#F3F4EF]">{telemetry.locationLabel}</span>
              <span className="text-white/20">·</span>
              <span className="flex items-center gap-1 font-mono-num font-bold text-[#A5C96B]">
                <Coins className="h-3.5 w-3.5" />
                <span>{wildCoins.toLocaleString()} WC</span>
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-2.5 text-[11px] text-[#A3AAA0] font-mono-num">
              <span>{vehicleName}</span>
              <span className="text-white/20">·</span>
              <span>ALT {telemetry.altitudeM}m</span>
              <span className="text-white/20">·</span>
              <span>PITCH {telemetry.pitchDeg}°</span>
              <span className="text-white/20">·</span>
              <span className={Math.abs(telemetry.rollDeg) > 28 ? 'text-amber-400 font-semibold' : ''}>
                ROLL {telemetry.rollDeg}°
              </span>
              <span className="hidden sm:inline text-white/20">·</span>
              <span className="hidden sm:inline-flex items-center gap-1">
                <CloudSun className="h-3 w-3 text-[#A5C96B]" />
                {atmosphere ? `${atmosphere.weatherLabel} · ${atmosphere.formattedClock}` : 'Clear Alpine'}
              </span>
            </div>
          </div>

          {telemetry.waterWarning && (
            <div className="rounded-lg border border-amber-400/55 bg-amber-950/85 px-3.5 py-1.5 text-xs font-semibold text-amber-200">
              DEEP WATER ({telemetry.waterDepthCm} cm) — SLOW FORDING / ENGINE INTAKE RISK
            </div>
          )}

          {/* Quick Buttons */}
          <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onPause}
              className="flex h-9 items-center gap-1.5 rounded border border-white/12 bg-[#101311]/92 px-3 text-xs font-medium text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
            >
              <Pause className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>Pause</span>
            </button>
            <button
              type="button"
              onClick={onOpenMissionBoard}
              className="flex h-9 items-center gap-1.5 rounded border border-[#A5C96B]/40 bg-[#182018] px-3 text-xs font-semibold text-[#A5C96B] hover:border-[#A5C96B] cursor-pointer"
            >
              <Compass className="h-3.5 w-3.5" />
              <span>Missions (B)</span>
            </button>
            <button
              type="button"
              onClick={onOpenMap}
              className="flex h-9 items-center gap-1.5 rounded border border-white/15 bg-[#101311]/92 px-3 text-xs font-semibold text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
            >
              <MapIcon className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>Map (N)</span>
            </button>
            <button
              type="button"
              onClick={onToggleCamera}
              className="flex h-9 items-center gap-1.5 rounded border border-white/12 bg-[#101311]/92 px-3 text-xs font-medium text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
            >
              <Camera className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>{cameraMode === 'third-person' ? 'Chase' : 'Cockpit'}</span>
            </button>
            <button
              type="button"
              onClick={onResetVehicle}
              className="flex h-9 items-center gap-1.5 rounded border border-white/12 bg-[#101311]/92 px-3 text-xs font-medium text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5 text-[#A3AAA0]" />
              <span>Recover</span>
            </button>
            <button
              type="button"
              onClick={onToggleWinchMode}
              className={`flex h-9 items-center gap-1.5 rounded border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                telemetry.winch.attached
                  ? 'border-orange-400/80 bg-orange-950/85 text-orange-200'
                  : telemetry.winch.modeActive
                    ? 'border-[#A5C96B] bg-[#182418] text-[#A5C96B]'
                    : 'border-white/12 bg-[#101311]/92 text-[#F3F4EF] hover:border-[#A5C96B]'
              }`}
            >
              <Anchor className="h-3.5 w-3.5" />
              <span>Winch (V)</span>
            </button>
            {needsRepair && (
              <button
                type="button"
                onClick={onRepairVehicle}
                className="flex h-9 items-center gap-1.5 rounded border border-amber-400/50 bg-[#272013] px-3 text-xs font-semibold text-amber-200 hover:border-amber-300 cursor-pointer"
              >
                <Wrench className="h-3.5 w-3.5" />
                <span>Field Repair</span>
              </button>
            )}
            <button
              type="button"
              onClick={onToggleHud}
              title="Hide HUD (H)"
              className="flex h-9 items-center gap-1.5 rounded border border-white/12 bg-[#101311]/92 px-2.5 text-xs text-[#A3AAA0] hover:border-[#A5C96B] hover:text-[#F3F4EF] cursor-pointer"
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              aria-label={isMuted ? 'Unmute audio' : 'Mute audio'}
              className="flex h-9 w-9 items-center justify-center rounded border border-white/12 bg-[#101311]/92 text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
            >
              {isMuted ? (
                <VolumeX className="h-3.5 w-3.5 text-[#A3AAA0]" />
              ) : (
                <Volume2 className="h-3.5 w-3.5 text-[#A5C96B]" />
              )}
            </button>
          </div>

          {/* Active Mission HUD Tracker */}
          {missionSnapshot.active && missionSnapshot.mission && (
            <div className="pointer-events-auto rounded-lg border border-[#A5C96B]/40 bg-[#101311]/95 px-4 py-3 text-xs">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold tracking-wider text-[#A5C96B]">
                    ACTIVE CONTRACT · {missionSnapshot.mission.categoryLabel.toUpperCase()}
                  </div>
                  <div className="mt-0.5 font-display text-base font-bold text-[#F3F4EF]">
                    {missionSnapshot.mission.title}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onCancelMission}
                  title="Abandon mission"
                  className="rounded border border-white/10 p-1 text-[#A3AAA0] hover:border-red-400/50 hover:text-red-300 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-3 border-t border-white/[0.08] pt-2.5">
                <div className="flex items-center gap-2">
                  <div
                    className="flex h-7 w-7 items-center justify-center rounded-full border border-[#A5C96B]/45 bg-[#181D19]"
                    style={{ transform: `rotate(${missionSnapshot.relativeBearingDeg}deg)` }}
                  >
                    <Navigation className="h-3.5 w-3.5 text-[#A5C96B]" />
                  </div>
                  <div>
                    <div className="font-semibold text-[#F3F4EF]">
                      {missionSnapshot.nextCheckpointLabel}
                    </div>
                    <div className="text-[11px] text-[#A3AAA0] font-mono-num">
                      Gate {missionSnapshot.currentCheckpointIdx + 1}/{missionSnapshot.totalCheckpoints}
                    </div>
                  </div>
                </div>

                <div className="text-right font-mono-num">
                  <div className="text-base font-bold text-[#A5C96B]">
                    {formatHudDist(missionSnapshot.distanceToNextM)}
                  </div>
                  {missionSnapshot.timeRemainingSec !== null && (
                    <div
                      className={`text-[11px] ${
                        missionSnapshot.timeRemainingSec <= 15 ? 'text-red-400 font-bold' : 'text-[#A3AAA0]'
                      }`}
                    >
                      {formatHudTime(missionSnapshot.timeRemainingSec)}
                    </div>
                  )}
                </div>
              </div>

              {missionSnapshot.mission.cargoFragile && (
                <div className="mt-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="flex items-center gap-1 text-amber-300">
                      <ShieldAlert className="h-3 w-3" />
                      Cargo Integrity
                    </span>
                    <span className="font-mono-num font-bold text-[#F3F4EF]">
                      {missionSnapshot.cargoIntegrityPct}%
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full transition-all ${
                        missionSnapshot.cargoIntegrityPct < 55 ? 'bg-amber-400' : 'bg-[#A5C96B]'
                      }`}
                      style={{ width: `${missionSnapshot.cargoIntegrityPct}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Custom GPS Pin Card */}
          {customWaypoint && (
            <div className="pointer-events-auto flex items-center justify-between gap-3 rounded-lg border border-sky-400/40 bg-[#101311]/92 px-3.5 py-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <div
                  className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-sky-400/45 bg-[#121a20]"
                  style={{ transform: `rotate(${customWpBearingDeg}deg)` }}
                >
                  <Navigation className="h-3 w-3 text-sky-400" />
                </div>
                <div className="min-w-0">
                  <div className="truncate font-semibold text-[#F3F4EF]">{customWaypoint.label}</div>
                  <div className="text-[10px] text-[#A3AAA0] font-mono-num">
                    GPS WAYPOINT · {formatHudDist(customWpDist)}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClearCustomWaypoint}
                title="Clear GPS pin"
                className="rounded border border-white/10 p-1 text-[#A3AAA0] hover:border-red-400/50 hover:text-red-300 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* TOP RIGHT: Transfer Case (2H/4H/4L), Diff Lock, Surface & Lights */}
        <div className="pointer-events-auto flex flex-col items-end gap-2">
          <div className="rounded-lg border border-white/[0.09] bg-[#101311]/92 px-4 py-2.5 text-right text-xs">
            <div className="flex items-center justify-end gap-2.5">
              <span className="font-mono-num font-bold text-[#A5C96B]">{telemetry.driveMode}</span>
              <span className="text-white/20">·</span>
              <span className="font-medium text-[#F3F4EF]">
                {telemetry.inWater ? `River Ford (${telemetry.waterDepthCm}cm)` : telemetry.surface}
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[#A3AAA0]">
              Diff Lock:{' '}
              <span className={telemetry.diffLock ? 'font-semibold text-[#A5C96B]' : 'text-[#A3AAA0]'}>
                {telemetry.diffLock ? 'LOCKED' : 'OPEN'}
              </span>
            </div>
          </div>

          {/* Transfer Case 2H / 4H / 4L */}
          <div className="flex items-center rounded border border-white/12 bg-[#101311]/92 p-1">
            {(['2H', '4H', '4L'] as DriveMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onSetDriveMode(mode)}
                className={`h-7 rounded px-2.5 text-xs font-mono-num font-bold transition-colors cursor-pointer ${
                  telemetry.driveMode === mode
                    ? 'bg-[#A5C96B] text-[#101311]'
                    : 'text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                {mode}
              </button>
            ))}
            <span className="px-1.5 text-[10px] text-[#A3AAA0]">(M)</span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleDiffLock}
              className={`flex h-9 items-center gap-1.5 rounded border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                telemetry.diffLock
                  ? 'border-[#A5C96B] bg-[#738C4A] text-[#F3F4EF]'
                  : 'border-white/12 bg-[#101311]/92 text-[#A3AAA0] hover:text-[#F3F4EF]'
              }`}
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Diff Lock (G)</span>
            </button>
            <button
              type="button"
              onClick={onToggleHeadlights}
              className={`flex h-9 items-center gap-1.5 rounded border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                telemetry.headlightsOn
                  ? 'border-amber-400/50 bg-[#272215] text-amber-200'
                  : 'border-white/12 bg-[#101311]/92 text-[#A3AAA0] hover:text-[#F3F4EF]'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>Lights (L)</span>
            </button>
          </div>

          {telemetry.winch.modeActive && (
            <div
              data-testid="desktop-winch-panel"
              className="w-[262px] rounded-lg border border-white/14 bg-[#101311]/94 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                <div className="flex items-center gap-1.5 font-bold tracking-wider text-[#F3F4EF]">
                  <Anchor
                    className={`h-3.5 w-3.5 ${
                      telemetry.winch.attached ? 'text-orange-400' : 'text-[#A5C96B]'
                    }`}
                  />
                  <span>ELECTRIC WINCH</span>
                </div>
                <span
                  className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-bold ${
                    telemetry.winch.attached
                      ? 'bg-orange-500/20 text-orange-300'
                      : telemetry.winch.inRangeCount > 0
                        ? 'bg-[#A5C96B]/20 text-[#A5C96B]'
                        : 'bg-white/10 text-[#A3AAA0]'
                  }`}
                >
                  {telemetry.winch.attached
                    ? 'HOOKED'
                    : telemetry.winch.inRangeCount > 0
                      ? `${telemetry.winch.inRangeCount} IN RANGE`
                      : 'NO ANCHOR'}
                </span>
              </div>

              <div className="mt-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="truncate font-semibold text-[#F3F4EF]">
                    {telemetry.winch.selectedAnchorLabel ?? 'Move closer to tree, boulder or post'}
                  </span>
                  {telemetry.winch.selectedAnchorLabel && (
                    <span className="shrink-0 font-mono-num text-[#A3AAA0]">
                      {telemetry.winch.selectedAnchorDistM.toFixed(1)}m
                    </span>
                  )}
                </div>

                {telemetry.winch.selectedAnchorBlocked && (
                  <div className="rounded border border-red-400/40 bg-red-950/60 px-2 py-1 text-[10px] font-semibold text-red-200">
                    Path obstructed — cycle anchor (Y) or reposition
                  </div>
                )}

                {telemetry.winch.attached && (
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-mono-num text-[#A3AAA0]">
                      <span>CABLE {telemetry.winch.cableLengthM.toFixed(1)}m / {telemetry.winch.maxRangeM}m</span>
                      <span className={telemetry.winch.tensionPct > 80 ? 'text-orange-300 font-bold' : ''}>
                        LOAD {telemetry.winch.tensionPct}%
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full transition-all ${
                          telemetry.winch.tensionPct > 75 ? 'bg-orange-400' : 'bg-[#A5C96B]'
                        }`}
                        style={{ width: `${Math.max(4, telemetry.winch.tensionPct)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={onWinchAttachOrDetach}
                    className={`flex h-8 items-center justify-center gap-1 rounded border px-2 text-[11px] font-bold cursor-pointer ${
                      telemetry.winch.attached
                        ? 'border-orange-400/70 bg-orange-950/80 text-orange-200 hover:border-orange-300'
                        : 'border-[#A5C96B]/60 bg-[#182418] text-[#A5C96B] hover:border-[#A5C96B]'
                    }`}
                  >
                    {telemetry.winch.attached ? <Unlink className="h-3 w-3" /> : <Anchor className="h-3 w-3" />}
                    <span>{telemetry.winch.attached ? 'Detach (F)' : 'Hook (F)'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onWinchCycleAnchor}
                    className="flex h-8 items-center justify-center gap-1 rounded border border-white/15 bg-[#181D19] px-2 text-[11px] font-medium text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3 text-[#A5C96B]" />
                    <span>Next (Y)</span>
                  </button>
                </div>

                {telemetry.winch.attached && (
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        onWinchActionChange('reel');
                      }}
                      onPointerUp={() => onWinchActionChange('hold')}
                      onPointerCancel={() => onWinchActionChange('hold')}
                      onPointerLeave={() => {
                        if (telemetry.winch.action === 'reel') onWinchActionChange('hold');
                      }}
                      className={`flex h-8 items-center justify-center gap-1 rounded border px-2 text-[11px] font-bold cursor-pointer ${
                        telemetry.winch.action === 'reel'
                          ? 'border-[#A5C96B] bg-[#A5C96B] text-[#101311]'
                          : 'border-white/15 bg-[#181D19] text-[#F3F4EF] hover:border-[#A5C96B]'
                      }`}
                    >
                      <ArrowDownToLine className="h-3 w-3" />
                      <span>Reel In (E)</span>
                    </button>
                    <button
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        onWinchActionChange('payout');
                      }}
                      onPointerUp={() => onWinchActionChange('hold')}
                      onPointerCancel={() => onWinchActionChange('hold')}
                      onPointerLeave={() => {
                        if (telemetry.winch.action === 'payout') onWinchActionChange('hold');
                      }}
                      className={`flex h-8 items-center justify-center gap-1 rounded border px-2 text-[11px] font-bold cursor-pointer ${
                        telemetry.winch.action === 'payout'
                          ? 'border-sky-400 bg-sky-400 text-[#101311]'
                          : 'border-white/15 bg-[#181D19] text-[#F3F4EF] hover:border-sky-400'
                      }`}
                    >
                      <ArrowUpFromLine className="h-3 w-3" />
                      <span>Pay Out (Q)</span>
                    </button>
                  </div>
                )}

                <div className="text-[10px] text-[#A3AAA0]">
                  Tip: Click any highlighted anchor in 3D or press <strong className="text-[#F3F4EF]">Y</strong>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM ROW */}
      <div className="flex items-end justify-between gap-4">
        {/* BOTTOM LEFT: Live Floating Topographic Map */}
        <div className="block">
          <FloatingMiniMap
            posX={telemetry.posX}
            posZ={telemetry.posZ}
            headingDeg={telemetry.headingDeg}
            altitudeM={telemetry.altitudeM}
            missionSnapshot={missionSnapshot}
            customWaypoint={customWaypoint}
            discoveredLocationIds={discoveredLocationIds}
            variant="desktop"
            onOpenFullMap={onOpenMap}
          />
        </div>

        {/* BOTTOM CENTER: Controls Strip */}
        <div className="hidden xl:flex items-center gap-3 rounded border border-white/[0.08] bg-[#101311]/88 px-4 py-1.5 text-[11px] text-[#A3AAA0]">
          <span><strong className="text-[#F3F4EF]">W/S</strong> Drive / Rev</span>
          <span className="text-white/20">·</span>
          <span><strong className="text-[#F3F4EF]">A/D</strong> Steer</span>
          <span className="text-white/20">·</span>
          <span><strong className="text-[#F3F4EF]">M</strong> 2H/4H/4L</span>
          <span className="text-white/20">·</span>
          <span><strong className="text-[#F3F4EF]">G</strong> Diff Lock</span>
          <span className="text-white/20">·</span>
          <span><strong className="text-[#F3F4EF]">N</strong> Map</span>
          <span className="text-white/20">·</span>
          <span><strong className="text-[#F3F4EF]">B</strong> Missions</span>
          <span className="text-white/20">·</span>
          <span><strong className="text-[#F3F4EF]">C</strong> Cockpit</span>
          <span className="text-white/20">·</span>
          <span><strong className="text-[#F3F4EF]">V</strong> Winch</span>
        </div>

        {/* BOTTOM RIGHT: Speedometer, RPM, Gear, Wear & Temperature */}
        <div className="rounded-lg border border-white/[0.09] bg-[#101311]/94 px-4 py-3 sm:px-5 sm:py-4 min-w-[220px] sm:min-w-[275px]">
          <div className="flex items-baseline justify-between gap-6">
            <div>
              <div className="font-display font-mono-num text-5xl font-bold tracking-tight text-[#F3F4EF] leading-none">
                {telemetry.speedKmh}
              </div>
              <div className="mt-1 text-[11px] font-semibold tracking-wider text-[#A3AAA0]">
                KM/H
              </div>
            </div>

            <div className="text-right">
              <div className="flex items-baseline justify-end gap-2">
                <span className="text-xs text-[#A3AAA0]">GEAR</span>
                <span className="font-display font-mono-num text-3xl font-bold text-[#A5C96B]">
                  {telemetry.gearLabel}
                </span>
              </div>
              <div className="mt-0.5 font-mono-num text-[11px] text-[#A3AAA0]">
                {telemetry.rpm} RPM
              </div>
            </div>
          </div>

          {/* RPM Bar */}
          <div className="mt-3 flex items-center gap-1" aria-label="RPM Gauge">
            {Array.from({ length: rpmBars }).map((_, i) => {
              const active = i < activeBars;
              const isRedline = i >= rpmBars - 3;
              return (
                <div
                  key={i}
                  className={`h-2 flex-1 rounded-xs transition-colors ${
                    active ? (isRedline ? 'bg-red-500' : 'bg-[#A5C96B]') : 'bg-white/10'
                  }`}
                />
              );
            })}
          </div>

          {/* Condition, Fuel & Engine Temp */}
          <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-white/[0.08] pt-2.5 text-[11px] font-mono-num">
            <div className="flex items-center justify-between text-[#A3AAA0]">
              <span className="flex items-center gap-1">
                <Fuel className="h-3 w-3 text-[#A5C96B]" />
                FUEL
              </span>
              <span className="font-semibold text-[#F3F4EF]">{telemetry.fuelPct}%</span>
            </div>
            <div className="flex items-center justify-between text-[#A3AAA0]">
              <span className="flex items-center gap-1">
                <Flame className={`h-3 w-3 ${telemetry.overheated ? 'text-red-400' : 'text-[#738C4A]'}`} />
                TEMP
              </span>
              <span className={`font-semibold ${telemetry.overheated ? 'text-red-400' : 'text-[#F3F4EF]'}`}>
                {telemetry.engineTempC}°C
              </span>
            </div>
            <div className="flex items-center justify-between text-[#A3AAA0]">
              <span>BODY</span>
              <span className={`font-semibold ${telemetry.bodyHealthPct < 65 ? 'text-amber-300' : 'text-[#F3F4EF]'}`}>
                {telemetry.bodyHealthPct}%
              </span>
            </div>
            <div className="flex items-center justify-between text-[#A3AAA0]">
              <span>TIRES</span>
              <span className={`font-semibold ${telemetry.tireConditionPct < 65 ? 'text-amber-300' : 'text-[#F3F4EF]'}`}>
                {telemetry.tireConditionPct}%
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});
