import {useEffect} from 'react';
import {MapContainer, TileLayer, CircleMarker, Polyline, Popup, useMap, useMapEvents} from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import {Timeline} from './ReportHistory.jsx';

const HAZ = {verified: '#1f9d63', pending: '#d98e04', needs_recheck: '#7a5fc4', resolved: '#8a98a3'};
const RT = {better: '#1f9d63', caution: '#d98e04', poor: '#c93c3c'};
const Clicks = ({onPick}) => {useMapEvents({click: e => onPick(e.latlng)}); return null};
const Focus = ({f}) => {const m = useMap(); useEffect(() => {if (!f) return; f.bounds ? m.fitBounds(f.bounds, {padding: [30, 30]}) : m.setView(f.center, f.zoom || 17)}, [f]); return null};
const ResizeMap = () => {const map = useMap(); useEffect(() => {const refresh = () => map.invalidateSize({pan: false}); const timer = setTimeout(refresh, 100); const observer = new ResizeObserver(refresh); observer.observe(map.getContainer()); return () => {clearTimeout(timer); observer.disconnect()};}, [map]); return null};

export default function MapView({t, catName, area, hazards, routes, live, pts, sel, focus, onPick, reportPos, showStops, onLocate}) {
  const line = (r, key, w, i = 0) => <Polyline key={key} positions={r.coords} pathOptions={{color: sel === r.id ? '#0e2b3b' : ['#168a58', '#2678c9', '#d56f00'][i % 3], weight: sel === r.id ? 8 : w, opacity: sel && sel !== r.id ? .35 : .85}}/>;
  return <div id="map"><MapContainer center={area?.center || [12.9912, 80.2345]} zoom={16} style={{height: '100%'}}>
    <TileLayer url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" maxZoom={19} attribution="© OpenStreetMap contributors"/>
    <Clicks onPick={onPick}/><Focus f={focus}/><ResizeMap/>
    {routes.map((r, i) => line(r, r.id, 4, i))}{live.map((r, i) => line(r, 'l' + i, 5, i))}
    {hazards.map(h => <CircleMarker key={h.id} center={[h.lat, h.lon]} radius={8} pathOptions={{color: '#fff', weight: 2, fillColor: HAZ[h.effective_status] || '#999', fillOpacity: .95}}>
      <Popup><b>{catName(h.category)}</b> · {h.effective_status}<br/>{t('severity')}: {h.severity}/5<br/>{h.description}<br/>
        <small>{h.created_at.slice(0, 16).replace('T', ' ')} UTC · ×{h.confirmations}</small>{h.photo && <><br/><img src={h.photo} width="160" alt=""/></>}<Timeline id={h.id}/></Popup></CircleMarker>)}
    {showStops && area?.stops.map(s => <CircleMarker key={s.id} center={[s.lat, s.lon]} radius={8} pathOptions={{color: '#fff', fillColor: '#14232e', fillOpacity: 1}}><Popup>{s.name}: {s.score}</Popup></CircleMarker>)}
    {pts.map((p, i) => <CircleMarker key={i} center={p} radius={9} pathOptions={{color: '#fff', fillColor: '#2a6fdb', fillOpacity: 1}}/>)}
    {reportPos && <CircleMarker center={reportPos} radius={10} pathOptions={{color: '#fff', fillColor: '#e8590c', fillOpacity: 1}}/>}
  </MapContainer><div className="map-tools"><button onClick={onLocate} title="Use my location">◎</button></div><div className="map-legend"><b>Map legend</b><span><i className="verified"/> Verified</span><span><i className="pending"/> Pending</span><span><i className="needs_recheck"/> Recheck</span><small>Markers: hazards, route lines and selected route</small></div></div>;
}
