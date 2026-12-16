import {useState, useEffect} from 'react';
import {getAnalytics, setStatus} from '../api/waysafeApi.js';
import SafetyCharts from './SafetyCharts.jsx';
import {Timeline} from './ReportHistory.jsx';

export default function AdminDashboard({t, catName, profile, refresh}) {
  const [a, setA] = useState(null), [err, setErr] = useState(''), [note, setNote] = useState('');
  const load = () => getAnalytics().then(setA).catch(e => setErr(e.message));
  useEffect(() => {load()}, []);
  const act = async (id, s) => {const j = await setStatus(id, s, profile);
    setNote(`${s}: ${j.affected.routes.length} route(s), ${j.affected.stops.length} stop(s) recalculated — ` + [...j.affected.routes, ...j.affected.stops].map(x => `${x.name} ${x.score}`).join('; '));
    load(); refresh()};
  if (err) return <section className="pane on">{err}</section>; if (!a) return <section className="pane on">…</section>;
  return <section className="pane on"><SafetyCharts analytics={a} catName={catName}/>
    {note && <div className="card sm">{note}</div>}
    <h4>{t('recurring')}</h4>{a.recurring.length ? a.recurring.map((r, i) => <div key={i} className="card sm">{catName(r.category)} ×{r.count} @ {r.lat}, {r.lon}</div>) : '—'}
    <h4>{t('unresolved')}</h4>{a.unresolved.map(r => <div key={r.id} className="card"><b>{catName(r.category)}</b> <span className={'tagx ' + r.effective_status}>{r.effective_status}</span>
      <div className="sm">{r.description}</div><Timeline id={r.id}/>
      <div className="row"><button onClick={() => act(r.id, 'verified')}>{r.effective_status === 'needs_recheck' ? 'Re-verify' : t('verify')}</button><button onClick={() => act(r.id, 'rejected')}>{t('reject')}</button><button onClick={() => act(r.id, 'resolved')}>{t('resolve')}</button></div></div>)}</section>;
}
