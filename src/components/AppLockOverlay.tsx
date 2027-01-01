import { useEffect, useState } from 'react';
import { Delete, Lock, X } from 'lucide-react';
import {
  PIN_LENGTH,
  getCooldownRemainingSec,
  getRemainingAttempts,
  loadAppLockState,
  setAppLockPin,
  verifyAppLockPin,
} from '../lib/appLock';

interface PinPadProps {
  disabled?: boolean;
  onDigit: (d: string) => void;
  onBackspace: () => void;
}

function PinPad({ disabled, onDigit, onBackspace }: PinPadProps) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'];
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(3, 72px)',
        gap: 14,
        justifyContent: 'center',
        opacity: disabled ? 0.45 : 1,
        pointerEvents: disabled ? 'none' : 'auto',
      }}
    >
      {keys.map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => onDigit(k)}
          className="num"
          style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            border: '1px solid var(--border)',
            background: 'var(--surface-low, var(--card))',
            color: 'var(--ink)',
            fontSize: 22,
            fontWeight: 600,
            cursor: 'pointer',
          }}
        >
          {k}
        </button>
      ))}
      <div />
      <button
        type="button"
        onClick={() => onDigit('0')}
        className="num"
        style={{
          width: 72,
          height: 72,
          borderRadius: '50%',
          border: '1px solid var(--border)',
          background: 'var(--surface-low, var(--card))',
          color: 'var(--ink)',
          fontSize: 22,
          fontWeight: 600,
          cursor: 'pointer',
        }}
      >
        0
      </button>
      <button
        type="button"
        aria-label="Delete"
        onClick={onBackspace}
        style={{
          width: 72,
          height: 72,
          borderRadius: '50%',
          border: '1px solid var(--border)',
          background: 'var(--surface-low, var(--card))',
          color: 'var(--muted)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
        }}
      >
        <Delete size={22} />
      </button>
    </div>
  );
}

function PinDots({ filled }: { filled: number }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'center', gap: 16, padding: '12px 0' }}>
      {Array.from({ length: PIN_LENGTH }).map((_, i) => {
        const active = i < filled;
        return (
          <span
            key={i}
            style={{
              width: 14,
              height: 14,
              borderRadius: '50%',
              border: `2px solid ${active ? 'var(--accent-strong)' : 'var(--border)'}`,
              background: active ? 'var(--accent-strong)' : 'transparent',
              transition: 'all 140ms ease',
            }}
          />
        );
      })}
    </div>
  );
}

export function AppLockOverlay({
  onUnlocked,
  onForgotReset,
}: {
  onUnlocked: () => void;
  onForgotReset: () => Promise<void>;
}) {
  const [entered, setEntered] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cooldownSec, setCooldownSec] = useState(() =>
    getCooldownRemainingSec(loadAppLockState())
  );

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const t = window.setInterval(() => {
      const rem = getCooldownRemainingSec(loadAppLockState());
      setCooldownSec(rem);
      if (rem <= 0) {
        setIsError(false);
        setMessage(null);
      } else {
        setMessage(`Too many attempts. Try again in ${rem}s`);
      }
    }, 1000);
    return () => window.clearInterval(t);
  }, [cooldownSec]);

  const handleDigit = async (d: string) => {
    if (busy || cooldownSec > 0 || entered.length >= PIN_LENGTH) return;
    const next = entered + d;
    setEntered(next);
    if (!isError) setMessage(null);
    if (next.length === PIN_LENGTH) {
      setBusy(true);
      const res = await verifyAppLockPin(next);
      setBusy(false);
      if (res.ok) {
        onUnlocked();
        return;
      }
      setEntered('');
      const rem = getCooldownRemainingSec(res.state);
      if (rem > 0) {
        setCooldownSec(rem);
        setIsError(true);
        setMessage(`Too many attempts. Try again in ${rem}s`);
      } else {
        const left = getRemainingAttempts(res.state);
        setIsError(true);
        setMessage(`Incorrect PIN · ${left} attempt${left === 1 ? '' : 's'} left`);
      }
    }
  };

  const handleForgot = async () => {
    const ok = window.confirm(
      'Wealthpedia is 100% offline with no account. Resetting App Lock will erase local data on this device. You can restore afterwards from a .wpbak backup. Continue?'
    );
    if (ok) {
      await onForgotReset();
      onUnlocked();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="App Lock"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'var(--bg)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '48px 24px 32px',
      }}
    >
      <div style={{ textAlign: 'center', marginTop: 24 }}>
        <div
          style={{
            width: 56,
            height: 56,
            borderRadius: 18,
            background: 'color-mix(in srgb, var(--accent-strong) 14%, transparent)',
            color: 'var(--accent-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 14px',
          }}
        >
          <Lock size={26} />
        </div>
        <h1 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>
          {cooldownSec > 0 ? 'App Temporarily Locked' : 'Enter PIN to Unlock'}
        </h1>
        <p
          style={{
            fontSize: 13,
            margin: '6px 0 8px',
            color: isError ? 'var(--err)' : 'var(--muted)',
            fontWeight: isError ? 600 : 400,
            minHeight: 18,
          }}
        >
          {message ?? 'Enter your 4-digit PIN'}
        </p>
        <PinDots filled={entered.length} />
      </div>

      <PinPad
        disabled={busy || cooldownSec > 0}
        onDigit={handleDigit}
        onBackspace={() => setEntered((prev) => prev.slice(0, -1))}
      />

      <button
        type="button"
        onClick={handleForgot}
        style={{
          background: 'none',
          border: 'none',
          color: 'var(--accent-strong)',
          fontSize: 13.5,
          fontWeight: 600,
          cursor: 'pointer',
          padding: 8,
        }}
      >
        Forgot PIN?
      </button>
    </div>
  );
}

export function PinSetupModal({
  mode,
  title,
  onCancel,
  onSuccess,
}: {
  mode: 'setup' | 'verify';
  title?: string;
  onCancel: () => void;
  onSuccess: () => void;
}) {
  const [entered, setEntered] = useState('');
  const [firstPin, setFirstPin] = useState<string | null>(null);
  const [confirmStep, setConfirmStep] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [isError, setIsError] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleDigit = async (d: string) => {
    if (busy || entered.length >= PIN_LENGTH) return;
    const next = entered + d;
    setEntered(next);
    if (!isError) setMessage(null);
    if (next.length < PIN_LENGTH) return;

    if (mode === 'verify') {
      setBusy(true);
      const res = await verifyAppLockPin(next);
      setBusy(false);
      if (res.ok) {
        onSuccess();
      } else {
        setEntered('');
        setIsError(true);
        setMessage('Incorrect PIN');
      }
      return;
    }

    if (!confirmStep) {
      setFirstPin(next);
      setEntered('');
      setConfirmStep(true);
      setIsError(false);
      setMessage('Re-enter the same PIN');
      return;
    }

    if (next !== firstPin) {
      setEntered('');
      setIsError(true);
      setMessage('PINs do not match — try again');
      return;
    }

    setBusy(true);
    await setAppLockPin(next);
    setBusy(false);
    onSuccess();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'var(--bg)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '20px 24px 36px',
      }}
    >
      <div className="row-between" style={{ width: '100%' }}>
        <button
          type="button"
          className="record-back-btn"
          aria-label="Close"
          onClick={onCancel}
        >
          <X size={20} />
        </button>
        <div style={{ fontSize: 15, fontWeight: 700 }}>
          {mode === 'verify' ? 'Verify PIN' : 'Set App Lock PIN'}
        </div>
        <div style={{ width: 40 }} />
      </div>

      <div style={{ textAlign: 'center' }}>
        {mode === 'setup' && (
          <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--accent-strong)', marginBottom: 6 }}>
            {confirmStep ? 'Step 2 of 2' : 'Step 1 of 2'}
          </div>
        )}
        <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>
          {mode === 'verify'
            ? (title ?? 'Enter Current PIN')
            : confirmStep
              ? 'Confirm Your PIN'
              : (title ?? 'Create 4-Digit PIN')}
        </h2>
        <p
          style={{
            fontSize: 13,
            margin: '6px 0 8px',
            color: isError ? 'var(--err)' : 'var(--muted)',
            fontWeight: isError ? 600 : 400,
            minHeight: 18,
          }}
        >
          {message ?? (mode === 'verify' ? 'Enter your 4-digit PIN' : 'Used to unlock Wealthpedia on this device')}
        </p>
        <PinDots filled={entered.length} />
      </div>

      <PinPad
        disabled={busy}
        onDigit={handleDigit}
        onBackspace={() => setEntered((prev) => prev.slice(0, -1))}
      />
      <div style={{ height: 12 }} />
    </div>
  );
}
