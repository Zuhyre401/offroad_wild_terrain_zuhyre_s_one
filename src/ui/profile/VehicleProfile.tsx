import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Coins, Lock, Wrench } from 'lucide-react';
import {
  BUMPER_OPTIONS,
  SUSPENSION_LIFT_OPTIONS,
  TIRE_TYPE_OPTIONS,
  VehicleConfig,
  VehicleCustomization,
  WHEEL_STYLE_OPTIONS,
} from '../../vehicles/configs/types';
import { GarageCameraPreset, GarageViewport3D } from '../garage/GarageViewport3D';
import { VehicleSpecifications } from './VehicleSpecifications';
import { VehicleGallery } from './VehicleGallery';

interface VehicleProfileProps {
  vehicle: VehicleConfig;
  customization: VehicleCustomization;
  isSelected: boolean;
  isOwned: boolean;
  wildCoins: number;
  shopFeedback: string | null;
  onBack: () => void;
  onSelectVehicle: (vehicleId: string) => void;
  onPurchaseVehicle: (vehicleId: string) => void;
  onOpenInGarage: (vehicleId: string) => void;
  onDriveNow: (vehicleId: string) => void;
}

export const VehicleProfile: React.FC<VehicleProfileProps> = ({
  vehicle,
  customization,
  isSelected,
  isOwned,
  wildCoins,
  shopFeedback,
  onBack,
  onSelectVehicle,
  onPurchaseVehicle,
  onOpenInGarage,
  onDriveNow,
}) => {
  const [camPreset, setCamPreset] = useState<GarageCameraPreset>('front34');
  const [animateStats, setAnimateStats] = useState(false);

  useEffect(() => {
    setAnimateStats(false);
    const id = window.setTimeout(() => setAnimateStats(true), 40);
    return () => clearTimeout(id);
  }, [vehicle.id]);

  const statRows: { label: string; value: number }[] = [
    { label: 'Climbing Ability', value: vehicle.gameStats.climbing },
    { label: 'Traction', value: vehicle.gameStats.traction },
    { label: 'Stability', value: vehicle.gameStats.stability },
    { label: 'Off-Road Capability', value: vehicle.gameStats.offRoad },
    { label: 'Handling', value: vehicle.gameStats.handling },
    { label: 'Durability', value: vehicle.gameStats.durability },
  ];

  const canAfford = wildCoins >= vehicle.priceCoins;

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-7 sm:px-8 sm:py-10 space-y-8">
      {/* Breadcrumb Back + Quick Section Anchors */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-2 text-xs font-semibold text-[#A3AAA0] hover:text-[#A5C96B] transition-colors cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Back to Vehicle Collection</span>
        </button>

        <nav aria-label="Vehicle sections" className="flex flex-wrap items-center gap-4 text-xs font-medium text-[#A3AAA0]">
          <a href="#vehicle-hero" className="hover:text-[#A5C96B] transition-colors">Overview</a>
          <a href="#vehicle-specs" className="hover:text-[#A5C96B] transition-colors">Specifications</a>
          <a href="#vehicle-characteristics" className="hover:text-[#A5C96B] transition-colors">Characteristics</a>
          <a href="#vehicle-modifications" className="hover:text-[#A5C96B] transition-colors">Modifications</a>
          <a href="#vehicle-gallery" className="hover:text-[#A5C96B] transition-colors">Gallery</a>
        </nav>
      </div>

      {/* A. Vehicle Hero with Live Rotatable 3D Model */}
      <section id="vehicle-hero" className="scroll-mt-20 grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 flex flex-col overflow-hidden rounded-lg border border-white/[0.09] bg-[#131714]">
          <div className="relative h-[340px] sm:h-[430px] w-full">
            <GarageViewport3D
              vehicle={vehicle}
              customization={customization}
              cameraPreset={camPreset}
              headlightsOn={customization.auxLights}
              autoRotate={false}
            />
            <div className="pointer-events-none absolute left-4 top-4 text-[11px] font-medium text-[#A3AAA0]">
              Drag to orbit 3D model · Use + / − to zoom
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.09] bg-[#181D19] px-4 py-2.5">
            {(
              [
                ['front34', 'Front 3/4'],
                ['side', 'Side'],
                ['rear34', 'Rear 3/4'],
                ['suspension', 'Suspension'],
              ] as [GarageCameraPreset, string][]
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => setCamPreset(preset)}
                className={`min-h-[40px] rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  camPreset === preset
                    ? 'bg-[#202720] text-[#A5C96B] border border-[#A5C96B]/40'
                    : 'text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Summary & Actions */}
        <div className="lg:col-span-5 flex flex-col justify-between rounded-lg border border-white/[0.09] bg-[#202720] p-6 sm:p-7">
          <div>
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[#A5C96B]">{vehicle.category}</span>
              <span className="font-mono-num text-[#A3AAA0]">
                {vehicle.specifications.modelDesignation}
              </span>
            </div>

            <h1 className="mt-2 font-display text-3xl font-bold text-[#F3F4EF]">
              {vehicle.name}
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[#A3AAA0]">{vehicle.description}</p>

            {/* Ownership & Price */}
            <div className="mt-4 flex items-center justify-between rounded border border-white/[0.08] bg-[#181D19] px-3.5 py-2.5 text-xs">
              <span className="text-[#A3AAA0]">Fleet Ownership</span>
              {isOwned ? (
                <span className="flex items-center gap-1 font-semibold text-[#A5C96B]">
                  <Check className="h-3.5 w-3.5" />
                  Unlocked in Garage
                </span>
              ) : (
                <span className="flex items-center gap-1.5 font-mono-num font-bold text-amber-300">
                  <Lock className="h-3.5 w-3.5" />
                  {vehicle.priceCoins.toLocaleString()} WILD COINS
                </span>
              )}
            </div>

            {/* Current Configuration Summary */}
            <div className="mt-5 space-y-2 border-t border-white/[0.09] pt-4 text-xs">
              <div className="font-semibold text-[#F3F4EF]">Active Configuration</div>
              <div className="flex justify-between text-[#A3AAA0]">
                <span>Paint Finish</span>
                <span className="text-[#F3F4EF]">{customization.paintName}</span>
              </div>
              <div className="flex justify-between text-[#A3AAA0]">
                <span>Wheels & Tires</span>
                <span className="text-[#F3F4EF]">
                  {WHEEL_STYLE_OPTIONS.find((w) => w.id === customization.wheelStyle)?.label} ·{' '}
                  {TIRE_TYPE_OPTIONS.find((t) => t.id === customization.tireType)?.label}
                </span>
              </div>
              <div className="flex justify-between text-[#A3AAA0]">
                <span>Suspension Setup</span>
                <span className="text-[#F3F4EF]">
                  {SUSPENSION_LIFT_OPTIONS.find((s) => s.id === customization.suspensionLift)?.label}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-6 space-y-2.5 pt-4 border-t border-white/[0.09]">
            {shopFeedback && (
              <div className="rounded border border-amber-400/35 bg-[#1d1c14] px-3 py-2 text-xs text-amber-200">
                {shopFeedback}
              </div>
            )}

            {isOwned ? (
              <>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => onSelectVehicle(vehicle.id)}
                    className={`flex h-11 flex-1 items-center justify-center gap-2 rounded px-4 text-xs font-bold tracking-wider transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#738C4A] text-[#F3F4EF]'
                        : 'bg-[#A5C96B] text-[#101311] hover:bg-[#b8da7f]'
                    }`}
                  >
                    {isSelected && <Check className="h-4 w-4" />}
                    <span>{isSelected ? 'SELECTED VEHICLE' : 'SELECT VEHICLE'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenInGarage(vehicle.id)}
                    className="flex h-11 items-center justify-center gap-2 rounded border border-white/15 bg-[#181D19] px-4 text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
                  >
                    <Wrench className="h-4 w-4 text-[#A5C96B]" />
                    <span>Customize</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => onDriveNow(vehicle.id)}
                  className="flex h-11 w-full items-center justify-center rounded border border-[#A5C96B]/40 bg-[#181D19] text-xs font-semibold tracking-wider text-[#A5C96B] transition-colors hover:bg-[#A5C96B] hover:text-[#101311] cursor-pointer"
                >
                  DEPLOY IN HIGHLAND PASS
                </button>
              </>
            ) : (
              <button
                type="button"
                onClick={() => onPurchaseVehicle(vehicle.id)}
                className={`flex h-11 w-full items-center justify-center gap-2 rounded px-4 text-xs font-bold tracking-wider transition-colors cursor-pointer ${
                  canAfford
                    ? 'bg-[#A5C96B] text-[#101311] hover:bg-[#b8da7f]'
                    : 'border border-amber-400/40 bg-[#181D19] text-amber-200 hover:border-amber-400'
                }`}
              >
                <Coins className="h-4 w-4" />
                <span>UNLOCK VEHICLE ({vehicle.priceCoins.toLocaleString()} WC)</span>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* B & C. Technical Specifications + Driving Characteristics */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div id="vehicle-specs" className="scroll-mt-20 lg:col-span-8">
          <VehicleSpecifications specs={vehicle.specifications} />
        </div>

        <section id="vehicle-characteristics" className="scroll-mt-20 lg:col-span-4 rounded-lg border border-white/[0.09] bg-[#181D19] p-6">
          <div className="border-b border-white/[0.09] pb-3.5">
            <h2 className="font-display text-lg font-bold text-[#F3F4EF]">
              Driving Characteristics
            </h2>
            <p className="mt-0.5 text-[11px] text-[#A3AAA0]">
              In-game simulation balancing profile
            </p>
          </div>

          <div className="mt-5 space-y-4">
            {statRows.map((s) => (
              <div key={s.label}>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-[#A3AAA0]">{s.label}</span>
                  <span className="font-mono-num font-semibold text-[#F3F4EF]">{s.value} / 100</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#101311]">
                  <div
                    className="h-full bg-[#A5C96B] transition-all duration-500"
                    style={{ width: animateStats ? `${s.value}%` : '0%' }}
                  />
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* D. Available Modifications */}
      <section id="vehicle-modifications" className="scroll-mt-20 rounded-lg border border-white/[0.09] bg-[#181D19] p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.09] pb-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#F3F4EF]">
              Available Workshop Modifications
            </h2>
            <p className="mt-0.5 text-xs text-[#A3AAA0]">
              All listed upgrades modify the live 3D chassis and physics simulation in the Garage.
            </p>
          </div>
          {isOwned && (
            <button
              type="button"
              onClick={() => onOpenInGarage(vehicle.id)}
              className="rounded bg-[#A5C96B] px-4 py-2 text-xs font-bold text-[#101311] hover:bg-[#b8da7f] cursor-pointer"
            >
              Open in 3D Garage
            </button>
          )}
        </div>

        <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded border border-white/[0.07] bg-[#202720] p-4">
            <div className="font-semibold text-[#F3F4EF]">Wheel Upgrades</div>
            <ul className="mt-2 space-y-1 text-[#A3AAA0]">
              {WHEEL_STYLE_OPTIONS.map((o) => (
                <li key={o.id}>· {o.label}</li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-white/[0.07] bg-[#202720] p-4">
            <div className="font-semibold text-[#F3F4EF]">Tire Compounds</div>
            <ul className="mt-2 space-y-1 text-[#A3AAA0]">
              {TIRE_TYPE_OPTIONS.map((o) => (
                <li key={o.id}>· {o.label}</li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-white/[0.07] bg-[#202720] p-4">
            <div className="font-semibold text-[#F3F4EF]">Suspension & Ride Height</div>
            <ul className="mt-2 space-y-1 text-[#A3AAA0]">
              {SUSPENSION_LIFT_OPTIONS.map((o) => (
                <li key={o.id}>· {o.label}</li>
              ))}
            </ul>
          </div>
          <div className="rounded border border-white/[0.07] bg-[#202720] p-4">
            <div className="font-semibold text-[#F3F4EF]">Armor & Expedition Gear</div>
            <ul className="mt-2 space-y-1 text-[#A3AAA0]">
              {BUMPER_OPTIONS.map((o) => (
                <li key={o.id}>· {o.label}</li>
              ))}
              <li>· Tubular Bull Bar & Headlight Loops</li>
              <li>· Safari Snorkel & Checkerplate Side Steps</li>
              <li>· Roof Rack, Aux LED Bar & Spare Carrier</li>
            </ul>
          </div>
        </div>
      </section>

      {/* E. Multi-Angle Gallery */}
      <VehicleGallery vehicle={vehicle} customization={customization} />
    </div>
  );
};
