import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft } from 'lucide-react';

/**
 * Safely evaluates a simple arithmetic expression supporting +, -, *, /, and %.
 * Handles standard operator precedence without using eval().
 */
export function evaluateExpression(raw: string): number | null {
  const cleaned = raw
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '')
    .replace(/([+\-*/.]+)$/g, '');
  if (!cleaned) return null;

  // Replace trailing percentage on numbers (e.g. 50% -> (50/100))
  const normalized = cleaned.replace(/(\d+(?:\.\d+)?)%/g, '($1/100)');

  // Tokenize into numbers, operators, and parentheses
  const tokens: string[] = [];
  let i = 0;
  while (i < normalized.length) {
    const ch = normalized[i];
    if ('+-*/()'.includes(ch)) {
      tokens.push(ch);
      i += 1;
    } else if (/[\d.]/.test(ch)) {
      let num = '';
      while (i < normalized.length && /[\d.]/.test(normalized[i])) {
        num += normalized[i];
        i += 1;
      }
      if (!/^\d*\.?\d+$/.test(num)) return null;
      tokens.push(num);
    } else {
      return null;
    }
  }
  if (tokens.length === 0) return null;

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const parsePrimary = (): number | null => {
    const t = peek();
    if (t === undefined) return null;
    if (t === '-') {
      consume();
      const v = parsePrimary();
      return v === null ? null : -v;
    }
    if (t === '+') {
      consume();
      return parsePrimary();
    }
    if (t === '(') {
      consume();
      const v = parseAddSub();
      if (peek() !== ')') return null;
      consume();
      return v;
    }
    const n = Number(consume());
    return Number.isFinite(n) ? n : null;
  };

  const parseMulDiv = (): number | null => {
    let left = parsePrimary();
    if (left === null) return null;
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parsePrimary();
      if (right === null) return null;
      if (op === '/') {
        if (right === 0) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseAddSub = (): number | null => {
    let left = parseMulDiv();
    if (left === null) return null;
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseMulDiv();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const result = parseAddSub();
  if (result === null || pos !== tokens.length || !Number.isFinite(result)) {
    return null;
  }
  return Math.round(result * 100) / 100;
}

function formatCalcResult(val: number): string {
  const rounded = Math.round(val * 100) / 100;
  if (Number.isInteger(rounded)) return String(rounded);
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

interface CalculatorSheetProps {
  initialValue?: string;
  onCancel: () => void;
  onDone: (value: string) => void;
}

export function CalculatorSheet({
  initialValue = '',
  onCancel,
  onDone,
}: CalculatorSheetProps) {
  const cleanInit = initialValue.trim() && Number(initialValue) > 0 ? initialValue.trim() : '';
  const [expr, setExpr] = useState(cleanInit);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  const liveValue = useMemo(() => evaluateExpression(expr), [expr]);

  const append = (tok: string) => {
    const isOp = '+-×÷'.includes(tok);
    setExpr((prev) => {
      if (isOp) {
        if (!prev) return prev;
        if ('+-×÷'.includes(prev[prev.length - 1])) {
          return prev.slice(0, -1) + tok;
        }
        return prev + tok;
      }
      if (tok === '.') {
        const lastPart = prev.split(/[+\-×÷]/).pop() ?? '';
        if (lastPart.includes('.')) return prev;
        return prev ? prev + '.' : '0.';
      }
      if (tok === '%') {
        if (!prev || '+-×÷('.includes(prev[prev.length - 1])) return prev;
        return prev + '%';
      }
      return prev + tok;
    });
  };

  const handleEquals = () => {
    if (liveValue === null) return;
    setExpr(formatCalcResult(liveValue));
  };

  const handleDone = () => {
    if (liveValue !== null && liveValue > 0) {
      onDone(formatCalcResult(liveValue));
    } else if (expr === '') {
      onDone('');
    } else {
      onCancel();
    }
  };

  const numBtnStyle: React.CSSProperties = {
    height: 64,
    border: 'none',
    background: 'var(--card)',
    color: 'var(--ink)',
    fontSize: 22,
    fontWeight: 500,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };

  const topBtnStyle: React.CSSProperties = {
    ...numBtnStyle,
    background: 'rgba(128,128,128,0.08)',
    fontSize: 20,
    fontWeight: 600,
  };

  const opBtnStyle: React.CSSProperties = {
    ...numBtnStyle,
    background: '#11161c',
    color: '#ffffff',
    fontSize: 24,
    fontWeight: 500,
  };

  return (
    <div
      className="modal-backdrop"
      style={{ alignItems: 'flex-end', padding: 0, zIndex: 1100 }}
      onClick={(e) => e.target === e.currentTarget && onCancel()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Calculator"
        style={{
          width: '100%',
          maxWidth: 460,
          margin: '0 auto',
          background: 'var(--card)',
          borderTopLeftRadius: 24,
          borderTopRightRadius: 24,
          overflow: 'hidden',
          boxShadow: '0 -10px 40px rgba(0,0,0,0.22)',
        }}
      >
        {/* Top Cancel / Done bar */}
        <div
          className="row-between"
          style={{ padding: '14px 16px 6px' }}
        >
          <button
            type="button"
            onClick={onCancel}
            style={{
              border: '1px solid var(--border)',
              background: 'var(--card)',
              color: 'var(--ink)',
              borderRadius: 999,
              padding: '7px 16px',
              fontSize: 13.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDone}
            style={{
              border: '1px solid var(--border)',
              background: 'var(--card)',
              color: 'var(--ink)',
              borderRadius: 999,
              padding: '7px 18px',
              fontSize: 13.5,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Done
          </button>
        </div>

        {/* Display */}
        <div
          style={{
            padding: '18px 20px 16px',
            textAlign: 'right',
            minHeight: 96,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end',
            gap: 4,
          }}
        >
          <div
            className="num"
            style={{
              fontSize: expr.length > 14 ? 26 : 36,
              fontWeight: 700,
              lineHeight: 1.15,
              color: 'var(--ink)',
              wordBreak: 'break-all',
            }}
          >
            {expr || '0'}
          </div>
          <div
            className="num"
            style={{
              fontSize: 15,
              color: 'var(--muted)',
              minHeight: 20,
            }}
          >
            {liveValue !== null ? liveValue.toLocaleString(undefined, { maximumFractionDigits: 2 }) : ''}
          </div>
        </div>

        {/* 4x5 Keypad */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
            borderTop: '1px solid var(--border)',
          }}
        >
          <button type="button" style={topBtnStyle} onClick={() => setExpr('')}>C</button>
          <button
            type="button"
            aria-label="Backspace"
            style={topBtnStyle}
            onClick={() => setExpr((prev) => prev.slice(0, -1))}
          >
            <ArrowLeft size={20} />
          </button>
          <button type="button" style={topBtnStyle} onClick={() => append('%')}>%</button>
          <button type="button" style={opBtnStyle} onClick={() => append('÷')}>÷</button>

          <button type="button" style={numBtnStyle} onClick={() => append('7')}>7</button>
          <button type="button" style={numBtnStyle} onClick={() => append('8')}>8</button>
          <button type="button" style={numBtnStyle} onClick={() => append('9')}>9</button>
          <button type="button" style={opBtnStyle} onClick={() => append('×')}>×</button>

          <button type="button" style={numBtnStyle} onClick={() => append('4')}>4</button>
          <button type="button" style={numBtnStyle} onClick={() => append('5')}>5</button>
          <button type="button" style={numBtnStyle} onClick={() => append('6')}>6</button>
          <button type="button" style={opBtnStyle} onClick={() => append('−')}>−</button>

          <button type="button" style={numBtnStyle} onClick={() => append('1')}>1</button>
          <button type="button" style={numBtnStyle} onClick={() => append('2')}>2</button>
          <button type="button" style={numBtnStyle} onClick={() => append('3')}>3</button>
          <button type="button" style={opBtnStyle} onClick={() => append('+')}>+</button>

          <div style={{ background: 'var(--card)' }} />
          <button type="button" style={numBtnStyle} onClick={() => append('0')}>0</button>
          <button type="button" style={numBtnStyle} onClick={() => append('.')}>.</button>
          <button type="button" style={opBtnStyle} onClick={handleEquals}>=</button>
        </div>
      </div>
    </div>
  );
}
