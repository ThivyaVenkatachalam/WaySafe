import {useState} from 'react';
import {createReport, classify} from '../api/waysafeApi.js';

// Side sheet (not a blocking overlay) so the map stays clickable for choosing the hazard location.
export default function ReportModal({t, catName, cats, pos, setPos, refresh, onClose}) {
  const [f, setF] = useState({category: 'pothole', severity: 3, description: ''}), [photo, setPhoto] = useState(null), [ai, setAi] = useState(''), [msg, setMsg] = useState(''), [time] = useState(() => new Date().toLocaleString());
  const onPhoto = async e => {const file = e.target.files[0]; setPhoto(file); if (!file) return; const fd = new FormData(); fd.append('photo', file); fd.append('description', f.description);
    const r = await classify(fd); if (r.suggestion) {setF(x => ({...x, category: r.suggestion})); setAi(`AI suggestion (${r.mode}): ${catName(r.suggestion)} — please confirm the category.`)} else setAi('')};
  const send = ll => {const fd = new FormData(); Object.entries({...f, lat: ll.lat, lon: ll.lng}).forEach(([k, v]) => fd.append(k, v)); if (photo) fd.append('photo', photo);
    createReport(fd).then(j => {setMsg(j.duplicate_of ? '✓ ' + j.message : '✓ pending verification'); refresh()}).catch(e => setMsg(e.message))};
  const submit = () => pos ? send(pos) : navigator.geolocation?.getCurrentPosition(p => send({lat: p.coords.latitude, lng: p.coords.longitude}), e => setMsg(e.message));
  return <div className="sheet" role="dialog"><h3>{t('report_problem')}</h3><div className="report-steps"><b>1 Location</b><b>2 Details</b><b>3 Evidence</b><b>4 Submit</b></div><p className="hint">{t('report_hint')}</p>
    <select value={f.category} onChange={e => setF({...f, category: e.target.value})}>{Object.keys(cats).map(c => <option key={c} value={c}>{catName(c)}</option>)}</select>
    <label>{t('severity')} <input type="range" min="1" max="5" value={f.severity} onChange={e => setF({...f, severity: e.target.value})}/> <b>{f.severity}</b></label>
    <textarea rows="3" placeholder={t('description')} value={f.description} onChange={e => setF({...f, description: e.target.value})}/>
    <input type="file" accept="image/*" capture="environment" onChange={onPhoto}/><div className="hint">{ai}</div>
    <div className="hint">{t('location')}: {pos ? `${pos.lat.toFixed(5)}, ${pos.lng.toFixed(5)}` : 'GPS (or tap the map)'} · {t('timestamp')}: {time}</div>
    <button className="primary" onClick={submit}>{t('submit')}</button><button onClick={onClose}>{t('close')}</button><div>{msg}</div></div>;
}
