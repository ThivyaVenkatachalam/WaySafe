import {useEffect, useRef, useState} from 'react';
import {getNearby} from './api/waysafeApi.js';

export default function useNearbyAlerts(t, catName) {
  const [enabled, setEnabled] = useState(false);
  const [status, setStatus] = useState('');
  const [notificationStatus, setNotificationStatus] = useState('');
  const [nearby, setNearby] = useState([]);
  const labels = useRef({t, catName});
  labels.current = {t, catName};

  const toggle = checked => {
    setEnabled(checked);
    setNotificationStatus('');
    if (!checked) return;
    if (!('Notification' in window) || Notification.permission === 'denied') {
      setNotificationStatus('alerts_notifications_unavailable');
    } else if (Notification.permission === 'default') {
      try {
        Notification.requestPermission().then(permission => {
          if (permission !== 'granted') setNotificationStatus('alerts_notifications_unavailable');
        }).catch(() => setNotificationStatus('alerts_notifications_unavailable'));
      } catch {
        setNotificationStatus('alerts_notifications_unavailable');
      }
    }
  };

  useEffect(() => {
    if (!enabled) {setNearby([]); setStatus(''); return}
    if (!navigator.geolocation) {setStatus('alerts_location_error'); return}
    let active = true, latestRequest = 0, coords = null;
    const seen = new Set();
    setStatus('alerts_searching');
    const check = async position => {
      const current = ++latestRequest;
      try {
        const reports = await getNearby(position.latitude, position.longitude);
        if (!active || current !== latestRequest) return;
        setNearby(reports); setStatus('alerts_active');
        for (const report of reports) {
          if (seen.has(report.id)) continue;
          seen.add(report.id);
          if ('Notification' in window && Notification.permission === 'granted') {
            const {t: translate, catName: category} = labels.current;
            const sample = report.is_sample ? ` · ${translate('sample_note')}` : '';
            try {
              new Notification('WAYSAFE', {body: `${category(report.category)} · ${report.distance_m} ${translate('meter_unit')}${sample}`});
            } catch {
              setNotificationStatus('alerts_notifications_unavailable');
            }
          }
        }
      } catch {
        if (active && current === latestRequest) {setNearby([]); setStatus('alerts_fetch_error')}
      }
    };
    let watchId;
    try {
      watchId = navigator.geolocation.watchPosition(
        position => {if (active) {coords = position.coords; check(coords)}},
        () => {if (active) {++latestRequest; coords = null; setNearby([]); setStatus('alerts_location_error')}},
        {maximumAge: 10000, timeout: 20000}
      );
    } catch {
      setStatus('alerts_location_error');
    }
    const interval = setInterval(() => {if (coords) check(coords)}, 60000);
    return () => {
      active = false;
      if (watchId !== undefined) navigator.geolocation.clearWatch(watchId);
      clearInterval(interval);
    };
  }, [enabled]);

  return {enabled, status, notificationStatus, nearby, toggle};
}
