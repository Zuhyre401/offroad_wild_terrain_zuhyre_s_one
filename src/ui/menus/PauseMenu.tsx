import React from 'react';
import {
  Camera,
  Clock,
  CloudSun,
  Compass,
  Home,
  Map as MapIcon,
  Play,
  RotateCcw,
  Sliders,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { CameraMode } from '../../camera/CameraManager';
import { AtmosphereSnapshot } from '../../engine/EnvironmentAtmosphere';

interface PauseMenuProps {
  cameraMode: CameraMode;
  isMuted: boolean;
  atmosphere?: AtmosphereSnapshot | null;
  onCycleWeather?: () => void;
  onCycleTimeOfDay?: () => void;
  onResume: () => void;
  onToggleCamera: () => void;
  onResetInPlace: () => void;
  onReturnToBasecamp: () => void;
  onRepairVehicle: () => void;
  onOpenMissions: () => void;
  onOpenMap: () => void;
  onToggleMute: () => void;
  onOpenGarage: () => void;
  onExitToMenu: () => void;
}

export const PauseMenu: React.FC<PauseMenuProps> = ({
  cameraMode,
  isMuted,
  atmosphere,
  onCycleWeather,
  onCycleTimeOfDay,
  onResume,
  onToggleCamera,
  onResetInPlace,
  onReturnToBasecamp,
  onRepairVehicle,
  onOpenMissions,
  onOpenMap,
  onToggleMute,
  onOpenGarage,
  onExitToMenu,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/70 p-4">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto rounded-lg border border-white/[0.09] bg-[#101311]/98 p-5 sm:p-7">
        <div className="flex items-center justify-between border-b border-white/[0.09] pb-4">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#F3F4EF]">SIMULATION PAUSED</h2>
            <p className="mt-0.5 text-xs text-[#A3AAA0]">Highland Pass Expedition</p>
          </div>
          <span className="font-mono-num text-xs text-[#A3AAA0]">ESC</span>
        </div>

        <div className="mt-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="flex h-11 items-center justify-center gap-2 rounded bg-[#A5C96B] px-4 text-xs font-bold tracking-wider text-[#101311] transition-colors hover:bg-[#b8da7f] cursor-pointer"
          >
            <Play className="h-4 w-4 fill-current" />
            <span>RESUME DRIVING</span>
          </button>

          <button
            type="button"
            onClick={onOpenMissions}
            className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Compass className="h-4 w-4 text-[#A5C96B]" />
              <span>Mission Board</span>
            </span>
            <span className="font-mono-num text-[#A3AAA0]">B</span>
          </button>

          <button
            type="button"
            onClick={onOpenMap}
            className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <MapIcon className="h-4 w-4 text-[#A5C96B]" />
              <span>Expedition Map</span>
            </span>
            <span className="font-mono-num text-[#A3AAA0]">N</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onRepairVehicle();
              onResume();
            }}
            className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Wrench className="h-4 w-4 text-[#A5C96B]" />
              <span>Field Repair & Refuel</span>
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleCamera}
            className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Camera className="h-4 w-4 text-[#A5C96B]" />
              <span>Camera View</span>
            </span>
            <span className="text-[#A3AAA0]">
              {cameraMode === 'third-person' ? 'Third-Person Chase' : 'First-Person Cockpit'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onResetInPlace();
              onResume();
            }}
            className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <RotateCcw className="h-4 w-4 text-[#A5C96B]" />
              <span>Right Vehicle in Place</span>
            </span>
            <span className="font-mono-num text-[#A3AAA0]">R</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onReturnToBasecamp();
              onResume();
            }}
            className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Home className="h-4 w-4 text-[#A5C96B]" />
              <span>Return to Basecamp</span>
            </span>
            <span className="font-mono-num text-[#A3AAA0]">Shift+R</span>
          </button>

          {onCycleWeather && (
            <button
              type="button"
              onClick={onCycleWeather}
              className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <CloudSun className="h-4 w-4 text-[#A5C96B]" />
                <span>Weather Condition</span>
              </span>
              <span className="text-[#A5C96B] font-semibold">
                {atmosphere?.weatherLabel ?? 'Clear Alpine'}
              </span>
            </button>
          )}

          {onCycleTimeOfDay && (
            <button
              type="button"
              onClick={onCycleTimeOfDay}
              className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 text-[#A5C96B]" />
                <span>Time of Day</span>
              </span>
              <span className="font-mono-num text-[#A3AAA0]">
                {atmosphere?.formattedClock ?? '10:24'}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              {isMuted ? (
                <VolumeX className="h-4 w-4 text-[#A3AAA0]" />
              ) : (
                <Volume2 className="h-4 w-4 text-[#A5C96B]" />
              )}
              <span>Engine & Terrain Audio</span>
            </span>
            <span className="text-[#A3AAA0]">{isMuted ? 'Muted' : 'Active'}</span>
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="flex h-11 items-center justify-between rounded border border-white/[0.09] bg-[#181D19] px-4 text-xs font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            <span className="flex items-center gap-2.5">
              <Sliders className="h-4 w-4 text-[#A5C96B]" />
              <span>Return to Garage</span>
            </span>
          </button>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-white/[0.09] pt-4">
          <button
            type="button"
            onClick={onExitToMenu}
            className="text-xs font-semibold text-[#A3AAA0] hover:text-[#F3F4EF] transition-colors cursor-pointer"
          >
            EXIT TO MAIN MENU
          </button>
          <span className="text-xs text-[#A3AAA0]">Swipe or drag screen to orbit camera</span>
        </div>
      </div>
    </div>
  );
};
