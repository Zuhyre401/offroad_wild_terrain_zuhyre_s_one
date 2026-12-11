import React from 'react';
import { VerifiedVehicleSpecs } from '../../vehicles/configs/types';

interface VehicleSpecificationsProps {
  specs: VerifiedVehicleSpecs;
}

export const VehicleSpecifications: React.FC<VehicleSpecificationsProps> = ({ specs }) => {
  const rows: { label: string; value: string }[] = [
    { label: 'Model Designation', value: specs.modelDesignation },
    { label: 'Production Era', value: specs.productionEra },
    { label: 'Engine Type', value: specs.engineType },
    { label: 'Displacement', value: specs.displacement },
    { label: 'Power Output', value: specs.power },
    { label: 'Peak Torque', value: specs.torque },
    { label: 'Transmission', value: specs.transmission },
    { label: 'Drivetrain', value: specs.drivetrain },
    { label: 'Curb Weight', value: specs.curbWeight },
    { label: 'Ground Clearance', value: specs.groundClearance },
    { label: 'Wheelbase', value: specs.wheelbase },
    { label: 'Fuel Capacity', value: specs.fuelCapacity },
    { label: 'Factory Tire Size', value: specs.tireConfiguration },
    { label: 'Suspension Architecture', value: specs.suspensionType },
  ];

  return (
    <section className="rounded-lg border border-white/[0.09] bg-[#181D19] p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/[0.09] pb-3.5">
        <h2 className="font-display text-lg font-bold text-[#F3F4EF]">
          Verified Technical Specifications
        </h2>
        <span className="text-xs text-[#A3AAA0]">{specs.verificationNote}</span>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-2">
        {rows.map((row) => (
          <div
            key={row.label}
            className="flex flex-col justify-between border-b border-white/[0.06] pb-2.5 sm:flex-row sm:items-baseline sm:gap-4"
          >
            <span className="text-xs text-[#A3AAA0] shrink-0">{row.label}</span>
            <span className="font-mono-num text-xs font-medium text-[#F3F4EF] sm:text-right">
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </section>
  );
};
