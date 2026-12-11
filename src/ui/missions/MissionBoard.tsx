import React, { useState } from 'react';
import {
  Clock,
  Coins,
  Compass,
  Flag,
  MapPin,
  Mountain,
  Play,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { MissionDefinition } from '../../missions/types';
import { getLandmarkById, getLandmarkElevationAndSlope } from '../../missions/locations';
import { TRAIL_ROUTES } from '../../terrain/TerrainSampler';

function formatMissionDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m}m`;
}

function formatDispatchClock(sec: number | null): string {
  if (sec === null) return 'Unlimited';
  if (sec < 120) return `${sec}s`;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins} min`;
}

interface MissionBoardProps {
  missions: MissionDefinition[];
  activeMissionId: string | null;
  wildCoins: number;
  discoveredLocationIds: string[];
  onAcceptAndStart: (mission: MissionDefinition) => void;
  onCancelActive: () => void;
  onRefreshBoard: () => void;
  onClose?: () => void;
  inGameOverlay?: boolean;
}

export const MissionBoard: React.FC<MissionBoardProps> = ({
  missions,
  activeMissionId,
  wildCoins,
  discoveredLocationIds,
  onAcceptAndStart,
  onCancelActive,
  onRefreshBoard,
  onClose,
  inGameOverlay = false,
}) => {
  const [previewMission, setPreviewMission] = useState<MissionDefinition | null>(null);

  const previewLandmark = previewMission ? getLandmarkById(previewMission.locationId) : undefined;
  const previewElev = previewLandmark ? getLandmarkElevationAndSlope(previewLandmark) : null;

  return (
    <div
      id={inGameOverlay ? undefined : 'missions-board'}
      className={
        inGameOverlay
          ? 'fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4 overflow-y-auto'
          : 'scroll-mt-20 mx-auto max-w-[1440px] px-5 py-8 sm:px-8 sm:py-10'
      }
    >
      <div
        className={
          inGameOverlay
            ? 'w-full max-w-5xl rounded-lg border border-white/[0.12] bg-[#101311] p-5 sm:p-8 max-h-[92dvh] overflow-y-auto'
            : 'w-full'
        }
      >
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-white/[0.09] pb-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#A5C96B]">
              HIGHLAND PASS DISPATCH
            </div>
            <h1 className="mt-1.5 font-display text-3xl font-bold tracking-tight text-[#F3F4EF]">
              EXPEDITION MISSIONS
            </h1>
            <p className="mt-1 text-xs text-[#A3AAA0]">
              Accept automated off-road contracts to earn WILD COINS and unlock higher-tier 4x4 vehicles.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded border border-[#A5C96B]/30 bg-[#181D19] px-3.5 py-2 text-xs">
              <Coins className="h-4 w-4 text-[#A5C96B]" />
              <span className="text-[#A3AAA0]">Balance</span>
              <span className="font-mono-num font-bold text-[#F3F4EF]">
                {wildCoins.toLocaleString()} WC
              </span>
            </div>

            <button
              type="button"
              onClick={onRefreshBoard}
              disabled={Boolean(activeMissionId)}
              title={activeMissionId ? 'Finish or cancel active mission before refreshing' : 'Generate new contracts'}
              className="flex h-9 items-center gap-1.5 rounded border border-white/15 bg-[#181D19] px-3.5 text-xs font-semibold text-[#F3F4EF] hover:border-[#A5C96B] disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>Refresh Contracts</span>
            </button>

            {onClose && (
              <button
                type="button"
                onClick={onClose}
                className="flex h-10 min-w-[44px] items-center gap-1.5 rounded border border-white/15 bg-[#181D19] px-3 text-xs font-semibold text-[#A3AAA0] hover:text-[#F3F4EF] cursor-pointer"
              >
                <X className="h-4 w-4" />
                <span>Close</span>
              </button>
            )}
          </div>
        </div>

        {/* Mission Grid */}
        <div className="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2">
          {missions.map((mission) => {
            const isActive = mission.instanceId === activeMissionId;
            const isNewLocation = !discoveredLocationIds.includes(mission.locationId);
            const diffColor =
              mission.difficulty === 'Very Hard'
                ? 'text-rose-300 border-rose-400/40 bg-rose-950/35'
                : mission.difficulty === 'Hard'
                  ? 'text-amber-300 border-amber-400/35 bg-amber-950/30'
                  : mission.difficulty === 'Medium'
                    ? 'text-[#A5C96B] border-[#A5C96B]/35 bg-[#1c2619]'
                    : 'text-[#d1dbd0] border-white/15 bg-[#181D19]';

            return (
              <article
                key={mission.instanceId}
                className={`flex flex-col justify-between rounded-lg border p-5 transition-colors ${
                  isActive
                    ? 'border-[#A5C96B] bg-[#1a2219]'
                    : 'border-white/[0.09] bg-[#181D19] hover:border-white/25'
                }`}
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#A5C96B]">{mission.categoryLabel}</span>
                      {isNewLocation && (
                        <span className="text-[11px] font-medium text-amber-300">
                          · Uncharted (+50 WC)
                        </span>
                      )}
                    </div>
                    <span className={`rounded border px-2 py-0.5 text-[11px] font-semibold ${diffColor}`}>
                      {mission.difficulty.toUpperCase()}
                    </span>
                  </div>

                  <h3 className="mt-2 font-display text-xl font-bold text-[#F3F4EF]">
                    {mission.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-[#A3AAA0]">
                    {mission.description}
                  </p>

                  {/* Telemetry Spec Strip */}
                  <div className="mt-4 grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-3.5 text-xs sm:grid-cols-4">
                    <div>
                      <div className="text-[10px] text-[#A3AAA0]">REWARD</div>
                      <div className="mt-0.5 flex items-center gap-1 font-mono-num font-bold text-[#A5C96B]">
                        <Coins className="h-3.5 w-3.5" />
                        <span>{mission.baseRewardCoins} WC</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#A3AAA0]">DISTANCE</div>
                      <div className="mt-0.5 flex items-center gap-1 font-mono-num text-[#F3F4EF]">
                        <Compass className="h-3.5 w-3.5 text-[#738C4A]" />
                        <span>{formatMissionDistance(mission.distanceM)}</span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#A3AAA0]">GRADE / GEAR</div>
                      <div className="mt-0.5 flex items-center gap-1 font-mono-num text-[#F3F4EF]">
                        <Mountain className="h-3.5 w-3.5 text-[#738C4A]" />
                        <span>
                          {mission.estimatedSlopeDeg}° · {mission.recommendedDriveMode}
                        </span>
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-[#A3AAA0]">DISPATCH CLOCK</div>
                      <div className="mt-0.5 flex items-center gap-1 font-mono-num text-[#F3F4EF]">
                        <Clock className="h-3.5 w-3.5 text-[#738C4A]" />
                        <span>{formatDispatchClock(mission.timeLimitSec)}</span>
                      </div>
                    </div>
                  </div>

                  {mission.cargoFragile && (
                    <div className="mt-3 flex items-center gap-1.5 text-[11px] text-amber-300">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      <span>Fragile freight: maintain ≥{mission.minCargoIntegrityPct}% load integrity</span>
                    </div>
                  )}
                </div>

                {/* Card Actions */}
                <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-white/[0.08] pt-4">
                  <button
                    type="button"
                    onClick={() => setPreviewMission(mission)}
                    className="flex h-9 items-center gap-1.5 rounded border border-white/15 bg-[#101311] px-3.5 text-xs font-semibold text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
                  >
                    <MapPin className="h-3.5 w-3.5 text-[#A5C96B]" />
                    <span>View Location</span>
                  </button>

                  {isActive ? (
                    <button
                      type="button"
                      onClick={onCancelActive}
                      className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded border border-red-400/40 bg-red-950/35 px-4 text-xs font-bold text-red-200 hover:bg-red-900/45 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span>Cancel Active Mission</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onAcceptAndStart(mission)}
                      className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded bg-[#A5C96B] px-4 text-xs font-bold tracking-wider text-[#101311] hover:bg-[#b8da7f] cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>{inGameOverlay ? 'START MISSION' : 'ACCEPT & DEPLOY'}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>

        {/* Route Location Map Preview Sub-Modal */}
        {previewMission && (
          <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4">
            <div className="w-full max-w-xl max-h-[92dvh] overflow-y-auto rounded-lg border border-white/[0.12] bg-[#101311] p-5 sm:p-6">
              <div className="flex items-start justify-between gap-4 border-b border-white/[0.09] pb-4">
                <div>
                  <div className="text-[11px] font-semibold tracking-wider text-[#A5C96B]">
                    ROUTE RECONNAISSANCE · {previewMission.categoryLabel.toUpperCase()}
                  </div>
                  <h3 className="mt-1 font-display text-xl font-bold text-[#F3F4EF]">
                    {previewMission.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setPreviewMission(null)}
                  className="rounded border border-white/15 bg-[#181D19] p-1.5 text-[#A3AAA0] hover:text-[#F3F4EF] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Clean SVG Topographic Route Preview across 2048m Highland World */}
              <div className="mt-4 overflow-hidden rounded border border-white/[0.09] bg-[#141916] p-3">
                <svg viewBox="-820 -640 1640 1280" className="h-64 w-full">
                  {/* Grid lines */}
                  <line x1="-820" y1="0" x2="820" y2="0" stroke="rgba(255,255,255,0.06)" strokeWidth="4" />
                  <line x1="0" y1="-640" x2="0" y2="640" stroke="rgba(255,255,255,0.06)" strokeWidth="4" />

                  {/* All 4 interconnected mountain corridors */}
                  {TRAIL_ROUTES.map((route) => (
                    <polyline
                      key={route.id}
                      fill="none"
                      stroke="#506238"
                      strokeWidth="12"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={route.waypoints.map((w) => `${w.x},${w.z}`).join(' ')}
                    />
                  ))}

                  {/* Route line between checkpoints */}
                  <polyline
                    fill="none"
                    stroke="#A5C96B"
                    strokeWidth="9"
                    strokeDasharray="20 14"
                    points={[
                      `${previewMission.startPos.x},${previewMission.startPos.z}`,
                      ...previewMission.checkpoints.map((c) => `${c.x},${c.z}`),
                    ].join(' ')}
                  />

                  {/* Start position */}
                  <circle
                    cx={previewMission.startPos.x}
                    cy={previewMission.startPos.z}
                    r="24"
                    fill="#F3F4EF"
                    stroke="#101311"
                    strokeWidth="6"
                  />

                  {/* Checkpoints */}
                  {previewMission.checkpoints.map((cp, idx) => (
                    <g key={cp.id}>
                      <circle
                        cx={cp.x}
                        cy={cp.z}
                        r={idx === previewMission.checkpoints.length - 1 ? 30 : 18}
                        fill={idx === previewMission.checkpoints.length - 1 ? '#A5C96B' : '#f59e0b'}
                        stroke="#101311"
                        strokeWidth="6"
                      />
                    </g>
                  ))}
                </svg>
                <div className="mt-2 flex items-center justify-between text-[11px] text-[#A3AAA0]">
                  <span>White Dot: Launch · Amber/Green: Objective Gate(s)</span>
                  {previewElev && (
                    <span className="font-mono-num text-[#F3F4EF]">
                      ALT {previewElev.altitudeM}m · GRADE {previewElev.slopeDeg}°
                    </span>
                  )}
                </div>
              </div>

              <div className="mt-4 space-y-2 text-xs text-[#A3AAA0]">
                <p className="text-[#F3F4EF]">{previewMission.briefing}</p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {previewMission.checkpoints.map((cp, idx) => (
                    <span
                      key={cp.id}
                      className="flex items-center gap-1 rounded border border-white/10 bg-[#181D19] px-2.5 py-1 text-[11px]"
                    >
                      <Flag className="h-3 w-3 text-[#A5C96B]" />
                      <span>
                        {idx + 1}. {cp.label}
                      </span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setPreviewMission(null)}
                  className="h-9 rounded border border-white/15 bg-[#181D19] px-4 text-xs font-semibold text-[#F3F4EF] cursor-pointer"
                >
                  Close Preview
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const selected = previewMission;
                    setPreviewMission(null);
                    onAcceptAndStart(selected);
                  }}
                  className="h-9 rounded bg-[#A5C96B] px-5 text-xs font-bold text-[#101311] hover:bg-[#b8da7f] cursor-pointer"
                >
                  ACCEPT & START
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
