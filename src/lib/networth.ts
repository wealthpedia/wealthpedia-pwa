import type { NetWorthSnapshot } from '../types';
import { diffDays, round2 } from './format';

export interface SnapshotComputed {
  snapshot: NetWorthSnapshot;
  investments: number;
  assetsInUse: number;
  totalAssets: number;
  netWorth: number;
  equity: number;
  debt: number;
  liquid: number;
  equityShare: number;
  debtShare: number;
  liquidShare: number;
  change: number | null;
}

export function computeSnapshotMetrics(
  snapshot: NetWorthSnapshot,
  prevNetWorth: number | null = null
): SnapshotComputed {
  const investments = round2(
    snapshot.cashBank +
      snapshot.fixedDeposit +
      snapshot.stocks +
      snapshot.mutualFunds +
      snapshot.epf +
      snapshot.gratuitySuper +
      snapshot.ppf +
      snapshot.goldSilver +
      snapshot.crypto +
      snapshot.realEstateInvestment
  );
  const assetsInUse = round2(snapshot.automobile + snapshot.residentialProperty);
  const totalAssets = round2(investments + assetsInUse);
  const netWorth = round2(totalAssets - snapshot.liabilities);
  const equity = round2(snapshot.stocks + snapshot.mutualFunds);
  const debt = round2(
    snapshot.fixedDeposit + snapshot.epf + snapshot.ppf + snapshot.gratuitySuper
  );
  const liquid = round2(snapshot.cashBank);
  return {
    snapshot,
    investments,
    assetsInUse,
    totalAssets,
    netWorth,
    equity,
    debt,
    liquid,
    equityShare: investments > 0 ? equity / investments : 0,
    debtShare: investments > 0 ? debt / investments : 0,
    liquidShare: investments > 0 ? liquid / investments : 0,
    change: prevNetWorth !== null ? round2(netWorth - prevNetWorth) : null,
  };
}

export function computeAllSnapshots(snapshots: NetWorthSnapshot[]): SnapshotComputed[] {
  const sorted = [...snapshots].sort((a, b) => a.date.localeCompare(b.date));
  const out: SnapshotComputed[] = [];
  let prevNW: number | null = null;
  for (const s of sorted) {
    const c = computeSnapshotMetrics(s, prevNW);
    out.push(c);
    prevNW = c.netWorth;
  }
  return out;
}

export function compute12MonthNetWorthChange(computed: SnapshotComputed[]): {
  delta: number;
  percent: number | null;
  compareDate: string | null;
} {
  if (computed.length < 2) return { delta: 0, percent: null, compareDate: null };
  const latest = computed[computed.length - 1];
  let best = computed[0];
  let bestDist = Math.abs(diffDays(best.snapshot.date, latest.snapshot.date) - 365);
  for (const item of computed.slice(0, -1)) {
    const dist = Math.abs(diffDays(item.snapshot.date, latest.snapshot.date) - 365);
    if (dist < bestDist) {
      best = item;
      bestDist = dist;
    }
  }
  const delta = round2(latest.netWorth - best.netWorth);
  const percent = best.netWorth !== 0 ? delta / Math.abs(best.netWorth) : null;
  return { delta, percent, compareDate: best.snapshot.date };
}

export function getAssetAllocation(s: NetWorthSnapshot) {
  return [
    { name: 'Cash & bank', value: Math.max(0, s.cashBank), color: '#2563EB' },
    {
      name: 'Debt (FD, EPF, PPF, gratuity)',
      value: Math.max(0, s.fixedDeposit + s.epf + s.ppf + s.gratuitySuper),
      color: '#0F6E56',
    },
    {
      name: 'Equity (stocks, MF)',
      value: Math.max(0, s.stocks + s.mutualFunds),
      color: '#1E88E5',
    },
    { name: 'Gold & silver', value: Math.max(0, s.goldSilver), color: '#D49A2A' },
    { name: 'Crypto', value: Math.max(0, s.crypto), color: '#C25E2B' },
    {
      name: 'Real estate (inv.)',
      value: Math.max(0, s.realEstateInvestment),
      color: '#637A70',
    },
  ].filter((d) => d.value > 0);
}
