import {useState, useEffect, useRef} from 'react';
import {getAnalytics, setStatus} from '../api/waysafeApi.js';
import {localizeError} from '../i18n.js';
import SafetyCharts from './SafetyCharts.jsx';
import {Timeline} from './ReportHistory.jsx';

export default function AdminDashboard({t, catName, profile, refresh}) {
  const [a, setA] = useState(null), [loadError, setLoadError] = useState(false);
  const [message, setMessage] = useState(''), [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false), [needsCheck, setNeedsCheck] = useState(false);
  const [uncertain, setUncertain] = useState(null), [revision, setRevision] = useState(0);
  const working = useRef(false), mounted = useRef(false), controller = useRef(null), refreshRef = useRef(refresh), loadSequence = useRef(0);
  refreshRef.current = refresh;

  const load = async () => {
    const sequence = ++loadSequence.current;
    try {
      const data = await getAnalytics();
      if (!Array.isArray(data.unresolved) || !Array.isArray(data.recurring) || !data.by_status || !data.by_category) throw new Error('invalid analytics');
      if (!mounted.current || sequence !== loadSequence.current) return false;
      setA(data); setLoadError(false); setRevision(n => n + 1);
      return true;
    } catch {
      if (mounted.current && sequence === loadSequence.current) setLoadError(true);
      return false;
    }
  };
  useEffect(() => {
    mounted.current = true;
    load();
    return () => {mounted.current = false; loadSequence.current++; controller.current?.abort()};
  }, []);

  const reload = async () => {
    if (working.current) return;
    working.current = true; setBusy(true);
    const [analyticsOk, dashboardOk] = await Promise.all([load(), refreshRef.current()]);
    if (mounted.current) {
      setNeedsCheck(!analyticsOk || !dashboardOk);
      setMessage(!analyticsOk || !dashboardOk ? 'admin_refresh_error' : uncertain ? 'admin_check_history' : '');
      setBusy(false);
    }
    working.current = false;
  };
  const affectedName = x => {const key = `${x.id.startsWith('st') ? 'stop' : 'route'}_${x.id}`, localized = t(key); return localized === key ? x.name : localized};
  const act = async (report, status) => {
    if (working.current || needsCheck || loadError) return;
    working.current = true; setBusy(true); setMessage(''); setNote(null); setUncertain(null);
    const request = new AbortController();
    controller.current = request;
    const timer = setTimeout(() => request.abort(), 30000);
    let result;
    try {
      result = await setStatus(report.id, status, profile, request.signal);
      if (result.id !== report.id || result.status !== status || !Array.isArray(result.affected?.routes) || !Array.isArray(result.affected?.stops)) throw new Error('invalid response');
    } catch (error) {
      if (mounted.current) {
        if (error.status >= 400 && error.status < 500) setMessage(localizeError(error, t, 'admin_action_failed'));
        else {setUncertain(report); setNeedsCheck(true); setMessage('admin_action_unknown')}
        setBusy(false);
      }
      clearTimeout(timer); controller.current = null; working.current = false;
      return;
    }
    clearTimeout(timer); controller.current = null;
    if (mounted.current) setNote({status, affected: result.affected, profile});
    const [analyticsOk, dashboardOk] = await Promise.all([load(), refreshRef.current()]);
    if (mounted.current) {
      if (!analyticsOk || !dashboardOk) {setNeedsCheck(true); setMessage('admin_refresh_error')}
      setBusy(false);
    }
    working.current = false;
  };

  return <section className="pane on">
    {busy && <p role="status">{t('please_wait')}</p>}
    {loadError && <p role="alert">{t('admin_load_error')}</p>}
    {message && <p role="alert">{t(message)}</p>}
    {(loadError || needsCheck) && <button disabled={busy} onClick={reload}>{busy ? t('please_wait') : t('admin_refresh_check')}</button>}
    {uncertain && <div className="card sm"><b>{catName(uncertain.category)}</b> · {uncertain.description} <Timeline key={`${uncertain.id}-${revision}`} id={uncertain.id} t={t}/></div>}
    {!a && !loadError && <p>{t('please_wait')}</p>}
    {a && <>
      <SafetyCharts analytics={a} catName={catName} t={t}/>
      {note && <div className="card sm" role="status">{t(`status_${note.status}`)}: {note.affected.routes.length} {t('routes_word')}, {note.affected.stops.length} {t('stops_word')} · {t('recalc_summary')} ({t(`profile_${note.profile}`)}) { [...note.affected.routes, ...note.affected.stops].map(x => `${affectedName(x)} ${x.score}`).join('; ')}</div>}
      <h4>{t('recurring')}</h4>{a.recurring.length ? a.recurring.map((r, i) => <div key={i} className="card sm">{catName(r.category)} ×{r.count} @ {r.lat}, {r.lon}</div>) : '—'}
      <h4>{t('unresolved')}</h4>{a.unresolved.map(r => <div key={r.id} className="card"><b>{catName(r.category)}</b> <span className={'tagx ' + r.effective_status}>{t(`status_${r.effective_status}`)}</span>
        <div className="sm">{r.description}</div><Timeline key={revision} id={r.id} t={t}/>
        <div className="row"><button disabled={busy || needsCheck || loadError} onClick={() => act(r, 'verified')}>{r.effective_status === 'needs_recheck' ? t('reverify') : t('verify')}</button><button disabled={busy || needsCheck || loadError} onClick={() => act(r, 'rejected')}>{t('reject')}</button><button disabled={busy || needsCheck || loadError} onClick={() => act(r, 'resolved')}>{t('resolve')}</button></div></div>)}
    </>}
  </section>;
}
