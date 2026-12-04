import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { hash } from '../shared/network.ts';
import type { Status } from '../shared/types.ts';

export const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
export const money2 = (n: number) => '$' + Number(n).toFixed(2);

/** Parity mark: two overlapping circles, the patient's cost meeting the in-network price. */
export const Logo = ({ size = 16 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true">
    <circle cx="6" cy="8" r="4.6" fill="none" stroke="currentColor" strokeWidth="1.7" />
    <circle cx="10" cy="8" r="4.6" fill="currentColor" opacity=".55" />
  </svg>
);

const PILL: Partial<Record<Status, string>> = {
  Filed: 'blue',
  Active: 'green', Denied: 'red', Appeal: 'orange', Escalated: 'red',
};
export const StatusPill = ({ status, big }: { status: Status; big?: boolean }) => (
  <span className={`pill ${PILL[status] ?? ''}`} style={big ? { fontSize: 14, padding: '6px 14px' } : undefined}>
    {status}
  </span>
);

export const Pill = ({ tone = '', children }: { tone?: string; children: ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;

const AV_TONES: [string, string][] = [
  ['var(--lavender)', 'var(--violet-ink)'], ['var(--greenT)', 'var(--green)'], ['var(--warm)', 'var(--warmInk)'], ['var(--fill)', 'var(--ink)'],
];
export function Avatar({ name, size = 38 }: { name: string; size?: number }) {
  const initials = name.split(' ').filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  const [bg, fg] = AV_TONES[hash(name) % AV_TONES.length];
  return (
    <div className="av" style={{ width: size, height: size, fontSize: size * 0.36, borderRadius: size * 0.29, background: bg, color: fg }}>
      {initials}
    </div>
  );
}

export function Seg<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

export const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) => (
  <label className="field">
    <span>{label}</span>
    {children}
    {hint}
  </label>
);

export const Spinner = () => <span className="spin" aria-label="Loading" />;

/** Parses a number input: '' becomes null. */
export const numOrNull = (v: string): number | null => (v.trim() === '' || Number.isNaN(Number(v)) ? null : Number(v));

const ToastCtx = createContext<(msg: string) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = useCallback((m: string) => {
    clearTimeout(timer.current);
    setMsg(m);
    timer.current = setTimeout(() => setMsg(null), 2800);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
    </ToastCtx.Provider>
  );
}
