import React, { useState } from 'react';
import { Lock, Maximize2, Play } from 'lucide-react';
import { WORLD_REGIONS } from '../../world/regions';
import { CustomWaypoint, HighlandTopoMap } from '../map/HighlandTopoMap';
import { MapModal } from '../map/MapModal';

interface WorldSelectionProps {
  selectedRegionId: string;
  discoveredLocationIds: string[];
  customWaypoint: CustomWaypoint | null;
  onSetCustomWaypoint: (wp: CustomWaypoint | null) => void;
  onDeployRegion: (regionId: string) => void;
}

export const WorldSelection: React.FC<WorldSelectionProps> = ({
  selectedRegionId,
  discoveredLocationIds,
  customWaypoint,
  onSetCustomWaypoint,
  onDeployRegion,
}) => {
  const [fullscreenMapOpen, setFullscreenMapOpen] = useState(false);

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 sm:py-10 space-y-8">
      <div className="border-b border-white/[0.09] pb-7">
        <div className="text-xs font-semibold tracking-wider text-[#A5C96B]">
          EXPEDITION REGIONS
        </div>
        <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold text-[#F3F4EF]">
          WORLD MAP & REGIONS
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[#A3AAA0]">
          Inspect the 2.0 km × 2.0 km Highland Pass topographic relief, explore river bridges,
          canyon washes, waterfall tarn, and forest bog trails, drop a GPS waypoint pin, or deploy directly.
        </p>
      </div>

      {/* Live Interactive Highland Pass Topographic Map */}
      <section className="rounded-lg border border-white/[0.09] bg-[#141815] p-4 sm:p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-semibold tracking-wider text-[#A5C96B]">
              PLAYABLE SECTOR · 2048M × 2048M
            </div>
            <h2 className="mt-0.5 font-display text-xl sm:text-2xl font-bold text-[#F3F4EF]">
              HIGHLAND PASS TOPOGRAPHIC MAP
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setFullscreenMapOpen(true)}
              className="flex h-10 items-center gap-2 rounded border border-white/15 bg-[#181D19] px-3.5 text-xs font-semibold text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>Fullscreen Map</span>
            </button>
            <button
              type="button"
              onClick={() => onDeployRegion('highland')}
              className="flex h-10 items-center gap-2 rounded bg-[#A5C96B] px-4 text-xs font-bold tracking-wider text-[#101311] hover:bg-[#b8da7f] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>DEPLOY</span>
            </button>
          </div>
        </div>

        <HighlandTopoMap
          discoveredLocationIds={discoveredLocationIds}
          customWaypoint={customWaypoint}
          onSetCustomWaypoint={onSetCustomWaypoint}
          compact
        />
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {WORLD_REGIONS.map((region) => {
          const isSelected = region.id === selectedRegionId && region.playable;
          return (
            <article
              key={region.id}
              className={`group flex flex-col overflow-hidden rounded-lg border transition-colors ${
                region.playable
                  ? 'border-[#A5C96B]/45 bg-[#202720]'
                  : 'border-white/[0.09] bg-[#181D19] opacity-85'
              }`}
            >
              <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#101311]">
                <img
                  src={region.image}
                  alt={region.name}
                  referrerPolicy="no-referrer"
                  className={`h-full w-full object-cover transition-transform duration-500 ${
                    region.playable ? 'group-hover:scale-[1.03]' : 'grayscale-[35%]'
                  }`}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#101311] via-[#101311]/25 to-transparent" />
                <div className="absolute bottom-4 left-5 right-5 flex items-end justify-between gap-4">
                  <div>
                    <div className="text-xs font-semibold tracking-wider text-[#A5C96B]">
                      {region.status.toUpperCase()} · {region.elevationRange}
                    </div>
                    <h2 className="mt-0.5 font-display text-2xl font-bold text-[#F3F4EF]">
                      {region.name}
                    </h2>
                  </div>
                </div>
              </div>

              <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                <div>
                  <div className="text-xs font-medium text-[#F3F4EF]">{region.subtitle}</div>
                  <p className="mt-2 text-xs leading-relaxed text-[#A3AAA0]">
                    {region.description}
                  </p>

                  <div className="mt-4 grid grid-cols-3 gap-3 border-t border-white/[0.09] pt-4 text-xs">
                    <div>
                      <div className="text-[#A3AAA0]">Terrain</div>
                      <div className="mt-0.5 font-medium text-[#F3F4EF] truncate" title={region.terrainType}>
                        {region.terrainType.split('·')[0].trim()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#A3AAA0]">Difficulty</div>
                      <div className="mt-0.5 font-medium text-[#F3F4EF]">{region.difficulty}</div>
                    </div>
                    <div>
                      <div className="text-[#A3AAA0]">Weather</div>
                      <div className="mt-0.5 font-medium text-[#F3F4EF] truncate">{region.weather.split('·')[0].trim()}</div>
                    </div>
                  </div>
                </div>

                <div className="mt-5 pt-2">
                  {region.playable ? (
                    <button
                      type="button"
                      onClick={() => onDeployRegion(region.id)}
                      className="flex h-11 w-full items-center justify-center gap-2 rounded bg-[#A5C96B] px-5 text-xs font-bold tracking-wider text-[#101311] transition-colors hover:bg-[#b8da7f] cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                      <span>{isSelected ? 'DEPLOY TO HIGHLAND' : 'SELECT & DEPLOY'}</span>
                    </button>
                  ) : (
                    <div className="flex h-11 w-full items-center justify-center gap-2 rounded border border-white/[0.09] bg-[#101311] px-5 text-xs font-semibold tracking-wider text-[#A3AAA0]">
                      <Lock className="h-3.5 w-3.5" />
                      <span>COMING SOON</span>
                    </div>
                  )}
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {fullscreenMapOpen && (
        <MapModal
          discoveredLocationIds={discoveredLocationIds}
          customWaypoint={customWaypoint}
          onSetCustomWaypoint={onSetCustomWaypoint}
          onClose={() => setFullscreenMapOpen(false)}
        />
      )}
    </div>
  );
};
