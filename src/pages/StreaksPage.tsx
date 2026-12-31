import { useMemo, useState } from 'react';
import { Award, CheckCircle2, Flame, Shield, Trash2 } from 'lucide-react';
import type { AppData } from './types';
import { db, updateSettings } from '../db';
import { computeStreaks, evaluateFast } from '../lib/streaks';
import {
  addMonthsToMonth,
  daysInMonth,
  formatDate,
  formatINR,
  formatMonth,
  getCurrencySymbol,
  listMonthsBetween,
  parseISODate,
  uuid,
} from '../lib/format';
import { useUIStore } from '../store/uiStore';

export function StreaksPage({ data }: { data: AppData }) {
  const { transactions, calendarItems, streakCheckIns, fasts, settings, today, currentMonth, categories } = data;
  const privacy = settings.privacyMode;
  const pushToast = useUIStore((s) => s.pushToast);

  const [fastCat, setFastCat] = useState('');
  const [fastDays, setFastDays] = useState<7 | 15 | 30>(7);
  const [lineInput, setLineInput] = useState(
    settings.dailyLine === 'auto' ? '' : String(settings.dailyLine)
  );

  const streaks = useMemo(
    () =>
      computeStreaks(
        transactions,
        calendarItems,
        streakCheckIns,
        settings.dailyLine,
        today
      ),
    [transactions, calendarItems, streakCheckIns, settings.dailyLine, today]
  );

  const dayMap = useMemo(() => new Map(streaks.days.map((d) => [d.date, d])), [streaks.days]);
  const heatmapMonths = useMemo(
    () => listMonthsBetween(addMonthsToMonth(currentMonth, -3), currentMonth),
    [currentMonth]
  );

  const fastStatuses = useMemo(
    () => fasts.map((f) => evaluateFast(f, transactions, today)),
    [fasts, transactions, today]
  );

  const variableCats = useMemo(() => {
    const start = addMonthsToMonth(currentMonth, -3);
    const sums = new Map<string, number>();
    for (const tx of transactions) {
      if (tx.type === 'Expense' && tx.source !== 'calendar' && tx.date.slice(0, 7) >= start) {
        sums.set(tx.categoryName, (sums.get(tx.categoryName) ?? 0) + tx.amount);
      }
    }
    const ordered = [...sums.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c);
    for (const c of categories) {
      if (c.type === 'Expense' && !c.archived && !ordered.includes(c.name)) {
        ordered.push(c.name);
      }
    }
    return ordered;
  }, [transactions, currentMonth, categories]);

  const handleCheckInToday = async () => {
    const now = Date.now();
    await db.streakCheckIns.put({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      date: today,
    });
    pushToast({ text: 'Checked in: Nothing spent today!', tone: 'ok' });
  };

  const handleStartFast = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fastCat) return;
    const now = Date.now();
    await db.fasts.add({
      id: uuid(),
      createdAt: now,
      updatedAt: now,
      categoryName: fastCat,
      days: fastDays,
      startDate: today,
    });
    pushToast({ text: `Started a ${fastDays}-day fast on ${fastCat}.`, tone: 'ok' });
    setFastCat('');
  };

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Streaks &amp; challenges</h1>
          <p className="page-subtitle">Stay under your daily spending line, build freezes, and run category fasts.</p>
        </div>
        {!streaks.hasEntryOrCheckInToday && (
          <button className="btn btn-primary" onClick={handleCheckInToday}>
            <CheckCircle2 size={16} /> Nothing spent today
          </button>
        )}
      </div>

      {/* Hero */}
      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 16 }}>
        <div className="row-wrap" style={{ gap: 14 }}>
          <div style={{ width: 56, height: 56, borderRadius: 16, background: 'var(--warn-bg)', color: 'var(--warn)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Flame size={28} />
          </div>
          <div>
            <div className="kpi-value lg" style={{ marginTop: 0 }}>
              {streaks.currentStreak} days
            </div>
            <div className="text-muted" style={{ fontSize: 13.5 }}>
              Today: {formatINR(streaks.todaySpent, { privacy })} of {formatINR(streaks.todayLine, { privacy })} ·{' '}
              Freezes held: <strong>{streaks.freezesHeld}/2</strong>
            </div>
          </div>
        </div>
        <div className="row-wrap">
          <Shield size={17} className="text-info" />
          <span style={{ fontSize: 13.5 }}>1 freeze earned every 7 under-line days</span>
        </div>
      </div>

      <div className="an-split-grid">
        <div className="card card-compact">
          <div className="kpi-label">Money kept (streak)</div>
          <div className="kpi-value text-ok">{formatINR(streaks.moneyKept, { privacy })}</div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Personal best</div>
          <div className="kpi-value">{streaks.bestStreak} days</div>
          <div className="kpi-meta">Avg ended: {streaks.avgEndedStreak} days</div>
        </div>
      </div>

      {/* 4-month Monday-start heatmap */}
      <div className="card stack">
        <div className="row-between" style={{ flexWrap: 'wrap' }}>
          <div className="card-title">4-month calendar heatmap</div>
          <div className="row-wrap" style={{ fontSize: 12 }}>
            <span className="badge badge-ok">Under</span>
            <span className="badge badge-info">Frozen</span>
            <span className="badge badge-err">Over</span>
          </div>
        </div>
        <div className="kpi-grid-4" style={{ gap: 16 }}>
          {heatmapMonths.map((m) => {
            const dim = daysInMonth(m);
            const firstDow = parseISODate(`${m}-01`).getDay(); // 0 Sun..6 Sat
            const leadEmpty = firstDow === 0 ? 6 : firstDow - 1; // Monday start
            return (
              <div key={m} className="stack-sm">
                <div style={{ fontSize: 13, fontWeight: 600 }}>{formatMonth(m)}</div>
                <div className="heatmap-month-grid">
                  {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
                    <div key={i} style={{ fontSize: 10, color: 'var(--muted)', textAlign: 'center' }}>{d}</div>
                  ))}
                  {Array.from({ length: leadEmpty }).map((_, i) => (
                    <div key={`e-${i}`} className="heatmap-cell empty" />
                  ))}
                  {Array.from({ length: dim }).map((_, i) => {
                    const day = i + 1;
                    const iso = `${m}-${String(day).padStart(2, '0')}`;
                    const info = dayMap.get(iso);
                    const cls = info ? info.state : 'none';
                    const title = info
                      ? `${formatDate(iso)}: spent ${formatINR(info.spent, { privacy })} / line ${formatINR(info.line, { privacy })} (${info.state})`
                      : `${formatDate(iso)}: no history`;
                    return (
                      <div
                        key={iso}
                        className={`heatmap-cell ${cls}`}
                        title={title}
                        aria-label={title}
                      >
                        {day}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Badges */}
      <div className="card stack-sm">
        <div className="card-title">Badges (from personal best)</div>
        <div className="row-wrap" style={{ gap: 10 }}>
          {streaks.badges.map((b) => (
            <div
              key={b.id}
              className={`badge ${b.earned ? 'badge-ok' : ''}`}
              style={{ padding: '7px 12px', opacity: b.earned ? 1 : 0.55 }}
            >
              <Award size={14} />
              <span>{b.label} ({b.days}d)</span>
            </div>
          ))}
        </div>
      </div>

      {/* Category fasts */}
      <div className="card stack">
        <div className="card-title">Category fasts</div>
        <form className="form-grid form-grid-3" onSubmit={handleStartFast}>
          <select className="select" value={fastCat} onChange={(e) => setFastCat(e.target.value)} required>
            <option value="">Choose category…</option>
            {variableCats.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="select" value={fastDays} onChange={(e) => setFastDays(Number(e.target.value) as 7 | 15 | 30)}>
            <option value={7}>7 days</option>
            <option value={15}>15 days</option>
            <option value={30}>30 days</option>
          </select>
          <button type="submit" className="btn btn-primary">Start fast today</button>
        </form>
        {fastStatuses.length === 0 ? (
          <p className="text-muted" style={{ fontSize: 13.5 }}>No category fasts running yet.</p>
        ) : (
          <div>
            {fastStatuses.map((fs) => (
              <div key={fs.fast.id} className="list-row">
                <div className="row-main">
                  <div className="row-title">{fs.fast.categoryName} · {fs.fast.days}-day fast</div>
                  <div className="row-sub">
                    <span className={fs.state === 'broken' ? 'text-err' : fs.state === 'completed' ? 'text-ok' : 'text-info'}>
                      {fs.label}
                    </span>{' '}
                    · Est. kept {formatINR(fs.moneyKept, { privacy })}
                  </div>
                </div>
                <button
                  className="icon-btn surface danger"
                  aria-label="Remove fast"
                  onClick={() => db.fasts.delete(fs.fast.id)}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Daily line setting */}
      <div className="card stack-sm">
        <div className="card-title">Daily line setting</div>
        <div className="row-wrap">
          <button
            className={`btn btn-sm ${settings.dailyLine === 'auto' ? 'btn-primary' : ''}`}
            onClick={() => {
              setLineInput('');
              updateSettings({ dailyLine: 'auto' });
            }}
          >
            Automatic
          </button>
          <input
            className="input num"
            type="number"
            inputMode="decimal"
            min={1}
            placeholder={`Fixed amount ${getCurrencySymbol()}`}
            style={{ width: 160, minHeight: 36 }}
            value={lineInput}
            onChange={(e) => setLineInput(e.target.value)}
          />
          <button
            className="btn btn-sm"
            onClick={() => {
              const v = Number(lineInput);
              if (v > 0) updateSettings({ dailyLine: Math.round(v) });
            }}
          >
            Set fixed line
          </button>
        </div>
      </div>

      <div className="card card-compact stack-sm">
        <div className="card-title" style={{ fontSize: 14 }}>How Streaks works</div>
        <p className="text-muted" style={{ fontSize: 12.5, lineHeight: 1.55 }}>
          • Stay at or below your daily spending line to keep your streak going. Tap{' '}
          <strong>Nothing spent today</strong> on zero-spend days to check in.<br />
          • <strong>Automatic line</strong> uses the median of your last 3 months of day-to-day
          spending, adjusted daily for what remains in the month (clamped between 0.5× and 1.5×
          your usual day), or set a fixed daily limit above.<br />
          • Every 7 consecutive under-line days earn 1 <strong>freeze</strong> (max 2 held), which
          automatically covers an over-line day on the heatmap.<br />
          • Start a <strong>Category fast</strong> (7, 15, or 30 days) to pause spending in a
          variable category and track estimated money kept.
        </p>
      </div>
    </div>
  );
}
