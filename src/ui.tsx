import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react';
import { hash } from '../shared/network.ts';
import type { Status } from '../shared/types.ts';

export const money = (n: number) => '$' + Math.round(n).toLocaleString('en-US');
export const money2 = (n: number) => '$' + Number(n).toFixed(2);

export const Icon = {
  cases: (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="3" />
      <path d="M3 9h18M8 14h8" />
    </svg>
  ),
  plus: (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8M8 12h8" />
    </svg>
  ),
  logo: (
    <svg width="28" height="28" viewBox="0 0 28 28" aria-hidden="true">
      <circle cx="11" cy="14" r="8" fill="#0071e3" opacity=".9" />
      <circle cx="17" cy="14" r="8" fill="#30c26a" opacity=".85" />
    </svg>
  ),
};

const PILL: Partial<Record<Status, string>> = {
  Filed: 'blue', 'Names offered': 'orange', 'Sent back': 'blue', Negotiating: 'orange',
  Active: 'green', Denied: 'red', Appeal: 'orange', Escalated: 'red',
};
export const StatusPill = ({ status, big }: { status: Status; big?: boolean }) => (
  <span className={`pill ${PILL[status] ?? ''}`} style={big ? { fontSize: 14, padding: '6px 14px' } : undefined}>
    {status}
  </span>
);

export const Pill = ({ tone = '', children }: { tone?: string; children: ReactNode }) => <span className={`pill ${tone}`}>{children}</span>;

export function Avatar({ name, size = 40 }: { name: string; size?: number }) {
  const colors = ['#0071e3', '#30a46c', '#bf5af2', '#ff9f0a', '#ff375f', '#64d2ff'];
  const initials = name.split(' ').filter(Boolean).map((x) => x[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="av" style={{ width: size, height: size, fontSize: size * 0.36, background: colors[hash(name) % colors.length] }}>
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
