interface ScoreRingProps {
  value: number;
  max?: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  color?: string;
}

export function ScoreRing({
  value,
  max = 100,
  size = 64,
  strokeWidth = 6,
  label,
  color,
}: ScoreRingProps) {
  const pct = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  const r = (size - strokeWidth) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - pct);
  const strokeColor =
    color ??
    (pct >= 0.8
      ? 'var(--ok)'
      : pct >= 0.6
        ? 'var(--accent)'
        : pct >= 0.45
          ? 'var(--warn)'
          : 'var(--err)');

  return (
    <div
      className="ring-wrap"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${label ?? 'Score'}: ${Math.round(value)} out of ${max}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--surface-3)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          style={{ transition: 'stroke-dashoffset 0.35s ease' }}
        />
      </svg>
      <div className="ring-label">
        <span
          className="num"
          style={{ fontSize: Math.round(size * 0.28), fontWeight: 700 }}
        >
          {Math.round(value)}
        </span>
      </div>
    </div>
  );
}
