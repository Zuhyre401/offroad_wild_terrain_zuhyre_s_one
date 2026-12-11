import React from 'react';

interface LoadingScreenProps {
  progress: number;
  stage: string;
  vehicleName: string;
  regionName: string;
  error: string | null;
  onBack: () => void;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({
  progress,
  stage,
  vehicleName,
  regionName,
  error,
  onBack,
}) => {
  return (
    <div className="fixed inset-0 z-50 flex flex-col justify-between bg-[#101311] p-6 sm:p-12">
      <div className="flex items-center justify-between border-b border-white/[0.09] pb-4">
        <div className="font-display text-base sm:text-lg font-bold tracking-wider text-[#F3F4EF]">
          OFFROAD : WILD TERRAIN - ZUHYRE's ONE
        </div>
        <div className="font-mono-num text-xs text-[#A3AAA0]">
          {regionName} · {vehicleName}
        </div>
      </div>

      <div className="mx-auto w-full max-w-xl">
        <div className="text-xs font-semibold tracking-wider text-[#A5C96B]">
          DEPLOYING EXPEDITION
        </div>
        <h2 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-[#F3F4EF]">
          {regionName}
        </h2>
        <p className="mt-2 text-sm text-[#A3AAA0]">
          Preparing terrain heightfield colliders, 4x4 suspension dynamics, and alpine lighting.
        </p>

        {error ? (
          <div className="mt-6 rounded border border-red-500/40 bg-red-950/40 p-4 text-sm text-red-200">
            <div>{error}</div>
            <button
              type="button"
              onClick={onBack}
              className="mt-3 rounded bg-[#202720] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2a332a] cursor-pointer"
            >
              Return to Menu
            </button>
          </div>
        ) : (
          <div className="mt-8">
            <div className="flex items-center justify-between text-xs text-[#A3AAA0]">
              <span>{stage}</span>
              <span className="font-mono-num font-semibold text-[#F3F4EF]">{progress}%</span>
            </div>
            <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-[#202720]">
              <div
                className="h-full bg-[#A5C96B] transition-all duration-200"
                style={{ width: `${Math.max(4, Math.min(100, progress))}%` }}
              />
            </div>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between border-t border-white/[0.09] pt-4 text-xs text-[#A3AAA0]">
        <span>WASD / Arrows to Drive · C to Toggle Cockpit · G for Diff Lock</span>
        <span>Rapier3D + Three.js PBR</span>
      </div>
    </div>
  );
};
