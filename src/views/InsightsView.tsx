import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { analyze, sampleOutcomes } from '../../shared/insights.ts';
import { money } from '../ui.tsx';

/** What a mature Parity learns from its outcomes: which ways of filing get approved. */
export function InsightsView() {
  const a = useMemo(() => analyze(sampleOutcomes()), []);
  const maxLift = Math.max(...a.factors.map((f) => f.lift ?? 0), 1);
  const maxWeek = Math.max(...a.byWeek.map((w) => w.n), 1);
  const avg = a.approvalPct ?? 0;
  const route = (n: string) => n.replace('Directory error protection', 'Directory error').replace('Network gap exception', 'Gap exception').replace('State access referral', 'State referral').replace('Single Case Agreement', 'Single case');

  return (
    <div className="ins">
      <header className="ins-head">
        <div>
          <div className="kicker">Insights <b>· Illustrative data</b></div>
          <h1>What wins cases</h1>
        </div>
        <dl className="ins-kpis">
          <div><dt>Approval rate</dt><dd>{a.approvalPct}%</dd></div>
          <div><dt>Days to approval</dt><dd>{a.medianDays != null ? Math.round(a.medianDays) : '–'}</dd><small>median</small></div>
          <div><dt>Saved per approval</dt><dd>{a.avgSavings != null ? money(a.avgSavings) : '–'}</dd><small>average</small></div>
          <div><dt>Requests</dt><dd>{a.total}</dd><small>{a.decided} decided</small></div>
        </dl>
      </header>

      <div className="ins-grid">
        <Panel title="More evidence, more approvals" note="Approval rate by tactics used per request" span={3}>
          <Columns data={a.byCount.map((b) => ({ label: b.label, value: b.pct ?? 0, text: `${b.pct}%`, detail: `${b.label} tactics: ${b.approved} of ${b.n} approved` }))} max={100} axis="Tactics used" />
        </Panel>

        <Panel title="What raises approval" note="Points gained vs. requests without it" span={3}>
          {a.factors.map((f) => (
            <BarRow key={f.key} label={f.label} value={f.lift ?? 0} max={maxLift} text={`+${f.lift} pts`}
              detail={`${f.with.pct}% approved with it, ${f.without.pct}% without`} />
          ))}
        </Panel>

        <Panel title="By route" note={<><i className="avg-key" /> {avg}% average</>} span={2}>
          {a.byRoute.map((r) => (
            <BarRow key={r.key} label={route(r.name)} value={r.pct ?? 0} max={100} text={`${r.pct}%`} avg={avg} detail={`${r.approved} of ${r.n} approved`} />
          ))}
        </Panel>

        <Panel title="By insurer" note={<><i className="avg-key" /> {avg}% average</>} span={2}>
          {a.byPayer.map((p) => (
            <BarRow key={p.payer} label={p.payer} value={p.pct ?? 0} max={100} text={`${p.pct}%`} avg={avg}
              detail={`${p.approved} of ${p.n} approved · ${p.days != null ? Math.round(p.days) : '–'} days median`} />
          ))}
        </Panel>

        <Panel title="Time to decision" note="Decisions per week after filing" span={2}>
          <Columns data={a.byWeek.map((w, i) => ({ label: String(i + 1) + (i === a.byWeek.length - 1 ? '+' : ''), value: w.n, text: String(w.n), detail: `${w.label}: ${w.n} decided, ${Math.round((w.approved / Math.max(1, w.n)) * 100)}% approved` }))} max={maxWeek} axis="Week" />
        </Panel>
      </div>
      <p className="tiny" style={{ marginTop: 12 }}>{a.total} fictional requests. Associations, not causes. Hover any bar for the counts.</p>
    </div>
  );
}

/* ---------- Panel with a context note that becomes the hover readout ---------- */

const Hover = createContext<(s: string | null) => void>(() => {});

function Panel({ title, note, span, children }: { title: string; note: ReactNode; span: number; children: ReactNode }) {
  const [detail, setDetail] = useState<string | null>(null);
  return (
    <section className="ins-panel" style={{ gridColumn: `span ${span}` }} onMouseLeave={() => setDetail(null)}>
      <header>
        <h3>{title}</h3>
        <span className={detail ? 'on' : ''} aria-live="polite">{detail ?? note}</span>
      </header>
      <Hover.Provider value={setDetail}>{children}</Hover.Provider>
    </section>
  );
}

function BarRow({ label, value, max, text, avg, detail }: { label: string; value: number; max: number; text: string; avg?: number; detail: string }) {
  const show = useContext(Hover);
  return (
    <div className="brow" onMouseEnter={() => show(`${label}: ${detail}`)} role="img" aria-label={`${label}, ${text}. ${detail}`}>
      <span className="brow-label">{label}</span>
      <div className="brow-track">
        <i className="brow-bar" style={{ width: `${Math.max(1.5, (value / max) * 100)}%` }} />
        {avg != null && <i className="brow-avg" style={{ left: `${(avg / max) * 100}%` }} />}
      </div>
      <b className="brow-val">{text}</b>
    </div>
  );
}

function Columns({ data, max, axis }: { data: { label: string; value: number; text: string; detail: string }[]; max: number; axis: string }) {
  const show = useContext(Hover);
  return (
    <div className="cols-wrap">
      <div className="cols">
        {data.map((d) => (
          <div className="col" key={d.label} onMouseEnter={() => show(d.detail)} role="img" aria-label={d.detail}>
            <div className="col-plot">
              <b>{d.text}</b>
              <i style={{ height: `${Math.max(2, (d.value / max) * 100)}%` }} />
            </div>
            <span>{d.label}</span>
          </div>
        ))}
      </div>
      <div className="cols-axis">{axis}</div>
    </div>
  );
}
