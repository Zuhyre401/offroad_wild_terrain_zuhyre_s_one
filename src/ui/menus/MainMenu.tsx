import React from 'react';
import {
  ArrowRight,
  Award,
  Coins,
  Compass,
  MapPin,
  Play,
  Settings,
  Sliders,
  Truck,
} from 'lucide-react';
import { VehicleConfig, VehicleCustomization } from '../../vehicles/configs/types';
import { CareerStats } from '../../save/SaveManager';
import { AppRoute } from '../components/NavigationBar';
import { VehicleSnapshotImage } from '../components/VehicleSnapshotImage';

interface MainMenuProps {
  activeVehicle: VehicleConfig;
  activeCustomization: VehicleCustomization;
  wildCoins: number;
  ownedCount: number;
  totalVehicleCount: number;
  stats: CareerStats;
  onPlayNow: () => void;
  onNavigate: (route: AppRoute) => void;
}

export const MainMenu: React.FC<MainMenuProps> = ({
  activeVehicle,
  activeCustomization,
  wildCoins,
  ownedCount,
  totalVehicleCount,
  stats,
  onPlayNow,
  onNavigate,
}) => {
  return (
    <section id="home-hero" className="scroll-mt-20 relative min-h-[calc(100vh-61px)] w-full overflow-x-clip bg-[#101311]">
      {/* Full-Bleed Cinematic Mountain Backdrop */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src="/src/assets/images/hero_highland_expedition_1796819876426.jpg"
          alt="Expedition 4x4 overlooking alpine mountain pass"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover animate-hero-drift opacity-75"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#101311] via-[#101311]/78 to-[#101311]/25" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#101311] via-transparent to-[#101311]/45" />
      </div>

      {/* Foreground Layout */}
      <div className="relative z-10 mx-auto flex min-h-[calc(100vh-61px)] max-w-[1440px] flex-col justify-between px-4 py-8 sm:px-8 sm:py-14">
        {/* Top Metadata */}
        <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#A3AAA0]">
          <div className="flex items-center gap-3">
            <span className="font-mono-num font-semibold text-[#A5C96B]">v0.3.0</span>
            <span className="text-white/20">·</span>
            <span>Highland Pass Simulation Ready</span>
          </div>
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 font-mono-num">
            <span className="flex items-center gap-1.5 text-[#F3F4EF]">
              <Coins className="h-3.5 w-3.5 text-[#A5C96B]" />
              {wildCoins.toLocaleString()} WILD COINS
            </span>
            <span className="text-white/20">·</span>
            <span>
              Garage {ownedCount}/{totalVehicleCount}
            </span>
          </div>
        </div>

        {/* Center Hero Split */}
        <div className="my-8 grid grid-cols-1 gap-10 lg:grid-cols-12 lg:items-end">
          {/* Left Hero Copy & CTAs */}
          <div className="min-w-0 lg:col-span-7">
            <div className="text-xs font-bold tracking-[0.22em] text-[#A5C96B]">
              BEYOND THE ROADS.
            </div>

            <h1 className="mt-3 font-display text-[clamp(1.85rem,7vw,3.75rem)] font-bold tracking-tight text-[#F3F4EF] leading-[1.04]">
              OFFROAD :
              <br />
              WILD TERRAIN
              <span className="mt-1.5 block text-[clamp(1.2rem,4vw,1.875rem)] font-bold tracking-wider text-[#A5C96B]">
                - ZUHYRE&apos;s ONE
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-sm sm:text-base leading-relaxed text-[#A3AAA0]">
              Tackle granite switchbacks, muddy river crossings, and alpine ridge climbs with
              selectable 2H/4H/4L transfer-case physics, custom J70 expedition builds, and
              automated wilderness contracts.
            </p>

            {/* Primary Hero CTAs */}
            <div className="mt-8 grid grid-cols-1 gap-3 sm:flex sm:flex-wrap sm:items-center sm:gap-3.5">
              <button
                type="button"
                onClick={onPlayNow}
                className="flex h-12 items-center justify-center gap-2.5 rounded bg-[#A5C96B] px-7 text-xs font-bold tracking-wider text-[#101311] transition-colors hover:bg-[#b8da7f] cursor-pointer whitespace-nowrap"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>PLAY NOW</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('missions')}
                className="flex h-12 items-center justify-center gap-2.5 rounded border border-[#A5C96B]/45 bg-[#181D19]/92 px-6 text-xs font-semibold tracking-wider text-[#F3F4EF] transition-colors hover:border-[#A5C96B] hover:text-[#A5C96B] cursor-pointer whitespace-nowrap"
              >
                <Compass className="h-4 w-4 text-[#A5C96B]" />
                <span>MISSIONS BOARD</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('vehicles')}
                className="flex h-12 items-center justify-center gap-2.5 rounded border border-white/20 bg-[#181D19]/90 px-6 text-xs font-semibold tracking-wider text-[#F3F4EF] transition-colors hover:border-[#A5C96B] hover:text-[#A5C96B] cursor-pointer whitespace-nowrap"
              >
                <span>VEHICLE SHOP</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Right Active Rig Preview + Menu Directory Links */}
          <div className="lg:col-span-5 space-y-4">
            <div className="overflow-hidden rounded-lg border border-white/[0.09] bg-[#181D19]/95">
              <div className="grid grid-cols-1 sm:grid-cols-12 items-stretch">
                <div className="sm:col-span-5 bg-[#131714]">
                  <VehicleSnapshotImage
                    vehicle={activeVehicle}
                    customization={activeCustomization}
                    angle="front34"
                    className="h-36 w-full object-cover sm:h-full"
                  />
                </div>
                <div className="sm:col-span-7 flex flex-col justify-between p-4">
                  <div>
                    <div className="text-[11px] font-semibold tracking-wider text-[#A5C96B]">
                      DEPLOYED VEHICLE
                    </div>
                    <div className="mt-1 font-display text-lg font-bold text-[#F3F4EF]">
                      {activeVehicle.name}
                    </div>
                    <div className="mt-1 text-xs text-[#A3AAA0]">
                      {activeCustomization.paintName} · {activeVehicle.category}
                    </div>
                  </div>

                  <div className="mt-3 flex items-center gap-3 border-t border-white/[0.08] pt-3 text-xs">
                    <button
                      type="button"
                      onClick={() => onNavigate('garage')}
                      className="font-semibold text-[#A5C96B] hover:underline cursor-pointer"
                    >
                      Customize in Garage
                    </button>
                    <span className="text-white/20">·</span>
                    <button
                      type="button"
                      onClick={() => onNavigate('vehicles')}
                      className="text-[#A3AAA0] hover:text-[#F3F4EF] cursor-pointer"
                    >
                      Fleet ({ownedCount}/{totalVehicleCount})
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Menu Grid */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              <button
                type="button"
                onClick={onPlayNow}
                className="flex items-center gap-2.5 rounded border border-white/[0.09] bg-[#181D19]/92 px-3.5 py-3 text-left text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
              >
                <Play className="h-4 w-4 text-[#A5C96B] shrink-0" />
                <span>PLAY</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('missions')}
                className="flex items-center gap-2.5 rounded border border-white/[0.09] bg-[#181D19]/92 px-3.5 py-3 text-left text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
              >
                <Compass className="h-4 w-4 text-[#A5C96B] shrink-0" />
                <span>MISSIONS</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('vehicles')}
                className="flex items-center gap-2.5 rounded border border-white/[0.09] bg-[#181D19]/92 px-3.5 py-3 text-left text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
              >
                <Truck className="h-4 w-4 text-[#A5C96B] shrink-0" />
                <span className="truncate">VEHICLE SHOP</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('garage')}
                className="flex items-center gap-2.5 rounded border border-white/[0.09] bg-[#181D19]/92 px-3.5 py-3 text-left text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
              >
                <Sliders className="h-4 w-4 text-[#A5C96B] shrink-0" />
                <span>GARAGE</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('world')}
                className="flex items-center gap-2.5 rounded border border-white/[0.09] bg-[#181D19]/92 px-3.5 py-3 text-left text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
              >
                <MapPin className="h-4 w-4 text-[#A5C96B] shrink-0" />
                <span>WORLD MAP</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="flex items-center gap-2.5 rounded border border-white/[0.09] bg-[#181D19]/92 px-3.5 py-3 text-left text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
              >
                <Settings className="h-4 w-4 text-[#A5C96B] shrink-0" />
                <span>SETTINGS</span>
              </button>
            </div>
          </div>
        </div>

        {/* Bottom Footer */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.09] pt-4 text-xs text-[#A3AAA0]">
          <div className="flex flex-wrap items-center gap-4">
            <span>7 Expedition Vehicles · 3D Industrial Garage · Highland Pass</span>
            <span className="hidden sm:inline text-white/20">·</span>
            <span className="flex items-center gap-1.5 font-mono-num text-[#F3F4EF]">
              <Award className="h-3.5 w-3.5 text-[#A5C96B]" />
              {stats.missionsCompleted} Missions Completed · {stats.distanceDrivenKm.toFixed(1)} km Driven
            </span>
          </div>
          <div>Desktop, Touch &amp; Gamepad Supported</div>
        </div>
      </div>
    </section>
  );
};
