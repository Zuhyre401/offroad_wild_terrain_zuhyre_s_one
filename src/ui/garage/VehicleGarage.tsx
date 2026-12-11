import React, { useState } from 'react';
import {
  Award,
  CheckCircle2,
  Coins,
  Compass,
  Lightbulb,
  Lock,
  MapPin,
  Play,
  Route,
  Truck,
} from 'lucide-react';
import { ALL_VEHICLES } from '../../vehicles/configs';
import { VehicleConfig, VehicleCustomization } from '../../vehicles/configs/types';
import { HIGHLAND_LANDMARKS } from '../../missions/locations';
import { MissionResult } from '../../missions/types';
import { CareerStats } from '../../save/SaveManager';
import { GarageCameraPreset, GarageViewport3D } from './GarageViewport3D';
import { CustomizationPanel } from './CustomizationPanel';

interface VehicleGarageProps {
  selectedVehicle: VehicleConfig;
  customization: VehicleCustomization;
  ownedVehicleIds: string[];
  wildCoins: number;
  totalCoinsEarned: number;
  discoveredLocationIds: string[];
  missionHistory: MissionResult[];
  stats: CareerStats;
  shopFeedback: string | null;
  onSelectVehicle: (vehicleId: string) => void;
  onPurchaseVehicle: (vehicleId: string) => void;
  onUpdateCustomization: (vehicleId: string, next: VehicleCustomization) => void;
  onSaveConfiguration: (vehicleId: string, next: VehicleCustomization) => void;
  onDriveThisBuild: () => void;
}

export const VehicleGarage: React.FC<VehicleGarageProps> = ({
  selectedVehicle,
  customization,
  ownedVehicleIds,
  wildCoins,
  totalCoinsEarned,
  discoveredLocationIds,
  missionHistory,
  stats,
  shopFeedback,
  onSelectVehicle,
  onPurchaseVehicle,
  onUpdateCustomization,
  onSaveConfiguration,
  onDriveThisBuild,
}) => {
  const [cameraPreset, setCameraPreset] = useState<GarageCameraPreset>('front34');
  const [headlightsOn, setHeadlightsOn] = useState(true);
  const [justSaved, setJustSaved] = useState(false);
  const [previewVehicleId, setPreviewVehicleId] = useState<string>(selectedVehicle.id);

  const previewVehicle =
    ALL_VEHICLES.find((v) => v.id === previewVehicleId) ?? selectedVehicle;
  const isOwned = ownedVehicleIds.includes(previewVehicle.id);

  const handleSave = () => {
    if (!isOwned) return;
    onSaveConfiguration(previewVehicle.id, customization);
    setJustSaved(true);
    window.setTimeout(() => setJustSaved(false), 1800);
  };

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-6 sm:px-8 space-y-8">
      {/* Header & Vehicle Switcher */}
      <div className="flex flex-col gap-4 border-b border-white/[0.09] pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="text-xs font-semibold tracking-wider text-[#A5C96B]">
            INDUSTRIAL WORKSHOP · BAY 01
          </div>
          <h1 className="mt-1 font-display text-3xl font-bold text-[#F3F4EF]">
            {previewVehicle.name}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded border border-[#A5C96B]/30 bg-[#181D19] px-3 py-2 text-xs">
            <Coins className="h-3.5 w-3.5 text-[#A5C96B]" />
            <span className="font-mono-num font-bold text-[#F3F4EF]">
              {wildCoins.toLocaleString()} WC
            </span>
          </div>

          <select
            value={previewVehicle.id}
            onChange={(e) => {
              const id = e.target.value;
              setPreviewVehicleId(id);
              if (ownedVehicleIds.includes(id)) {
                onSelectVehicle(id);
              }
            }}
            aria-label="Select vehicle to preview or customize"
            className="h-10 w-full sm:w-auto max-w-full rounded border border-white/15 bg-[#181D19] px-3.5 text-xs font-medium text-[#F3F4EF] outline-none focus:border-[#A5C96B] cursor-pointer"
          >
            {ALL_VEHICLES.map((v) => {
              const owned = ownedVehicleIds.includes(v.id);
              return (
                <option key={v.id} value={v.id}>
                  {v.name} {owned ? '(Owned)' : `— ${v.priceCoins.toLocaleString()} WC`}
                </option>
              );
            })}
          </select>

          {isOwned ? (
            <button
              type="button"
              onClick={() => {
                onSaveConfiguration(previewVehicle.id, customization);
                onDriveThisBuild();
              }}
              className="flex h-10 items-center gap-2 rounded bg-[#A5C96B] px-5 text-xs font-bold tracking-wider text-[#101311] transition-colors hover:bg-[#b8da7f] cursor-pointer"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>DRIVE THIS BUILD</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onPurchaseVehicle(previewVehicle.id)}
              className="flex h-10 items-center gap-2 rounded bg-[#A5C96B] px-5 text-xs font-bold tracking-wider text-[#101311] transition-colors hover:bg-[#b8da7f] cursor-pointer"
            >
              <Coins className="h-3.5 w-3.5" />
              <span>UNLOCK ({previewVehicle.priceCoins.toLocaleString()} WC)</span>
            </button>
          )}
        </div>
      </div>

      {shopFeedback && (
        <div className="rounded border border-amber-400/35 bg-[#1d1c14] px-4 py-3 text-xs text-amber-100">
          {shopFeedback}
        </div>
      )}

      {/* Main 3D Garage Bay + Customization Drawer */}
      <section id="garage-workshop" className="scroll-mt-20 mt-6 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
        {/* 3D Workshop Viewport */}
        <div className="lg:col-span-8 lg:sticky lg:top-[78px] flex flex-col overflow-hidden rounded-lg border border-white/[0.09] bg-[#131714]">
          <div className="relative h-[290px] sm:h-[440px] lg:h-[520px] w-full">
            <GarageViewport3D
              vehicle={previewVehicle}
              customization={
                previewVehicle.id === selectedVehicle.id
                  ? customization
                  : previewVehicle.defaultCustomization
              }
              cameraPreset={cameraPreset}
              headlightsOn={headlightsOn}
            />
            <div className="pointer-events-none absolute left-4 top-4 text-[11px] text-[#A3AAA0]">
              Drag to rotate · Use + / − to zoom
            </div>
            {!isOwned && (
              <div className="pointer-events-none absolute right-4 top-4 flex items-center gap-1.5 rounded border border-amber-400/40 bg-[#101311]/90 px-3 py-1.5 text-xs font-semibold text-amber-200">
                <Lock className="h-3.5 w-3.5" />
                <span>Showroom Preview · {previewVehicle.priceCoins.toLocaleString()} WC</span>
              </div>
            )}
          </div>

          {/* Camera & Lamp Controls */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.09] bg-[#181D19] px-4 py-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['front34', 'Front 3/4'],
                  ['side', 'Side Profile'],
                  ['rear34', 'Rear 3/4'],
                  ['suspension', 'Wheel & Lift'],
                  ['top', 'Top Down'],
                ] as [GarageCameraPreset, string][]
              ).map(([preset, label]) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setCameraPreset(preset)}
                  className={`min-h-[40px] rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    cameraPreset === preset
                      ? 'bg-[#202720] text-[#A5C96B] border border-[#A5C96B]/45'
                      : 'text-[#A3AAA0] hover:text-[#F3F4EF]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setHeadlightsOn((v) => !v)}
              className={`flex items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                headlightsOn
                  ? 'border-[#A5C96B]/50 bg-[#202720] text-[#A5C96B]'
                  : 'border-white/10 bg-[#101311] text-[#A3AAA0]'
              }`}
            >
              <Lightbulb className="h-3.5 w-3.5" />
              <span>Lights {headlightsOn ? 'ON' : 'OFF'}</span>
            </button>
          </div>
        </div>

        {/* Customization Panel or Showroom Lock Card */}
        <div className="lg:col-span-4">
          {isOwned ? (
            <CustomizationPanel
              vehicle={previewVehicle}
              customization={customization}
              onChange={(next) => onUpdateCustomization(previewVehicle.id, next)}
              onSave={handleSave}
              onResetDefaults={() =>
                onUpdateCustomization(previewVehicle.id, { ...previewVehicle.defaultCustomization })
              }
              justSaved={justSaved}
            />
          ) : (
            <div className="flex flex-col justify-between rounded-lg border border-white/[0.09] bg-[#181D19] p-6">
              <div>
                <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                  <Lock className="h-4 w-4" />
                  <span>VEHICLE NOT YET OWNED</span>
                </div>
                <h2 className="mt-2 font-display text-2xl font-bold text-[#F3F4EF]">
                  {previewVehicle.name}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[#A3AAA0]">
                  {previewVehicle.description}
                </p>

                <div className="mt-5 space-y-2 border-t border-white/[0.09] pt-4 text-xs">
                  <div className="flex justify-between text-[#A3AAA0]">
                    <span>Purchase Price</span>
                    <span className="font-mono-num font-bold text-amber-300">
                      {previewVehicle.priceCoins.toLocaleString()} WC
                    </span>
                  </div>
                  <div className="flex justify-between text-[#A3AAA0]">
                    <span>Your Wallet</span>
                    <span className="font-mono-num font-bold text-[#F3F4EF]">
                      {wildCoins.toLocaleString()} WC
                    </span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onPurchaseVehicle(previewVehicle.id)}
                className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded bg-[#A5C96B] text-xs font-bold tracking-wider text-[#101311] hover:bg-[#b8da7f] cursor-pointer"
              >
                <Coins className="h-4 w-4" />
                <span>UNLOCK FOR {previewVehicle.priceCoins.toLocaleString()} WC</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Career Progression & Expedition Records */}
      <section id="garage-logbook" className="scroll-mt-20 rounded-lg border border-white/[0.09] bg-[#181D19] p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.09] pb-4">
          <div>
            <div className="text-[11px] font-semibold tracking-wider text-[#A5C96B]">
              CAREER PROGRESSION & TELEMETRY RECORD
            </div>
            <h2 className="mt-1 font-display text-xl font-bold text-[#F3F4EF]">
              EXPEDITION LOGBOOK
            </h2>
          </div>
          <div className="text-xs font-mono-num text-[#A3AAA0]">
            Best Streak: <strong className="text-[#A5C96B]">{stats.bestStreak}x</strong>
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded border border-white/[0.08] bg-[#202720] p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A3AAA0]">
              <Coins className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>WILD COINS</span>
            </div>
            <div className="mt-1 font-display font-mono-num text-2xl font-bold text-[#F3F4EF]">
              {wildCoins.toLocaleString()}
            </div>
          </div>

          <div className="rounded border border-white/[0.08] bg-[#202720] p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A3AAA0]">
              <Award className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>TOTAL EARNED</span>
            </div>
            <div className="mt-1 font-display font-mono-num text-2xl font-bold text-[#A5C96B]">
              {totalCoinsEarned.toLocaleString()}
            </div>
          </div>

          <div className="rounded border border-white/[0.08] bg-[#202720] p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A3AAA0]">
              <Compass className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>MISSIONS DONE</span>
            </div>
            <div className="mt-1 font-display font-mono-num text-2xl font-bold text-[#F3F4EF]">
              {stats.missionsCompleted}
            </div>
          </div>

          <div className="rounded border border-white/[0.08] bg-[#202720] p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A3AAA0]">
              <Truck className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>VEHICLES OWNED</span>
            </div>
            <div className="mt-1 font-display font-mono-num text-2xl font-bold text-[#F3F4EF]">
              {ownedVehicleIds.length} / {ALL_VEHICLES.length}
            </div>
          </div>

          <div className="rounded border border-white/[0.08] bg-[#202720] p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A3AAA0]">
              <Route className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>DISTANCE DRIVEN</span>
            </div>
            <div className="mt-1 font-display font-mono-num text-2xl font-bold text-[#F3F4EF]">
              {stats.distanceDrivenKm.toFixed(1)} km
            </div>
          </div>

          <div className="rounded border border-white/[0.08] bg-[#202720] p-4">
            <div className="flex items-center gap-1.5 text-[11px] text-[#A3AAA0]">
              <MapPin className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>LANDMARKS FOUND</span>
            </div>
            <div className="mt-1 font-display font-mono-num text-2xl font-bold text-[#F3F4EF]">
              {discoveredLocationIds.length} / {HIGHLAND_LANDMARKS.length}
            </div>
          </div>
        </div>

        {/* Recent Mission History */}
        <div className="mt-6">
          <div className="text-xs font-semibold text-[#F3F4EF]">Recent Mission Contracts</div>
          {missionHistory.length === 0 ? (
            <p className="mt-2 text-xs text-[#A3AAA0]">
              No completed missions logged yet. Accept a contract from the Missions Board to start earning WILD COINS.
            </p>
          ) : (
            <div className="mt-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
              {missionHistory.slice(0, 6).map((item) => (
                <div
                  key={item.instanceId}
                  className="flex items-center justify-between gap-3 rounded border border-white/[0.07] bg-[#131714] px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-[#F3F4EF] truncate">
                      <CheckCircle2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          item.succeeded ? 'text-[#A5C96B]' : 'text-red-400'
                        }`}
                      />
                      <span className="truncate">{item.title}</span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[#A3AAA0]">
                      {item.difficulty} · {item.elapsedSec}s · Grade {item.performanceRating}
                    </div>
                  </div>
                  <div className="font-mono-num font-bold text-[#A5C96B] shrink-0">
                    {item.succeeded ? `+${item.totalCoinsEarned} WC` : 'FAILED'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
