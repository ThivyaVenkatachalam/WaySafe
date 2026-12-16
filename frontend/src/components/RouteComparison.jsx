import {useEffect, useRef, useState} from 'react';
import {liveRoutes, assess, searchPlaces} from '../api/waysafeApi.js';

export function Card({r, t, catName, best, selected, onClick, extra, isStop = false}) {
  const f = r.data_flags;
  return <div className={'card ' + r.label + (selected ? ' sel' : '')} onClick={onClick}>
    {extra}<div className="route-heading"><div className="score-ring" style={{'--score': `${r.score * 3.6}deg`}}><span>{r.score}</span><small>/100</small></div><div><b>{t(r.label)}</b>{best && <span className="best-badge">{t('best_choice')}</span>}<div className="sm">{t('safety_assessment')}{!isStop && ` · ${r.length_m >= 1000 ? `${(r.length_m / 1000).toFixed(2)} ${t('km')}` : `${r.length_m} ${t('meter_unit')}`}`}</div></div></div>
    <div className="route-metrics"><span><b>{t(r.data_confidence)}</b> {t('confidence_word')}</span><span><b>{r.reasons.length}</b> {t('issues')}</span></div>
    <div className="breakdown"><span>{t('factor_footpath')} <b>{r.sub_scores.F}</b></span><span>{t('factor_lighting')} <b>{r.sub_scores.L}</b></span><span>{t('factor_crossing')} <b>{r.sub_scores.C}</b></span><span>{t('factor_hazard')} <b>{r.sub_scores.H}</b></span></div>
    <div>{f.missing.length > 0 && <span className="flag">{t('missing')}: {f.missing.map(k => t(`factor_${k}`)).join(', ')}</span>} {f.outdated && <span className="flag">{t('outdated')}</span>} {r.needs_recheck.length > 0 && <span className="flag">{r.needs_recheck.length} {t('recheck')}</span>}</div>
    <details className="route-details" onClick={e => e.stopPropagation()}><summary>{t(isStop ? 'view_stop_details' : 'view_route_details')}</summary><ul className="sm">{r.reasons.length ? r.reasons.map(x => <li key={x.id}>{catName(x.category)} <span className={'tagx ' + x.status[0]}>{t(`status_${x.status}`)}</span> · {x.distance_m}{t('metres')} · −{x.penalty}</li>) : <li>{t(isStop ? 'no_stop_hazards' : 'none')}</li>}</ul><p className="sm">{t('assessment_explanation')}</p></details>
  </div>;
}

export default function RouteComparison({t, catName, profile, routes, pts, clearPoints, setRoutePoint, live, setLive, sel, setSel, setFocus, area}) {
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [query, setQuery] = useState(''), [places, setPlaces] = useState([]), [searchStatus, setSearchStatus] = useState('');
  const request = useRef({id: 0, controller: null});
  const searchRequest = useRef(null);
  useEffect(() => () => {searchRequest.current?.abort(); searchRequest.current = null}, []);
  const search = async e => {
    e.preventDefault();
    const text = query.trim();
    if (text.length < 3 || text.length > 200 || searchRequest.current) return;
    const controller = new AbortController();
    searchRequest.current = controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setPlaces([]); setSearchStatus('place_search_loading');
    try {
      const results = await searchPlaces(text, controller.signal);
      if (searchRequest.current === controller) {setPlaces(results); setSearchStatus(results.length ? '' : 'place_search_empty')}
    } catch {
      if (searchRequest.current === controller) setSearchStatus('place_search_failed');
    } finally {
      clearTimeout(timer);
      if (searchRequest.current === controller) searchRequest.current = null;
    }
  };
  const changeQuery = value => {
    searchRequest.current?.abort(); searchRequest.current = null;
    setQuery(value); setPlaces([]); setSearchStatus('');
  };
  useEffect(() => {
    setBusy(false); setErr('');
    return () => {request.current.id++; request.current.controller?.abort()};
  }, [pts, profile]);
  const name = id => {const key = `stop_${id}`, localized = t(key); return localized === key ? area?.stops.find(s => s.id === id)?.name || id : localized};
  const routeName = r => {const key = `route_${r.id}`, localized = t(key); return localized === key ? r.name : localized};
  const groups = routes.reduce((g, r) => {(g[r.from_id + '>' + r.to_id] ||= []).push(r); return g}, {});
  const compareLive = async () => {
    const controller = new AbortController(), id = ++request.current.id;
    request.current.controller = controller;
    let timedOut = false;
    const timer = setTimeout(() => {timedOut = true; controller.abort()}, 20000);
    setBusy(true); setErr(''); setLive([]); setSel(s => s?.startsWith('live') ? null : s);
    try {
      const cs = await liveRoutes(pts[0], pts[1], profile, controller.signal);
      const results = await Promise.all(cs.map(async (c, i) => ({id: 'live' + i, coords: c, ...(await assess(c, profile, controller.signal))})));
      if (request.current.id === id && !controller.signal.aborted) setLive(results);
    } catch (error) {
      if (request.current.id === id && (error.name !== 'AbortError' || timedOut)) {
        controller.abort();
        setErr(error.message === 'routing_no_routes' ? 'routing_no_routes' : 'routing_unreachable');
      }
    } finally {
      clearTimeout(timer);
      if (request.current.id === id) {request.current.controller = null; setBusy(false)}
    }
  };
  const go = r => {setSel(r.id); setFocus({bounds: r.coords})};
  return <section className="pane on">
    <b>{t('live')}</b><p className="hint">{t(!pts[0] && pts[1] ? 'route_choose_start' : 'route_hint')}</p>
    <details className="place-search"><summary>{t('search_places')}</summary>
      <p className="hint">{t('place_search_disclosure')}</p>
      <form className="row" onSubmit={search}><input aria-label={t('search_places')} value={query} maxLength="200" onChange={e => changeQuery(e.target.value)}/><button type="submit" disabled={query.trim().length < 3 || searchStatus === 'place_search_loading'}>{t('search_button')}</button></form>
      {searchStatus && <p className="hint" role={searchStatus === 'place_search_failed' ? 'alert' : 'status'}>{t(searchStatus)}</p>}
      {places.map((place, i) => <div className="card sm" key={`${place.lat}-${place.lng}-${i}`}><b>{place.name}</b><div className="row"><button onClick={() => setRoutePoint(0, place)}>{t('set_as_start')}</button><button onClick={() => setRoutePoint(1, place)}>{t('set_as_destination')}</button></div></div>)}
    </details>
    <div className="hint">{t('from')}: {pts[0] ? `${pts[0].lat.toFixed(5)}, ${pts[0].lng.toFixed(5)}` : '—'} · {t('to')}: {pts[1] ? `${pts[1].lat.toFixed(5)}, ${pts[1].lng.toFixed(5)}` : '—'}</div>
    <p className="hint">{t('routing_disclosure')}</p>{profile === 'rider' && <p className="hint">{t('rider_routing_disclaimer')}</p>}
    <div className="row"><button disabled={!pts[0] || !pts[1] || busy} onClick={compareLive}>{busy ? t('please_wait') : t('compare')}</button><button disabled={!pts.some(Boolean)} onClick={clearPoints}>{t('clear')}</button></div>
    {err && <div className="hint" role="alert">{t(err)}</div>}
    {live.map((r, i) => <Card key={r.id} r={r} t={t} catName={catName} selected={sel === r.id} onClick={() => go(r)} extra={<b className="sm">{t('osm_route')} {i + 1}</b>}/>)}
    {Object.entries(groups).map(([k, rs]) => {const best = Math.max(...rs.map(r => r.score)); return <div key={k} className="route-group"><b>{name(rs[0].from_id)} → {name(rs[0].to_id)}</b>{rs.map(r => <Card key={r.id} r={r} t={t} catName={catName} best={r.score === best} selected={sel === r.id} onClick={() => go(r)} extra={<b className="sm">{routeName(r)}</b>}/>)}</div>})}
  </section>;
}
