import React from 'react';
import {
  BUMPER_OPTIONS,
  PAINT_OPTIONS,
  SPARE_ACCESSORY_OPTIONS,
  SUSPENSION_LIFT_OPTIONS,
  TIRE_TYPE_OPTIONS,
  VehicleConfig,
  VehicleCustomization,
  WHEEL_STYLE_OPTIONS,
} from '../../vehicles/configs/types';

interface CustomizationPanelProps {
  vehicle: VehicleConfig;
  customization: VehicleCustomization;
  onChange: (next: VehicleCustomization) => void;
  onSave: () => void;
  onResetDefaults: () => void;
  justSaved: boolean;
}

export const CustomizationPanel: React.FC<CustomizationPanelProps> = ({
  vehicle,
  customization,
  onChange,
  onSave,
  onResetDefaults,
  justSaved,
}) => {
  const tireOpt = TIRE_TYPE_OPTIONS.find((t) => t.id === customization.tireType) ?? TIRE_TYPE_OPTIONS[0];
  const liftOpt =
    SUSPENSION_LIFT_OPTIONS.find((s) => s.id === customization.suspensionLift) ??
    SUSPENSION_LIFT_OPTIONS[0];
  const effectiveClearanceCm = Math.round(
    (vehicle.groundClearance + liftOpt.liftMeters + tireOpt.radiusBonus) * 100,
  );
  const effectiveGripPct = Math.round(tireOpt.gripMult * 100);

  return (
    <div className="flex flex-col justify-between rounded-lg border border-white/[0.09] bg-[#181D19] p-5 sm:p-6">
      <div className="space-y-6">
        {/* Live Garage Telemetry Impact */}
        <div className="grid grid-cols-3 gap-2.5 border-b border-white/[0.09] pb-4 text-xs">
          <div>
            <div className="text-[#A3AAA0]">Clearance</div>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-[#A5C96B]">
              {effectiveClearanceCm} cm
            </div>
          </div>
          <div>
            <div className="text-[#A3AAA0]">Tire Grip</div>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-[#F3F4EF]">
              {effectiveGripPct}%
            </div>
          </div>
          <div>
            <div className="text-[#A3AAA0]">Spring Rate</div>
            <div className="mt-0.5 font-mono-num text-sm font-bold text-[#F3F4EF]">
              {Math.round(liftOpt.stiffnessMult * 100)}%
            </div>
          </div>
        </div>

        {/* 1. Paint Finish */}
        <div>
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[#F3F4EF]">Body Paint</span>
            <span className="text-[#A3AAA0]">{customization.paintName}</span>
          </div>
          <div className="mt-2.5 grid grid-cols-8 gap-2">
            {PAINT_OPTIONS.map((p) => {
              const active = customization.paintColor.toLowerCase() === p.hex.toLowerCase();
              return (
                <button
                  key={p.hex}
                  type="button"
                  title={p.name}
                  onClick={() => onChange({ ...customization, paintColor: p.hex, paintName: p.name })}
                  className={`h-8 w-full rounded border transition-transform cursor-pointer ${
                    active ? 'border-[#A5C96B] scale-105 ring-1 ring-[#A5C96B]' : 'border-white/20 hover:scale-105'
                  }`}
                  style={{ backgroundColor: p.hex }}
                />
              );
            })}
          </div>
        </div>

        {/* 2. Wheel Style */}
        <div>
          <div className="text-xs font-semibold text-[#F3F4EF]">Wheels</div>
          <div className="mt-2 grid grid-cols-1 gap-2">
            {WHEEL_STYLE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...customization, wheelStyle: opt.id })}
                className={`flex items-center justify-between rounded border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                  customization.wheelStyle === opt.id
                    ? 'border-[#A5C96B] bg-[#202720] text-[#F3F4EF]'
                    : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                <div>
                  <div className="font-medium text-[#F3F4EF]">{opt.label}</div>
                  <div className="text-[11px] text-[#A3AAA0]">{opt.description}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 3. Tire Compound */}
        <div>
          <div className="text-xs font-semibold text-[#F3F4EF]">Tire Selection</div>
          <div className="mt-2 grid grid-cols-1 gap-2">
            {TIRE_TYPE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...customization, tireType: opt.id })}
                className={`flex items-center justify-between rounded border px-3.5 py-2.5 text-left text-xs transition-colors cursor-pointer ${
                  customization.tireType === opt.id
                    ? 'border-[#A5C96B] bg-[#202720] text-[#F3F4EF]'
                    : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                <div>
                  <div className="font-medium text-[#F3F4EF]">{opt.label}</div>
                  <div className="text-[11px] text-[#A3AAA0]">{opt.description}</div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* 4. Suspension & Ride Height */}
        <div>
          <div className="text-xs font-semibold text-[#F3F4EF]">Suspension Lift</div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {SUSPENSION_LIFT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...customization, suspensionLift: opt.id })}
                className={`rounded border px-2.5 py-2 text-center text-xs transition-colors cursor-pointer ${
                  customization.suspensionLift === opt.id
                    ? 'border-[#A5C96B] bg-[#202720] font-semibold text-[#A5C96B]'
                    : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* 5. Front Bumper */}
        <div>
          <div className="text-xs font-semibold text-[#F3F4EF]">Front Bumper</div>
          <div className="mt-2 grid grid-cols-1 gap-2">
            {BUMPER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChange({ ...customization, bumperOption: opt.id })}
                className={`rounded border px-3.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                  customization.bumperOption === opt.id
                    ? 'border-[#A5C96B] bg-[#202720] text-[#F3F4EF]'
                    : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0] hover:text-[#F3F4EF]'
                }`}
              >
                <span className="font-medium">{opt.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 6. Accessories */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold text-[#F3F4EF]">Expedition Armor & Gear</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...customization, bullBar: !customization.bullBar })}
              className={`rounded border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                customization.bullBar
                  ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                  : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0]'
              }`}
            >
              Bull Bar: {customization.bullBar ? 'Installed' : 'None'}
            </button>

            <button
              type="button"
              onClick={() => onChange({ ...customization, roofRack: !customization.roofRack })}
              className={`rounded border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                customization.roofRack
                  ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                  : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0]'
              }`}
            >
              Roof Rack: {customization.roofRack ? 'Installed' : 'None'}
            </button>

            <button
              type="button"
              onClick={() => onChange({ ...customization, auxLights: !customization.auxLights })}
              className={`rounded border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                customization.auxLights
                  ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                  : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0]'
              }`}
            >
              Aux Lights: {customization.auxLights ? 'Installed' : 'None'}
            </button>

            <button
              type="button"
              onClick={() => onChange({ ...customization, snorkel: !customization.snorkel })}
              className={`rounded border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                customization.snorkel
                  ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                  : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0]'
              }`}
            >
              Snorkel: {customization.snorkel ? 'Installed' : 'None'}
            </button>

            <button
              type="button"
              onClick={() => onChange({ ...customization, sideSteps: !customization.sideSteps })}
              className={`col-span-2 rounded border px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                customization.sideSteps
                  ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                  : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0]'
              }`}
            >
              Side Steps & Rock Sliders: {customization.sideSteps ? 'Installed' : 'Removed'}
            </button>
          </div>
        </div>

        {/* 7. Rear Spare Wheel Mount */}
        {vehicle.bodyStyle !== 'hilux' && (
          <div>
            <div className="text-xs font-semibold text-[#F3F4EF]">Rear Spare Tire Mount</div>
            <div className="mt-2 grid grid-cols-1 gap-1.5">
              {SPARE_ACCESSORY_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...customization, spareAccessory: opt.id })}
                  className={`rounded border px-3.5 py-2 text-left text-xs transition-colors cursor-pointer ${
                    customization.spareAccessory === opt.id
                      ? 'border-[#A5C96B] bg-[#202720] text-[#F3F4EF]'
                      : 'border-white/[0.08] bg-[#101311] text-[#A3AAA0] hover:text-[#F3F4EF]'
                  }`}
                >
                  <div className="font-medium">{opt.label}</div>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer Actions */}
      <div className="mt-6 flex items-center gap-2.5 border-t border-white/[0.09] pt-4">
        <button
          type="button"
          onClick={onResetDefaults}
          className="h-10 rounded border border-white/15 bg-[#101311] px-3.5 text-xs font-medium text-[#A3AAA0] hover:text-[#F3F4EF] cursor-pointer"
        >
          Reset
        </button>
        <button
          type="button"
          onClick={onSave}
          className="h-10 flex-1 rounded bg-[#A5C96B] px-4 text-xs font-bold tracking-wider text-[#101311] transition-colors hover:bg-[#b8da7f] cursor-pointer"
        >
          {justSaved ? 'CONFIGURATION SAVED' : 'SAVE CONFIGURATION'}
        </button>
      </div>
    </div>
  );
};
