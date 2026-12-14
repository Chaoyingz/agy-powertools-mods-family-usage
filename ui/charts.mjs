const SVG_NS = 'http://www.w3.org/2000/svg';
let svgGradSeq = 0;

function el(tag, cls = '', text = null) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = String(text);
  return node;
}

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

/** Crisp Powertools-style KPI bottom sparkline (strictly up to now, no dead future tail) */
export function buildSparklineSvg(values = [], { color = 'var(--primary)' } = {}) {
  const pts = Array.isArray(values) && values.length >= 2 ? values.map(v => Math.max(0, Number(v) || 0)) : [0, 0, 0, 0];
  const w = 240;
  const h = 34;
  const padY = 4;
  const max = Math.max(...pts, 1);
  const allZero = pts.every(v => v === 0);

  const gradId = `nc-sp-${++svgGradSeq}`;
  const svg = svgEl('svg', { viewBox: `0 0 ${w} ${h}`, class: 'nc-sparkline', preserveAspectRatio: 'none', 'aria-hidden': 'true' });

  const defs = svgEl('defs');
  const grad = svgEl('linearGradient', { id: gradId, x1: '0', y1: '0', x2: '0', y2: '1' });
  grad.appendChild(svgEl('stop', { offset: '0%', 'stop-color': color, 'stop-opacity': allZero ? '0' : '0.14' }));
  grad.appendChild(svgEl('stop', { offset: '100%', 'stop-color': color, 'stop-opacity': '0' }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  const coords = pts.map((v, i) => {
    const x = (i / (pts.length - 1)) * w;
    const y = allZero ? h - 2 : (h - padY - (v / max) * (h - padY * 2));
    return [Number(x.toFixed(1)), Number(y.toFixed(1))];
  });

  const lineD = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
  const areaD = `${lineD} L${w} ${h} L0 ${h} Z`;

  svg.appendChild(svgEl('path', { d: areaD, fill: `url(#${gradId})` }));
  svg.appendChild(svgEl('path', {
    d: lineD,
    fill: 'none',
    stroke: allZero ? 'var(--border)' : color,
    'stroke-width': '1.45',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round'
  }));
  return svg;
}

/** Dense, jewel-like 7x48 half-hour Activity Heatmap (matching Powertools' crisp compact proportion) */
export function buildHeatmapCard({
  entries = [],       // [[idx, tok, req, costCents], ...] for 336 slots (7 days x 48 half-hours)
  startDayMs = 0,
  metric = 'tokens',  // 'tokens' | 'requests' | 'cost'
  onMetricChange,
  fmtTokens,
  fmtUsd,
  fmtInt
}) {
  const card = el('section', 'nc-card');
  const head = el('div', 'nc-card-head');
  head.appendChild(el('h2', 'nc-card-title', '用量热力图'));

  const sw = el('div', 'nc-pill-switch');
  for (const [k, label] of [['tokens', 'Token'], ['requests', '请求'], ['cost', '费用']]) {
    const b = el('button', `nc-pill-btn ${metric === k ? 'active' : ''}`.trim(), label);
    b.type = 'button';
    b.addEventListener('click', () => onMetricChange(k));
    sw.appendChild(b);
  }
  head.appendChild(sw);
  card.appendChild(head);

  const body = el('div', 'nc-heatmap-wrap');
  const tooltip = el('div', 'nc-tooltip');
  tooltip.hidden = true;
  body.appendChild(tooltip);

  const slots = Array.from({ length: 336 }, () => [0, 0, 0]);
  for (const item of entries || []) {
    if (!Array.isArray(item)) continue;
    const idx = Number(item[0]);
    if (idx >= 0 && idx < 336) {
      slots[idx][0] += Number(item[1]) || 0;
      slots[idx][1] += Number(item[2]) || 0;
      slots[idx][2] += Number(item[3]) || 0;
    }
  }

  const metricIdx = metric === 'requests' ? 1 : metric === 'cost' ? 2 : 0;
  let maxVal = 0;
  for (const s of slots) if (s[metricIdx] > maxVal) maxVal = s[metricIdx];

  function levelFor(v) {
    if (!v || maxVal <= 0) return 0;
    const r = v / maxVal;
    if (r <= 0.18) return 1;
    if (r <= 0.42) return 2;
    if (r <= 0.7) return 3;
    return 4;
  }

  const baseStart = startDayMs || (() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime() - 6 * 86_400_000;
  })();

  const grid = el('div', 'nc-hm-grid-48');
  for (let i = 0; i < 336; i++) {
    const [tok, req, costCents] = slots[i];
    const lv = levelFor(slots[i][metricIdx]);
    const cell = el('div', `nc-hm-cell lv-${lv}`);

    const ts = new Date(baseStart + i * 1_800_000);
    const pad2 = x => String(x).padStart(2, '0');
    const timeLabel = `${ts.getMonth() + 1}/${ts.getDate()} ${pad2(ts.getHours())}:${pad2(ts.getMinutes())}`;

    cell.addEventListener('mouseenter', ev => {
      const parts = [timeLabel];
      if (tok > 0 || req > 0) {
        parts.push(`${fmtTokens(tok)} tok`);
        parts.push(`${fmtInt(req)} 次`);
        if (costCents > 0) parts.push(fmtUsd(costCents / 100));
      } else {
        parts.push('无请求');
      }
      tooltip.textContent = parts.join(' · ');
      tooltip.hidden = false;
      const rect = body.getBoundingClientRect();
      const cRect = ev.currentTarget.getBoundingClientRect();
      const left = Math.max(8, Math.min(rect.width - 210, cRect.left - rect.left + cRect.width / 2 - 90));
      const top = Math.max(0, cRect.top - rect.top - 32);
      tooltip.style.left = `${left}px`;
      tooltip.style.top = `${top}px`;
    });
    cell.addEventListener('mouseleave', () => { tooltip.hidden = true; });
    grid.appendChild(cell);
  }
  body.appendChild(grid);

  const axis = el('div', 'nc-hm-axis');
  for (const label of ['00:00', '06:00', '12:00', '18:00', '23:30']) {
    axis.appendChild(el('span', '', label));
  }
  body.appendChild(axis);

  const footer = el('div', 'nc-hm-footer');
  const d0 = new Date(baseStart);
  const d6 = new Date(baseStart + 6 * 86_400_000);
  footer.appendChild(el('span', 'nc-muted', `近 7 天按半小时分布（${d0.getMonth() + 1}/${d0.getDate()} - ${d6.getMonth() + 1}/${d6.getDate()}）`));
  const scale = el('div', 'nc-hm-scale');
  scale.appendChild(el('span', '', '低'));
  for (let lv = 0; lv <= 4; lv++) scale.appendChild(el('span', `nc-hm-dot lv-${lv}`));
  scale.appendChild(el('span', '', '高'));
  footer.appendChild(scale);
  body.appendChild(footer);

  card.appendChild(body);
  return card;
}

/** Refined sleek SVG Donut Card with non-truncating concise labels */
export function buildDonutCard({
  title,
  centerValue,
  centerLabel,
  items = [],
  mode,
  onModeChange
}) {
  const card = el('section', 'nc-card');
  const head = el('div', 'nc-card-head');
  head.appendChild(el('h2', 'nc-card-title', title));
  if (onModeChange) {
    const sw = el('div', 'nc-pill-switch');
    for (const [k, label] of [['member', '按成员'], ['model', '按模型']]) {
      const b = el('button', `nc-pill-btn ${mode === k ? 'active' : ''}`.trim(), label);
      b.type = 'button';
      b.addEventListener('click', () => onModeChange(k));
      sw.appendChild(b);
    }
    head.appendChild(sw);
  }
  card.appendChild(head);

  const body = el('div', 'nc-donut-body');
  const cleanItems = items.filter(it => (Number(it.value) || 0) > 0);
  const total = cleanItems.reduce((s, it) => s + Number(it.value), 0);

  const size = 136;
  const r = 53;
  const cx = size / 2;
  const cy = size / 2;
  const circ = 2 * Math.PI * r;
  const svg = svgEl('svg', { viewBox: `0 0 ${size} ${size}`, class: 'nc-donut-svg' });

  svg.appendChild(svgEl('circle', {
    cx, cy, r, fill: 'none', stroke: 'var(--bg-subtle)', 'stroke-width': '10'
  }));

  if (total > 0) {
    let offset = 0;
    const gap = cleanItems.length > 1 ? 2.2 : 0;
    for (const it of cleanItems.slice(0, 6)) {
      const frac = Number(it.value) / total;
      const len = Math.max(2, frac * circ - gap);
      svg.appendChild(svgEl('circle', {
        cx, cy, r,
        fill: 'none',
        stroke: it.color,
        'stroke-width': '10',
        'stroke-dasharray': `${len.toFixed(2)} ${(circ - len).toFixed(2)}`,
        'stroke-dashoffset': `${(-offset).toFixed(2)}`,
        transform: `rotate(-90 ${cx} ${cy})`
      }));
      offset += frac * circ;
    }
  }

  const wrap = el('div', 'nc-donut-wrap');
  wrap.appendChild(svg);
  const center = el('div', 'nc-donut-center');
  center.appendChild(el('div', 'nc-donut-val num', centerValue));
  center.appendChild(el('div', 'nc-donut-lbl', centerLabel));
  wrap.appendChild(center);
  body.appendChild(wrap);

  const legend = el('div', 'nc-donut-legend');
  if (!cleanItems.length) {
    legend.appendChild(el('div', 'nc-muted', '当前周期暂无数据'));
  } else {
    for (const it of cleanItems.slice(0, 5)) {
      const pct = total > 0 ? ((Number(it.value) / total) * 100).toFixed(1) : '0.0';
      const row = el('div', 'nc-donut-row');
      const left = el('div', 'nc-donut-name');
      const dot = el('span', 'nc-dot-sm');
      dot.style.background = it.color;
      left.appendChild(dot);
      left.appendChild(el('span', '', it.name));
      row.appendChild(left);
      row.appendChild(el('span', 'nc-donut-num num', it.displayValue));
      row.appendChild(el('span', 'nc-donut-pct num', `${pct}%`));
      legend.appendChild(row);
    }
  }
  body.appendChild(legend);
  card.appendChild(body);
  return card;
}

/** 270-degree precision arc ring for Welcome screen */
export function buildArcGauge({ percent = 0, title = '', subtitle = '', color = 'var(--primary)' }) {
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  const box = el('div', 'nc-arc-box');
  const svg = svgEl('svg', { viewBox: '0 0 112 112', class: 'nc-arc-svg' });
  const r = 44, cx = 56, cy = 56, circ = 2 * Math.PI * r, arcLen = circ * 0.75;
  const filled = arcLen * (pct / 100);

  svg.appendChild(svgEl('circle', {
    cx, cy, r, fill: 'none', stroke: 'var(--bg-subtle)', 'stroke-width': '7.5',
    'stroke-linecap': 'round', 'stroke-dasharray': `${arcLen.toFixed(2)} ${circ.toFixed(2)}`,
    transform: `rotate(135 ${cx} ${cy})`
  }));
  svg.appendChild(svgEl('circle', {
    cx, cy, r, fill: 'none', stroke: color, 'stroke-width': '7.5',
    'stroke-linecap': 'round', 'stroke-dasharray': `${filled.toFixed(2)} ${circ.toFixed(2)}`,
    transform: `rotate(135 ${cx} ${cy})`
  }));

  const txt = svgEl('text', {
    x: cx, y: cy + 5, 'text-anchor': 'middle', fill: 'var(--ink-primary)',
    'font-size': '20', 'font-weight': '700', 'font-family': 'var(--font-ui)'
  });
  txt.textContent = `${Math.round(pct)}%`;
  svg.appendChild(txt);

  box.appendChild(svg);
  box.appendChild(el('div', 'nc-arc-title', title));
  if (subtitle) box.appendChild(el('div', 'nc-arc-sub', subtitle));
  return box;
}
