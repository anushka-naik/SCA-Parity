import { ArrowRight, BarChart3, ClipboardCheck, FileSignature, FolderOpen, Plus, Radar, Wallet } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { sampleCase } from '../shared/factory.ts';
import { api, type Meta } from './api.ts';
import { Logo, Spinner } from './ui.tsx';
import { CasesView } from './views/CasesView.tsx';
import { CaseView } from './views/CaseView.tsx';
import { EvidencePage } from './views/EvidenceLedger.tsx';
import { InsightsView } from './views/InsightsView.tsx';
import { NewCase } from './views/NewCase.tsx';

export type Route = { name: 'home' } | { name: 'cases' } | { name: 'new' } | { name: 'insights' } | { name: 'case'; id: string } | { name: 'evidence'; id?: string };

const parse = (hash: string): Route => {
  const h = hash.replace(/^#\/?/, '');
  if (h === 'new') return { name: 'new' };
  if (h === 'new/evidence') return { name: 'evidence' };
  if (h.startsWith('case/') && h.endsWith('/evidence')) return { name: 'evidence', id: h.slice(5, -9) };
  if (h === 'cases') return { name: 'cases' };
  if (h === 'insights') return { name: 'insights' };
  if (h.startsWith('case/')) return { name: 'case', id: h.slice(5) };
  return { name: 'home' };
};

export const navigate = (r: Route) => {
  location.hash =
    r.name === 'case' ? `#/case/${r.id}`
    : r.name === 'evidence' ? (r.id ? `#/case/${r.id}/evidence` : '#/new/evidence')
    : r.name === 'home' ? '#/' : `#/${r.name}`;
  window.scrollTo(0, 0);
};

export function App() {
  const [route, setRoute] = useState<Route>(() => parse(location.hash));
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const on = () => setRoute(parse(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);

  const loadMeta = useCallback(() => {
    setError('');
    api.meta().then(setMeta).catch((e: Error) => setError(e.message));
  }, []);
  useEffect(loadMeta, [loadMeta]);

  const integrations = meta?.integrations;
  const live = integrations ? [integrations.stedi, integrations.nppes, integrations.fhirDirectory, integrations.anthropic].filter(Boolean).length : 0;
  const home = route.name === 'home';
  return (
    <div className="shell">
      <header className="topbar">
        <div className="wrap topbar-inner">
          <button className="brand" onClick={() => navigate({ name: 'home' })} aria-label="Parity home">
            <span className="brand-icon"><Logo /></span>Parity
          </button>
          <div className="row" style={{ gap: 10 }}>
            {integrations && (
              <details className="envtag">
                <summary><i style={live === 4 ? { background: 'var(--green)' } : undefined} />{live === 4 ? 'Live' : 'Sandbox'}</summary>
                <div>
                  <b>Data sources</b>
                  <div className="stack" style={{ gap: 4, margin: '8px 0 10px' }}>
                    <Source on={integrations.stedi} label="Eligibility" live="Stedi live" off="sandbox" />
                    <Source on={integrations.nppes} label="NPI registry" live="live" off="off" />
                    <Source on={integrations.fhirDirectory} label="Directory" live="FHIR live" off="sandbox" />
                    <Source on={integrations.anthropic} label="Drafting" live="Claude" off="template" />
                  </div>
                  State rules, federal holidays and Medicare 2026 rates come from cited primary sources.
                </div>
              </details>
            )}
            <nav className="tabsnav" aria-label="Main">
              <button aria-current={route.name === 'cases' || route.name === 'case' || (route.name === 'evidence' && !!route.id) ? 'page' : undefined} onClick={() => navigate({ name: 'cases' })}>
                <FolderOpen size={14} /><span>Cases</span>
              </button>
              <button aria-current={route.name === 'new' || (route.name === 'evidence' && !route.id) ? 'page' : undefined} onClick={() => navigate({ name: 'new' })}>
                <Plus size={14} /><span>New case</span>
              </button>
              <button aria-current={route.name === 'insights' ? 'page' : undefined} onClick={() => navigate({ name: 'insights' })}>
                <BarChart3 size={14} /><span>Insights</span>
              </button>
            </nav>
          </div>
        </div>
      </header>
      <main className={`main fade ${home ? 'flush' : ''}`} key={route.name + ('id' in route ? route.id : '')}>
        {home ? (
          <Landing />
        ) : error ? (
          <div className="card">
            <h2>Can&rsquo;t reach the Parity API</h2>
            <p className="muted">{error}</p>
            <p className="small">Start both servers with <code>npm run dev</code>, then try again.</p>
            <button className="btn" onClick={loadMeta}>Try again</button>
          </div>
        ) : !meta ? (
          <div className="row muted"><Spinner /> Loading</div>
        ) : route.name === 'new' ? (
          <NewCase meta={meta} />
        ) : route.name === 'evidence' ? (
          <EvidencePage caseId={route.id} />
        ) : route.name === 'insights' ? (
          <InsightsView />
        ) : route.name === 'case' ? (
          <CaseView id={route.id} meta={meta} />
        ) : (
          <CasesView />
        )}
      </main>
      <footer className="footer">
        <div className="wrap">
          <b>Parity</b>
          <span>A prototype, not legal advice. Sandbox providers, outreach and insurer responses are fictional.</span>
        </div>
      </footer>
    </div>
  );
}

const Source = ({ on, label, live, off }: { on: boolean; label: string; live: string; off: string }) => (
  <span className="row" style={{ gap: 7 }}>
    <i className={`dotk ${on ? 'ok' : 'no'}`} style={{ width: 7, height: 7, boxShadow: 'none' }} />
    {label}: <b style={{ fontWeight: 600 }}>{on ? live : off}</b>
  </span>
);

const HOW: [typeof Wallet, string, string][] = [
  [Wallet, 'Check what they pay', 'Read the plan’s benefits and project out-of-network cost against in-network pricing.'],
  [Radar, 'Prove the network falls short', 'Contact every in-network listing that fits, on a map, with a timestamped log.'],
  [FileSignature, 'File a cited request', 'Apply the patient’s state law and plan type to a request the insurer must answer.'],
  [ClipboardCheck, 'See it through', 'Track the insurer’s answer and escalate a denial until claims are paid.'],
];

/** Opens the wizard with the demo patient filled in, ready for "Check benefits". */
function startDemo() {
  try {
    localStorage.setItem('parity:draft', JSON.stringify({ draft: sampleCase(), step: 1 }));
  } catch {
    /* storage may be unavailable */
  }
  navigate({ name: 'new' });
}

function Landing() {
  return (
    <>
      <section className="landing-hero">
        <span className="eyebrow">For out-of-network therapy</span>
        <h1>Keep your therapist. <em>Pay in-network prices.</em></h1>
        <p>When an insurer&rsquo;s network can&rsquo;t offer timely care, Parity proves it and turns the proof into a request the insurer has to answer.</p>
        <div className="row">
          <button className="btn ghost" onClick={() => navigate({ name: 'new' })}>Start a case</button>
          <button className="btn" onClick={startDemo}>Try the demo <ArrowRight size={16} /></button>
        </div>
      </section>
      <section className="how">
        <div className="kicker">How it works</div>
        <ol>
          {HOW.map(([I, t, d]) => (
            <li key={t}>
              <span className="tile"><I size={17} /></span>
              <strong>{t}</strong>
              <span>{d}</span>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
