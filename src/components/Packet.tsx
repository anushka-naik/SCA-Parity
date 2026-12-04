import { buildPacket, fmtLong, therapistName } from '../../shared/packet.ts';
import type { Case } from '../../shared/types.ts';

/** The request letter as the insurer will read it. */
export function Packet({ c }: { c: Case }) {
  const p = buildPacket(c);
  const shown = p.evidence.slice(0, 8);
  return (
    <div className="paper">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <b>{therapistName(c)}, {c.therapist.cred}</b>
          <br />NPI {c.therapist.npi || 'not yet entered'}
        </div>
        <div style={{ textAlign: 'right' }}>{fmtLong(c.filedAt ?? Date.now())}</div>
      </div>
      <p style={{ margin: '18px 0 0' }}>
        {c.patient.payer} Behavioral Health, Utilization Management
        <br />
        <b>Re: {p.title}</b>
      </p>
      <p>{p.ask} {p.inadequacyLine}</p>

      <h4>Request</h4>
      <table>
        <tbody>
          {p.request.map(([k, v]) => (
            <tr key={k}><td>{k}</td><td>{v}</td></tr>
          ))}
        </tbody>
      </table>

      <h4>Clinical need</h4>
      <p style={{ margin: 0 }}>{p.summary}</p>
      {p.selfReported && <p style={{ margin: '6px 0 0', fontSize: 12.5, color: '#6e6e73' }}>{p.selfReported}</p>}

      <h4>Network evidence</h4>
      <p style={{ margin: '0 0 8px' }}>{p.evidenceLine}</p>
      <table>
        <thead><tr><th>Listed therapist</th><th>Result</th><th>Contacted</th></tr></thead>
        <tbody>
          {shown.map((e) => (
            <tr key={e.name}><td>{e.name}</td><td>{e.result}</td><td>{e.at}</td></tr>
          ))}
        </tbody>
      </table>
      {p.evidence.length > shown.length && (
        <p style={{ margin: '6px 0 0', fontSize: 12.5, color: '#6e6e73' }}>Plus {p.evidence.length - shown.length} more in the attached log.</p>
      )}

      <h4>Basis</h4>
      <p style={{ margin: 0 }}>{p.basis}</p>
      <h4>Attachments</h4>
      <p style={{ margin: 0 }}>{p.attachments.join(' · ')}</p>

      <div className="sig">
        <div>{c.signatures.therapist ? `✓ Signed electronically, ${therapistName(c)}, treating clinician` : `${therapistName(c)}, treating clinician (not attested)`}</div>
        <div>{c.signatures.patient && '✓ Authorized electronically, '}{c.patient.name}, member</div>
      </div>
    </div>
  );
}
