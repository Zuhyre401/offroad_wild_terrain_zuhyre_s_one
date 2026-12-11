import React, { useEffect, useState } from 'react';
import { CheckCircle2, Coins, Pencil, ShieldCheck, User, X } from 'lucide-react';
import { apiClient, type EconomyTransaction, type GuestPlayer } from '../../api/client';

interface PlayerNameModalProps {
  isOpen: boolean;
  isFirstTimePrompt: boolean;
  displayName: string;
  guestPlayer: GuestPlayer | null;
  wildCoins: number;
  onSaveDisplayName: (nextName: string) => Promise<{ ok: boolean; message?: string }>;
  onClose: () => void;
}

export const PlayerNameModal: React.FC<PlayerNameModalProps> = ({
  isOpen,
  isFirstTimePrompt,
  displayName,
  guestPlayer,
  wildCoins,
  onSaveDisplayName,
  onClose,
}) => {
  const [nameInput, setNameInput] = useState(displayName);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [transactions, setTransactions] = useState<EconomyTransaction[]>([]);
  const [loadingTx, setLoadingTx] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setNameInput(displayName);
    setError(null);
    setNotice(null);

    if (!isFirstTimePrompt && guestPlayer) {
      setLoadingTx(true);
      void apiClient
        .getTransactions()
        .then((res) => setTransactions(res.transactions))
        .catch(() => setTransactions([]))
        .finally(() => setLoadingTx(false));
    }
  }, [isOpen, isFirstTimePrompt, displayName, guestPlayer]);

  if (!isOpen) return null;

  const validateLocalName = (raw: string): string | null => {
    const clean = raw.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 32) {
      return 'Display name must be between 2 and 32 characters.';
    }
    if (!/^[a-zA-Z0-9 _.-]+$/.test(clean)) {
      return 'Use only letters, numbers, spaces, dots, underscores, or hyphens.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateLocalName(nameInput);
    if (validationErr) {
      setError(validationErr);
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await onSaveDisplayName(nameInput.trim().replace(/\s+/g, ' '));
    setBusy(false);

    if (!result.ok) {
      setError(result.message ?? 'Unable to save display name.');
      return;
    }

    if (isFirstTimePrompt) {
      onClose();
    } else {
      setNotice('Display name saved and synced to leaderboard.');
    }
  };

  const handleQuickGuest = async () => {
    const fallbackName = `Driver-${Math.floor(1000 + Math.random() * 9000)}`;
    setBusy(true);
    setError(null);
    await onSaveDisplayName(fallbackName);
    setBusy(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="player-name-modal-title"
    >
      <div className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-lg border border-white/15 bg-[#141815] p-5 sm:p-6 text-[#F3F4EF] shadow-2xl">
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#A5C96B]" />
            <div className="min-w-0">
              <h2
                id="player-name-modal-title"
                className="font-display text-lg font-bold tracking-wider"
              >
                {isFirstTimePrompt ? 'WELCOME TO HIGHLAND PASS' : 'GUEST DRIVER PROFILE'}
              </h2>
              <p className="text-xs text-[#A3AAA0]">
                {isFirstTimePrompt
                  ? 'Choose a driver display name for your expedition save and shared leaderboard.'
                  : 'Your display name is saved locally on this device and shown on the leaderboard.'}
              </p>
            </div>
          </div>

          {!isFirstTimePrompt && (
            <button
              type="button"
              onClick={onClose}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded border border-white/10 bg-[#1B211C] text-[#A3AAA0] hover:text-white cursor-pointer"
              aria-label="Close player profile modal"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {error && (
          <div className="mb-4 rounded border border-red-500/40 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200">
            {error}
          </div>
        )}
        {notice && (
          <div className="mb-4 rounded border border-[#A5C96B]/40 bg-[#A5C96B]/10 px-3.5 py-2.5 text-xs text-[#d6ebb0]">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="rounded border border-white/10 bg-[#191E1A] p-4 space-y-3">
            <label
              htmlFor="guest-display-name-input"
              className="flex items-center gap-2 text-xs font-semibold tracking-wider text-[#A3AAA0]"
            >
              <User className="h-3.5 w-3.5 text-[#A5C96B]" />
              <span>DRIVER DISPLAY NAME</span>
            </label>
            <input
              id="guest-display-name-input"
              type="text"
              required
              minLength={2}
              maxLength={32}
              autoFocus={isFirstTimePrompt}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="e.g. AlpineScout"
              className="w-full rounded border border-white/15 bg-[#101311] px-3.5 py-2.5 text-sm text-white focus:border-[#A5C96B] focus:outline-none"
            />
            <p className="text-[11px] text-[#A3AAA0]">
              2–32 characters. Saved automatically in your browser—no password or email required.
            </p>
            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded bg-[#A5C96B] px-4 py-2 text-xs font-bold tracking-wider text-[#101311] hover:bg-[#b8da7f] cursor-pointer disabled:opacity-50"
              >
                <Pencil className="h-3.5 w-3.5" />
                <span>
                  {busy
                    ? 'SAVING...'
                    : isFirstTimePrompt
                      ? 'SAVE & START DRIVING'
                      : 'UPDATE DISPLAY NAME'}
                </span>
              </button>

              {isFirstTimePrompt && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleQuickGuest()}
                  className="rounded border border-white/15 bg-[#202621] px-3.5 py-2 text-xs font-medium text-[#A3AAA0] hover:text-white cursor-pointer disabled:opacity-50"
                >
                  Use Random Guest Name
                </button>
              )}
            </div>
          </div>
        </form>

        {!isFirstTimePrompt && (
          <div className="mt-5 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded border border-white/10 bg-[#191E1A] p-4">
                <div className="text-xs text-[#A3AAA0]">Guest Driver Status</div>
                <div className="mt-1.5 text-base font-bold">{displayName || 'Guest Driver'}</div>
                <div className="mt-2 inline-flex items-center gap-1.5 text-[11px] text-[#A5C96B]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{guestPlayer ? 'Synced with shared leaderboard' : 'Saved locally'}</span>
                </div>
              </div>

              <div className="rounded border border-white/10 bg-[#191E1A] p-4">
                <div className="flex items-center gap-2 text-xs text-[#A3AAA0]">
                  <Coins className="h-3.5 w-3.5 text-[#A5C96B]" />
                  <span>WILD COINS Balance</span>
                </div>
                <div className="mt-1.5 font-mono-num text-2xl font-bold text-[#F3F4EF]">
                  {wildCoins.toLocaleString()} <span className="text-xs text-[#A5C96B]">WC</span>
                </div>
              </div>
            </div>

            {guestPlayer && (
              <div className="rounded border border-white/10 bg-[#191E1A] p-4">
                <h3 className="mb-3 text-xs font-semibold tracking-wider text-[#A3AAA0]">
                  VERIFIED ECONOMY LOG
                </h3>
                {loadingTx ? (
                  <p className="text-xs text-[#A3AAA0]">Loading verified transactions...</p>
                ) : transactions.length === 0 ? (
                  <p className="text-xs text-[#A3AAA0]">
                    No transactions recorded yet. Complete a mission or unlock a vehicle to record ledger entries.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto divide-y divide-white/[0.06] text-xs">
                    {transactions.map((tx) => (
                      <div key={tx.txId} className="flex items-center justify-between py-2 gap-3">
                        <div>
                          <div className="font-medium text-[#F3F4EF]">
                            {tx.txType === 'vehicle_purchase'
                              ? `Unlocked ${(tx.metadata.vehicleName as string) || tx.referenceId}`
                              : `Mission: ${(tx.metadata.title as string) || tx.referenceId}`}
                          </div>
                          <div className="text-[11px] text-[#A3AAA0]">
                            {new Date(tx.createdAt).toLocaleString()} · Balance: {tx.balanceAfter.toLocaleString()} WC
                          </div>
                        </div>
                        <div
                          className={`font-mono-num font-bold ${
                            tx.amountCoins >= 0 ? 'text-[#A5C96B]' : 'text-amber-300'
                          }`}
                        >
                          {tx.amountCoins >= 0 ? `+${tx.amountCoins}` : tx.amountCoins} WC
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
