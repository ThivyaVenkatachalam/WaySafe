import {useState, useEffect} from 'react';
import {getHistory} from '../api/waysafeApi.js';

export function Timeline({id}) {
  const [h, setH] = useState(null);
  useEffect(() => {getHistory(id).then(setH).catch(() => setH([]))}, [id]);
  return <div className="tl">{h?.map((x, i) => <div key={i}>{x.ts.slice(0, 16).replace('T', ' ')} · <b>{x.action}</b> · {x.actor}{x.note && ' · ' + x.note}</div>)}</div>;
}

export default function ReportHistory({t, catName, hazards = [], reports = hazards}) {
  const [open, setOpen] = useState(null);
  return <section className="pane on">{reports.map(r => <div key={r.id} className="card" onClick={() => setOpen(open === r.id ? null : r.id)}>
    <div><b>{catName(r.category)}</b> <span className={'tagx ' + r.effective_status}>{r.effective_status}</span>
      {r.effective_status === 'needs_recheck' && <span className="flag">⟳ {t('recheck')}</span>}</div>
    <div className="sm">{r.description} · {r.created_at.slice(0, 10)} · ×{r.confirmations}</div>{open === r.id && <Timeline id={r.id}/>}</div>)}</section>;
}
