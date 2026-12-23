// Chart.js helpers with a consistent clinical palette. Charts are keyed by canvas id and re-used.
const registry = new Map();

const FONT = "'IBM Plex Sans Arabic', system-ui, -apple-system, 'Segoe UI', sans-serif";
if (window.Chart) { window.Chart.defaults.font.family = FONT; window.Chart.defaults.color = '#7C8F87'; }
export const PALETTE = {
  teal: '#2B6A5C',
  tealSoft: 'rgba(43, 106, 92, 0.13)',
  crimson: '#D93B30',
  crimsonSoft: 'rgba(217, 59, 48, 0.85)',
  amber: '#B26A00',
  amberSoft: 'rgba(178, 106, 0, 0.12)',
  violet: '#2760D1',
  slate: '#AEBAAA',
  grid: 'rgba(124, 143, 135, 0.18)',
  ink: '#33473F',
};

function baseOptions(extra = {}) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: { duration: 450 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: {
        labels: { usePointStyle: true, pointStyle: 'circle', boxWidth: 8, boxHeight: 8, color: PALETTE.ink, font: { family: FONT, size: 12, weight: '600' } },
      },
      tooltip: {
        backgroundColor: '#0F3D35', padding: 10, cornerRadius: 10, titleFont: { family: FONT, weight: '700' }, bodyFont: { family: FONT },
      },
    },
    scales: {
      x: { grid: { display: false }, ticks: { color: '#7C8F87', font: { family: FONT, size: 11 } }, border: { display: false } },
      y: { grid: { color: PALETTE.grid }, ticks: { color: '#7C8F87', font: { family: FONT, size: 11 } }, border: { display: false }, beginAtZero: true },
    },
    ...extra,
  };
}

export function renderChart(canvas, config) {
  if (!canvas || !window.Chart) return null;
  const id = canvas.id || canvas.dataset.chartId;
  const prev = registry.get(id);
  if (prev && prev.canvas === canvas) {
    prev.data = config.data;
    if (config.options) prev.options = config.options;
    prev.update();
    return prev;
  }
  if (prev) prev.destroy();
  const chart = new window.Chart(canvas.getContext('2d'), config);
  registry.set(id, chart);
  return chart;
}

export function destroyChart(id) {
  const c = registry.get(id);
  if (c) { c.destroy(); registry.delete(id); }
}

export function accuracyLine(canvas, labels, values, { label = 'Form accuracy %' } = {}) {
  return renderChart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label, data: values, borderColor: PALETTE.teal, backgroundColor: PALETTE.tealSoft, fill: true, tension: 0.35,
        pointRadius: 3, pointHoverRadius: 6, pointBackgroundColor: '#fff', pointBorderWidth: 2, borderWidth: 2.5, spanGaps: true,
      }],
    },
    options: baseOptions({
      scales: {
        x: { grid: { display: false }, ticks: { color: '#7C8F87', font: { size: 11 } }, border: { display: false } },
        y: { min: 0, max: 100, grid: { color: PALETTE.grid }, ticks: { color: '#7C8F87', callback: (v) => `${v}%` }, border: { display: false } },
      },
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#0F3D35', padding: 10, cornerRadius: 10, callbacks: { label: (c) => ` ${c.parsed.y}% form accuracy` } } },
    }),
  });
}

export function repsBar(canvas, labels, correct, incorrect, { stacked = true } = {}) {
  return renderChart(canvas, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        { label: 'Correct reps', data: correct, backgroundColor: PALETTE.teal, borderRadius: 6, maxBarThickness: 28, stack: stacked ? 's' : undefined },
        { label: 'Incorrect attempts', data: incorrect, backgroundColor: PALETTE.crimsonSoft, borderRadius: 6, maxBarThickness: 28, stack: stacked ? 's' : undefined },
      ],
    },
    options: baseOptions({
      scales: {
        x: { stacked, grid: { display: false }, ticks: { color: '#7C8F87', font: { size: 11 } }, border: { display: false } },
        y: { stacked, beginAtZero: true, grid: { color: PALETTE.grid }, ticks: { color: '#7C8F87', precision: 0 }, border: { display: false } },
      },
    }),
  });
}

export function errorBars(canvas, labels, values) {
  const colors = values.map((_, i) => (i === 0 ? PALETTE.crimson : 'rgba(242, 85, 126, 0.4)'));
  return renderChart(canvas, {
    type: 'bar',
    data: { labels, datasets: [{ label: 'Occurrences', data: values, backgroundColor: colors, borderRadius: 7, maxBarThickness: 26 }] },
    options: baseOptions({
      indexAxis: 'y',
      plugins: { legend: { display: false }, tooltip: { backgroundColor: '#0F3D35', padding: 10, cornerRadius: 10, callbacks: { label: (c) => ` ${c.parsed.x} failed reps` } } },
      scales: {
        x: { beginAtZero: true, grid: { color: PALETTE.grid }, ticks: { color: '#7C8F87', precision: 0 }, border: { display: false } },
        y: { grid: { display: false }, ticks: { color: PALETTE.ink, font: { size: 11, weight: '600' } }, border: { display: false } },
      },
    }),
  });
}

export function painVsAccuracy(canvas, labels, prePain, postPain, accuracy) {
  return renderChart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [
        { label: 'Form accuracy %', data: accuracy, yAxisID: 'y', borderColor: PALETTE.teal, backgroundColor: PALETTE.tealSoft, fill: true, tension: 0.35, borderWidth: 2.5, pointRadius: 3, pointBackgroundColor: '#fff', pointBorderWidth: 2, spanGaps: true },
        { label: 'Pre-session pain (VAS)', data: prePain, yAxisID: 'y1', borderColor: PALETTE.amber, backgroundColor: PALETTE.amber, tension: 0.35, borderWidth: 2.5, pointRadius: 3, spanGaps: true },
        { label: 'Post-session pain (VAS)', data: postPain, yAxisID: 'y1', borderColor: PALETTE.crimson, borderDash: [5, 4], backgroundColor: PALETTE.crimson, tension: 0.35, borderWidth: 2, pointRadius: 2, spanGaps: true },
      ],
    },
    options: baseOptions({
      scales: {
        x: { grid: { display: false }, ticks: { color: '#7C8F87', font: { size: 11 } }, border: { display: false } },
        y: { position: 'left', min: 0, max: 100, grid: { color: PALETTE.grid }, ticks: { color: PALETTE.teal, callback: (v) => `${v}%` }, border: { display: false }, title: { display: true, text: 'Form accuracy', color: PALETTE.teal, font: { weight: '700', size: 11 } } },
        y1: { position: 'right', min: 0, max: 10, grid: { display: false }, ticks: { color: PALETTE.amber, stepSize: 2 }, border: { display: false }, title: { display: true, text: 'Pain VAS 0-10', color: PALETTE.amber, font: { weight: '700', size: 11 } } },
      },
    }),
  });
}

export function doughnut(canvas, labels, values, colors) {
  return renderChart(canvas, {
    type: 'doughnut',
    data: { labels, datasets: [{ data: values, backgroundColor: colors, borderWidth: 0, hoverOffset: 6 }] },
    options: {
      responsive: true, maintainAspectRatio: false, cutout: '68%',
      plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, font: { family: FONT, size: 11, weight: '600' } } } },
    },
  });
}

/** Generic multi-series line chart (ROM trends, questionnaire scores). datasets: [{ label, data, color, dashed }] */
export function multiLine(canvas, labels, datasets, { min, max, suffix = '', step } = {}) {
  const palette = ['#2B6A5C', '#E3B200', '#2760D1', '#D93B30', '#7C8F87', '#8A6FD1'];
  return renderChart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: datasets.map((d, i) => ({
        label: d.label, data: d.data, borderColor: d.color || palette[i % palette.length], backgroundColor: d.color || palette[i % palette.length],
        borderDash: d.dashed ? [5, 4] : undefined, tension: 0.3, borderWidth: 2.5, pointRadius: 3.5, pointBackgroundColor: '#fff', pointBorderWidth: 2, spanGaps: true,
      })),
    },
    options: baseOptions({
      scales: {
        x: { grid: { display: false }, ticks: { color: '#7C8F87', font: { size: 11 } }, border: { display: false } },
        y: { min, max, grid: { color: PALETTE.grid }, ticks: { color: '#7C8F87', stepSize: step, callback: (v) => `${v}${suffix}` }, border: { display: false } },
      },
    }),
  });
}
