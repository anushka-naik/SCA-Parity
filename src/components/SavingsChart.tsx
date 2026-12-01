import { useEffect, useRef, useState, type MouseEvent } from 'react';
import type { Estimate } from '../../shared/estimate.ts';
import { money } from '../ui.tsx';

const H = 260;
const M = { top: 22, right: 150, bottom: 34, left: 54 };

/** Clean tick step: 1, 2 or 5 times a power of ten, about four ticks. */
function niceStep(max: number) {
  const raw = max / 4;
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? raw;
}

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(640);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.floor(e.contentRect.width))));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/**
 * Cumulative patient cost, session by session: paying out of network today vs
 * in-network pricing. The gap between the lines is what the patient saves.
 */
export function SavingsChart({ e, today }: { e: Estimate; today?: number }) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const s = e.series;
  if (!s.length) return null;

  const narrow = width < 520;
  const m = { ...M, right: narrow ? 16 : M.right };
  const iw = width - m.left - m.right;
  const ih = H - m.top - m.bottom;
  const step = niceStep(e.oonTotal);
  const yMax = Math.ceil(e.oonTotal / step) * step || 1;
  const x = (n: number) => m.left + (s.length === 1 ? iw / 2 : ((n - 1) / (s.length - 1)) * iw);
  const y = (v: number) => m.top + ih - (v / yMax) * ih;
  const ticks = Array.from({ length: Math.round(yMax / step) + 1 }, (_, i) => i * step);
  const xTicks = [...new Set([1, Math.round(s.length / 4), Math.round(s.length / 2), Math.round((3 * s.length) / 4), s.length])].filter((n) => n >= 1);

  const oonPath = s.map((p, i) => `${i ? 'L' : 'M'}${x(p.n)},${y(p.oonTotal)}`).join('');
  const innPath = s.map((p, i) => `${i ? 'L' : 'M'}${x(p.n)},${y(p.innTotal)}`).join('');
  const band = oonPath + [...s].reverse().map((p) => `L${x(p.n)},${y(p.innTotal)}`).join('') + 'Z';
  const last = s[s.length - 1];
  const h = hover != null ? s[hover - 1] : null;
  const mark = today && today >= 1 && today <= s.length ? s[today - 1] : null;
  const showDed = !!e.dedMetAt && e.dedMetAt > 1 && e.dedMetAt < s.length;
  // Stagger the two reference labels when they would collide.
  const markY = mark && showDed && Math.abs(x(mark.n) - x(e.dedMetAt!)) < 150 ? m.top + 22 : m.top + 4;

  const onMove = (ev: MouseEvent<SVGRectElement>) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const t = (ev.clientX - r.left) / r.width;
    setHover(Math.min(s.length, Math.max(1, Math.round(t * (s.length - 1)) + 1)));
  };

  return (
    <div className="viz" ref={ref}>
      <div className="legend" aria-hidden="true">
        <span><i className="key s2" />Out of network today</span>
        <span><i className="key s1" />With in-network pricing</span>
        <span><i className="key band" />Patient saves</span>
      </div>
      <div className="plot">
      <svg width={width} height={H} role="img" aria-label={`Over ${e.n} sessions the patient pays ${money(e.oonTotal)} out of network or ${money(e.innTotal)} with in-network pricing, saving ${money(e.saved)}.`}>
        {ticks.map((t) => (
          <g key={t}>
            <line className="grid" x1={m.left} x2={m.left + iw} y1={y(t)} y2={y(t)} />
            <text className="tick" x={m.left - 8} y={y(t) + 4} textAnchor="end">{money(t)}</text>
          </g>
        ))}
        {xTicks.map((n) => (
          <text key={n} className="tick" x={x(n)} y={H - 12} textAnchor="middle">{n === 1 ? 'Session 1' : n}</text>
        ))}

        <path d={band} className="band" />

        {showDed && (
          <g>
            <line className="ref" x1={x(e.dedMetAt!)} x2={x(e.dedMetAt!)} y1={m.top - 6} y2={m.top + ih} />
            <text className="note" x={x(e.dedMetAt!) + 6} y={m.top + 4}>Deductible met</text>
          </g>
        )}
        {mark && (
          <g>
            <line className="today" x1={x(mark.n)} x2={x(mark.n)} y1={m.top - 6} y2={m.top + ih} />
            <text className="note strong" x={x(mark.n) + 6} y={markY}>
              Today: {money(mark.oonTotal - mark.innTotal)} saved
            </text>
          </g>
        )}

        <path d={oonPath} className="line s2" />
        <path d={innPath} className="line s1" />
        <circle className="dot s2" cx={x(last.n)} cy={y(last.oonTotal)} r={4.5} />
        <circle className="dot s1" cx={x(last.n)} cy={y(last.innTotal)} r={4.5} />

        {!narrow && (
          <g>
            <text className="end" x={x(last.n) + 12} y={y(last.oonTotal) + 4}>{money(last.oonTotal)}</text>
            <text className="end" x={x(last.n) + 12} y={y(last.innTotal) + 4}>{money(last.innTotal)}</text>
            {y(last.innTotal) - y(last.oonTotal) > 44 && (
              <g>
                <path className="bracket" d={`M${x(last.n) + 76},${y(last.oonTotal) + 10}h6V${y(last.innTotal) - 10}h-6`} />
                <text className="end strong" x={x(last.n) + 90} y={(y(last.oonTotal) + y(last.innTotal)) / 2}>{money(e.saved)}</text>
                <text className="tick" x={x(last.n) + 90} y={(y(last.oonTotal) + y(last.innTotal)) / 2 + 15}>saved</text>
              </g>
            )}
          </g>
        )}

        {h && (
          <g pointerEvents="none">
            <line className="cross" x1={x(h.n)} x2={x(h.n)} y1={m.top} y2={m.top + ih} />
            <circle className="dot s2" cx={x(h.n)} cy={y(h.oonTotal)} r={4.5} />
            <circle className="dot s1" cx={x(h.n)} cy={y(h.innTotal)} r={4.5} />
          </g>
        )}
        <rect x={m.left} y={m.top} width={iw} height={ih} fill="transparent" onMouseMove={onMove} onMouseLeave={() => setHover(null)} />
      </svg>
      {h && (
        <div className={`tip ${x(h.n) > m.left + iw * 0.55 ? 'flip' : ''}`} style={{ left: x(h.n), top: m.top + 8 }}>
          <b>After session {h.n}</b>
          <div><i className="key s2" />Out of network <span className="num">{money(h.oonTotal)}</span></div>
          <div><i className="key s1" />In-network pricing <span className="num">{money(h.innTotal)}</span></div>
          <div className="saved">Saved so far <span className="num">{money(h.oonTotal - h.innTotal)}</span></div>
        </div>
      )}
      </div>
      <details className="tableview">
        <summary>Show as table</summary>
        <table>
          <thead><tr><th>Session</th><th>Out of network, this session</th><th>Out of network, total</th><th>In-network pricing, total</th><th>Saved</th></tr></thead>
          <tbody>
            {s.map((p) => (
              <tr key={p.n}><td>{p.n}</td><td className="num">{money(p.oon)}</td><td className="num">{money(p.oonTotal)}</td><td className="num">{money(p.innTotal)}</td><td className="num">{money(p.oonTotal - p.innTotal)}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

/** What one session costs the patient in each phase. Same colors as the chart: orange is out of network, blue is in-network pricing. */
export function PerSessionBars({ e }: { e: Estimate }) {
  const rows: [string, number, 's1' | 's2'][] = [
    ...(e.dedMetAt && e.dedMetAt > 1 && e.before !== e.after ? [['Out of network, before the deductible is met', e.before, 's2'] as [string, number, 's2']] : []),
    [e.dedMetAt ? 'Out of network, after the deductible' : 'Out of network', e.after, 's2'],
    ['With in-network pricing (copay)', e.copay, 's1'],
  ];
  const max = Math.max(...rows.map((r) => r[1]), 1);
  return (
    <div className="hbars">
      {rows.map(([label, v, k]) => (
        <div key={label}>
          <div className="small muted">{label}</div>
          <div className="hrow">
            <div className={`hbar ${k}`} style={{ width: `${Math.max(1.5, (v / max) * 82)}%` }} />
            <b className="num">{money(v)}</b>
          </div>
        </div>
      ))}
    </div>
  );
}
