import { useEffect, useState } from 'react';
import { newCase, sampleCase } from '../../shared/factory.ts';
import { bestRoute } from '../../shared/routes.ts';
import type { Case } from '../../shared/types.ts';
import { filingBlocker } from '../../shared/workflow.ts';
import { api, type Meta } from '../api.ts';
import { navigate } from '../App.tsx';
import { ArrowLeft, ArrowRight, Check, Eraser, Sparkles } from 'lucide-react';
import { useToast } from '../ui.tsx';
import { CoverageStep, NeedsStep, NetworkStep, RequestStep, RouteStep } from './steps.tsx';

const KEY = 'parity:draft';
const STEPS = ['Coverage', 'Needs', 'Network check', 'Best route', 'Request'];
const COPY: [string, string][] = [
  ['Who is this for?', 'The patient’s plan and the therapist they want to keep.'],
  ['What does the patient need?', 'Requirements define the search the insurer has to answer.'],
  ['Does the network actually work?', 'We contact every in-network listing that fits and log each result.'],
  ['The strongest way to ask', 'Picked from the state’s rules, the plan type and your evidence.'],
  ['Review and file', 'The request as the insurer will read it.'],
];

function loadDraft(): { draft: Case; step: number } {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (s?.draft?.id) return s;
  } catch {
    /* ignore unreadable drafts */
  }
  return { draft: newCase(), step: 1 };
}

export type Update = (fn: (d: Case) => void) => void;

export interface StepProps {
  d: Case;
  set: Update;
  meta: Meta;
}

/** The five-step wizard. The draft lives in this browser until it is filed. */
export function NewCase({ meta }: { meta: Meta }) {
  const [{ draft, step }, setState] = useState(loadDraft);
  const [filing, setFiling] = useState(false);
  const toast = useToast();

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ draft, step }));
    } catch {
      /* storage may be unavailable */
    }
  }, [draft, step]);

  const set: Update = (fn) =>
    setState((s) => {
      const next = structuredClone(s.draft);
      fn(next);
      next.updatedAt = Date.now();
      return { ...s, draft: next };
    });
  const go = (n: number) => {
    setState((s) => {
      const d = structuredClone(s.draft);
      if (n === 4 && !d.routeKey) d.routeKey = bestRoute(d);
      return { draft: d, step: n };
    });
    window.scrollTo(0, 0);
  };

  const blockerAt = (n: number) => filingBlocker(draft, n);
  const maxStep = [1, 2, 3, 4].find((n) => blockerAt(n)) ?? 5;
  const blocker = step < 5 ? blockerAt(step) : '';

  const startOver = (sample: boolean) => {
    setState({ draft: sample ? sampleCase() : newCase(), step: 1 });
    if (sample) toast('Sample patient filled in. Check benefits next.');
  };

  const file = async () => {
    setFiling(true);
    try {
      const filed = await api.fileCase(draft);
      localStorage.removeItem(KEY);
      setState({ draft: newCase(), step: 1 });
      toast('Request filed');
      navigate({ name: 'case', id: filed.id });
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setFiling(false);
    }
  };

  const props: StepProps = { d: draft, set, meta };
  const [title, desc] = COPY[step - 1];
  return (
    <>
      <header className="wt-head">
        <div className="row between" style={{ alignItems: 'flex-start' }}>
          <ol className="stepper" aria-label="Case progress">
            {STEPS.map((s, i) => (
              <li key={s}>
                <button aria-current={i + 1 === step ? 'step' : undefined} data-reached={i + 1 < step} disabled={i + 1 > maxStep} onClick={() => go(i + 1)}>
                  <span>{i + 1 < step ? <Check size={12} strokeWidth={3} /> : i + 1}</span>
                  {s}
                </button>
              </li>
            ))}
          </ol>
          <div className="wt-tools">
            <button className="btn link" onClick={() => startOver(true)}><Sparkles size={14} /> Sample patient</button>
            <button className="btn link" onClick={() => startOver(false)}><Eraser size={14} /> Clear</button>
          </div>
        </div>
        <div className="kicker">New case <b>· Step {step} of 5</b></div>
        <h1 tabIndex={-1}>{title}</h1>
        <p>{desc}</p>
      </header>
      <div className="fade" key={step}>
        {step === 1 && <CoverageStep {...props} />}
        {step === 2 && <NeedsStep {...props} />}
        {step === 3 && <NetworkStep {...props} />}
        {step === 4 && <RouteStep {...props} />}
        {step === 5 && <RequestStep {...props} onFile={file} filing={filing} />}
      </div>
      <div className="wizard-foot">
        {step > 1 ? <button className="btn ghost" onClick={() => go(step - 1)}><ArrowLeft size={16} /> Back</button> : <span />}
        {step < 5 && (
          <div className="row">
            <span className="err">{blocker}</span>
            <button className="btn" disabled={!!blocker} onClick={() => go(step + 1)}>Continue <ArrowRight size={16} /></button>
          </div>
        )}
      </div>
    </>
  );
}
