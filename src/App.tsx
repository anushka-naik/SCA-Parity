import { useCallback, useEffect, useState } from 'react';
import { api, type Meta } from './api.ts';
import { Icon, Spinner } from './ui.tsx';
import { CasesView } from './views/CasesView.tsx';
import { CaseView } from './views/CaseView.tsx';
import { NewCase } from './views/NewCase.tsx';

export type Route = { name: 'cases' } | { name: 'new' } | { name: 'case'; id: string };

const parse = (hash: string): Route => {
  const h = hash.replace(/^#\/?/, '');
  if (h === 'new') return { name: 'new' };
  if (h.startsWith('case/')) return { name: 'case', id: h.slice(5) };
  return { name: 'cases' };
};

export const navigate = (r: Route) => {
  location.hash = r.name === 'case' ? `#/case/${r.id}` : `#/${r.name}`;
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
  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand">
          {Icon.logo}Parity
        </div>
        <button className={`nav ${route.name !== 'new' ? 'on' : ''}`} onClick={() => navigate({ name: 'cases' })}>
          {Icon.cases}
          <span>Cases</span>
        </button>
        <button className={`nav ${route.name === 'new' ? 'on' : ''}`} onClick={() => navigate({ name: 'new' })}>
          {Icon.plus}
          <span>New case</span>
        </button>
        {integrations && (
          <div className="sidenote">
            <b>Data sources</b>
            <div className="srcs">
              <span className={integrations.stedi ? 'live' : ''}>Eligibility: {integrations.stedi ? 'Stedi live' : 'sandbox'}</span>
              <span className={integrations.nppes ? 'live' : ''}>NPI registry: {integrations.nppes ? 'live' : 'off'}</span>
              <span className={integrations.fhirDirectory ? 'live' : ''}>Directory: {integrations.fhirDirectory ? 'FHIR live' : 'sandbox'}</span>
              <span className={integrations.anthropic ? 'live' : ''}>Drafting: {integrations.anthropic ? 'Claude' : 'template'}</span>
            </div>
            State rules, federal holidays and Medicare 2026 rates come from cited primary sources.
          </div>
        )}
      </nav>
      <main className="main fade" key={route.name + (route.name === 'case' ? route.id : '')}>
        {error ? (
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
        ) : route.name === 'case' ? (
          <CaseView id={route.id} meta={meta} />
        ) : (
          <CasesView />
        )}
      </main>
    </div>
  );
}
