import {useEffect, useRef} from 'react';
import {Chart, BarController, BarElement, DoughnutController, ArcElement, CategoryScale, LinearScale, Tooltip, Legend} from 'chart.js';
Chart.register(BarController, BarElement, DoughnutController, ArcElement, CategoryScale, LinearScale, Tooltip, Legend);

function Draw({type, labels, data, colors}) {
  const ref = useRef();
  useEffect(() => {const c = new Chart(ref.current, {type, data: {labels, datasets: [{data, backgroundColor: colors}]}, options: {plugins: {legend: {display: type === 'doughnut'}}}}); return () => c.destroy()}, [type, labels.join(), data.join()]);
  return <canvas ref={ref} height="170"/>;
}
export default function SafetyCharts({analytics, catName, t}) {
  const c = analytics.by_category, s = analytics.by_status;
  return <><Draw type="bar" labels={Object.keys(c).map(catName)} data={Object.values(c)} colors="#0b6e69"/>
    <Draw type="doughnut" labels={Object.keys(s).map(status => t(`status_${status}`))} data={Object.values(s)} colors={['#1f9d63', '#d98e04', '#7a5fc4', '#8a98a3', '#c93c3c']}/></>;
}
