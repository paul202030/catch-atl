// Draws the rail lines and live trains as one small SVG. No map tiles, so it costs almost no data.
const NS = 'http://www.w3.org/2000/svg';
const LAT0 = 33.77, K = Math.cos(LAT0 * Math.PI / 180), S = 5000;
export const xy = (lat, lon) => [(lon + 84.38) * K * S, (LAT0 - lat) * S];
const el = (name, attrs, parent) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.append(e); return e; };
const OFFSET = { RED: -1, GOLD: 1, BLUE: -1, GREEN: 1 }; // side by side where lines share track
const ENDS = new Set(['north-springs', 'doraville', 'airport', 'h-e-holmes', 'indian-creek', 'bankhead', 'five-points']);
const CORE = new Set(['midtown', 'arts-center', 'north-avenue', 'civic-center', 'peachtree-center', 'five-points', 'georgia-state', 'garnett', 'sec-district', 'vine-city', 'ashby', 'king-memorial', 'west-end']);

export function createMap(svg, net, onTrain) {
  const base = el('g', {}, svg), dots = el('g', {}, svg), labels = el('g', {}, svg), you = el('circle', { fill: 'var(--ink)', stroke: 'var(--bg)', visibility: 'hidden' }, svg);
  let view = 'all', here = null, unit = 1, trains = [], fresh = new Set(), me = null;
  const nodes = new Map();

  function box() {
    const ids = view === 'core' ? CORE : null;
    let pts = net.stations.filter((s) => !ids || ids.has(s.id)).map((s) => xy(s.lat, s.lon));
    if (view === 'here' && here) { const [x, y] = xy(here.lat, here.lon); pts = [[x - 95, y - 95], [x + 95, y + 95]]; }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const w = svg.clientWidth || 360, h = svg.clientHeight || 380;
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    unit = Math.max(bw / (w - 110), bh / (h - 50)); // map units per screen pixel
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    svg.setAttribute('viewBox', [cx - w * unit / 2, cy - h * unit / 2, w * unit, h * unit].join(' '));
  }

  function drawBase() {
    box(); base.replaceChildren(); labels.replaceChildren();
    for (const [name, line] of Object.entries(net.lines)) {
      const o = OFFSET[name] * 2.2 * unit, d = line.axis === 'NS' ? [o, 0] : [0, o];
      el('polyline', { points: line.path.map((p) => xy(...p).join()).join(' '), fill: 'none', stroke: line.color, 'stroke-width': 4.2 * unit, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', transform: `translate(${d})` }, base);
    }
    const taken = [];
    const rank = (s) => (here?.id === s.id ? 0 : ENDS.has(s.id) ? 1 : 2);
    for (const s of [...net.stations].sort((a, b) => rank(a) - rank(b))) {
      const [x, y] = xy(s.lat, s.lon), mine = here?.id === s.id;
      el('circle', { cx: x, cy: y, r: (mine ? 7 : 3) * unit, fill: 'var(--bg)', stroke: 'var(--ink)', 'stroke-width': (mine ? 3 : 1.4) * unit }, base);
      if (view === 'all' && rank(s) === 2) continue;
      const size = (mine ? 15 : 13) * unit, long = s.name.length * size * 0.56, right = !['h-e-holmes'].includes(s.id);
      for (const [dx, dy, anchor] of right ? [[11, 4, 'start'], [-11, 4, 'end'], [0, -12, 'middle'], [0, 22, 'middle']] : [[0, 24, 'middle'], [0, -14, 'middle']]) {
        const tx = x + dx * unit, ty = y + dy * unit, x0 = anchor === 'start' ? tx : anchor === 'end' ? tx - long : tx - long / 2;
        const b = [x0, ty - size, x0 + long, ty + 3 * unit], vb = svg.viewBox.baseVal;
        if (b[0] < vb.x || b[2] > vb.x + vb.width || taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
        taken.push(b);
        const t = el('text', { x: tx, y: ty, 'text-anchor': anchor, style: `font-size:${size}px;stroke-width:${3.5 * unit}px` }, labels); t.textContent = s.name; break;
      }
    }
  }

  function drawTrains() {
    const seen = new Set();
    for (const t of trains) {
      if (t.lat == null) continue;
      const key = t.trainId; seen.add(key);
      let g = nodes.get(key);
      if (!g) {
        g = el('g', { class: 'train', tabindex: 0, role: 'button' }, dots);
        g.hit = el('circle', { fill: 'transparent' }, g); g.arrow = el('path', {}, g); g.dot = el('circle', {}, g); g.star = el('path', { d: 'M0-10l2.9 6.3 6.8.7-5.1 4.6 1.5 6.7L0 4.9l-6.1 3.4 1.5-6.7-5.1-4.6 6.8-.7z', fill: 'var(--pink)', stroke: 'var(--bg)' }, g);
        const open = () => onTrain(g.id_); g.addEventListener('click', open);
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
        nodes.set(key, g);
      }
      g.id_ = key;
      const [x, y] = xy(t.lat, t.lon), isNew = fresh.has(key), line = net.lines[t.line];
      g.setAttribute('transform', `translate(${x} ${y}) scale(${unit})`);
      g.setAttribute('aria-label', `${isNew ? 'New train' : 'Train'} ${key}, ${t.line.toLowerCase()} line to ${t.dest}`);
      g.hit.setAttribute('r', 18);
      const turn = { N: 0, E: 90, S: 180, W: 270 }[t.dir] ?? 0;
      for (const [k, v] of Object.entries({ d: 'M0-14l6 9h-12z', fill: 'var(--ink)', transform: `rotate(${turn})` })) g.arrow.setAttribute(k, v);
      for (const [k, v] of Object.entries({ r: 7, fill: line.color, stroke: 'var(--ink)', 'stroke-width': 2 })) g.dot.setAttribute(k, v);
      g.star.setAttribute('visibility', isNew ? 'visible' : 'hidden'); g.star.setAttribute('transform', 'scale(1.35)');
      if (isNew) dots.append(g);
    }
    for (const [k, g] of nodes) if (!seen.has(k)) { g.remove(); nodes.delete(k); }
    if (me) { const [x, y] = xy(me.lat, me.lon); for (const [k, v] of Object.entries({ cx: x, cy: y, r: 6 * unit, 'stroke-width': 3 * unit, visibility: 'visible' })) you.setAttribute(k, v); }
  }

  new ResizeObserver(() => { drawBase(); drawTrains(); }).observe(svg);
  return {
    trains(list, newIds) { trains = list; fresh = newIds; drawTrains(); },
    station(s) { here = s; drawBase(); drawTrains(); },
    zoom(v) { view = v; drawBase(); drawTrains(); },
    me(p) { me = p; drawTrains(); },
  };
}
