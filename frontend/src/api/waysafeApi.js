// All fetch helpers. Vite proxies /api to Flask (see vite.config.js).
async function req(p, o = {}) {
  const tk = localStorage.getItem('token');
  o.headers = {...o.headers, ...(tk ? {Authorization: 'Bearer ' + tk} : {})};
  const r = await fetch('/api' + p, o), j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || r.status);
  return j;
}
const post = (p, b) => req(p, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(b)});
export const login = (email, password) => post('/login', {email, password});
export const register = (email, password) => post('/register', {email, password});
export const getCategories = () => req('/categories');
export const getArea = profile => req(`/area?profile=${profile}`);
export const getRoutes = profile => req(`/routes?profile=${profile}`);
export const assess = (coords, profile) => post('/assess', {coords, profile});
export const getReports = () => req('/reports');
export const getHistory = id => req(`/reports/${id}/history`);
export const createReport = fd => req('/reports', {method: 'POST', body: fd});
export const classify = fd => fetch('/api/classify', {method: 'POST', body: fd}).then(r => r.json());
export const getNearby = (lat, lon, radius = 300) => req(`/nearby?lat=${lat}&lon=${lon}&radius=${radius}`);
export const getAnalytics = () => req('/admin/analytics');
export const setStatus = (id, status, profile) => post(`/admin/reports/${id}/status`, {status, profile});
export const recalculate = profile => post('/admin/recalculate', {profile});
// Live OSM-compatible walking/cycling alternatives (public server has usage limits; self-host for deployment)
export async function liveRoutes(a, b, profile) {
  const eng = profile === 'ped' ? 'routed-foot/route/v1/foot' : 'routed-bike/route/v1/bike';
  const r = await fetch(`https://routing.openstreetmap.de/${eng}/${a.lng},${a.lat};${b.lng},${b.lat}?alternatives=true&overview=full&geometries=geojson`);
  return ((await r.json()).routes || []).map(x => x.geometry.coordinates.map(c => [c[1], c[0]]));
}
