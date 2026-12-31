import { create } from 'zustand';
import type { RouteId, Transaction } from '../types';
import { currentMonthISO } from '../lib/format';

export interface EntryModalPrefill {
  date?: string;
  description?: string;
  amount?: string;
  categoryName?: string;
  editingTx?: Transaction | null;
  onSaved?: (tx: Transaction) => void;
  selectAmount?: boolean;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'ok' | 'warn' | 'err' | 'info';
  undoAction?: () => Promise<void> | void;
  durationMs?: number;
}

interface UIState {
  route: RouteId;
  lastTab: 'dashboard' | 'insights' | 'settings';
  selectedMonth: string;
  entryModalOpen: boolean;
  entryPrefill: EntryModalPrefill | null;
  ledgerPrefill: { category?: string; dateFrom?: string; dateTo?: string } | null;
  skippedCheckInIds: string[];
  toasts: ToastMessage[];
  setRoute: (route: RouteId) => void;
  goBack: () => void;
  setSelectedMonth: (month: string) => void;
  openAddEntry: (prefill?: EntryModalPrefill) => void;
  closeEntryModal: () => void;
  openLedger: (prefill?: { category?: string; dateFrom?: string; dateTo?: string }) => void;
  clearLedgerPrefill: () => void;
  skipCheckIn: (txId: string) => void;
  pushToast: (msg: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
}

const MAIN_TABS = new Set<RouteId>(['dashboard', 'insights', 'settings']);

export const useUIStore = create<UIState>((set) => ({
  route: 'dashboard',
  lastTab: 'dashboard',
  selectedMonth: currentMonthISO(),
  entryModalOpen: false,
  entryPrefill: null,
  ledgerPrefill: null,
  skippedCheckInIds: [],
  toasts: [],
  setRoute: (route) => {
    set((s) => ({
      route,
      lastTab: MAIN_TABS.has(route)
        ? (route as 'dashboard' | 'insights' | 'settings')
        : s.lastTab,
    }));
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  },
  goBack: () => {
    set((s) => ({
      route: s.lastTab,
    }));
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  },
  setSelectedMonth: (selectedMonth) => set({ selectedMonth }),
  openAddEntry: (prefill) =>
    set({ entryModalOpen: true, entryPrefill: prefill ?? null }),
  closeEntryModal: () => set({ entryModalOpen: false, entryPrefill: null }),
  openLedger: (prefill) => {
    set({ route: 'ledger', ledgerPrefill: prefill ?? null });
    if (typeof window !== 'undefined') window.scrollTo(0, 0);
  },
  clearLedgerPrefill: () => set({ ledgerPrefill: null }),
  skipCheckIn: (txId) =>
    set((s) => ({ skippedCheckInIds: [...s.skippedCheckInIds, txId] })),
  pushToast: (msg) => {
    // Only show errors and warnings; do not pop up messages on routine actions.
    if (msg.tone !== 'err' && msg.tone !== 'warn') return;
    const id = `${Date.now()}-${Math.random()}`;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...msg, id }] }));
    const duration = msg.durationMs ?? 3800;
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, duration);
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}));
