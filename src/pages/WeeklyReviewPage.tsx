import { useMemo, useState } from 'react';
import { CheckCircle2, Sun } from 'lucide-react';
import type { AppData } from './types';
import { db } from '../db';
import { addDays, formatDateShort, formatINR, uuid } from '../lib/format';
import { computeWeeklyReview, getReviewWeekStart } from '../lib/review';
import { useUIStore } from '../store/uiStore';

export function WeeklyReviewPage({ data }: { data: AppData }) {
  const { transactions, weeklyReviews, today, settings } = data;
  const privacy = settings.privacyMode;
  const { pushToast, setRoute } = useUIStore();

  const defaultWeek = getReviewWeekStart(today);
  const [selectedWeek, setSelectedWeek] = useState(defaultWeek);
  const [choiceId, setChoiceId] = useState('');

  const review = useMemo(
    () =>
      computeWeeklyReview(
        transactions,
        weeklyReviews,
        today,
        settings.coolingOffNudgeLimit,
        selectedWeek
      ),
    [transactions, weeklyReviews, today, settings.coolingOffNudgeLimit, selectedWeek]
  );

  const existingRecord = weeklyReviews.find((r) => r.weekStart === selectedWeek) ?? null;

  const pastWeeks = useMemo(() => {
    return Array.from({ length: 8 }, (_, i) => addDays(defaultWeek, -7 * i)).map((ws) => {
      const comp = computeWeeklyReview(
        transactions,
        weeklyReviews,
        today,
        settings.coolingOffNudgeLimit,
        ws
      );
      const rec = weeklyReviews.find((r) => r.weekStart === ws) ?? null;
      return { ws, comp, rec };
    });
  }, [defaultWeek, transactions, weeklyReviews, today, settings.coolingOffNudgeLimit]);

  const handleFollowUp = async (kept: 'yes' | 'no') => {
    if (!review.previousReview) return;
    await db.weeklyReviews.update(review.previousReview.id, {
      kept,
      updatedAt: Date.now(),
    });
    pushToast({
      text: kept === 'yes' ? "Nice. That's how habits stick." : 'No problem. New week, fresh start.',
      tone: 'ok',
    });
  };

  const handleDone = async (skip = false) => {
    const picked = skip ? null : review.choices.find((c) => c.id === choiceId) ?? null;
    if (!skip && !picked) return;
    const now = Date.now();
    await db.weeklyReviews.put({
      id: existingRecord?.id ?? uuid(),
      createdAt: existingRecord?.createdAt ?? now,
      updatedAt: now,
      weekStart: selectedWeek,
      reviewedAt: now,
      decision: picked?.label ?? null,
      kept: existingRecord?.kept ?? null,
    });
    if (picked?.actionType === 'fast' && picked.categoryName) {
      await db.fasts.add({
        id: uuid(),
        createdAt: now,
        updatedAt: now,
        categoryName: picked.categoryName,
        days: 7,
        startDate: today,
      });
      pushToast({ text: `Started a 7-day fast on ${picked.categoryName}.`, tone: 'ok' });
    } else if (picked?.actionType === 'goal') {
      pushToast({ text: 'Review saved! Open Savings goals to move it.', tone: 'ok' });
    } else {
      pushToast({ text: 'Weekly review complete!', tone: 'ok' });
    }
    setChoiceId('');
  };

  const spentDiff = review.figures.spent - review.usualSpent;

  return (
    <div className="stack" style={{ gap: 18 }}>
      <div className="page-header">
        <div>
          <h1 className="page-title">Weekly review</h1>
          <p className="page-subtitle">
            60-second check-in · {formatDateShort(review.weekStart)} – {formatDateShort(review.weekEnd)}
            {review.reviewStreak > 0 ? ` · ${review.reviewStreak} weeks in a row` : ''}
          </p>
        </div>
      </div>

      {review.previousReview && review.previousReview.kept === null && (
        <div className="banner banner-info">
          <span>
            Last week you picked: <strong>{review.previousReview.decision}</strong>. How did it go?
          </span>
          <div className="row-wrap">
            <button className="btn btn-sm btn-primary" onClick={() => handleFollowUp('yes')}>
              Did it
            </button>
            <button className="btn btn-sm" onClick={() => handleFollowUp('no')}>
              Not this time
            </button>
          </div>
        </div>
      )}

      <div className="kpi-grid-3">
        <div className="card card-compact">
          <div className="kpi-label">Spent</div>
          <div className="kpi-value">{formatINR(review.figures.spent, { privacy })}</div>
          <div className={`kpi-meta ${spentDiff < 0 ? 'text-ok' : ''}`}>
            {review.usualSpent <= 0
              ? 'First week baseline'
              : Math.abs(spentDiff) <= 0.05 * review.usualSpent
                ? 'About a usual week'
                : spentDiff < 0
                  ? `${formatINR(Math.abs(spentDiff), { privacy })} under a usual week`
                  : `${formatINR(spentDiff, { privacy })} over a usual week`}
          </div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Saved</div>
          <div className="kpi-value text-ok">{formatINR(review.figures.saved, { privacy })}</div>
          <div className="kpi-meta">
            {review.figures.saved > 0 ? 'Invested or put to goals' : 'Nothing set aside this week'}
          </div>
        </div>
        <div className="card card-compact">
          <div className="kpi-label">Biggest spend</div>
          <div className="kpi-value">
            {review.figures.biggest ? formatINR(review.figures.biggest.amount, { privacy }) : '—'}
          </div>
          <div className="kpi-meta">{review.figures.biggest?.description ?? 'No expenses'}</div>
        </div>
      </div>

      <div className="banner banner-ok">
        <div className="row-wrap">
          <Sun size={18} />
          <span>
            <strong>Win:</strong> {review.winMessage}
          </span>
        </div>
      </div>

      <div className="card stack">
        <div className="row-between">
          <h2 className="card-title">One choice for next week</h2>
          {existingRecord && (
            <span className="badge badge-ok">
              <CheckCircle2 size={13} /> Reviewed
            </span>
          )}
        </div>

        {existingRecord ? (
          <div className="stack-sm">
            <p style={{ fontSize: 14.5 }}>
              {existingRecord.decision
                ? `You picked: "${existingRecord.decision}"`
                : 'Reviewed with no change picked.'}
            </p>
            <div className="row-wrap">
              <button className="btn btn-sm" onClick={() => setRoute('goals')}>Go to Savings goals</button>
              <button className="btn btn-sm" onClick={() => setRoute('cooling-off')}>Go to Cooling-off jar</button>
            </div>
          </div>
        ) : (
          <>
            <div className="stack-sm">
              {review.choices.map((c) => (
                <label
                  key={c.id}
                  className="checkbox-row"
                  style={{
                    padding: '10px 12px',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--border)',
                    background: choiceId === c.id ? 'var(--accent-soft)' : 'var(--surface-2)',
                  }}
                >
                  <input
                    type="radio"
                    name="weekly-choice"
                    checked={choiceId === c.id}
                    onChange={() => setChoiceId(c.id)}
                  />
                  <span>{c.label}</span>
                </label>
              ))}
            </div>
            <div className="row-wrap">
              <button
                className="btn btn-primary"
                disabled={!choiceId}
                onClick={() => handleDone(false)}
              >
                Done
              </button>
              <button className="btn btn-ghost" onClick={() => handleDone(true)}>
                Skip the choice
              </button>
            </div>
          </>
        )}
      </div>

      <div className="card">
        <div className="card-title" style={{ marginBottom: 10 }}>Last 8 weeks</div>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>Week</th>
                <th className="right">Spent</th>
                <th className="right">Saved</th>
                <th>Choice</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {pastWeeks.map(({ ws, comp, rec }) => (
                <tr
                  key={ws}
                  style={{
                    cursor: 'pointer',
                    background: ws === selectedWeek ? 'var(--surface-2)' : undefined,
                  }}
                  onClick={() => setSelectedWeek(ws)}
                >
                  <td>{formatDateShort(ws)} – {formatDateShort(comp.weekEnd)}</td>
                  <td className="right num">{formatINR(comp.figures.spent, { privacy })}</td>
                  <td className="right num text-ok">{formatINR(comp.figures.saved, { privacy })}</td>
                  <td className="text-muted" style={{ maxWidth: 260 }}>{rec?.decision ?? '—'}</td>
                  <td>
                    {rec ? (
                      <span className="badge badge-ok">Done</span>
                    ) : (
                      <span className="badge">Pending</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
