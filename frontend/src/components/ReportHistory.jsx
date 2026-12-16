import {useState, useEffect} from 'react';
import {getHistory} from '../api/waysafeApi.js';

export function Timeline({id, t}) {
  const [h, setH] = useState(null), [error, setError] = useState(false);
  useEffect(() => {
    let active = true;
    setH(null); setError(false);
    getHistory(id).then(history => {
      if (!Array.isArray(history)) throw new Error('invalid history');
      if (active) setH(history);
    }).catch(() => {if (active) setError(true)});
    return () => {active = false};
  }, [id]);
  return <div className="tl">{error ? <span role="alert">{t('history_load_error')}</span> : h === null ? t('please_wait') : h.length ? h.map((x, i) => <div key={i}>{x.ts.slice(0, 16).replace('T', ' ')} {t('utc')} · <b>{t(`action_${x.action}`)}</b> · {x.actor}{x.note && ' · ' + x.note}</div>) : t('history_empty')}</div>;
}

export default function ReportHistory({t, catName, hazards = [], reports = hazards}) {
  const [open, setOpen] = useState(null);
  return <section className="pane on">{reports.map(r => <div key={r.id} className="card" onClick={() => setOpen(open === r.id ? null : r.id)}>
    <div><b>{catName(r.category)}</b> <span className={'tagx ' + r.effective_status}>{t(`status_${r.effective_status}`)}</span>
      {r.effective_status === 'needs_recheck' && <span className="flag">⟳ {t('recheck')}</span>}</div>
    <div className="sm">{r.description} · {r.created_at.slice(0, 10)} · ×{r.confirmations} {t('confirmations')}</div>{open === r.id && <Timeline id={r.id} t={t}/>}</div>)}</section>;
}
