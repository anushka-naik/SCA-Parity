import L from 'leaflet';
import { Minus, Plus, Star } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { businessDaysBetween, calendarDaysBetween, fromIso } from '../../shared/calendar.ts';
import { fitsPrefs, hash, hasPrefs, OUTCOME_LABELS } from '../../shared/network.ts';
import { fmtDate, fmtStamp } from '../../shared/packet.ts';
import type { Case, DirectoryEntry } from '../../shared/types.ts';
import { placeAt, zipCenter } from '../geo.ts';
import { money, Seg } from '../ui.tsx';

type Std = { n: number; unit: 'business' | 'calendar' };
type Status = 'off' | 'q' | 'wait' | 'ok' | 'late' | 'no' | 'ghost';
type View = 'fit' | 'offered' | 'prefs';
const MINE = 'mine';

/** Esri's quiet gray canvas: no API key, with a separate label layer on top. */
const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas';
const TILES = [`${ESRI}/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}`, `${ESRI}/World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}`];
const ATTRIBUTION = 'Tiles &copy; <a href="https://www.esri.com">Esri</a>, HERE, Garmin, &copy; OpenStreetMap contributors';
const MI = 1609.34;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const waitDays = (r: DirectoryEntry, std: Std, now: number) =>
  r.appt ? (std.unit === 'business' ? businessDaysBetween(now, fromIso(r.appt)) : calendarDaysBetween(now, fromIso(r.appt))) : Infinity;

/** A late or telehealth-only offer is orange: real, but not usable for this patient. */
function statusOf(c: Case, r: DirectoryEntry, next: string | null, std: Std, now: number): Status {
  if (!r.match) return 'off';
  if (!r.outcome) return r.id === next ? 'wait' : 'q';
  if (r.outcome === 'notinnet') return 'ghost';
  if (r.outcome === 'offered' || r.outcome === 'teleonly') {
    if (r.outcome === 'teleonly' && c.needs.format === 'inperson') return 'late';
    return waitDays(r, std, now) <= std.n ? 'ok' : 'late';
  }
  return 'no';
}

const BADGE: Record<Status, string> = { off: '', q: '', wait: 'wait', ok: 'ok', late: 'late', no: '', ghost: 'ghost' };

/* ---------- Card artwork: a soft banner per clinician, seeded by name ---------- */
const TONES = [
  { bg: ['#f7ecf1', '#efdbe6'], line: '#c99bb3', ink: '#4a2f45' },
  { bg: ['#f1ecfc', '#e2d8f7'], line: '#a998dc', ink: '#3b3158' },
  { bg: ['#fbf0e8', '#f3dfd0'], line: '#d2a58c', ink: '#5a3a30' },
  { bg: ['#ebf0fb', '#d7e1f6'], line: '#97abd8', ink: '#28344f' },
];
/** A small artwork tile: soft gradient, two wave lines, initials. Seeded by name. */
function Art({ name, tone }: { name: string; tone: number }) {
  const t = TONES[tone % TONES.length];
  const initials = name.split(' ').map((x) => x[0]).slice(0, 2).join('');
  const id = `g${hash(name) % 1e6}`;
  return (
    <svg className="tc-art" viewBox="0 0 56 56" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={t.bg[0]} />
          <stop offset="1" stopColor={t.bg[1]} />
        </linearGradient>
      </defs>
      <rect width="56" height="56" rx="14" fill={`url(#${id})`} />
      <path d="M0 40 C 14 28, 26 50, 40 38 S 52 30, 56 34" fill="none" stroke={t.line} strokeWidth="1.2" opacity=".7" />
      <path d="M0 47 C 16 36, 28 56, 42 45 S 52 40, 56 43" fill="none" stroke={t.line} strokeWidth="1.2" opacity=".45" />
      <circle cx="28" cy="26" r="15" fill={t.ink} />
      <text x="28" y="26" dy=".35em" textAnchor="middle" fill="#fff" fontSize="11.5" fontWeight="680">{initials}</text>
    </svg>
  );
}

export function NetworkMap({ d, running, std }: { d: Case; running: boolean; std: Std }) {
  const rows = d.directory ?? [];
  const now = useMemo(() => Date.now(), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const prefs = d.needs.prefs;
  const usePrefs = hasPrefs(prefs);
  const [view, setView] = useState<View>('fit');
  const [sel, setSel] = useState<string | null>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [follow, setFollow] = useState(true);
  const [inView, setInView] = useState<Set<string> | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [, setZoomTick] = useState(0);

  const center = zipCenter(d.patient.zip);
  const placed = useMemo(() => {
    const m = new Map(rows.filter((r) => r.dist > 0).map((r) => [r.id, placeAt(center.at, r.id + r.name, r.dist)] as const));
    if (d.therapist.miles) m.set(MINE, placeAt(center.at, 'mine' + d.therapist.name, d.therapist.miles));
    return m;
  }, [rows, center.at[0], center.at[1], d.therapist.miles, d.therapist.name]); // eslint-disable-line react-hooks/exhaustive-deps

  const next = running ? (rows.find((r) => r.match && !r.outcome)?.id ?? null) : null;
  const status = (r: DirectoryEntry) => statusOf(d, r, next, std, now);
  const fitting = rows.filter((r) => r.match);
  const offered = fitting.filter((r) => ['ok', 'late'].includes(status(r)));
  const preferred = fitting.filter((r) => fitsPrefs(r, prefs));
  const base = view === 'offered' ? offered : view === 'prefs' ? preferred : fitting;
  // One stable order (closest first) and a fixed count, so cards never jump while results land.
  const visible = base.filter((r) => !follow || !inView || inView.has(r.id)).sort((a, b) => a.dist - b.dist || a.name.localeCompare(b.name));
  const shown = showAll ? visible : visible.slice(0, 5);
  const mineShown = !follow || !inView || inView.has(MINE) || !placed.has(MINE);
  const copay = d.benefits?.copay;

  /* ---------- Leaflet ---------- */
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const markers = useRef(new Map<string, L.Marker>());
  const seen = useRef(new Map<string, Status>());
  const grid = useRef<HTMLDivElement>(null);
  const placedRef = useRef(placed);
  /** Set while the app moves the map itself, so map search only follows the user's own moves. */
  const auto = useRef(false);
  const quiet = () => {
    auto.current = true;
    setTimeout(() => (auto.current = false), 1000);
  };
  placedRef.current = placed;

  useEffect(() => {
    if (!host.current) return;
    const m = L.map(host.current, { zoomControl: false, scrollWheelZoom: false, zoomSnap: 0.25 });
    m.attributionControl.setPrefix(false);
    TILES.forEach((url, i) => L.tileLayer(url, { attribution: i ? undefined : ATTRIBUTION, className: 'map-tiles', maxZoom: 16 }).addTo(m));
    m.on('click', () => {
      m.scrollWheelZoom.enable();
      setSel(null);
    });
    const leave = () => m.scrollWheelZoom.disable();
    host.current.addEventListener('mouseleave', leave);
    m.on('zoomend', () => setZoomTick((t) => t + 1));
    m.on('moveend', () => {
      if (auto.current) {
        auto.current = false;
        return;
      }
      const b = m.getBounds();
      setInView(new Set([...placedRef.current].filter(([, at]) => b.contains(at)).map(([id]) => id)));
    });
    layer.current = L.layerGroup().addTo(m);
    map.current = m;
    return () => {
      m.remove();
      map.current = null;
      markers.current.clear();
      seen.current.clear();
    };
  }, []);

  // Patient pin, travel ring and framing.
  const frame = useRef<L.LayerGroup | null>(null);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    frame.current?.remove();
    const g = L.layerGroup().addTo(m);
    frame.current = g;
    L.marker(center.at, { icon: L.divIcon({ className: 'pin-wrap', html: '<div class="you" title="Patient ZIP"></div>', iconSize: [0, 0] }), interactive: false, keyboard: false, zIndexOffset: -100 }).addTo(g);
    const miles = d.needs.format === 'inperson' ? d.needs.maxMiles : null;
    if (miles) L.circle(center.at, { radius: miles * MI, color: '#7656ef', weight: 1.25, dashArray: '4 6', fillColor: '#7656ef', fillOpacity: 0.04, interactive: false }).addTo(g);
    recenter(false);
    return () => void g.remove();
  }, [d.snapshotAt, d.patient.zip, d.needs.maxMiles, d.needs.format]); // eslint-disable-line react-hooks/exhaustive-deps

  function recenter(animate = true) {
    const m = map.current;
    if (!m) return;
    const pts = [...fitting.map((r) => placed.get(r.id)), placed.get(MINE)].filter(Boolean) as [number, number][];
    const b = L.latLngBounds([center.at, ...pts]);
    const miles = d.needs.format === 'inperson' ? d.needs.maxMiles : null;
    if (miles) b.extend(L.latLng(center.at).toBounds(miles * MI * 2));
    if (pts.length || miles) {
      quiet();
      if (animate) m.flyToBounds(b, { padding: [36, 36], maxZoom: 14, duration: 0.7 });
      else m.fitBounds(b, { padding: [36, 36], maxZoom: 14 });
      setInView(null);
    } else {
      quiet();
      m.setView(center.at, 12);
    }
  }

  // Pins: offers show their wait as a pill; the rest are dots. Icons update in place so results "land".
  useEffect(() => {
    const g = layer.current;
    if (!g) return;
    const live = new Set<string>();
    const put = (id: string, at: [number, number], html: string, z: number, title: string, onClick?: () => void) => {
      live.add(id);
      const icon = L.divIcon({ className: 'pin-wrap', html, iconSize: [0, 0] });
      let mk = markers.current.get(id);
      if (!mk) {
        mk = L.marker(at, { icon, keyboard: false, title }).addTo(g);
        mk.on('click', (e) => {
          L.DomEvent.stopPropagation(e);
          onClick?.();
        });
        mk.on('mouseover', () => onClick && setHot(id));
        mk.on('mouseout', () => setHot(null));
        markers.current.set(id, mk);
      } else {
        mk.setLatLng(at);
        mk.setIcon(icon);
      }
      mk.setZIndexOffset(z);
    };
    // Pills (offers and the patient's therapist) merge when they would overlap at this zoom.
    type Pill = { id: string; at: [number, number]; label: string; cls: string; onClick: () => void };
    const pills: Pill[] = [];
    const mineAt = placed.get(MINE);
    if (mineAt) pills.push({ id: MINE, at: mineAt, label: `${money(d.therapist.fee)} · ${esc(d.therapist.name.split(' ')[0] || 'Your therapist')}`, cls: 'mine', onClick: () => setSel(MINE) });
    for (const r of rows) {
      const at = placed.get(r.id);
      if (!at) continue;
      const st = status(r);
      const before = seen.current.get(r.id);
      const landed = before && before !== st && (before === 'wait' || before === 'q') && st !== 'wait';
      seen.current.set(r.id, st);
      if (st === 'ok' || st === 'late') {
        const w = waitDays(r, std, now);
        pills.push({ id: r.id, at, label: `${Number.isFinite(w) ? `${w}d` : 'Offer'}${r.outcome === 'teleonly' ? ' · video' : ''}`, cls: `${st}${landed ? ' landed' : ''}`, onClick: () => setSel(r.id) });
        continue;
      }
      const on = r.id === sel || r.id === hot;
      const pref = usePrefs && r.match && fitsPrefs(r, prefs) ? 'pref' : '';
      const html = `<div class="pin ${st} ${pref} ${on ? 'sel' : ''} ${landed ? 'landed' : ''}">${on && r.match ? `<span class="pin-label">${esc(r.name)}</span>` : ''}</div>`;
      put(r.id, at, html, r.id === sel ? 1000 : on ? 900 : r.match ? 100 : 0, r.name, r.match ? () => setSel(r.id) : undefined);
    }
    const m = map.current;
    const groups: { lead: Pill; more: Pill[] }[] = [];
    for (const p of pills) {
      const pt = m?.latLngToContainerPoint(p.at);
      const g = pt && groups.find(({ lead }) => {
        const q = m!.latLngToContainerPoint(lead.at);
        return Math.abs(q.x - pt.x) < 84 && Math.abs(q.y - pt.y) < 28;
      });
      if (g) g.more.push(p);
      else groups.push({ lead: p, more: [] });
    }
    for (const { lead, more } of groups) {
      const ids = [lead.id, ...more.map((x) => x.id)];
      const on = ids.includes(sel ?? '') || ids.includes(hot ?? '');
      const html = `<div class="ppin ${lead.cls} ${on ? 'on' : ''}">${lead.label}${more.length ? `<span class="more">+${more.length}</span>` : ''}</div>`;
      const open = more.length
        ? () => m?.flyToBounds(L.latLngBounds([lead.at, ...more.map((x) => x.at)]), { padding: [120, 120], maxZoom: 16, duration: 0.5 })
        : lead.onClick;
      put(lead.id, lead.at, html, on ? 1100 : lead.id === MINE ? 800 : 500, more.length ? `${ids.length} listings` : lead.label, open);
    }
    for (const [id, mk] of markers.current) {
      if (!live.has(id)) {
        mk.remove();
        markers.current.delete(id);
        seen.current.delete(id);
      }
    }
  });

  // Keep the selection in view on both sides.
  useEffect(() => {
    if (!sel) return;
    const at = placed.get(sel);
    const m = map.current;
    if (at && m && !m.getBounds().pad(-0.1).contains(at)) {
      quiet();
      m.panInside(at, { padding: [50, 50] });
    }
    grid.current?.querySelector(`[data-id="${sel}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [sel]); // eslint-disable-line react-hooks/exhaustive-deps

  const views: [View, string][] = [['fit', 'All that fit'], ['offered', `Offered ${offered.length}`]];
  if (usePrefs) views.push(['prefs', `Preferences ${preferred.length}`]);
  const hover = (id: string | null) => () => setHot(id);

  return (
    <div className="explore">
      <div className="explore-left">
        <div className="row between" style={{ marginBottom: 10 }}>
          <span className="tiny">{visible.length} {view === 'fit' ? 'listings' : 'shown'}{follow && inView ? ' in map area' : ''}</span>
          <Seg<View> label="Show listings" value={view} onChange={setView} options={views} />
        </div>
        <div className="tc-grid" ref={grid}>
          {view === 'fit' && mineShown && d.therapist.name && (
            <article className={`tc mine ${sel === MINE ? 'on' : ''}`} data-id={MINE} onMouseEnter={hover(MINE)} onMouseLeave={hover(null)} onClick={() => setSel(MINE)}>
              <Art name={d.therapist.name} tone={1} />
              <div className="tc-body">
                <div className="tc-line"><strong>{d.therapist.name}</strong><span className="tc-badge mine">Your therapist</span></div>
                <small>{d.therapist.cred}{d.therapist.miles ? ` · ${d.therapist.miles} mi` : ''} · Out of network</small>
                <div className="tc-foot">
                  <span><b className="num">{money(d.therapist.fee)}</b> <span className="muted">now</span></span>
                  {copay != null && <span className="tc-link">{money(copay)} if approved</span>}
                </div>
              </div>
            </article>
          )}
          {shown.length === 0 && <p className="empty small" style={{ gridColumn: '1/-1' }}>{follow && inView ? 'No listings in this map area. Zoom out or turn off map search.' : view === 'prefs' ? 'No fitting listing matches the preferences.' : 'Nothing here yet.'}</p>}
          {shown.map((r, i) => {
            const st = status(r);
            const w = waitDays(r, std, now);
            const badge = !r.outcome ? (r.id === next ? 'Contacting…' : 'Queued') : r.appt ? `${r.outcome === 'teleonly' ? 'Video · ' : ''}${Number.isFinite(w) ? `Opens in ${w} days` : fmtDate(fromIso(r.appt))}` : OUTCOME_LABELS[r.outcome];
            return (
              <article key={r.id} data-id={r.id} className={`tc ${r.id === sel ? 'on' : ''}`} style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}
                onMouseEnter={hover(r.id)} onMouseLeave={hover(null)} onClick={() => setSel(r.id === sel ? null : r.id)} title={r.at ? `Contacted ${fmtStamp(r.at)}` : undefined}>
                <Art name={r.name} tone={hash(r.name)} />
                <div className="tc-body">
                  <div className="tc-line">
                    <strong>{r.name}</strong>
                    {usePrefs && fitsPrefs(r, prefs) && <Star size={12} fill="currentColor" className="tc-star" aria-label="Matches preferences" />}
                  </div>
                  <small>{r.cred} · {r.dist ? `${r.dist} mi` : 'Distance unknown'} · {r.format.replace('In person and telehealth', 'In person, video').replace('Telehealth only', 'Video only')}</small>
                  <div className="tc-foot">
                    <span className={`tc-badge ${BADGE[st]}`}>{badge}</span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        {visible.length > 5 && (
          <button className="btn link" style={{ marginTop: 6 }} onClick={() => setShowAll((v) => !v)}>
            {showAll ? 'Show fewer' : `Show all ${visible.length}`}
          </button>
        )}
      </div>

      <div className="explore-right">
        <div className="mapbox">
          <div ref={host} className="map-host" role="application" aria-label={`Map of ${fitting.length} listings that fit, around ZIP ${d.patient.zip}`} />
          <div className="map-ctl glass" style={{ left: 12, right: 'auto' }}>
            <button aria-label="Zoom in" onClick={() => map.current?.zoomIn()}><Plus size={16} /></button>
            <button aria-label="Zoom out" onClick={() => map.current?.zoomOut()}><Minus size={16} /></button>
          </div>
          <label className="map-follow glass">
            <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Search as I move the map
          </label>
          <button className="map-recenter glass" onClick={() => recenter()}>Recenter</button>
        </div>
        <div className="map-key" aria-hidden="true">
          <span><i className="dotk ok" />In time</span>
          <span><i className="dotk late" />Too late or remote</span>
          <span><i className="dotk no" />Unavailable</span>
          <span><i className="dotk ghost" />Not in network</span>
          <span><i className="dotk" style={{ background: 'var(--violet)' }} />{center.exact ? 'Patient' : 'Patient area'}</span>
        </div>
      </div>
    </div>
  );
}
