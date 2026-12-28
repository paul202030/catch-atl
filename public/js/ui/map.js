// Draws the rail lines and live trains as one small SVG. No map tiles, so it costs almost no data.
const NS = 'http://www.w3.org/2000/svg';
const LAT0 = 33.77, K = Math.cos(LAT0 * Math.PI / 180), S = 5000;
export const xy = (lat, lon) => [(lon + 84.38) * K * S, (LAT0 - lat) * S];
const el = (name, attrs, parent) => { const e = document.createElementNS(NS, name); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.append(e); return e; };
const OFFSET = { RED: -1, GOLD: 1, BLUE: -1, GREEN: 1 }; // side by side where lines share track
const LINE_W = 5.2, GAP = 2.9; // screen px: line width, and how far each line sits from the shared centre
const HUB = 'five-points';
const ENDS = new Set(['north-springs', 'doraville', 'airport', 'h-e-holmes', 'indian-creek', 'bankhead', 'edgewood-candler-park']);
const KEY = new Set([HUB, 'lindbergh-center', 'west-end', 'ashby', 'midtown', 'east-point', 'decatur', 'college-park', 'buckhead']);
const CORE = new Set(['midtown', 'arts-center', 'north-avenue', 'civic-center', 'peachtree-center', 'five-points', 'georgia-state', 'garnett', 'sec-district', 'vine-city', 'ashby', 'king-memorial', 'west-end']);
const STAR = 'M0-10l2.9 6.3 6.8.7-5.1 4.6 1.5 6.7L0 4.9l-6.1 3.4 1.5-6.7-5.1-4.6 6.8-.7z';
const TURN = { N: 0, E: 90, S: 180, W: 270 };

export function createMap(svg, net, onTrain, onStation) {
  const base = el('g', {}, svg), labels = el('g', {}, svg), dots = el('g', {}, svg), you = el('g', { visibility: 'hidden' }, svg);
  el('circle', { r: 11, fill: 'var(--ink)', opacity: 0.15 }, you); el('circle', { r: 5.5, fill: 'var(--ink)', stroke: 'var(--paper)', 'stroke-width': 2.5 }, you);
  let view = 'all', here = null, unit = 1, trains = [], fresh = new Set(), ghosts = [], me = null, labelBoxes = [];
  const nodes = new Map();
  const served = new Map(net.stations.map((s) => [s.id, Object.keys(net.lines).filter((l) => net.lines[l].stations.includes(s.id))]));
  const shift = (line) => { const o = OFFSET[line] * GAP * unit; return net.lines[line].axis === 'NS' ? [o, 0] : [0, o]; };

  function box() {
    const ids = view === 'core' ? CORE : null;
    let pts = net.stations.filter((s) => !ids || ids.has(s.id)).map((s) => xy(s.lat, s.lon));
    if (view === 'here' && here) { const [x, y] = xy(here.lat, here.lon); pts = [[x - 95, y - 95], [x + 95, y + 95]]; }
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const w = svg.clientWidth || 360, h = svg.clientHeight || 380;
    const bw = Math.max(...xs) - Math.min(...xs), bh = Math.max(...ys) - Math.min(...ys);
    unit = Math.max(bw / (w - 132), bh / (h - 96)); // map units per screen pixel
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
    svg.setAttribute('viewBox', [cx - w * unit / 2, cy - h * unit / 2, w * unit, h * unit].join(' '));
  }

  function drawBase() {
    box(); base.replaceChildren(); labels.replaceChildren();
    const pts = (line) => line.path.map((p) => xy(...p).join()).join(' ');
    // A soft casing under every line first, then the coloured lines, so crossings stay crisp.
    for (const [name, line] of Object.entries(net.lines)) el('polyline', { points: pts(line), class: 'casing', 'stroke-width': (LINE_W + 4) * unit, transform: `translate(${shift(name)})` }, base);
    for (const [name, line] of Object.entries(net.lines)) el('polyline', { points: pts(line), class: 'line', stroke: line.color, 'stroke-width': LINE_W * unit, transform: `translate(${shift(name)})` }, base);

    const rank = (s) => (here?.id === s.id ? 0 : s.id === HUB || ENDS.has(s.id) ? 1 : KEY.has(s.id) ? 2 : 3);
    const stations = [...net.stations].sort((a, b) => rank(b) - rank(a)); // draw minor stops first so big ones sit on top
    for (const s of stations) {
      const [x, y] = xy(s.lat, s.lon), ls = served.get(s.id), r = 3.4 * unit, sw = 1.6 * unit;
      const axes = new Set(ls.map((l) => net.lines[l].axis));
      const sg = onStation
        ? el('g', { class: 'station', tabindex: 0, role: 'button', 'aria-label': `Select ${s.name} station` }, base)
        : base;
      if (onStation) {
        el('title', {}, sg).textContent = `${s.name} — tap to select`;
        const pick = () => onStation(s.id);
        sg.addEventListener('click', pick);
        sg.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
        el('circle', { cx: x, cy: y, r: 12 * unit, fill: 'transparent' }, sg);
      }
      if (axes.size > 1) {
        el('circle', { cx: x, cy: y, r: 8.5 * unit, class: 'stop hub', 'stroke-width': 2.6 * unit }, sg);
      } else if (ls.length > 1) {
        const ns = axes.has('NS'), span = (GAP * 2) * unit;
        el('rect', { x: ns ? x - span / 2 - r : x - r, y: ns ? y - r : y - span / 2 - r, width: ns ? span + 2 * r : 2 * r, height: ns ? 2 * r : span + 2 * r, rx: r, class: 'stop', 'stroke-width': sw }, sg);
      } else {
        const [dx, dy] = ls.length ? shift(ls[0]) : [0, 0];
        el('circle', { cx: x + dx, cy: y + dy, r: (ENDS.has(s.id) ? 4.4 : 3.2) * unit, class: 'stop', 'stroke-width': (ENDS.has(s.id) ? 2.2 : 1.6) * unit }, sg);
      }
      if (here?.id === s.id) el('circle', { cx: x, cy: y, r: 12 * unit, class: 'mine', 'stroke-width': 2.5 * unit, 'stroke-dasharray': `${3 * unit} ${2.5 * unit}` }, sg);
    }

    // Labels: your station first, then termini, then key stations, skipping any that would overlap.
    const taken = [], vb = svg.viewBox.baseVal;
    labelBoxes = [];
    for (const s of [...net.stations].sort((a, b) => rank(a) - rank(b))) {
      const k = rank(s);
      if (view === 'all' && k === 3) continue;
      const [x, y] = xy(s.lat, s.lon), size = (k === 0 ? 15 : k === 1 ? 13.5 : 12.5) * unit, long = s.name.length * size * 0.57;
      const spots = s.id === 'h-e-holmes' ? [[0, 24, 'middle'], [0, -14, 'middle']] : [[12, 4.5, 'start'], [-12, 4.5, 'end'], [0, -13, 'middle'], [0, 23, 'middle']];
      for (const [dx, dy, anchor] of spots) {
        const tx = x + dx * unit, ty = y + dy * unit, x0 = anchor === 'start' ? tx : anchor === 'end' ? tx - long : tx - long / 2;
        const b = [x0, ty - size, x0 + long, ty + 3 * unit];
        if (b[0] < vb.x || b[2] > vb.x + vb.width || b[1] < vb.y || b[3] > vb.y + vb.height || taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) continue;
        taken.push(b);
        labelBoxes.push(b.map((v) => v / unit));
        const t = el('text', { x: tx, y: ty, 'text-anchor': anchor, class: k <= 1 ? 'major' : 'minor', style: `font-size:${size}px;stroke-width:${4 * unit}px` }, labels); t.textContent = s.name; break;
      }
    }
  }

  // A pink pill with the train number, so the new trains read at a glance. It sits on whichever side
  // is free, inside the map frame, and clear of station names (never where the train is heading).
  function tag(g, text, faded, at, heading, taken) {
    const w = text.length * 7 + 14, [X, Y] = at, side = w / 2 + 19;
    const spots = [['E', side, 0], ['W', -side, 0], ['N', 0, -30], ['S', 0, 30]];
    const hi = spots.findIndex((p) => p[0] === heading);
    if (hi >= 0) spots.push(...spots.splice(hi, 1));
    const vb = svg.viewBox.baseVal;
    const minX = vb.x / unit + 8, maxX = (vb.x + vb.width) / unit - 8;
    const minY = vb.y / unit + 8, maxY = (vb.y + vb.height) / unit - 8;
    const box = ([, dx, dy]) => [X + dx - w / 2, Y + dy - 10, X + dx + w / 2, Y + dy + 10];
    const inBounds = (b) => b[0] >= minX && b[2] <= maxX && b[1] >= minY && b[3] <= maxY;
    const overlaps = (b, list) => list.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
    const pick = spots.find((p) => { const b = box(p); return inBounds(b) && !overlaps(b, taken) && !overlaps(b, labelBoxes); })
      || spots.find((p) => { const b = box(p); return inBounds(b) && !overlaps(b, taken); })
      || spots.find((p) => inBounds(box(p)))
      || spots[0];
    taken.push(box(pick));
    const t = el('g', { class: faded ? 'tag ghost' : 'tag', transform: `translate(${pick[1]} ${pick[2]})` }, g);
    el('rect', { x: -w / 2, y: -9.5, width: w, height: 19, rx: 9.5 }, t);
    el('text', { y: 4, 'text-anchor': 'middle' }, t).textContent = text;
  }

  function drawTrains() {
    const seen = new Set();
    const items = [...trains.filter((t) => t.lat != null).map((t) => ({ ...t, key: t.trainId })), ...ghosts.map((t) => ({ ...t, key: `ghost-${t.trainId}`, ghost: true }))];
    // Screen-pixel boxes already used by new-train markers and their tags.
    const px = (t) => xy(t.lat, t.lon).map((v) => v / unit);
    const taken = items.filter((t) => t.ghost || fresh.has(t.trainId)).map((t) => { const [X, Y] = px(t); return [X - 15, Y - 15, X + 15, Y + 15]; });
    for (const t of items) {
      const key = t.key; seen.add(key);
      let g = nodes.get(key);
      if (!g) {
        g = el('g', { class: 'train', tabindex: 0, role: 'button' }, dots);
        const open = () => { if (!g.ghost_) onTrain(g.id_); }; g.addEventListener('click', open);
        g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
        nodes.set(key, g);
      }
      g.id_ = t.trainId; g.ghost_ = !!t.ghost; g.replaceChildren();
      const [x, y] = xy(t.lat, t.lon), isNew = fresh.has(t.trainId) || t.ghost, line = net.lines[t.line] || { color: 'var(--soft)' };
      g.setAttribute('transform', `translate(${x} ${y}) scale(${unit})`);
      g.classList.toggle('is-new', isNew);
      el('circle', { r: 20, fill: 'transparent' }, g);
      if (t.ghost) {
        g.setAttribute('aria-label', `New train ${t.trainId}, last seen near ${t.where}`); g.removeAttribute('role'); g.removeAttribute('tabindex');
        el('circle', { r: 10, class: 'ghost-ring' }, g); el('path', { d: STAR, class: 'ghost-star', transform: 'scale(.8)' }, g);
        tag(g, `#${t.trainId} last seen`, true, px(t), null, taken);
        continue;
      }
      g.setAttribute('aria-label', `${isNew ? 'New train' : 'Train'} ${t.trainId}, ${t.line.toLowerCase()} line to ${t.dest}`);
      const turn = TURN[t.dir] ?? 0;
      if (isNew) {
        el('circle', { r: 13, class: 'pulse' }, g);
        el('path', { d: 'M0-22l5.5 7h-11z', class: 'heading', transform: `rotate(${turn})` }, g);
        el('circle', { r: 12.5, class: 'ring', stroke: line.color }, g);
        el('circle', { r: 9.5, class: 'ring-in' }, g);
        el('path', { d: STAR, class: 'star', transform: 'scale(.66)' }, g);
        tag(g, `#${t.trainId}`, false, px(t), t.dir, taken);
        dots.append(g); // new trains always on top
      } else {
        el('path', { d: 'M0-13l4.5 6.5h-9z', class: 'heading old', transform: `rotate(${turn})` }, g);
        el('circle', { r: 5.6, fill: line.color, class: 'dot' }, g);
      }
    }
    for (const [k, g] of nodes) if (!seen.has(k)) { g.remove(); nodes.delete(k); }
    if (me) { const [x, y] = xy(me.lat, me.lon); you.setAttribute('transform', `translate(${x} ${y}) scale(${unit})`); you.setAttribute('visibility', 'visible'); }
  }

  new ResizeObserver(() => { drawBase(); drawTrains(); }).observe(svg);
  return {
    // list: trains to draw; newIds: which are new CQ400s; lost: new trains that briefly dropped out, shown faded at their last station
    trains(list, newIds, lost = []) {
      trains = list; fresh = newIds;
      ghosts = lost.map((n) => { const s = net.stations.find((x) => x.id === n.lastStationId); return s && { trainId: n.trainId, line: n.line, lat: s.lat, lon: s.lon, where: s.name }; }).filter(Boolean);
      drawTrains();
    },
    station(s) { here = s; drawBase(); drawTrains(); },
    zoom(v) { view = v; drawBase(); drawTrains(); },
    me(p) { me = p; drawTrains(); },
  };
}
