import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { VehicleConfig, VehicleCustomization } from '../../vehicles/configs/types';
import { StudioAngle } from '../../vehicles/VehicleSnapshotGenerator';
import { VehicleSnapshotImage } from '../components/VehicleSnapshotImage';

interface VehicleGalleryProps {
  vehicle: VehicleConfig;
  customization: VehicleCustomization;
}

const ANGLES: { id: StudioAngle; label: string }[] = [
  { id: 'front34', label: 'Front Three-Quarter' },
  { id: 'side', label: 'Side Profile' },
  { id: 'rear34', label: 'Rear Three-Quarter' },
  { id: 'elevated', label: 'Elevated Studio Angle' },
];

export const VehicleGallery: React.FC<VehicleGalleryProps> = ({ vehicle, customization }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = ANGLES[activeIndex];

  return (
    <section id="vehicle-gallery" className="scroll-mt-20 rounded-lg border border-white/[0.09] bg-[#181D19] p-6">
      <div className="flex items-center justify-between border-b border-white/[0.09] pb-3.5">
        <h2 className="font-display text-lg font-bold text-[#F3F4EF]">Studio Angle Gallery</h2>
        <span className="font-mono-num text-xs text-[#A3AAA0]">
          {activeIndex + 1} / {ANGLES.length} · {current.label}
        </span>
      </div>

      <div className="relative mt-4 overflow-hidden rounded border border-white/[0.09] bg-[#131714]">
        <VehicleSnapshotImage
          vehicle={vehicle}
          customization={customization}
          angle={current.id}
          alt={`${vehicle.name} — ${current.label}`}
          className="aspect-[16/9] w-full object-cover transition-opacity duration-200"
        />

        <button
          type="button"
          onClick={() => setActiveIndex((i) => (i - 1 + ANGLES.length) % ANGLES.length)}
          aria-label="Previous angle"
          className="absolute left-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded border border-white/15 bg-[#101311]/90 text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={() => setActiveIndex((i) => (i + 1) % ANGLES.length)}
          aria-label="Next angle"
          className="absolute right-3 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded border border-white/15 bg-[#101311]/90 text-[#F3F4EF] transition-colors hover:border-[#A5C96B] cursor-pointer"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {ANGLES.map((ang, idx) => (
          <button
            key={ang.id}
            type="button"
            onClick={() => setActiveIndex(idx)}
            className={`overflow-hidden rounded border text-left transition-colors cursor-pointer ${
              idx === activeIndex
                ? 'border-[#A5C96B] bg-[#202720]'
                : 'border-white/[0.09] bg-[#101311] opacity-75 hover:opacity-100'
            }`}
          >
            <VehicleSnapshotImage
              vehicle={vehicle}
              customization={customization}
              angle={ang.id}
              className="aspect-[16/9] w-full object-cover"
            />
            <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#F3F4EF] truncate">
              {ang.label}
            </div>
          </button>
        ))}
      </div>
    </section>
  );
};
