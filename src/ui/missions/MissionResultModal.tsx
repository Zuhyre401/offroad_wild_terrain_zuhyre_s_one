import React from 'react';
import { Award, CheckCircle2, Coins, Compass, ShoppingBag, XCircle } from 'lucide-react';
import { MissionResult } from '../../missions/types';

interface MissionResultModalProps {
  result: MissionResult;
  updatedBalance: number;
  currentStreak: number;
  onContinueDriving: () => void;
  onOpenMissions: () => void;
  onOpenShop: () => void;
}

export const MissionResultModal: React.FC<MissionResultModalProps> = ({
  result,
  updatedBalance,
  currentStreak,
  onContinueDriving,
  onOpenMissions,
  onOpenShop,
}) => {
  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/78 p-4">
      <div className="w-full max-w-lg max-h-[92dvh] overflow-y-auto rounded-lg border border-white/[0.12] bg-[#101311] p-5 sm:p-7">
        {/* Status Header */}
        <div className="flex items-start justify-between gap-4 border-b border-white/[0.09] pb-5">
          <div className="flex items-center gap-3">
            {result.succeeded ? (
              <CheckCircle2 className="h-9 w-9 text-[#A5C96B] shrink-0" />
            ) : (
              <XCircle className="h-9 w-9 text-red-400 shrink-0" />
            )}
            <div>
              <div
                className={`text-[11px] font-bold tracking-wider ${
                  result.succeeded ? 'text-[#A5C96B]' : 'text-red-400'
                }`}
              >
                {result.succeeded ? 'CONTRACT COMPLETED' : 'MISSION FAILED'} ·{' '}
                {result.categoryLabel.toUpperCase()}
              </div>
              <h2 className="mt-1 font-display text-2xl font-bold text-[#F3F4EF]">
                {result.title}
              </h2>
            </div>
          </div>

          <div className="rounded border border-white/15 bg-[#181D19] px-3 py-1.5 text-center">
            <div className="text-[10px] text-[#A3AAA0]">GRADE</div>
            <div
              className={`font-display text-xl font-bold ${
                result.succeeded ? 'text-[#A5C96B]' : 'text-red-400'
              }`}
            >
              {result.performanceRating}
            </div>
          </div>
        </div>

        {/* Summary & Breakdown */}
        {result.succeeded ? (
          <div className="mt-5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between text-[#A3AAA0]">
              <span>Base Contract Pay ({result.difficulty})</span>
              <span className="font-mono-num font-semibold text-[#F3F4EF]">
                +{result.baseCoins} WC
              </span>
            </div>
            {result.timeBonusCoins > 0 && (
              <div className="flex items-center justify-between text-[#A3AAA0]">
                <span>Speed Time Bonus</span>
                <span className="font-mono-num font-semibold text-[#A5C96B]">
                  +{result.timeBonusCoins} WC
                </span>
              </div>
            )}
            {result.cleanDrivingBonusCoins > 0 && (
              <div className="flex items-center justify-between text-[#A3AAA0]">
                <span>Clean Driving Integrity Bonus</span>
                <span className="font-mono-num font-semibold text-[#A5C96B]">
                  +{result.cleanDrivingBonusCoins} WC
                </span>
              </div>
            )}
            {result.explorationBonusCoins > 0 && (
              <div className="flex items-center justify-between text-[#A3AAA0]">
                <span>New Sector Discovery Bonus</span>
                <span className="font-mono-num font-semibold text-amber-300">
                  +{result.explorationBonusCoins} WC
                </span>
              </div>
            )}
            {result.streakBonusCoins > 0 && (
              <div className="flex items-center justify-between text-[#A3AAA0]">
                <span>Dispatch Streak Bonus ({currentStreak}x)</span>
                <span className="font-mono-num font-semibold text-[#A5C96B]">
                  +{result.streakBonusCoins} WC
                </span>
              </div>
            )}

            <div className="mt-3 flex items-center justify-between border-t border-white/[0.09] pt-3">
              <span className="font-semibold text-[#F3F4EF]">TOTAL WILD COINS EARNED</span>
              <span className="flex items-center gap-1.5 font-display font-mono-num text-2xl font-bold text-[#A5C96B]">
                <Coins className="h-5 w-5" />
                +{result.totalCoinsEarned} WC
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-5 rounded border border-red-400/25 bg-red-950/25 p-4 text-xs text-red-200">
            {result.failureReason ?? 'Mission parameters were not met.'}
          </div>
        )}

        {/* Run Telemetry Footer */}
        <div className="mt-5 grid grid-cols-3 gap-3 rounded border border-white/[0.08] bg-[#181D19] p-3 text-xs">
          <div>
            <div className="text-[10px] text-[#A3AAA0]">TIME ELAPSED</div>
            <div className="mt-0.5 font-mono-num font-semibold text-[#F3F4EF]">
              {result.elapsedSec >= 60
                ? `${Math.floor(result.elapsedSec / 60)}m ${result.elapsedSec % 60}s`
                : `${result.elapsedSec}s`}
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#A3AAA0]">STREAK</div>
            <div className="mt-0.5 flex items-center gap-1 font-mono-num font-semibold text-[#F3F4EF]">
              <Award className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>{currentStreak}x</span>
            </div>
          </div>
          <div>
            <div className="text-[10px] text-[#A3AAA0]">WALLET BALANCE</div>
            <div className="mt-0.5 font-mono-num font-bold text-[#A5C96B]">
              {updatedBalance.toLocaleString()} WC
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={onContinueDriving}
            className="flex h-11 flex-1 items-center justify-center rounded bg-[#A5C96B] px-4 text-xs font-bold tracking-wider text-[#101311] hover:bg-[#b8da7f] cursor-pointer whitespace-nowrap"
          >
            CONTINUE EXPLORING
          </button>
          <button
            type="button"
            onClick={onOpenMissions}
            className="flex h-11 items-center justify-center gap-1.5 rounded border border-white/15 bg-[#181D19] px-4 text-xs font-semibold text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer whitespace-nowrap"
          >
            <Compass className="h-3.5 w-3.5 text-[#A5C96B]" />
            <span>Next Mission</span>
          </button>
          <button
            type="button"
            onClick={onOpenShop}
            className="flex h-11 items-center justify-center gap-1.5 rounded border border-white/15 bg-[#181D19] px-4 text-xs font-semibold text-[#F3F4EF] hover:border-[#A5C96B] cursor-pointer whitespace-nowrap"
          >
            <ShoppingBag className="h-3.5 w-3.5 text-[#A5C96B]" />
            <span>Shop Vehicles</span>
          </button>
        </div>
      </div>
    </div>
  );
};
