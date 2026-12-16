import {useState, useEffect, useCallback} from 'react';
import {I18N} from './i18n.js';
import * as API from './api/waysafeApi.js';
import MapView from './components/MapView.jsx';
import RouteComparison from './components/RouteComparison.jsx';
import BusStopPanel, {EmergencyPanel} from './components/BusStopPanel.jsx';
import ReportModal from './components/ReportModal.jsx';
import ReportHistory from './components/ReportHistory.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';

function LoginModal({t, onDone, onClose, required = false}) {
  const [mode, setMode] = useState('login'), [e, setE] = useState(''), [p, setP] = useState(''), [m, setM] = useState(''), [busy, setBusy] = useState(false);
  const submit = async x => {x.preventDefault(); setBusy(true); setM(''); try {onDone(await (mode === 'login' ? API.login : API.register)(e, p))} catch (err) {setM(err.message)} finally {setBusy(false)}};
  return <div className="modal" role="presentation" onClick={onClose}><form className="auth-card" onClick={x => x.stopPropagation()} onSubmit={submit}>
    <div className="auth-mark">W</div><div><p className="eyebrow">WAYSAFE ACCOUNT</p><h2>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h2><p className="hint">Report hazards, save safer choices, and help your community travel better.</p></div>
    <div className="auth-switch"><button className={mode === 'login' ? 'active' : ''} type="button" onClick={() => setMode('login')}>{t('login')}</button><button className={mode === 'register' ? 'active' : ''} type="button" onClick={() => setMode('register')}>{t('register')}</button></div>
    <label>Email address<input required type="email" placeholder="you@example.com" autoComplete="username" value={e} onChange={x => setE(x.target.value)}/></label>
    <label>Password<input required minLength="8" type="password" placeholder="At least 8 characters" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={p} onChange={x => setP(x.target.value)}/></label>
    {m && <p className="form-error">{m}</p>}<button className="primary auth-submit" disabled={busy} type="submit">{busy ? 'Please wait…' : mode === 'login' ? t('login') : t('register')}</button>
    {!required && <button className="text-button" type="button" onClick={onClose}>{t('close')}</button>}</form></div>;
}

export default function App() {
  const [lang, setLang] = useState(localStorage.lang || 'en'), [auth, setAuth] = useState({token: localStorage.token || '', role: localStorage.role || ''});
  const [profile, setProfile] = useState('ped'), [view, setView] = useState('commute'), [tab, setTab] = useState('routes');
  const [area, setArea] = useState(null), [routes, setRoutes] = useState([]), [hazards, setHazards] = useState([]), [cats, setCats] = useState({});
  const [pts, setPts] = useState([]), [live, setLive] = useState([]), [sel, setSel] = useState(null), [focus, setFocus] = useState(null);
  const [reportOpen, setReportOpen] = useState(false), [reportPos, setReportPos] = useState(null), [login, setLogin] = useState(false), [profileOpen, setProfileOpen] = useState(false);
  const t = k => I18N[lang]?.[k] || I18N.en[k] || k;
  const catName = c => I18N[lang]?.['c_' + c] || c.replace(/_/g, ' ');
  // recalculate everything that depends on reports (routes, stops, markers)
  const refresh = useCallback(() => Promise.all([API.getArea(profile).then(setArea), API.getRoutes(profile).then(setRoutes), API.getReports().then(setHazards)]).catch(() => {}), [profile]);
  useEffect(() => {API.getCategories().then(setCats)}, []);
  useEffect(() => {refresh(); setLive([])}, [refresh]);
  useEffect(() => {document.documentElement.lang = lang; localStorage.lang = lang}, [lang]);
  const pick = ll => {if (reportOpen) setReportPos(ll); else if (view === 'commute' && tab === 'routes') {setLive([]); setPts(p => p.length >= 2 ? [ll] : [...p, ll])}};
  const session = j => {localStorage.token = j.token; localStorage.role = j.role; setAuth({token: j.token, role: j.role}); setLogin(false)};
  const logout = () => {localStorage.removeItem('token'); localStorage.removeItem('role'); setAuth({token: '', role: ''}); setView('commute')};
  const locate = () => navigator.geolocation?.getCurrentPosition(p => setFocus({center: [p.coords.latitude, p.coords.longitude], zoom: 17}), () => alert('Location permission is needed to show your position.'));
  const P = {t, catName, profile, auth, cats, area, refresh, setFocus, setLogin};
  const tabs = ['routes', 'stops', 'history', 'emergency'];
  const selectRoute = r => {setSel(r.id); setFocus({bounds: r.coords})};
  if (!auth.token) return <div className="auth-page"><LoginModal t={t} onDone={session} onClose={() => {}} required/></div>;
  const navItems = [['routes', '⌂', 'Dashboard'], ['report', '⚠', 'Report hazard'], ['stops', '▣', 'Bus stops'], ['history', '◷', 'History'], ['emergency', '✚', 'Emergency']];
  return <div className="app-shell"><aside className="side-rail"><div className="rail-logo"><span className="shield-mark">◆</span></div><nav className="rail-nav">{navItems.map(([key, icon, label]) => <button key={key} className={(key === 'routes' ? tab === 'routes' : tab === key) ? 'active' : ''} onClick={() => key === 'report' ? setReportOpen(true) : setTab(key)}><span>{icon}</span>{label}</button>)}{auth.role === 'admin' && <button className={view === 'admin' ? 'active' : ''} onClick={() => setView(view === 'admin' ? 'commute' : 'admin')}><span>▥</span>Analytics</button>}</nav><div className="rail-footer">✦<br/>Together for<br/>Road Safety</div></aside><div className="workspace">
    <header className="topbar"><div className="brand"><span className="brand-mark">◆</span><div><b>WAYSAFE</b><span id="tag">Safer journeys. Stronger communities.</span></div></div><div className="mode-switch"><button className={profile === 'ped' ? 'active' : ''} onClick={() => setProfile('ped')}>♟ Pedestrian</button><button className={profile === 'rider' ? 'active' : ''} onClick={() => setProfile('rider')}>♧ Two-Wheeler</button></div><div className="hr"><select aria-label="Language" value={lang} onChange={e => setLang(e.target.value)}>{Object.keys(I18N).map(k => <option key={k} value={k}>{I18N[k]._n}</option>)}</select><button className="icon-button" title="Report updates" aria-label="Report updates">🔔</button><div className="profile-wrap"><button className="profile-button" onClick={() => setProfileOpen(x => !x)}><span>●</span> Account⌄</button>{profileOpen && <div className="profile-menu"><b>{auth.role === 'admin' ? 'Administrator' : 'Community member'}</b><span>Signed in securely</span><button onClick={logout}>{t('logout')}</button></div>}</div></div></header>
    <section className="welcome-banner"><div className="welcome-icon">✓</div><div><h1>Your Safety, Our Priority</h1><p>Get the safest route, report hazards and help build safer roads for everyone.</p></div><div className="banner-road">🏍</div></section>
    <main className="dashboard-main"><aside className="dashboard-panel">{view === 'commute' ? <>{tab === 'routes' && <><section className="overview"><h2>Safety Overview</h2><div className="overview-grid"><div className="overview-score"><div className="big-score">{routes[0]?.score?.toFixed(0) || '—'}<small>/100</small></div><b>{routes[0] ? t(routes[0].label) : 'Loading'}</b></div><div><b>{hazards.length}</b><span>Reports nearby</span></div><div><b>{routes[0]?.data_confidence || '—'}</b><span>Data confidence</span></div></div></section><section className="compact-routes"><h2 className="section-title">⌘ Route options</h2>{routes.slice(0, 3).map((r, i) => <button key={r.id} className={(sel === r.id ? 'selected ' : '') + r.label} onClick={() => selectRoute(r)}><span className="route-line">⌁</span><span><b>{r.length_m >= 1000 ? `${(r.length_m / 1000).toFixed(1)} km` : `${r.length_m} m`} · ~{Math.max(1, Math.round(r.length_m / (profile === 'rider' ? 467 : 80)))} min</b><small>{r.score}/100 · {t(r.label)}</small></span>{i === 0 && <em>Recommended</em>}<strong>›</strong></button>)}<button className="route-detail-button" onClick={() => setTab('history')}>View route details ›</button></section></>}{tab === 'stops' && <BusStopPanel {...P}/>} {tab === 'history' && <ReportHistory {...P} reports={hazards}/>} {tab === 'emergency' && <EmergencyPanel {...P}/>}</> : <AdminDashboard {...P}/>}</aside><section className="map-stage"><div className="map-tabs"><b>Map</b><span>Satellite</span><span>Layers⌄</span></div><MapView {...P} hazards={hazards} routes={routes} live={live} pts={pts} sel={sel} focus={focus} onPick={pick} onLocate={locate} reportPos={reportOpen ? reportPos : null} showStops={tab === 'stops' && view === 'commute'}/></section></main>
    <section className="quick-row"><button onClick={() => setTab('stops')}>▣ <span><b>Nearby Bus Stops</b><small>{area?.stops?.length || 0} accessible stops</small></span>View all ›</button><button onClick={() => setTab('history')}>● <span><b>Recent Updates</b><small>{hazards[0]?.description || 'No new updates'}</small></span>›</button><button className="hazard-quick" onClick={() => setReportOpen(true)}>▣ <span><b>Report a Hazard</b><small>Help others travel safely</small></span>›</button></section>
    </div>
    {reportOpen && <ReportModal {...P} pos={reportPos} onClose={() => {setReportOpen(false); setReportPos(null)}}/>}
    {login && <LoginModal t={t} onDone={session} onClose={() => setLogin(false)}/>}
  </div>;
}
