// All fetch helpers. Vite proxies /api to Flask (see vite.config.js).
async function req(p, o = {}) {
  const tk = localStorage.getItem('token');
  o.headers = {...o.headers, ...(tk ? {Authorization: 'Bearer ' + tk} : {})};
  const r = await fetch('/api' + p, o), j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const error = new Error(j.error || r.status);
    error.status = r.status;
    throw error;
  }
  return j;
}
const post = (p, b, signal) => req(p, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(b), signal});
export const login = (email, password) => post('/login', {email, password});
export const register = (email, password) => post('/register', {email, password});
export const getCategories = () => req('/categories');
export const getPhotoStorage = signal => req('/photo-storage', {signal});
export const getArea = profile => req(`/area?profile=${profile}`);
export const getRoutes = profile => req(`/routes?profile=${profile}`);
export const assess = (coords, profile, signal) => post('/assess', {coords, profile}, signal);
export const getReports = () => req('/reports');
export const getHistory = id => req(`/reports/${id}/history`);
export const createReport = (fd, signal) => req('/reports', {method: 'POST', body: fd, signal});
export const classify = (fd, signal) => req('/classify', {method: 'POST', body: fd, signal});
export const getNearby = (lat, lon, radius = 300) => req(`/nearby?lat=${lat}&lon=${lon}&radius=${radius}`);
export const getAnalytics = () => req('/admin/analytics');
export const setStatus = (id, status, profile, signal) => post(`/admin/reports/${id}/status`, {status, profile}, signal);
export const recalculate = profile => post('/admin/recalculate', {profile});

export async function searchPlaces(query, signal) {
  const params = new URLSearchParams({q: query, limit: '5'});
  const response = await fetch(`https://photon.komoot.io/api/?${params}`, {signal});
  if (!response.ok) throw new Error('place_search_failed');
  const data = await response.json();
  if (data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('place_search_failed');
  return data.features.map(feature => {
    const coords = feature?.geometry?.coordinates, properties = feature?.properties;
    if (feature?.geometry?.type !== 'Point' || !Array.isArray(coords) || coords.length < 2
        || !Number.isFinite(coords[0]) || Math.abs(coords[0]) > 180
        || !Number.isFinite(coords[1]) || Math.abs(coords[1]) > 90
        || !properties || typeof properties !== 'object') throw new Error('place_search_failed');
    const parts = [properties.name, properties.street, properties.city, properties.state, properties.country]
      .filter(x => typeof x === 'string' && x.trim()).map(x => x.trim());
    const name = [...new Set(parts)].join(', ');
    if (!name) throw new Error('place_search_failed');
    return {name, lat: coords[1], lng: coords[0]};
  });
}

export async function nearbyHospitals(latitude, longitude, signal) {
  if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 || !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new Error('location_unavailable');
  const query = `[out:json][timeout:15];nwr(around:5000,${latitude},${longitude})[amenity=hospital];out center;`;
  const response = await fetch('https://overpass.openstreetmap.fr/api/interpreter?data=' + encodeURIComponent(query), {signal});
  if (!response.ok) throw new Error('hospital_lookup_error');
  const data = await response.json();
  if (!Array.isArray(data.elements) || data.remark) throw new Error('hospital_lookup_error');
  const radians = n => n * Math.PI / 180;
  return data.elements.flatMap(h => {
    if (!h || typeof h !== 'object') throw new Error('hospital_lookup_error');
    const lat = h.type === 'node' ? h.lat : h.center?.lat;
    const lon = h.type === 'node' ? h.lon : h.center?.lon;
    if (!['node', 'way', 'relation'].includes(h.type) || !Number.isFinite(h.id)
        || !Number.isFinite(lat) || Math.abs(lat) > 90 || !Number.isFinite(lon) || Math.abs(lon) > 180) throw new Error('hospital_lookup_error');
    const a = Math.sin(radians(lat - latitude) / 2) ** 2
      + Math.cos(radians(latitude)) * Math.cos(radians(lat)) * Math.sin(radians(lon - longitude) / 2) ** 2;
    const distance = 12742000 * Math.asin(Math.sqrt(Math.min(1, a)));
    return distance <= 5000 ? [{id: `${h.type}-${h.id}`, lat, lon, name: typeof h.tags?.name === 'string' ? h.tags.name : '', distance}] : [];
  }).sort((a, b) => a.distance - b.distance).slice(0, 8);
}

// Live OSM-compatible walking/cycling alternatives (public server has usage limits; self-host for deployment)
export async function liveRoutes(a, b, profile, signal) {
  const eng = profile === 'ped' ? 'routed-foot/route/v1/foot' : 'routed-bike/route/v1/bike';
  const r = await fetch(`https://routing.openstreetmap.de/${eng}/${a.lng},${a.lat};${b.lng},${b.lat}?alternatives=true&overview=full&geometries=geojson`, {signal});
  const data = await r.json();
  if (data.code === 'NoRoute' || data.code === 'NoSegment' || (r.ok && data.code === 'Ok' && Array.isArray(data.routes) && data.routes.length === 0)) throw new Error('routing_no_routes');
  if (!r.ok || data.code !== 'Ok' || !Array.isArray(data.routes)) throw new Error('routing_unavailable');
  return data.routes.map(route => {
    const coords = route.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2 || !coords.every(c =>
      Array.isArray(c) && c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])
      && Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 90)) throw new Error('routing_unavailable');
    if (coords.every(c => c[0] === coords[0][0] && c[1] === coords[0][1])) throw new Error('routing_no_routes');
    return coords.map(c => [c[1], c[0]]);
  });
}
