import React from 'react';
import { Map as MapIcon, X } from 'lucide-react';
import {
  CustomWaypoint,
  HighlandTopoMap,
  MapMissionOverlay,
  MapPlayerPosition,
} from './HighlandTopoMap';

interface MapModalProps {
  playerPos?: MapPlayerPosition | null;
  discoveredLocationIds: string[];
  missionOverlay?: MapMissionOverlay | null;
  customWaypoint: CustomWaypoint | null;
  onSetCustomWaypoint: (wp: CustomWaypoint | null) => void;
  onClose: () => void;
}

export const MapModal: React.FC<MapModalProps> = ({
  playerPos,
  discoveredLocationIds,
  missionOverlay,
  customWaypoint,
  onSetCustomWaypoint,
  onClose,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/78 p-2.5 sm:p-5">
      <div className="flex h-[92dvh] w-full max-w-[1280px] flex-col overflow-hidden rounded-lg border border-white/[0.12] bg-[#101311] p-3.5 sm:p-5">
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-white/[0.09] pb-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded border border-[#A5C96B]/40 bg-[#182018] text-[#A5C96B]">
              <MapIcon className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold text-[#F3F4EF]">
                HIGHLAND PASS EXPEDITION MAP
              </h2>
              <div className="text-xs text-[#A3AAA0] font-mono-num">
                {playerPos ? (
                  <>
                    {playerPos.locationLabel} · X {Math.round(playerPos.x)}m / Z{' '}
                    {Math.round(playerPos.z)}m · ALT {playerPos.altitudeM}m
                  </>
                ) : (
                  '1024m × 1024m Alpine Survey Sector'
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="hidden sm:inline font-mono-num text-xs text-[#A3AAA0]">
              N / ESC to close
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close expedition map"
              className="flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded border border-white/15 bg-[#181D19] px-3 text-xs font-semibold text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
            >
              <X className="h-4 w-4" />
              <span className="hidden sm:inline">Close</span>
            </button>
          </div>
        </div>

        <div className="mt-3 min-h-0 flex-1 overflow-y-auto lg:overflow-hidden">
          <HighlandTopoMap
            playerPos={playerPos}
            discoveredLocationIds={discoveredLocationIds}
            missionOverlay={missionOverlay}
            customWaypoint={customWaypoint}
            onSetCustomWaypoint={onSetCustomWaypoint}
          />
        </div>
      </div>
    </div>
  );
};
