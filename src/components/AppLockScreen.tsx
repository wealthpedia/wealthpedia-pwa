import { useState } from 'react';
import { Lock } from 'lucide-react';
import { hashPin } from '../db';

interface AppLockScreenProps {
  expectedHash: string;
  onUnlock: () => void;
}

export function AppLockScreen({ expectedHash, onUnlock }: AppLockScreenProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const h = await hashPin(pin);
    if (h === expectedHash) {
      setError(null);
      onUnlock();
    } else {
      setError('Incorrect PIN. Please try again.');
      setPin('');
    }
  };

  return (
    <div className="centered-screen">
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
              Enter your PIN to continue
            </p>
          </div>
        </div>
        <div className="field">
          <label htmlFor="unlock-pin">PIN</label>
          <input
            id="unlock-pin"
            className="input num"
            type="password"
            inputMode="numeric"
            autoFocus
            maxLength={6}
            placeholder="••••"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </div>
        {error && <div className="banner banner-err">{error}</div>}
        <button type="submit" className="btn btn-primary" disabled={pin.length < 4}>
          Unlock
        </button>
      </form>
    </div>
  );
}
