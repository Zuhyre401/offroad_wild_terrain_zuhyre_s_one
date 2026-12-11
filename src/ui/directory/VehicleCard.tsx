import React from 'react';
import { ArrowUpRight, Check, Coins, Lock } from 'lucide-react';
import { VehicleConfig, VehicleCustomization } from '../../vehicles/configs/types';
import { VehicleSnapshotImage } from '../components/VehicleSnapshotImage';

interface VehicleCardProps {
  vehicle: VehicleConfig;
  customization: VehicleCustomization;
  isSelected: boolean;
  isOwned: boolean;
  wildCoins: number;
  viewMode: 'grid' | 'list';
  onViewDetails: (vehicleId: string) => void;
  onSelectVehicle: (vehicleId: string) => void;
  onPurchaseVehicle: (vehicleId: string) => void;
}

export const VehicleCard: React.FC<VehicleCardProps> = ({
  vehicle,
  customization,
  isSelected,
  isOwned,
  wildCoins,
  viewMode,
  onViewDetails,
  onSelectVehicle,
  onPurchaseVehicle,
}) => {
  const canAfford = wildCoins >= vehicle.priceCoins;
  const priceLabel =
    vehicle.priceCoins === 0 ? 'Starter Rig' : `${vehicle.priceCoins.toLocaleString()} WC`;

  if (viewMode === 'list') {
    return (
      <article className="group flex flex-col md:flex-row items-stretch overflow-hidden rounded-lg border border-white/[0.09] bg-[#202720] transition-colors hover:border-[#A5C96B]/45">
        <div className="relative w-full md:w-80 shrink-0 overflow-hidden bg-[#161a17]">
          <VehicleSnapshotImage
            vehicle={vehicle}
            customization={customization}
            angle="front34"
            className={`h-48 w-full object-cover md:h-full transition-transform duration-300 group-hover:scale-[1.03] ${
              !isOwned ? 'opacity-80' : ''
            }`}
          />
          {!isOwned && (
            <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded border border-white/15 bg-[#101311]/90 px-2.5 py-1 text-[11px] font-mono-num font-semibold text-amber-300">
              <Lock className="h-3 w-3" />
              <span>{priceLabel}</span>
            </div>
          )}
        </div>

        <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-[#A3AAA0]">
                <span className="font-semibold text-[#A5C96B]">{vehicle.category}</span>
                <span className="mx-2 text-white/20">·</span>
                <span className="font-mono-num">{vehicle.specifications.modelDesignation}</span>
              </div>
              {isSelected ? (
                <span className="flex items-center gap-1 text-xs font-semibold text-[#A5C96B]">
                  <Check className="h-3.5 w-3.5" />
                  Selected Rig
                </span>
              ) : isOwned ? (
                <span className="text-xs font-medium text-[#A3AAA0]">Owned</span>
              ) : (
                <span className="flex items-center gap-1 text-xs font-mono-num font-semibold text-amber-300">
                  <Coins className="h-3.5 w-3.5" />
                  {priceLabel}
                </span>
              )}
            </div>

            <h3 className="mt-1.5 font-display text-xl font-bold text-[#F3F4EF]">
              {vehicle.name}
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-[#A3AAA0] max-w-3xl">
              {vehicle.description}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.09] pt-4">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-[#A3AAA0]">
              <span>
                Powertrain:{' '}
                <strong className="font-medium text-[#F3F4EF]">{vehicle.specifications.engineType}</strong>
              </span>
              <span>
                Drivetrain:{' '}
                <strong className="font-medium text-[#F3F4EF]">{vehicle.specifications.drivetrain}</strong>
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onViewDetails(vehicle.id)}
                className="flex h-9 items-center gap-1.5 rounded border border-white/15 bg-[#181D19] px-3.5 text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] whitespace-nowrap cursor-pointer"
              >
                <span>View Details</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>

              {isOwned ? (
                <button
                  type="button"
                  onClick={() => onSelectVehicle(vehicle.id)}
                  className={`flex h-9 items-center gap-1.5 rounded px-4 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    isSelected
                      ? 'bg-[#738C4A] text-[#F3F4EF]'
                      : 'bg-[#A5C96B] text-[#101311] hover:bg-[#b8da7f]'
                  }`}
                >
                  {isSelected ? 'Active Vehicle' : 'Select Vehicle'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onPurchaseVehicle(vehicle.id)}
                  className={`flex h-9 items-center gap-1.5 rounded px-4 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                    canAfford
                      ? 'bg-[#A5C96B] text-[#101311] hover:bg-[#b8da7f]'
                      : 'border border-amber-400/35 bg-[#181D19] text-amber-200 hover:border-amber-400'
                  }`}
                >
                  <Coins className="h-3.5 w-3.5" />
                  <span>Unlock ({priceLabel})</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </article>
    );
  }

  return (
    <article className="group flex flex-col overflow-hidden rounded-lg border border-white/[0.09] bg-[#202720] transition-all duration-200 hover:-translate-y-0.5 hover:border-[#A5C96B]/45">
      <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#161a17]">
        <VehicleSnapshotImage
          vehicle={vehicle}
          customization={customization}
          angle="front34"
          className={`h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] ${
            !isOwned ? 'opacity-80' : ''
          }`}
        />
        {!isOwned && (
          <div className="absolute left-3 top-3 flex items-center gap-1.5 rounded border border-white/15 bg-[#101311]/90 px-2.5 py-1 text-[11px] font-mono-num font-semibold text-amber-300">
            <Lock className="h-3 w-3" />
            <span>{priceLabel}</span>
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-between p-5">
        <div>
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#A5C96B]">{vehicle.category}</span>
            {isSelected ? (
              <span className="flex items-center gap-1 font-semibold text-[#A5C96B]">
                <Check className="h-3.5 w-3.5" />
                Active
              </span>
            ) : isOwned ? (
              <span className="text-[#A3AAA0]">Owned</span>
            ) : (
              <span className="font-mono-num font-semibold text-amber-300">{priceLabel}</span>
            )}
          </div>

          <h3 className="mt-1.5 font-display text-lg font-bold text-[#F3F4EF]">
            {vehicle.name}
          </h3>
          <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[#A3AAA0]">
            {vehicle.description}
          </p>

          <div className="mt-4 space-y-1.5 border-t border-white/[0.09] pt-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#A3AAA0]">Engine</span>
              <span className="truncate font-mono-num text-[#F3F4EF]">
                {vehicle.specifications.powerHpNumeric} hp · {vehicle.specifications.torqueNmNumeric} Nm
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-[#A3AAA0]">Drivetrain</span>
              <span className="truncate text-right text-[#F3F4EF]">
                {vehicle.specifications.drivetrain.split(' with ')[0]}
              </span>
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => onViewDetails(vehicle.id)}
            className="flex h-10 flex-1 items-center justify-center gap-1.5 rounded border border-white/15 bg-[#181D19] px-3 text-xs font-semibold text-[#F3F4EF] transition-colors hover:border-[#A5C96B] whitespace-nowrap cursor-pointer"
          >
            <span>View Details</span>
            <ArrowUpRight className="h-3.5 w-3.5" />
          </button>

          {isOwned ? (
            <button
              type="button"
              onClick={() => onSelectVehicle(vehicle.id)}
              className={`flex h-10 flex-1 items-center justify-center rounded px-3 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                isSelected
                  ? 'bg-[#738C4A] text-[#F3F4EF]'
                  : 'bg-[#A5C96B] text-[#101311] hover:bg-[#b8da7f]'
              }`}
            >
              {isSelected ? 'Selected' : 'Select Vehicle'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onPurchaseVehicle(vehicle.id)}
              className={`flex h-10 flex-1 items-center justify-center gap-1.5 rounded px-3 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                canAfford
                  ? 'bg-[#A5C96B] text-[#101311] hover:bg-[#b8da7f]'
                  : 'border border-amber-400/35 bg-[#181D19] text-amber-200 hover:border-amber-400'
              }`}
            >
              <Coins className="h-3.5 w-3.5" />
              <span>Purchase</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
