import React, { useEffect, useState } from 'react';
import { RefreshCw, Trophy, X } from 'lucide-react';
import { apiClient, type LeaderboardEntry } from '../../api/client';

interface LeaderboardModalProps {
  isOpen: boolean;
  currentUsername: string | null;
  currentPlayerHash?: string | null;
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({
  isOpen,
  currentUsername,
  currentPlayerHash = null,
  onClose,
}) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadBoard = () => {
    setLoading(true);
    setError(null);
    void apiClient
      .getLeaderboard()
      .then((res) => setEntries(res.leaderboard))
      .catch(() => setError('Unable to load server leaderboard right now.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (isOpen) {
      loadBoard();
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="relative max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-lg border border-white/15 bg-[#141815] p-4 sm:p-6 text-[#F3F4EF] shadow-2xl">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <Trophy className="h-5 w-5 shrink-0 text-[#A5C96B]" />
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-bold tracking-wider">
                HIGHLAND EXPEDITION LEADERBOARD
              </h2>
              <p className="text-xs text-[#A3AAA0]">Ranked by server-verified WILD COINS earned</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={loadBoard}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded border border-white/10 bg-[#1B211C] px-3 text-xs text-[#A3AAA0] hover:text-white cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 items-center justify-center rounded border border-white/10 bg-[#1B211C] text-[#A3AAA0] hover:text-white cursor-pointer"
              aria-label="Close leaderboard"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-4 rounded border border-red-500/40 bg-red-950/30 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}

        {loading && entries.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#A3AAA0]">Loading expedition rankings...</div>
        ) : entries.length === 0 ? (
          <div className="py-12 text-center text-xs text-[#A3AAA0]">
            No drivers ranked yet. Complete an expedition to claim #1!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-white/10 text-[11px] uppercase tracking-wider text-[#A3AAA0]">
                  <th className="py-2 pr-3">Rank</th>
                  <th className="py-2 pr-3">Driver</th>
                  <th className="py-2 pr-3">Active Rig</th>
                  <th className="py-2 pr-3 text-right">Missions</th>
                  <th className="py-2 pr-3 text-right">Distance</th>
                  <th className="py-2 text-right">Total WC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {entries.map((entry) => {
                  const isYou = currentPlayerHash
                    ? entry.playerHash === currentPlayerHash
                    : currentUsername !== null && entry.username === currentUsername;
                  return (
                    <tr
                      key={`${entry.rank}-${entry.playerHash ?? entry.username}`}
                      className={isYou ? 'bg-[#A5C96B]/12 font-semibold' : 'hover:bg-white/[0.03]'}
                    >
                      <td className="py-2.5 pr-3 font-mono-num font-bold text-[#A5C96B]">#{entry.rank}</td>
                      <td className="py-2.5 pr-3">
                        {entry.username}
                        {isYou && <span className="ml-1.5 text-[10px] text-[#A5C96B]">(YOU)</span>}
                      </td>
                      <td className="py-2.5 pr-3 text-[#A3AAA0]">{entry.selectedVehicleName}</td>
                      <td className="py-2.5 pr-3 text-right font-mono-num">{entry.missionsCompleted}</td>
                      <td className="py-2.5 pr-3 text-right font-mono-num">{entry.distanceDrivenKm.toFixed(1)} km</td>
                      <td className="py-2.5 text-right font-mono-num font-bold text-[#F3F4EF]">
                        {entry.totalCoinsEarned.toLocaleString()}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
