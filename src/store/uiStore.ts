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
  selectedMonth: string;
  drawerOpen: boolean;
  entryModalOpen: boolean;
  entryPrefill: EntryModalPrefill | null;
  skippedCheckInIds: string[];
  toasts: ToastMessage[];
  unlocked: boolean;
  setRoute: (route: RouteId) => void;
  setSelectedMonth: (month: string) => void;
  setDrawerOpen: (open: boolean) => void;
  openAddEntry: (prefill?: EntryModalPrefill) => void;
  closeEntryModal: () => void;
  skipCheckIn: (txId: string) => void;
  pushToast: (msg: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  setUnlocked: (unlocked: boolean) => void;
}

export const useUIStore = create<UIState>((set) => ({
  route: 'dashboard',
  selectedMonth: currentMonthISO(),
  drawerOpen: false,
  entryModalOpen: false,
  entryPrefill: null,
  skippedCheckInIds: [],
  toasts: [],
  unlocked: false,
  setRoute: (route) => set({ route, drawerOpen: false }),
  setSelectedMonth: (selectedMonth) => set({ selectedMonth }),
  setDrawerOpen: (drawerOpen) => set({ drawerOpen }),
  openAddEntry: (prefill) =>
    set({ entryModalOpen: true, entryPrefill: prefill ?? null }),
  closeEntryModal: () => set({ entryModalOpen: false, entryPrefill: null }),
  skipCheckIn: (txId) =>
    set((s) => ({ skippedCheckInIds: [...s.skippedCheckInIds, txId] })),
  pushToast: (msg) => {
    const id = `${Date.now()}-${Math.random()}`;
    set((s) => ({ toasts: [...s.toasts.slice(-2), { ...msg, id }] }));
    const duration = msg.durationMs ?? (msg.undoAction ? 10000 : 3800);
    setTimeout(() => {
      set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
    }, duration);
  },
  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  setUnlocked: (unlocked) => set({ unlocked }),
}));
