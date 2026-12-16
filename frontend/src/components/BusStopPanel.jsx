import {useEffect, useRef, useState} from 'react';
import {Card} from './RouteComparison.jsx';
import {nearbyHospitals} from '../api/waysafeApi.js';

export default function BusStopPanel({t, catName, area, setFocus, routeToStop}) {
  const [sel, setSel] = useState(null), [search, setSearch] = useState('');
  const stopName = s => {const key = `stop_${s.id}`, localized = t(key); return localized === key ? s.name : localized};
  const query = search.trim().toLocaleLowerCase();
  const stops = area?.stops.filter(s => !query || stopName(s).toLocaleLowerCase().includes(query) || s.name.toLocaleLowerCase().includes(query));
  return <section className="pane on">
    <label htmlFor="stop-search">{t('search_bus_stops')}</label>
    <input id="stop-search" type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder={t('search_bus_stops')}/>
    {stops && !stops.length && <p className="hint" role="status">{t('no_matching_stops')}</p>}
    {stops?.map(s => <Card key={s.id} r={s} t={t} catName={catName} isStop selected={sel === s.id}
      onClick={() => {setSel(s.id); setFocus({center: [s.lat, s.lon], zoom: 18})}}
      extra={<><b>{stopName(s)}</b><button type="button" onClick={e => {e.stopPropagation(); routeToStop(s)}}>{t('routes_to_stop')}</button></>}/>)}
  </section>;
}

export function EmergencyPanel({t, hazardAlerts}) {
  const [contact, setContact] = useState(localStorage.contact || ''), [hosp, setHosp] = useState([]);
  const [hospitalStatus, setHospitalStatus] = useState(''), [hospitalBusy, setHospitalBusy] = useState(false);
  const hospitalRequest = useRef(null);
  useEffect(() => () => {hospitalRequest.current?.abort(); hospitalRequest.current = null}, []);
  const here = () => new Promise((ok, no) => {
    if (!navigator.geolocation) {no(new Error('location_unavailable')); return}
    navigator.geolocation.getCurrentPosition(p => ok(p.coords), no, {timeout: 15000, maximumAge: 0});
  });
  const share = async () => {try {const c = await here(), m = `${t('emergency_share_prefix')} https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=18/${c.latitude}/${c.longitude}`;
    if (navigator.share) navigator.share({text: m}); else location.href = (contact ? `sms:${contact}?body=` : 'https://wa.me/?text=') + encodeURIComponent(m)} catch (e) {alert(t('location_error'))}};
  const hospitals = async () => {
    if (hospitalRequest.current) return;
    const controller = new AbortController();
    hospitalRequest.current = controller;
    setHospitalBusy(true); setHospitalStatus(''); setHosp([]);
    try {
      let coords;
      try {coords = await here()} catch {if (!controller.signal.aborted) setHospitalStatus('location_error'); return}
      if (controller.signal.aborted) return;
      const timer = setTimeout(() => controller.abort(), 25000);
      try {
        const results = await nearbyHospitals(coords.latitude, coords.longitude, controller.signal);
        if (hospitalRequest.current === controller) {setHosp(results); setHospitalStatus(results.length ? 'hospital_results' : 'hospital_empty')}
      } catch {
        if (hospitalRequest.current === controller) setHospitalStatus('hospital_lookup_error');
      } finally {clearTimeout(timer)}
    } finally {
      if (hospitalRequest.current === controller) {hospitalRequest.current = null; setHospitalBusy(false)}
    }
  };
  return <section className="pane on"><p className="hint">{t('sos_note')}</p>
    <a className="btn danger" href="tel:112">{t('call112')}</a><a className="btn" href="tel:108">{t('call108')}</a><button onClick={share}>{t('share_loc')}</button>
    <input type="tel" placeholder={t('contact')} value={contact} onChange={e => setContact(e.target.value)}/><button onClick={() => localStorage.contact = contact}>{t('save')}</button>
    <p className="hint">{t('hospital_disclosure')}</p>
    <button onClick={hospitals} disabled={hospitalBusy}>{hospitalBusy ? t('please_wait') : t('hospitals')}</button>
    {hospitalStatus && <p className="hint" role={hospitalStatus === 'location_error' || hospitalStatus === 'hospital_lookup_error' ? 'alert' : 'status'}>{t(hospitalStatus)}</p>}
    {hosp.map(h => <div key={h.id} className="card"><b>{h.name || t('hospital')}</b> · {Math.round(h.distance)} {t('meter_unit')} <a href={`https://www.openstreetmap.org/directions?to=${h.lat},${h.lon}`} target="_blank" rel="noopener noreferrer">{t('directions')}</a></div>)}
    <label className="chk"><input type="checkbox" checked={hazardAlerts.enabled} onChange={e => hazardAlerts.toggle(e.target.checked)}/> <span>{t('alerts')}</span></label>
    <p className="hint">{t('alerts_scope')}</p></section>;
}
