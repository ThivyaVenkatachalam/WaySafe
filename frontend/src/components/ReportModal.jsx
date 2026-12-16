import {useEffect, useRef, useState} from 'react';
import {createReport, classify, getPhotoStorage} from '../api/waysafeApi.js';
import {localizeError} from '../i18n.js';

// Side sheet (not a blocking overlay) so the map stays clickable for choosing the hazard location.
export default function ReportModal({t, catName, cats, pos, setPos, refresh, onClose}) {
  const [f, setF] = useState({category: 'pothole', severity: 3, description: ''}), [photo, setPhoto] = useState(null), [ai, setAi] = useState(''), [suggested, setSuggested] = useState(null), [msg, setMsg] = useState(''), [time] = useState(() => new Date().toLocaleString(document.documentElement.lang === 'ta' ? 'ta-IN' : undefined));
  const [busy, setBusy] = useState(false), [submitted, setSubmitted] = useState(false), submitting = useRef(false), classification = useRef(null);
  const [storage, setStorage] = useState('loading');
  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const timer = setTimeout(() => controller.abort(), 15000);
    getPhotoStorage(controller.signal).then(result => {
      if (active) setStorage(!controller.signal.aborted && ['local', 'cloudinary'].includes(result.provider) ? result.provider : 'error');
    }).catch(() => {if (active) setStorage('error')}).finally(() => clearTimeout(timer));
    return () => {active = false; clearTimeout(timer); controller.abort()};
  }, []);
  const cancelClassification = () => {
    const request = classification.current;
    classification.current = null;
    if (request) {clearTimeout(request.timer); request.controller.abort()}
  };
  useEffect(() => () => cancelClassification(), []);
  const onPhoto = async e => {
    cancelClassification();
    const file = e.target.files[0];
    setPhoto(file); setSuggested(null);
    if (!file) {setAi(''); return}
    const fd = new FormData(); fd.append('photo', file);
    const controller = new AbortController(), request = {controller, timer: null};
    classification.current = request;
    request.timer = setTimeout(() => {
      if (classification.current === request) {
        classification.current = null; controller.abort(); setAi(t('classification_unavailable'));
      }
    }, 40000);
    setAi(t('classification_loading'));
    try {
      const r = await classify(fd, controller.signal);
      if (classification.current !== request) return;
      if (r.confirmation_required !== true || (r.suggestion !== null && !Object.prototype.hasOwnProperty.call(cats, r.suggestion))) throw new Error('invalid classification');
      if (r.suggestion) {setSuggested(r.suggestion); setAi(`${t('ai_suggestion')} (${t('gemini_vision')}): ${catName(r.suggestion)} — ${t('confirm_category')}.`)}
      else setAi(t('classification_uncertain'));
    } catch (error) {
      if (classification.current === request) {setSuggested(null); setAi(localizeError(error, t, 'classification_failed'))}
    } finally {
      clearTimeout(request.timer);
      if (classification.current === request) classification.current = null;
    }
  };
  const acceptSuggestion = () => {setF(x => ({...x, category: suggested})); setAi(`${t('suggestion_confirmed')}: ${catName(suggested)}`); setSuggested(null)};
  const submit = async () => {
    if (submitting.current || submitted) return;
    cancelClassification(); setSuggested(null); setAi('');
    submitting.current = true; setBusy(true); setMsg('');
    try {
      let location = pos;
      if (!location) {
        if (!navigator.geolocation) {setMsg(t('location_error')); return}
        try {
          location = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(
            p => resolve({lat: p.coords.latitude, lng: p.coords.longitude}),
            reject, {timeout: 15000}
          ));
        } catch {
          setMsg(t('location_error')); return;
        }
      }
      const fd = new FormData();
      Object.entries({...f, lat: location.lat, lon: location.lng}).forEach(([k, v]) => fd.append(k, v));
      if (photo) fd.append('photo', photo);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      let result;
      try {result = await createReport(fd, controller.signal)} finally {clearTimeout(timer)}
      setSubmitted(true);
      setMsg(result.duplicate_of ? '✓ ' + t('duplicate_merged') : '✓ ' + t('pending_verification'));
      refresh();
    } catch (error) {
      if (error?.name === 'AbortError' || error instanceof TypeError || error?.status >= 500) {
        setSubmitted(true); setMsg(t('submission_unknown'));
      } else setMsg(localizeError(error, t, 'error_request_failed'));
    } finally {
      submitting.current = false; setBusy(false);
    }
  };
  return <div className="sheet" role="dialog"><h3>{t('report_problem')}</h3><div className="report-steps"><b>1 {t('report_step_location')}</b><b>2 {t('report_step_details')}</b><b>3 {t('report_step_evidence')}</b><b>4 {t('report_step_submit')}</b></div><p className="hint">{t('report_hint')}</p>
    <select disabled={busy || submitted} value={f.category} onChange={e => {cancelClassification(); setAi(''); setSuggested(null); setF({...f, category: e.target.value})}}>{Object.keys(cats).map(c => <option key={c} value={c}>{catName(c)}</option>)}</select>
    <label>{t('severity')} <input disabled={busy || submitted} type="range" min="1" max="5" value={f.severity} onChange={e => setF({...f, severity: e.target.value})}/> <b>{f.severity}</b></label>
    <textarea disabled={busy || submitted} rows="3" placeholder={t('description')} value={f.description} onChange={e => setF({...f, description: e.target.value})}/>
    <label>{t('upload_photo')}<input disabled={busy || submitted || !['local', 'cloudinary'].includes(storage)} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" onChange={onPhoto}/></label><div className="hint">{t(`photo_storage_${storage}`)}</div><div className="hint">{t('photo_processing_disclosure')}</div><div className="hint">{ai}</div>{suggested && <button type="button" disabled={busy || submitted} onClick={acceptSuggestion}>{t('confirm_suggested_category')}</button>}
    <div className="hint">{t('location')}: {pos ? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}` : t('gps_or_tap')} · {t('timestamp')}: {time}</div>
    <button className="primary" disabled={busy || submitted} onClick={submit}>{busy ? t('please_wait') : t('submit')}</button><button disabled={busy} onClick={onClose}>{t('close')}</button><div role="status">{msg}</div></div>;
}
