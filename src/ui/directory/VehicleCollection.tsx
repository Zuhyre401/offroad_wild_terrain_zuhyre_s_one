import React, { useMemo, useState } from 'react';
import { Coins, LayoutGrid, List, Search } from 'lucide-react';
import { ALL_VEHICLES } from '../../vehicles/configs';
import {
  VehicleCategory,
  VehicleCharacteristic,
  VehicleCustomization,
} from '../../vehicles/configs/types';
import { VehicleCard } from './VehicleCard';

interface VehicleCollectionProps {
  selectedVehicleId: string;
  ownedVehicleIds: string[];
  wildCoins: number;
  customizations: Record<string, VehicleCustomization>;
  shopFeedback: string | null;
  onViewDetails: (vehicleId: string) => void;
  onSelectVehicle: (vehicleId: string) => void;
  onPurchaseVehicle: (vehicleId: string) => void;
  onOpenMissions: () => void;
}

const CATEGORIES: ('All vehicles' | VehicleCategory)[] = [
  'All vehicles',
  'Utility 4x4',
  'Full-size SUV',
  'Luxury SUV',
  'Pickup truck',
];

const CHARACTERISTICS: ('All' | VehicleCharacteristic)[] = [
  'All',
  'Mountain climbing',
  'Mud driving',
  'Expedition',
  'All-terrain',
];

type SortOption = 'default' | 'price-asc' | 'power-desc' | 'torque-desc' | 'weight-asc' | 'clearance-desc';

export const VehicleCollection: React.FC<VehicleCollectionProps> = ({
  selectedVehicleId,
  ownedVehicleIds,
  wildCoins,
  customizations,
  shopFeedback,
  onViewDetails,
  onSelectVehicle,
  onPurchaseVehicle,
  onOpenMissions,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'All vehicles' | VehicleCategory>('All vehicles');
  const [charFilter, setCharFilter] = useState<'All' | VehicleCharacteristic>('All');
  const [sortBy, setSortBy] = useState<SortOption>('default');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const filteredVehicles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = ALL_VEHICLES.filter((v) => {
      if (categoryFilter !== 'All vehicles' && v.category !== categoryFilter) return false;
      if (charFilter !== 'All' && !v.characteristics.includes(charFilter)) return false;
      if (q) {
        const haystack =
          `${v.name} ${v.category} ${v.description} ${v.specifications.modelDesignation} ${v.specifications.engineType}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (sortBy === 'price-asc') {
      return [...list].sort((a, b) => a.priceCoins - b.priceCoins);
    }
    if (sortBy === 'power-desc') {
      return [...list].sort((a, b) => b.specifications.powerHpNumeric - a.specifications.powerHpNumeric);
    }
    if (sortBy === 'torque-desc') {
      return [...list].sort((a, b) => b.specifications.torqueNmNumeric - a.specifications.torqueNmNumeric);
    }
    if (sortBy === 'weight-asc') {
      return [...list].sort((a, b) => a.massKg - b.massKg);
    }
    if (sortBy === 'clearance-desc') {
      return [...list].sort((a, b) => b.groundClearance - a.groundClearance);
    }
    return list;
  }, [searchQuery, categoryFilter, charFilter, sortBy]);

  return (
    <div className="mx-auto max-w-[1440px] px-5 py-8 sm:px-8 sm:py-10">
      {/* Page Header */}
      <div className="flex flex-col gap-4 border-b border-white/[0.09] pb-7 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="text-xs font-semibold tracking-wider text-[#A5C96B]">
            EXPEDITION FLEET DEALERSHIP & DIRECTORY
          </div>
          <h1 className="mt-1.5 font-display text-3xl sm:text-4xl font-bold tracking-tight text-[#F3F4EF]">
            VEHICLE COLLECTION & SHOP
          </h1>
          <p className="mt-1.5 text-xs font-medium tracking-widest text-[#A3AAA0]">
            EARN WILD COINS ON MISSIONS TO UNLOCK NEW 4X4 PLATFORMS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-5 text-xs text-[#A3AAA0]">
          <div className="flex items-center gap-2 rounded border border-[#A5C96B]/30 bg-[#181D19] px-3.5 py-2">
            <Coins className="h-4 w-4 text-[#A5C96B]" />
            <span>Wallet</span>
            <strong className="font-mono-num text-sm text-[#F3F4EF]">
              {wildCoins.toLocaleString()} WC
            </strong>
          </div>
          <div>
            Unlocked <span className="mx-1.5 text-white/20">·</span>{' '}
            <strong className="font-mono-num text-sm text-[#A5C96B]">
              {ownedVehicleIds.length}/{ALL_VEHICLES.length}
            </strong>
          </div>
        </div>
      </div>

      {shopFeedback && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded border border-amber-400/35 bg-[#1d1c14] px-4 py-3 text-xs text-amber-100">
          <span>{shopFeedback}</span>
          <button
            type="button"
            onClick={onOpenMissions}
            className="font-bold text-[#A5C96B] hover:underline cursor-pointer"
          >
            Earn Coins on Missions →
          </button>
        </div>
      )}

      {/* Filter, Search & Sort Controls */}
      <div className="mt-6 space-y-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Search Input */}
          <div className="relative w-full lg:max-w-sm">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3AAA0]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search model, engine, or chassis..."
              className="h-10 w-full rounded border border-white/[0.09] bg-[#181D19] pl-10 pr-4 text-xs text-[#F3F4EF] placeholder-[#A3AAA0] outline-none transition-colors focus:border-[#A5C96B]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Sort Select */}
            <label className="flex items-center gap-2 text-xs text-[#A3AAA0]">
              <span>Sort</span>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                className="h-10 rounded border border-white/[0.09] bg-[#181D19] px-3 text-xs text-[#F3F4EF] outline-none focus:border-[#A5C96B] cursor-pointer"
              >
                <option value="default">Series Order</option>
                <option value="price-asc">Price (Low–High)</option>
                <option value="power-desc">Power (High–Low)</option>
                <option value="torque-desc">Torque (High–Low)</option>
                <option value="weight-asc">Weight (Light–Heavy)</option>
                <option value="clearance-desc">Clearance (High–Low)</option>
              </select>
            </label>

            {/* Grid / List View Switch */}
            <div className="flex items-center rounded border border-white/[0.09] bg-[#181D19] p-1">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`flex h-8 w-9 items-center justify-center rounded transition-colors cursor-pointer ${
                  viewMode === 'grid' ? 'bg-[#202720] text-[#A5C96B]' : 'text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`flex h-8 w-9 items-center justify-center rounded transition-colors cursor-pointer ${
                  viewMode === 'list' ? 'bg-[#202720] text-[#A5C96B]' : 'text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Category & Capability Filter Bars */}
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`h-8 rounded px-3 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-[#A5C96B] font-semibold text-[#101311]'
                    : 'border border-white/[0.09] bg-[#181D19] text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] text-[#A3AAA0]">Terrain Role:</span>
            {CHARACTERISTICS.map((ch) => (
              <button
                key={ch}
                type="button"
                onClick={() => setCharFilter(ch)}
                className={`h-8 rounded px-2.5 text-xs transition-colors whitespace-nowrap cursor-pointer ${
                  charFilter === ch
                    ? 'bg-[#738C4A] font-semibold text-[#F3F4EF]'
                    : 'border border-white/[0.09] bg-[#181D19] text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                {ch}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Results */}
      {filteredVehicles.length === 0 ? (
        <div className="mt-10 rounded-lg border border-white/[0.09] bg-[#181D19] p-10 text-center">
          <p className="text-sm text-[#A3AAA0]">No vehicles match your current filters.</p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('All vehicles');
              setCharFilter('All');
            }}
            className="mt-4 rounded bg-[#202720] px-4 py-2 text-xs font-semibold text-[#F3F4EF] hover:bg-[#2a332a] cursor-pointer"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div
          className={
            viewMode === 'grid'
              ? 'mt-7 grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3'
              : 'mt-7 flex flex-col gap-4'
          }
        >
          {filteredVehicles.map((vehicle) => (
            <VehicleCard
              key={vehicle.id}
              vehicle={vehicle}
              customization={customizations[vehicle.id] ?? vehicle.defaultCustomization}
              isSelected={vehicle.id === selectedVehicleId}
              isOwned={ownedVehicleIds.includes(vehicle.id)}
              wildCoins={wildCoins}
              viewMode={viewMode}
              onViewDetails={onViewDetails}
              onSelectVehicle={onSelectVehicle}
              onPurchaseVehicle={onPurchaseVehicle}
            />
          ))}
        </div>
      )}
    </div>
  );
};
