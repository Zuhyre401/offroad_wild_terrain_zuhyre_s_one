import React, { useState } from 'react';
import { Coins, Menu, Play, Trophy, User, UserCheck, X } from 'lucide-react';
import type { ConnectionState, GuestPlayer } from '../../api/client';

export type AppRoute = 'home' | 'vehicles' | 'profile' | 'missions' | 'world' | 'garage' | 'settings';

interface NavigationBarProps {
  activeRoute: AppRoute;
  activeVehicleName: string;
  wildCoins: number;
  guestName: string;
  guestPlayer: GuestPlayer | null;
  connectionState: ConnectionState;
  onNavigate: (route: AppRoute) => void;
  onPlayNow: () => void;
  onOpenLeaderboard: () => void;
  onOpenPlayerModal: () => void;
}

const NAV_ITEMS: { id: AppRoute; label: string }[] = [
  { id: 'home', label: 'HOME' },
  { id: 'vehicles', label: 'VEHICLES' },
  { id: 'missions', label: 'MISSIONS' },
  { id: 'world', label: 'WORLD' },
  { id: 'garage', label: 'GARAGE' },
  { id: 'settings', label: 'SETTINGS' },
];

export const NavigationBar: React.FC<NavigationBarProps> = ({
  activeRoute,
  activeVehicleName,
  wildCoins,
  guestName,
  guestPlayer,
  connectionState,
  onNavigate,
  onPlayNow,
  onOpenLeaderboard,
  onOpenPlayerModal,
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const effectiveName = guestPlayer?.displayName || guestName || 'Player';

  return (
    <header className="sticky top-0 z-40 w-full border-b border-white/[0.09] bg-[#101311]/95">
      <div
        className="mx-auto flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2.5 sm:px-6 lg:px-8"
        style={{
          paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
          paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        }}
      >
        {/* Brand + Mobile Menu Button */}
        <div className="flex min-w-0 flex-1 items-center justify-between gap-2 lg:flex-initial">
          <button
            type="button"
            onClick={() => onNavigate('home')}
            title="OFFROAD : WILD TERRAIN - ZUHYRE's ONE"
            className="min-w-0 max-w-full truncate text-left font-display text-[clamp(0.82rem,1.35vw,1.05rem)] font-bold tracking-wider text-[#F3F4EF] transition-colors hover:text-[#A5C96B] sm:max-w-[250px] lg:max-w-[185px] xl:max-w-[290px] 2xl:max-w-none cursor-pointer"
          >
            OFFROAD : WILD TERRAIN - ZUHYRE&apos;s ONE
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((o) => !o)}
            aria-label="Toggle navigation menu"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-white/10 bg-[#181D19] text-[#F3F4EF] lg:hidden cursor-pointer"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {/* Center Nav Links */}
        <nav className="hidden min-w-0 items-center gap-[clamp(0.7rem,1.1vw,1.35rem)] text-xs font-semibold tracking-wider lg:flex">
          {NAV_ITEMS.map((item) => {
            const isActive =
              activeRoute === item.id || (item.id === 'vehicles' && activeRoute === 'profile');
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`relative shrink-0 whitespace-nowrap py-1.5 transition-colors cursor-pointer ${
                  isActive ? 'text-[#A5C96B]' : 'text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                {item.label}
                {isActive && (
                  <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#A5C96B]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Action Cluster: Leaderboard, Player, Wallet & Play (Always visible & wrapped safely) */}
        <div className="flex w-full min-w-0 flex-wrap items-center justify-between gap-1.5 sm:w-auto sm:justify-end sm:gap-2">
          <div className="hidden whitespace-nowrap text-right text-[11px] text-[#A3AAA0] 2xl:block">
            Active Rig <span className="mx-1 text-white/25">·</span>{' '}
            <span className="font-medium text-[#F3F4EF]">{activeVehicleName}</span>
          </div>

          <button
            type="button"
            data-testid="nav-leaderboard-btn"
            onClick={onOpenLeaderboard}
            title="Expedition Leaderboard"
            className="flex h-9 shrink-0 items-center gap-1.5 rounded border border-white/10 bg-[#181D19] px-[clamp(0.45rem,1vw,0.75rem)] text-[clamp(0.7rem,1vw,0.75rem)] font-medium text-[#A3AAA0] transition-colors hover:border-[#A5C96B]/40 hover:text-[#F3F4EF] whitespace-nowrap cursor-pointer"
          >
            <Trophy className="h-3.5 w-3.5 shrink-0 text-[#A5C96B]" />
            <span>Ranks</span>
          </button>

          <button
            type="button"
            data-testid="nav-player-btn"
            onClick={onOpenPlayerModal}
            title={`Driver: ${effectiveName} (click to edit name)`}
            className="flex h-9 min-w-0 max-w-[140px] shrink items-center gap-1.5 rounded border border-[#A5C96B]/35 bg-[#1B231D] px-[clamp(0.45rem,1vw,0.75rem)] text-[clamp(0.7rem,1vw,0.75rem)] font-medium text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
          >
            {guestPlayer ? (
              <UserCheck className="h-3.5 w-3.5 shrink-0 text-[#A5C96B]" />
            ) : (
              <User className="h-3.5 w-3.5 shrink-0 text-[#A5C96B]" />
            )}
            <span className="truncate max-w-[68px] sm:max-w-[92px]">{effectiveName}</span>
            {guestPlayer && connectionState !== 'online' && (
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  connectionState === 'reconnecting' ? 'bg-amber-400' : 'bg-red-400'
                }`}
              />
            )}
          </button>

          <button
            type="button"
            onClick={() => onNavigate('missions')}
            title="WILD COINS Wallet"
            className="flex h-9 shrink-0 items-center gap-1 rounded border border-[#A5C96B]/30 bg-[#181D19] px-[clamp(0.45rem,1vw,0.75rem)] text-[clamp(0.7rem,1vw,0.75rem)] font-mono-num font-bold text-[#F3F4EF] hover:border-[#A5C96B] whitespace-nowrap cursor-pointer"
          >
            <Coins className="h-3.5 w-3.5 shrink-0 text-[#A5C96B]" />
            <span>{wildCoins.toLocaleString()}</span>
            <span className="text-[10px] text-[#A3AAA0]">WC</span>
          </button>

          <button
            type="button"
            onClick={onPlayNow}
            className="flex h-9 shrink-0 items-center gap-1.5 rounded bg-[#A5C96B] px-[clamp(0.65rem,1.2vw,1rem)] text-xs font-bold tracking-wider text-[#101311] transition-colors hover:bg-[#b8da7f] whitespace-nowrap cursor-pointer"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            <span>PLAY</span>
          </button>
        </div>
      </div>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="border-t border-white/[0.09] bg-[#181D19] px-4 py-3 lg:hidden">
          <div className="mb-2 flex items-center justify-between border-b border-white/[0.07] px-3 pb-2 text-[11px] text-[#A3AAA0]">
            <span>Active Rig</span>
            <span className="font-semibold text-[#F3F4EF]">{activeVehicleName}</span>
          </div>
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive =
                activeRoute === item.id || (item.id === 'vehicles' && activeRoute === 'profile');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileOpen(false);
                  }}
                  className={`flex min-h-[44px] items-center justify-between rounded px-3 py-2.5 text-xs font-semibold tracking-wider cursor-pointer ${
                    isActive ? 'bg-[#202720] text-[#A5C96B]' : 'text-[#A3AAA0] hover:text-[#F3F4EF]'
                  }`}
                >
                  <span>{item.label}</span>
                </button>
              );
            })}
            <div className="mt-2 grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-2">
              <button
                type="button"
                onClick={() => {
                  onOpenLeaderboard();
                  setMobileOpen(false);
                }}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded border border-white/10 bg-[#141815] text-xs font-semibold text-[#F3F4EF] cursor-pointer"
              >
                <Trophy className="h-3.5 w-3.5 text-[#A5C96B]" />
                <span>LEADERBOARD</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenPlayerModal();
                  setMobileOpen(false);
                }}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded border border-[#A5C96B]/30 bg-[#141815] px-2 text-xs font-semibold text-[#F3F4EF] cursor-pointer"
              >
                <User className="h-3.5 w-3.5 shrink-0 text-[#A5C96B]" />
                <span className="truncate">{effectiveName}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};
