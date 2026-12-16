import {useState} from 'react';
import {liveRoutes, assess} from '../api/waysafeApi.js';

export function Card({r, t, catName, best, selected, onClick, extra}) {
  const f = r.data_flags;
  return <div className={'card ' + r.label + (selected ? ' sel' : '')} onClick={onClick}>
    {extra}<div className="route-heading"><div className="score-ring" style={{'--score': `${r.score * 3.6}deg`}}><span>{r.score}</span><small>/100</small></div><div><b>{t(r.label)}</b>{best && <span className="best-badge">Best choice</span>}<div className="sm">Safety assessment · {r.length_m >= 1000 ? `${(r.length_m / 1000).toFixed(2)} km` : `${r.length_m} m`}</div></div></div>
    <div className="route-metrics"><span><b>{r.data_confidence}</b> confidence</span><span><b>{r.reasons.length}</b> issues</span></div>
    <div className="breakdown"><span>Footpath <b>{r.sub_scores.F}</b></span><span>Lighting <b>{r.sub_scores.L}</b></span><span>Crossings <b>{r.sub_scores.C}</b></span><span>Hazards <b>{r.sub_scores.H}</b></span></div>
    <div>{f.missing.length > 0 && <span className="flag">{t('missing')}: {f.missing.join(', ')}</span>} {f.outdated && <span className="flag">{t('outdated')}</span>} {r.needs_recheck.length > 0 && <span className="flag">{r.needs_recheck.length} {t('recheck')}</span>}</div>
    <details className="route-details" onClick={e => e.stopPropagation()}><summary>View route details</summary><ul className="sm">{r.reasons.length ? r.reasons.map(x => <li key={x.id}>{catName(x.category)} <span className={'tagx ' + x.status[0]}>{x.status}</span> · {x.distance_m}{t('metres')} · −{x.penalty}</li>) : <li>{t('none')}</li>}</ul><p className="sm">The assessment combines infrastructure, lighting, crossings and hazard evidence for the selected travel mode.</p></details>
  </div>;
}

export default function RouteComparison({t, catName, profile, routes, pts, live, setLive, sel, setSel, setFocus, area}) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const name = id => area?.stops.find(s => s.id === id)?.name || id;
  const groups = routes.reduce((g, r) => {(g[r.from_id + '>' + r.to_id] ||= []).push(r); return g}, {});
  const compareLive = async () => {setBusy(true); setErr(''); try {const cs = await liveRoutes(pts[0], pts[1], profile) || []; setLive(await Promise.all(cs.map(async (c, i) => ({id: 'live' + i, coords: c, ...(await assess(c, profile))}))))} catch (e) {setErr('Routing service unreachable: ' + e.message)} setBusy(false)};
  const go = r => {setSel(r.id); setFocus({bounds: r.coords})};
  return <section className="pane on">{Object.entries(groups).map(([k, rs]) => {const best = Math.max(...rs.map(r => r.score)); return <div key={k} className="route-group"><b>{name(rs[0].from_id)} → {name(rs[0].to_id)}</b>{rs.map(r => <Card key={r.id} r={r} t={t} catName={catName} best={r.score === best} selected={sel === r.id} onClick={() => go(r)} extra={<b className="sm">{r.name}</b>}/>)}</div>})}<p className="hint">{t('live')}</p><button disabled={pts.length < 2 || busy} onClick={compareLive}>{busy ? '…' : t('compare')}</button>{err && <div className="hint">{err}</div>}{live.map((r, i) => <Card key={r.id} r={r} t={t} catName={catName} selected={sel === r.id} onClick={() => go(r)} extra={<b className="sm">OSM route {i + 1}</b>}/>)}</section>;
}
