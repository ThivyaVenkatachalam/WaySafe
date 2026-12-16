import {useState, useEffect, useCallback} from 'react';
import {I18N, localizeError} from './i18n.js';
import * as API from './api/waysafeApi.js';
import MapView from './components/MapView.jsx';
import RouteComparison from './components/RouteComparison.jsx';
import BusStopPanel, {EmergencyPanel} from './components/BusStopPanel.jsx';
import ReportModal from './components/ReportModal.jsx';
import ReportHistory from './components/ReportHistory.jsx';
import AdminDashboard from './components/AdminDashboard.jsx';
import useNearbyAlerts from './useNearbyAlerts.js';


function LoginModal({t, onDone, onClose, required = false}) {
 const [mode, setMode] = useState('login'), [e, setE] = useState(''), [p, setP] = useState(''), [m, setM] = useState(''), [busy, setBusy] = useState(false);
 const submit = async x => {x.preventDefault(); setBusy(true); setM(''); try {onDone(await (mode === 'login' ? API.login : API.register)(e, p))} catch (err) {setM(localizeError(err, t))} finally {setBusy(false)}};
 return <div className="modal" role="presentation" onClick={onClose}><form className="auth-card" onClick={x => x.stopPropagation()} onSubmit={submit}>
 <div className="auth-mark">W</div><div><p className="eyebrow">{t('app_tag')}</p><h2>{mode === 'login' ? t('welcome_back') : t('create_account')}</h2><p className="hint">{t('auth_hint')}</p></div>
 <div className="auth-switch"><button className={mode === 'login' ? 'active' : ''} type="button" onClick={() => setMode('login')}>{t('login')}</button><button className={mode === 'register' ? 'active' : ''} type="button" onClick={() => setMode('register')}>{t('register')}</button></div>
 <label>{t('email_label')}<input required type="email" placeholder={t('email_placeholder')} autoComplete="username" value={e} onChange={x => setE(x.target.value)}/></label>
 <label>{t('password_label')}<input required minLength="8" type="password" placeholder={t('password_hint')} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={p} onChange={x => setP(x.target.value)}/></label>
 {m && <p className="form-error">{m}</p>}<button className="primary auth-submit" disabled={busy} type="submit">{busy ? t('please_wait') : mode === 'login' ? t('login') : t('register')}</button>
 {!required && <button className="text-button" type="button" onClick={onClose}>{t('close')}</button>}</form></div>;
}


export default function App() {
 const [lang, setLang] = useState(localStorage.lang || 'en'), [auth, setAuth] = useState({token: localStorage.token || '', role: localStorage.role || ''});
 const [profile, setProfile] = useState('ped'), [view, setView] = useState('commute'), [tab, setTab] = useState('routes');

 // Controls visibility of the existing route comparison component.
 const [showRouteDetails, setShowRouteDetails] = useState(false);

 const [area, setArea] = useState(null), [routes, setRoutes] = useState([]), [hazards, setHazards] = useState([]), [cats, setCats] = useState({});
 const [pts, setPts] = useState([]), [live, setLive] = useState([]), [sel, setSel] = useState(null), [focus, setFocus] = useState(null);
 const [reportOpen, setReportOpen] = useState(false), [reportPos, setReportPos] = useState(null), [login, setLogin] = useState(false), [profileOpen, setProfileOpen] = useState(false);
 const t = k => I18N[lang]?.[k] || I18N.en[k] || k;
 const catName = c => I18N[lang]?.['c_' + c] || c.replace(/_/g, ' ');
 const hazardAlerts = useNearbyAlerts(t, catName);

 // recalculate everything that depends on reports (routes, stops, markers)
 const refresh = useCallback(() => Promise.all([API.getArea(profile).then(setArea), API.getRoutes(profile).then(setRoutes), API.getReports().then(setHazards)]).then(() => true).catch(() => false), [profile]);
 useEffect(() => {API.getCategories().then(setCats)}, []);
 useEffect(() => {refresh(); setLive([]); setSel(s => s?.startsWith('live') ? null : s)}, [refresh]);
 useEffect(() => {document.documentElement.lang = lang; localStorage.lang = lang}, [lang]);
 const clearPoints = () => {setPts([]); setLive([]); setSel(s => s?.startsWith('live') ? null : s)};
 const pick = ll => {if (reportOpen) setReportPos(ll); else if (view === 'commute' && tab === 'routes') {setLive([]); setSel(s => s?.startsWith('live') ? null : s); setPts(p => !p[0] && p[1] ? [ll, p[1]] : p[0] && !p[1] ? [p[0], ll] : [ll])}};
 const session = j => {localStorage.token = j.token; localStorage.role = j.role; setAuth({token: j.token, role: j.role}); setLogin(false)};
 const logout = () => {hazardAlerts.toggle(false); localStorage.removeItem('token'); localStorage.removeItem('role'); setAuth({token: '', role: ''}); setView('commute')};
 const locate = () => navigator.geolocation?.getCurrentPosition(p => setFocus({center: [p.coords.latitude, p.coords.longitude], zoom: 17}), () => alert(t('location_permission_error')));
 const setRoutePoint = (index, point) => {
  setPts(p => index === 0 ? [point, p[1] || null] : [p[0] || null, point]);
  setLive([]); setSel(s => s?.startsWith('live') ? null : s);
  setFocus({center: [point.lat, point.lng], zoom: 16});
 };
 const routeToStop = stop => {
  setRoutePoint(1, {lat: stop.lat, lng: stop.lon});
  setView('commute'); setTab('routes'); setShowRouteDetails(true);
 };
 const P = {t, catName, profile, auth, cats, area, refresh, setFocus, setLogin, hazardAlerts, routeToStop};
 const tabs = ['routes', 'stops', 'history', 'emergency'];
 const selectTab = key => {setView('commute'); setTab(key); if (key === 'routes') setShowRouteDetails(false)};
 const selectRoute = r => {setSel(r.id); setFocus({bounds: r.coords})};
 const overviewRoute = routes.find(r => r.id === sel) || live.find(r => r.id === sel) || routes[0];
 const routeName = r => {
  const key = `route_${r.id}`, localized = t(key);
  return localized === key ? r.name || `${t('osm_route')} ${live.indexOf(r) + 1}` : localized;
 };
 if (!auth.token) return <div className="auth-page"><LoginModal t={t} onDone={session} onClose={() => {}} required/></div>;
 const navItems = [['routes', '⌂', 'dashboard'], ['report', '⚠', 'report_hazard'], ['stops', '▣', 'stops'], ['history', '◷', 'history'], ['emergency', '✚', 'emergency']];

 return <div className="app-shell"><aside className="side-rail"><div className="rail-logo"><span className="shield-mark">◆</span></div><nav className="rail-nav">{navItems.map(([key, icon, label]) => <button key={key} className={view === 'commute' && tab === key && key !== 'report' ? 'active' : ''} onClick={() => key === 'report' ? setReportOpen(true) : selectTab(key)}><span>{icon}</span>{t(label)}</button>)}{auth.role === 'admin' && <button className={view === 'admin' ? 'active' : ''} onClick={() => setView(view === 'admin' ? 'commute' : 'admin')}><span>▥</span>{t('analytics')}</button>}</nav><div className="rail-footer">✦<br/>{t('footer_slogan')}</div></aside><div className="workspace">

 <header className="topbar"><div className="brand"><span className="brand-mark">◆</span><div><b>WAYSAFE</b><span id="tag">{t('tagline')}</span></div></div><div className="mode-switch"><button className={profile === 'ped' ? 'active' : ''} onClick={() => setProfile('ped')}>♟ {t('mode_pedestrian')}</button><button className={profile === 'rider' ? 'active' : ''} onClick={() => setProfile('rider')}>♧ {t('mode_rider')}</button></div><div className="hr"><select aria-label={t('language')} value={lang} onChange={e => setLang(e.target.value)}>{Object.keys(I18N).map(k => <option key={k} value={k}>{I18N[k]._n}</option>)}</select><button className="icon-button" title={t('alerts_title')} aria-label={t('alerts_title')} onClick={() => selectTab('emergency')}>🔔</button><div className="profile-wrap"><button className="profile-button" onClick={() => setProfileOpen(x => !x)}><span>●</span> {t('account')}⌄</button>{profileOpen && <div className="profile-menu"><b>{t(auth.role === 'admin' ? 'administrator' : 'community_member')}</b><span>{t('signed_in')}</span><button onClick={logout}>{t('logout')}</button></div>}</div></div></header>

 <section className="welcome-banner"><div className="welcome-icon">✓</div><div><h1>{t('safety_priority')}</h1><p>{t('safety_priority_hint')}</p>{area?.notice && <p className="sample-disclosure">{area.notice === 'SAMPLE DATA: a manually curated test area, not real survey data.' ? t('sample_disclosure') : area.notice}</p>}</div><div className="banner-road">🏍</div></section>

 {hazardAlerts.enabled && <section className="nearby-alerts" role="status">
  <b>{t('alerts_title')}</b>
  {hazardAlerts.status && <span>{t(hazardAlerts.status)}</span>}
  {hazardAlerts.notificationStatus && <span>{t(hazardAlerts.notificationStatus)}</span>}
  {hazardAlerts.status === 'alerts_active' && (hazardAlerts.nearby.length
   ? <ul>{hazardAlerts.nearby.map(h => <li key={h.id}>{catName(h.category)} · {h.distance_m} {t('meter_unit')}{h.is_sample ? ` · ${t('sample_note')}` : ''}</li>)}</ul>
   : <span>{t('alerts_none')}</span>)}
 </section>}

 <main className="dashboard-main">
  <aside className="dashboard-panel">
   {view === 'commute' ? <>
    {tab === 'routes' && <>
     {!showRouteDetails ? (
      <>
       <section className="overview">
        <h2>{t('safety_overview')}</h2>
        <div className="overview-grid">
         <div className="overview-score">
          <div className="big-score" style={{'--score': `${overviewRoute ? Math.max(0, Math.min(100, overviewRoute.score)) * 3.6 : 0}deg`}}>{overviewRoute ? overviewRoute.score.toFixed(0) : '—'}<small>/100</small></div>
          <b>{overviewRoute ? t(overviewRoute.label) : t('loading')}</b>
          {overviewRoute && <span>{t('score_for')}: {routeName(overviewRoute)}</span>}
         </div>
         <div><b>{hazards.length}</b><span>{t('total_reports')}</span></div>
         <div><b>{overviewRoute ? t(overviewRoute.data_confidence) : '—'}</b><span>{t('confidence')}</span></div>
        </div>
       </section>

       <section className="compact-routes">
        <h2 className="section-title">⌘ {t('route_options')}</h2>
        {routes.slice(0, 3).map(r =>
         <button
          key={r.id}
          className={(sel === r.id ? 'selected ' : '') + r.label}
          onClick={() => selectRoute(r)}
         >
          <span className="route-line">⌁</span>
          <span>
           <b>{routeName(r)}</b>
           <b>{r.length_m >= 1000 ? `${(r.length_m / 1000).toFixed(1)} ${t('km')}` : `${r.length_m} ${t('meter_unit')}`} · ~{Math.max(1, Math.round(r.length_m / (profile === 'rider' ? 467 : 80)))} {t('minute_unit')}</b>
           <small>{r.score}/100 · {t(r.label)}</small>
          </span>
          <strong>›</strong>
         </button>
        )}

        <button
         className="route-detail-button"
         onClick={() => setShowRouteDetails(true)}
        >
         {t('view_route_details')} ›
        </button>
       </section>
      </>
     ) : (
      <div className="route-details-panel">
       <button
        type="button"
        className="route-detail-button"
        onClick={() => setShowRouteDetails(false)}
       >
        ← {t('back_dashboard')}
       </button>

       <RouteComparison
        t={t}
        catName={catName}
        profile={profile}
        routes={routes}
        pts={pts}
        clearPoints={clearPoints}
        setRoutePoint={setRoutePoint}
        live={live}
        setLive={setLive}
        sel={sel}
        setSel={setSel}
        setFocus={setFocus}
        area={area}
       />
      </div>
     )}
    </>}

    {tab === 'stops' && <BusStopPanel {...P}/>}
    {tab === 'history' && <ReportHistory {...P} reports={hazards}/>}
    {tab === 'emergency' && <EmergencyPanel {...P}/>}
   </> : <AdminDashboard {...P}/>}
  </aside>

  <section className="map-stage">
   <div className="map-tabs"><b>{t('map')}</b></div>
   <MapView {...P} hazards={hazards} routes={routes} live={live} pts={pts} sel={sel} focus={focus} onPick={pick} onLocate={locate} reportPos={reportOpen ? reportPos : null} showStops={tab === 'stops' && view === 'commute'}/>
  </section>
 </main>

 <section className="quick-row"><button onClick={() => selectTab('stops')}>▣ <span><b>{t('stops')}</b><small>{area?.stops?.length ?? '—'} {t('stops_word')}</small></span>{t('view_all')} ›</button><button onClick={() => selectTab('history')}>● <span><b>{t('recent_updates')}</b><small>{hazards[0]?.description || t('no_new_updates')}</small></span>›</button><button className="hazard-quick" onClick={() => setReportOpen(true)}>▣ <span><b>{t('report_hazard')}</b><small>{t('help_others_safe')}</small></span>›</button></section>

 </div>

 {reportOpen && <ReportModal {...P} pos={reportPos} onClose={() => {setReportOpen(false); setReportPos(null)}}/>}
 {login && <LoginModal t={t} onDone={session} onClose={() => setLogin(false)}/>}
 </div>;
}