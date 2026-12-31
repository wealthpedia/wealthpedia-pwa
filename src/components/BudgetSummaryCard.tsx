import { ChevronRight } from 'lucide-react';
import { formatINR } from '../lib/format';

interface OvershootBarProps {
  pct: number;
  isExpense: boolean;
  isOver: boolean;
  height?: number;
  showLabel?: boolean;
}

export function OvershootBar({
  pct,
  isExpense,
  isOver,
  height = 12,
  showLabel = true,
}: OvershootBarProps) {
  const scaleMax = isOver ? Math.max(120, Math.ceil(pct / 10) * 10) : 100;
  const baseWidth = isOver
    ? (100 / scaleMax) * 100
    : Math.min(100, Math.max(0, (pct / scaleMax) * 100));
  const overWidth = isOver ? Math.max(0, ((pct - 100) / scaleMax) * 100) : 0;
  const tickLeft = (100 / scaleMax) * 100;
  const baseBarColor = isExpense ? '#29B6E8' : '#006E2D';
  const topPad = isOver && showLabel ? 16 : isOver ? 4 : 2;

  return (
    <div style={{ position: 'relative', paddingTop: topPad, paddingBottom: isOver ? 4 : 2 }}>
      {isOver && showLabel && (
        <span
          className="num"
          style={{
            position: 'absolute',
            top: 0,
            left: `${tickLeft}%`,
            transform: 'translateX(-50%)',
            fontSize: 10.5,
            fontWeight: 600,
            color: 'var(--muted)',
            lineHeight: 1,
          }}
        >
          100%
        </span>
      )}
      <div
        style={{
          position: 'relative',
          height,
          width: '100%',
          borderRadius: 9999,
          background: 'rgba(128,128,128,0.14)',
          overflow: 'hidden',
          display: 'flex',
        }}
      >
        <div
          style={{
            height: '100%',
            width: `${baseWidth.toFixed(2)}%`,
            background: baseBarColor,
            borderRadius: isOver ? '9999px 0 0 9999px' : 9999,
            transition: 'width 220ms ease-out',
          }}
        />
        {isOver && (
          <div
            style={{
              height: '100%',
              width: `${overWidth.toFixed(2)}%`,
              background: '#D92D20',
              borderRadius: '0 9999px 9999px 0',
              transition: 'width 220ms ease-out',
            }}
          />
        )}
      </div>
      {isOver && (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            top: topPad - 3,
            bottom: 1,
            left: `${tickLeft}%`,
            width: 2,
            borderRadius: 9999,
            background: 'var(--ink, #111827)',
            opacity: 0.72,
            transform: 'translateX(-50%)',
          }}
        />
      )}
    </div>
  );
}

interface BudgetSummaryCardProps {
  title?: string;
  isExpense?: boolean;
  hasBudget: boolean;
  displayTarget: number;
  displayActual: number;
  pct: number;
  categoriesLabel: string;
  privacy: boolean;
  onClick?: () => void;
  footerNote?: string;
}

export function BudgetSummaryCard({
  title,
  isExpense = true,
  hasBudget,
  displayTarget,
  displayActual,
  pct,
  categoriesLabel,
  privacy,
  onClick,
  footerNote,
}: BudgetSummaryCardProps) {
  const diff = displayTarget - displayActual;
  const isOver = hasBudget && isExpense && diff < 0;
  const resolvedTitle = title ?? (isExpense ? 'Monthly budget' : 'Monthly income');

  const pill = (() => {
    if (!hasBudget) {
      return {
        text: 'No history',
        color: 'var(--muted)',
        bg: 'rgba(128,128,128,0.12)',
        border: 'rgba(128,128,128,0.2)',
      };
    }
    if (isExpense) {
      if (diff === 0) {
        return {
          text: 'On budget',
          color: '#006E2D',
          bg: 'rgba(0,110,45,0.12)',
          border: 'rgba(0,110,45,0.24)',
        };
      }
      if (diff > 0) {
        return {
          text: `${formatINR(diff, { privacy })} left`,
          color: '#29B6E8',
          bg: 'rgba(41,182,232,0.12)',
          border: 'rgba(41,182,232,0.25)',
        };
      }
      return {
        text: `${formatINR(Math.abs(diff), { privacy })} over`,
        color: '#D92D20',
        bg: 'rgba(217,45,32,0.10)',
        border: 'rgba(217,45,32,0.22)',
      };
    }
    return diff <= 0
      ? {
          text: 'Target met',
          color: '#006E2D',
          bg: 'rgba(0,110,45,0.12)',
          border: 'rgba(0,110,45,0.24)',
        }
      : {
          text: `${formatINR(diff, { privacy })} to go`,
          color: '#29B6E8',
          bg: 'rgba(41,182,232,0.12)',
          border: 'rgba(41,182,232,0.25)',
        };
  })();

  const scaleMax = isOver ? Math.max(120, Math.ceil(pct / 10) * 10) : 100;
  const baseWidth = isOver
    ? (100 / scaleMax) * 100
    : Math.min(100, Math.max(0, (pct / scaleMax) * 100));
  const overWidth = isOver ? Math.max(0, ((pct - 100) / scaleMax) * 100) : 0;
  const tickLeft = (100 / scaleMax) * 100;
  const baseBarColor = isExpense ? '#29B6E8' : '#006E2D';

  const cardInner = (
    <>
      <div className="row-between" style={{ alignItems: 'center', gap: 8 }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            minWidth: 0,
          }}
        >
          {onClick && (
            <span
              aria-hidden="true"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 24,
                height: 24,
                borderRadius: 9999,
                background: 'rgba(41,182,232,0.12)',
                color: '#29B6E8',
                flexShrink: 0,
              }}
            >
              <ChevronRight size={15} strokeWidth={2.4} />
            </span>
          )}
          <span style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' }}>
            {resolvedTitle}
          </span>
        </div>
        <span
          style={{
            fontSize: 11.5,
            fontWeight: 600,
            color: 'var(--muted)',
            padding: '2px 9px',
            borderRadius: 9999,
            border: '1px solid var(--border)',
            whiteSpace: 'nowrap',
          }}
        >
          {categoriesLabel}
        </span>
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          gap: 8,
          flexWrap: 'wrap',
          marginTop: 2,
        }}
      >
        <span
          className="num"
          style={{
            fontSize: 24,
            fontWeight: 800,
            letterSpacing: '-0.3px',
            lineHeight: 1.15,
          }}
        >
          {formatINR(displayActual, { privacy })}
        </span>
        <span
          className="num"
          style={{
            fontSize: 12.5,
            fontWeight: 500,
            color: 'var(--muted)',
          }}
        >
          {hasBudget ? `of ${formatINR(displayTarget, { privacy })}` : 'No prior history yet'}
        </span>
      </div>

      <div style={{ position: 'relative', paddingTop: isOver ? 16 : 4, paddingBottom: 4 }}>
        {isOver && (
          <span
            className="num"
            style={{
              position: 'absolute',
              top: 0,
              left: `${tickLeft}%`,
              transform: 'translateX(-50%)',
              fontSize: 10.5,
              fontWeight: 600,
              color: 'var(--muted)',
              lineHeight: 1,
            }}
          >
            100%
          </span>
        )}
        <div
          style={{
            position: 'relative',
            height: 12,
            width: '100%',
            borderRadius: 9999,
            background: 'rgba(128,128,128,0.14)',
            overflow: 'hidden',
            display: 'flex',
          }}
        >
          <div
            style={{
              height: '100%',
              width: `${baseWidth.toFixed(2)}%`,
              background: baseBarColor,
              borderRadius: isOver ? '9999px 0 0 9999px' : 9999,
              transition: 'width 220ms ease-out',
            }}
          />
          {isOver && (
            <div
              style={{
                height: '100%',
                width: `${overWidth.toFixed(2)}%`,
                background: '#D92D20',
                borderRadius: '0 9999px 9999px 0',
                transition: 'width 220ms ease-out',
              }}
            />
          )}
        </div>
        {isOver && (
          <div
            aria-hidden="true"
            style={{
              position: 'absolute',
              top: 13,
              bottom: 1,
              left: `${tickLeft}%`,
              width: 2,
              borderRadius: 9999,
              background: 'var(--ink, #111827)',
              opacity: 0.72,
              transform: 'translateX(-50%)',
            }}
          />
        )}
      </div>

      <div className="row-between" style={{ alignItems: 'center', gap: 8 }}>
        <span
          className="num"
          style={{ fontSize: 12, fontWeight: 500, color: 'var(--muted)' }}
        >
          {pct.toFixed(1)}%{isExpense ? ' used' : ' reached'}
        </span>
        <span
          className="num"
          style={{
            fontSize: 12,
            fontWeight: 600,
            padding: '4px 10px',
            borderRadius: 9999,
            color: pill.color,
            background: pill.bg,
            border: `1px solid ${pill.border}`,
            whiteSpace: 'nowrap',
          }}
        >
          {pill.text}
        </span>
      </div>

      {footerNote && (
        <div
          style={{
            borderTop: '1px solid var(--border)',
            paddingTop: 8,
            marginTop: 2,
            fontSize: 11.5,
            color: 'var(--muted)',
          }}
          className="num"
        >
          {footerNote}
        </div>
      )}
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        className="card"
        onClick={onClick}
        aria-label={`${resolvedTitle}: ${formatINR(displayActual, { privacy })} ${
          hasBudget ? `of ${formatINR(displayTarget, { privacy })}, ${pill.text}` : ''
        }. Open budget`}
        style={{
          width: '100%',
          textAlign: 'left',
          borderRadius: 16,
          padding: 16,
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
          cursor: 'pointer',
          color: 'inherit',
        }}
      >
        {cardInner}
      </button>
    );
  }

  return (
    <article
      className="card"
      style={{
        borderRadius: 16,
        padding: 16,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      {cardInner}
    </article>
  );
}
