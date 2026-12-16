import {useState, useEffect} from 'react';
import {getNearby} from '../api/waysafeApi.js';
import {Card} from './RouteComparison.jsx';

export default function BusStopPanel({t, catName, area, setFocus}) {
  const [sel, setSel] = useState(null);
  return <section className="pane on">{area?.stops.map(s => <Card key={s.id} r={s} t={t} catName={catName} selected={sel === s.id}
    onClick={() => {setSel(s.id); setFocus({center: [s.lat, s.lon], zoom: 18})}} extra={<b>{s.name}</b>}/>)}</section>;
}

export function EmergencyPanel({t}) {
  const [contact, setContact] = useState(localStorage.contact || ''), [hosp, setHosp] = useState([]), [alerts, setAlerts] = useState(false);
  const here = () => new Promise((ok, no) => navigator.geolocation.getCurrentPosition(p => ok(p.coords), no));
  const share = async () => {try {const c = await here(), m = `I need help. My location: https://www.openstreetmap.org/?mlat=${c.latitude}&mlon=${c.longitude}#map=18/${c.latitude}/${c.longitude}`;
    if (navigator.share) navigator.share({text: m}); else location.href = (contact ? `sms:${contact}?body=` : 'https://wa.me/?text=') + encodeURIComponent(m)} catch (e) {alert(e.message)}};
  const hospitals = async () => {try {const c = await here(), q = `[out:json][timeout:15];node(around:5000,${c.latitude},${c.longitude})[amenity=hospital];out 8;`;
    setHosp((await (await fetch('https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q))).json()).elements)} catch (e) {alert(e.message)}};
  useEffect(() => {  // hazard alerts: verified hazards within 300 m of live position
    if (!alerts || !navigator.geolocation) return; const seen = new Set();
    if (Notification.permission === 'default') Notification.requestPermission();
    const id = navigator.geolocation.watchPosition(async p => (await getNearby(p.coords.latitude, p.coords.longitude)).forEach(h => {
      if (!seen.has(h.id)) {seen.add(h.id); if (Notification.permission === 'granted') new Notification('WAYSAFE', {body: `${h.category.replace(/_/g, ' ')} · ${h.distance_m} m`})}}));
    return () => navigator.geolocation.clearWatch(id);
  }, [alerts]);
  return <section className="pane on"><p className="hint">{t('sos_note')}</p>
    <a className="btn danger" href="tel:112">{t('call112')}</a><a className="btn" href="tel:108">{t('call108')}</a><button onClick={share}>{t('share_loc')}</button>
    <input type="tel" placeholder={t('contact')} value={contact} onChange={e => setContact(e.target.value)}/><button onClick={() => localStorage.contact = contact}>{t('save')}</button>
    <button onClick={hospitals}>{t('hospitals')}</button>
    {hosp.map(h => <div key={h.id} className="card"><b>{h.tags?.name || 'Hospital'}</b><a href={`https://www.openstreetmap.org/directions?to=${h.lat},${h.lon}`} target="_blank" rel="noopener noreferrer">directions</a></div>)}
    <label className="chk"><input type="checkbox" checked={alerts} onChange={e => setAlerts(e.target.checked)}/> <span>{t('alerts')}</span></label></section>;
}
