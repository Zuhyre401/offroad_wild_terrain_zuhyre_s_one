import React, { useState } from 'react';
import {
  GameSettings,
  GraphicsQuality,
  SteeringControlType,
  TouchControlsMode,
} from '../../save/SaveManager';

interface SettingsPageProps {
  settings: GameSettings;
  displayName: string;
  onSaveDisplayName: (nextName: string) => Promise<{ ok: boolean; message?: string }>;
  onUpdateSettings: (next: GameSettings) => void;
  onResetAllData: () => void;
}

const QUALITY_LEVELS: GraphicsQuality[] = ['Low', 'Medium', 'High', 'Ultra'];
const TOUCH_MODES: { id: TouchControlsMode; label: string }[] = [
  { id: 'auto', label: 'Auto-Detect Device' },
  { id: 'always', label: 'Always Show Touch' },
  { id: 'off', label: 'Desktop Only' },
];
const STEERING_TYPES: { id: SteeringControlType; label: string }[] = [
  { id: 'buttons', label: 'Left / Right Pads' },
  { id: 'wheel', label: 'Virtual Steering Wheel' },
];

export const SettingsPage: React.FC<SettingsPageProps> = ({
  settings,
  displayName,
  onSaveDisplayName,
  onUpdateSettings,
  onResetAllData,
}) => {
  const [savedNotice, setSavedNotice] = useState(false);
  const [nameInput, setNameInput] = useState(displayName);
  const [nameBusy, setNameBusy] = useState(false);
  const [nameStatus, setNameStatus] = useState<string | null>(null);

  const update = (patch: Partial<GameSettings>) => {
    onUpdateSettings({ ...settings, ...patch });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1500);
  };

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = nameInput.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 32 || !/^[a-zA-Z0-9 _.-]+$/.test(clean)) {
      setNameStatus('Use 2–32 characters (letters, numbers, spaces, . _ -).');
      return;
    }
    setNameBusy(true);
    const res = await onSaveDisplayName(clean);
    setNameBusy(false);
    setNameStatus(res.ok ? 'Display name updated!' : (res.message ?? 'Could not save display name.'));
  };

  return (
    <div className="mx-auto max-w-[1000px] px-4 py-7 sm:px-8 sm:py-10 space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/[0.09] pb-6">
        <div>
          <div className="text-xs font-semibold tracking-wider text-[#A5C96B]">
            SIMULATOR PREFERENCES
          </div>
          <h1 className="mt-1.5 font-display text-3xl font-bold text-[#F3F4EF]">SETTINGS</h1>
        </div>
        {savedNotice && (
          <span className="text-xs font-semibold text-[#A5C96B]">Preferences saved</span>
        )}
      </div>

      {/* Driver Display Name */}
      <section className="rounded-lg border border-white/[0.09] bg-[#181D19] p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="font-display text-lg font-bold text-[#F3F4EF]">Guest Driver Identity</h2>
          <p className="mt-1 text-xs text-[#A3AAA0]">
            Change your saved display name shown in the navigation bar and expedition leaderboard.
          </p>
        </div>

        <form onSubmit={handleSaveName} className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <input
            type="text"
            minLength={2}
            maxLength={32}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
            placeholder="Driver display name"
            className="min-w-0 flex-1 rounded border border-white/15 bg-[#101311] px-3.5 py-2.5 text-sm text-[#F3F4EF] focus:border-[#A5C96B] focus:outline-none"
          />
          <button
            type="submit"
            disabled={nameBusy}
            className="h-10 shrink-0 rounded bg-[#A5C96B] px-4 text-xs font-bold tracking-wider text-[#101311] hover:bg-[#b8da7f] cursor-pointer disabled:opacity-50"
          >
            {nameBusy ? 'SAVING...' : 'SAVE NAME'}
          </button>
        </form>
        {nameStatus && <p className="text-xs text-[#A5C96B]">{nameStatus}</p>}
      </section>

      {/* Graphics Quality */}
      <section className="rounded-lg border border-white/[0.09] bg-[#181D19] p-5 sm:p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-[#F3F4EF]">Graphics & Rendering</h2>
          <p className="mt-1 text-xs text-[#A3AAA0]">
            Adjust shadow resolution, anti-aliasing, and pixel density for your hardware.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {QUALITY_LEVELS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => update({ graphicsQuality: q })}
              className={`h-11 rounded border text-xs font-semibold transition-colors cursor-pointer ${
                settings.graphicsQuality === q
                  ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                  : 'border-white/[0.09] bg-[#101311] text-[#A3AAA0] hover:text-[#F3F4EF]'
              }`}
            >
              {q}
            </button>
          ))}
        </div>
      </section>

      {/* Audio & HUD */}
      <section className="rounded-lg border border-white/[0.09] bg-[#181D19] p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-[#F3F4EF]">Audio & Interface</h2>

        <div className="flex items-center justify-between border-t border-white/[0.08] pt-4">
          <div>
            <div className="text-sm font-medium text-[#F3F4EF]">Engine & Terrain Audio</div>
            <div className="text-xs text-[#A3AAA0]">Procedural Web Audio diesel, gravel, and wind soundscape</div>
          </div>
          <button
            type="button"
            onClick={() => update({ audioMuted: !settings.audioMuted })}
            className={`h-9 rounded border px-4 text-xs font-semibold cursor-pointer ${
              !settings.audioMuted
                ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                : 'border-white/15 bg-[#101311] text-[#A3AAA0]'
            }`}
          >
            {settings.audioMuted ? 'Muted' : 'Enabled'}
          </button>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.08] pt-4">
          <div>
            <div className="text-sm font-medium text-[#F3F4EF]">Show Driving HUD on Launch</div>
            <div className="text-xs text-[#A3AAA0]">Can also be toggled anytime in-game using H</div>
          </div>
          <button
            type="button"
            onClick={() => update({ showHudByDefault: !settings.showHudByDefault })}
            className={`h-9 rounded border px-4 text-xs font-semibold cursor-pointer ${
              settings.showHudByDefault
                ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                : 'border-white/15 bg-[#101311] text-[#A3AAA0]'
            }`}
          >
            {settings.showHudByDefault ? 'Visible' : 'Hidden'}
          </button>
        </div>
      </section>

      {/* Mobile & Touchscreen Controls */}
      <section className="rounded-lg border border-white/[0.09] bg-[#181D19] p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-bold text-[#F3F4EF]">
            Touchscreen & Mobile Controls
          </h2>
          <p className="mt-1 text-xs text-[#A3AAA0]">
            Automatically displays multi-touch pedals and steering on smartphones and tablets.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <div className="mb-2 text-xs font-medium text-[#A3AAA0]">On-Screen Driving Controls</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {TOUCH_MODES.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => update({ touchControlsMode: m.id })}
                  className={`h-11 rounded border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    settings.touchControlsMode === m.id
                      ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                      : 'border-white/[0.09] bg-[#101311] text-[#A3AAA0] hover:text-[#F3F4EF]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-2 text-xs font-medium text-[#A3AAA0]">Mobile Steering Style</div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {STEERING_TYPES.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => update({ steeringControlType: st.id })}
                  className={`h-11 rounded border px-3 text-xs font-semibold transition-colors cursor-pointer ${
                    settings.steeringControlType === st.id
                      ? 'border-[#A5C96B] bg-[#202720] text-[#A5C96B]'
                      : 'border-white/[0.09] bg-[#101311] text-[#A3AAA0] hover:text-[#F3F4EF]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Controls Reference */}
      <section className="rounded-lg border border-white/[0.09] bg-[#181D19] p-6">
        <h2 className="font-display text-lg font-bold text-[#F3F4EF]">Controls Layout</h2>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
          {[
            ['Accelerate', 'W / Up Arrow / RT / Touch GAS'],
            ['Brake & Reverse', 'S / Down Arrow / LT / Touch BRAKE & REV'],
            ['Steer Left / Right', 'A / D / Left Stick / Touch Steering'],
            ['Handbrake', 'Spacebar / Gamepad A / H-BRAKE'],
            ['Drivetrain (2H / 4H / 4L)', 'M / On-Screen Switch'],
            ['Gear Range (AUTO / R / 1-3)', 'T / On-Screen Gear Tap'],
            ['Switch Camera (Chase / Cockpit)', 'C / Gamepad Y / Camera Tap'],
            ['Differential Lock (4WD-L)', 'G / Gamepad X / Diff Button'],
            ['Headlights & Horn', 'L (Lights) · X / HORN Button'],
            ['Right Vehicle / Basecamp', 'R / Shift + R / Recover'],
            ['Expedition Topographic Map', 'N / HUD Map Button'],
            ['Toggle Driving HUD', 'H / HUD Eye Icon'],
            ['Pause Menu', 'ESC / Pause Button'],
          ].map(([action, binding]) => (
            <div
              key={action}
              className="flex items-center justify-between gap-3 border-b border-white/[0.06] pb-2"
            >
              <span className="text-[#A3AAA0]">{action}</span>
              <span className="font-mono-num text-right font-medium text-[#F3F4EF]">{binding}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Save Persistence Reset */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-white/[0.09] bg-[#181D19] p-6">
        <div>
          <div className="text-sm font-semibold text-[#F3F4EF]">IndexedDB Local Save</div>
          <div className="text-xs text-[#A3AAA0]">
            Vehicle selection, garage builds, and simulator preferences are stored locally in your browser.
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            onResetAllData();
            setSavedNotice(true);
            window.setTimeout(() => setSavedNotice(false), 1800);
          }}
          className="h-9 rounded border border-red-500/40 bg-red-950/30 px-4 text-xs font-semibold text-red-200 hover:bg-red-950/60 cursor-pointer"
        >
          Reset Saved Builds
        </button>
      </section>
    </div>
  );
};
