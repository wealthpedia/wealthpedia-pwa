import { useState } from 'react';
import { Lock } from 'lucide-react';
import { hashPin } from '../db';

interface AppLockScreenProps {
  expectedHash: string;
  onUnlock: () => void;
  mode?: 'pin' | 'password';
  preview?: boolean;
  onClosePreview?: () => void;
}

export function AppLockScreen({
  expectedHash,
  onUnlock,
  mode = 'pin',
  preview = false,
  onClosePreview,
}: AppLockScreenProps) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const isPassword = mode === 'password';

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preview) {
      onClosePreview?.();
      return;
    }
    const h = await hashPin(value);
    if (h === expectedHash) {
      setError(null);
      onUnlock();
    } else {
      setError(isPassword ? 'Incorrect password. Please try again.' : 'Incorrect PIN. Please try again.');
      setValue('');
    }
  };

  return (
    <div
      className="centered-screen"
      style={preview ? { position: 'fixed', inset: 0, zIndex: 120 } : undefined}
    >
      <form className="onboarding-card" onSubmit={submit} style={{ maxWidth: 380 }}>
        <div className="row-wrap" style={{ gap: 10 }}>
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: 12,
              background: 'var(--accent-soft)',
              color: 'var(--accent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Lock size={20} />
          </div>
          <div>
            <h1 style={{ fontSize: 20, fontWeight: 700 }}>Wealthpedia Locked</h1>
            <p className="text-muted" style={{ fontSize: 13 }}>
              {isPassword ? 'Enter your password to continue' : 'Enter your PIN to continue'}
            </p>
          </div>
        </div>
        <div className="field">
          <label htmlFor="unlock-pin">{isPassword ? 'Password' : 'PIN'}</label>
          <input
            id="unlock-pin"
            className={isPassword ? 'input' : 'input num'}
            type="password"
            inputMode={isPassword ? 'text' : 'numeric'}
            autoFocus
            maxLength={isPassword ? 64 : 6}
            placeholder={isPassword ? 'Enter password' : '••••'}
            value={value}
            onChange={(e) =>
              setValue(isPassword ? e.target.value : e.target.value.replace(/\D/g, ''))
            }
          />
        </div>
        {error && <div className="banner banner-err">{error}</div>}
        <button type="submit" className="btn btn-primary" disabled={!preview && value.length < 4}>
          {preview ? 'Exit preview' : 'Unlock'}
        </button>
        {preview && onClosePreview && (
          <button type="button" className="btn btn-ghost" onClick={onClosePreview}>
            Close preview
          </button>
        )}
      </form>
    </div>
  );
}
