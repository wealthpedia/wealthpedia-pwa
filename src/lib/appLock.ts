/**
 * 4-digit PIN App Lock stored strictly in device localStorage (outside IndexedDB
 * and outside `.wpbak` backups) so restoring a backup on a new device never
 * locks the user out.
 *
 * Uses PBKDF2-HMAC-SHA256 (100,000 iterations) with a random 16-byte salt.
 */

const STORAGE_KEY = 'wealthpedia.appLock.v1';
const PBKDF2_ITERATIONS = 100000;
const MAX_ATTEMPTS = 5;
export const PIN_LENGTH = 4;

export interface AppLockState {
  enabled: boolean;
  timeoutSeconds: number; // 0 | 60 | 300 | 900
  hideInSwitcher: boolean;
  pinHash: string | null;
  pinSalt: string | null;
  failedAttempts: number;
  cooldownUntil: number;
  lockLevel: number;
}

const DEFAULT_STATE: AppLockState = {
  enabled: false,
  timeoutSeconds: 60,
  hideInSwitcher: true,
  pinHash: null,
  pinSalt: null,
  failedAttempts: 0,
  cooldownUntil: 0,
  lockLevel: 0,
};

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function loadAppLockState(): AppLockState {
  if (typeof window === 'undefined') return { ...DEFAULT_STATE };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const parsed = JSON.parse(raw) as Partial<AppLockState>;
    const hasPin = Boolean(parsed.pinHash && parsed.pinSalt);
    return {
      enabled: Boolean(parsed.enabled) && hasPin,
      timeoutSeconds: typeof parsed.timeoutSeconds === 'number' ? parsed.timeoutSeconds : 60,
      hideInSwitcher: typeof parsed.hideInSwitcher === 'boolean' ? parsed.hideInSwitcher : true,
      pinHash: parsed.pinHash ?? null,
      pinSalt: parsed.pinSalt ?? null,
      failedAttempts: typeof parsed.failedAttempts === 'number' ? parsed.failedAttempts : 0,
      cooldownUntil: typeof parsed.cooldownUntil === 'number' ? parsed.cooldownUntil : 0,
      lockLevel: typeof parsed.lockLevel === 'number' ? parsed.lockLevel : 0,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

export function saveAppLockState(next: AppLockState): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

async function derivePinHash(pin: string, salt: Uint8Array): Promise<string> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    baseKey,
    256
  );
  return bytesToBase64(new Uint8Array(bits));
}

function constantTimeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export function getCooldownRemainingSec(state: AppLockState): number {
  const diff = state.cooldownUntil - Date.now();
  return diff > 0 ? Math.ceil(diff / 1000) : 0;
}

export function getRemainingAttempts(state: AppLockState): number {
  return Math.max(0, MAX_ATTEMPTS - state.failedAttempts);
}

export async function setAppLockPin(pin: string): Promise<AppLockState> {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error('PIN must be exactly 4 digits.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const pinHash = await derivePinHash(pin, salt);
  const current = loadAppLockState();
  const next: AppLockState = {
    ...current,
    enabled: true,
    pinHash,
    pinSalt: bytesToBase64(salt),
    failedAttempts: 0,
    cooldownUntil: 0,
    lockLevel: 0,
  };
  saveAppLockState(next);
  return next;
}

export async function verifyAppLockPin(
  pin: string
): Promise<{ ok: boolean; state: AppLockState }> {
  const state = loadAppLockState();
  if (getCooldownRemainingSec(state) > 0 || !state.pinHash || !state.pinSalt) {
    return { ok: false, state };
  }
  const candidate = await derivePinHash(pin, base64ToBytes(state.pinSalt));
  if (constantTimeEq(candidate, state.pinHash)) {
    const next: AppLockState = {
      ...state,
      failedAttempts: 0,
      cooldownUntil: 0,
      lockLevel: 0,
    };
    saveAppLockState(next);
    return { ok: true, state: next };
  }

  const nextAttempts = state.failedAttempts + 1;
  let next: AppLockState = { ...state, failedAttempts: nextAttempts };
  if (nextAttempts >= MAX_ATTEMPTS) {
    const durations = [30, 60, 300];
    const waitSec = durations[Math.min(state.lockLevel, durations.length - 1)];
    next = {
      ...next,
      failedAttempts: 0,
      cooldownUntil: Date.now() + waitSec * 1000,
      lockLevel: Math.min(state.lockLevel + 1, durations.length - 1),
    };
  }
  saveAppLockState(next);
  return { ok: false, state: next };
}

export function disableAppLock(): AppLockState {
  const current = loadAppLockState();
  const next: AppLockState = {
    ...DEFAULT_STATE,
    timeoutSeconds: current.timeoutSeconds,
    hideInSwitcher: current.hideInSwitcher,
  };
  saveAppLockState(next);
  return next;
}

export function updateAppLockPrefs(
  patch: Partial<Pick<AppLockState, 'timeoutSeconds' | 'hideInSwitcher'>>
): AppLockState {
  const next: AppLockState = { ...loadAppLockState(), ...patch };
  saveAppLockState(next);
  return next;
}
