// Simulated trains in MARTA's raw row format. Pure and deterministic for a given nowMs.
// Includes train #404 (Red / North Springs), #305 (Gold / Doraville), and #106 (Blue)
// so demos showcase both pre-seeded North–South CQ400s and community-spotted East–West trains.
import { pointAlong, snapToPath } from './geo.js';

const SPEED = 13; // m/s between stations
const DWELL = 25; // s
const LINES = ['RED', 'GOLD', 'BLUE', 'GREEN'];
// Departure times within a repeating period (s). GOLD southbound has one 26-minute hole.
const EVEN = { period: 720, at: [0], horizon: 36 * 60 };
const GAP = { period: 62 * 60, at: [0, 26 * 60, 38 * 60, 50 * 60], horizon: 90 * 60 };

const CQ400_DEMO_IDS = {
  'RED:N': '404',
  'GOLD:N': '305',
  'BLUE:E': '106',
};

const CLOCK = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York', hour12: true,
  year: 'numeric', month: '2-digit', day: '2-digit',
  hour: 'numeric', minute: '2-digit', second: '2-digit',
});

function clock(ms) {
  const p = Object.fromEntries(CLOCK.formatToParts(ms).map((x) => [x.type, x.value]));
  const time = `${p.hour}:${p.minute}:${p.second} ${p.dayPeriod}`;
  return { time, full: `${p.month}/${p.day}/${p.year} ${time}` };
}

const cache = new WeakMap();

// Per line and direction: stations in travel order with their distance along the path and timing.
function runs(net) {
  if (cache.has(net)) return cache.get(net);
  const byId = new Map(net.stations.map((s) => [s.id, s]));
  const out = [];
  LINES.forEach((line, li) => {
    const { path, stations, axis } = net.lines[line];
    const placed = stations.map((id) => ({ station: byId.get(id), along: snapToPath(path, byId.get(id)).along }));
    (axis === 'NS' ? ['S', 'N'] : ['E', 'W']).forEach((dir, di) => {
      const order = di ? [...placed].reverse() : placed;
      let t = 0;
      const stops = order.map((s, i) => {
        if (i) t += Math.abs(s.along - order[i - 1].along) / SPEED + DWELL;
        return { ...s, t: Math.round(t) }; // departure time from this stop
      });
      const idx = li * 2 + di;
      out.push({ line, dir, path, stops, idx, plan: line === 'GOLD' && dir === 'S' ? GAP : EVEN });
    });
  });
  cache.set(net, out);
  return out;
}

// Trips of one run that are on the line now or leave within the horizon.
function trips({ line, dir, stops, idx, plan }, nowS) {
  const phase = (idx * 97) % plan.period;
  const end = stops.at(-1).t;
  const out = [];
  const featuredId = CQ400_DEMO_IDS[`${line}:${dir}`] ?? null;
  for (let c = Math.floor((nowS - end - phase) / plan.period); c * plan.period + phase <= nowS + plan.horizon; c++) {
    plan.at.forEach((offset, i) => {
      const dep = c * plan.period + phase + offset;
      const n = c * plan.at.length + i;
      if (dep + end < nowS || dep > nowS + plan.horizon) return;
      const baseNum = (idx + 1) * 100 + (((n % 90) + 90) % 90);
      // Avoid accidental collision with featured IDs.
      const defaultId = ['404', '305', '106'].includes(String(baseNum)) ? String(baseNum + 1) : String(baseNum);
      out.push({ n, elapsed: nowS - dep, id: defaultId });
    });
  }
  // Pin the featured CQ400 train to the active trip closest to mid-route so it is always visible.
  if (featuredId) {
    const live = out.filter((t) => t.elapsed >= 0);
    if (live.length) {
      const mid = end * 0.45;
      const best = live.reduce((a, b) => (Math.abs(a.elapsed - mid) <= Math.abs(b.elapsed - mid) ? a : b));
      best.id = featuredId;
    }
  }
  return out;
}

function position({ path, stops }, elapsed) {
  const i = stops.findIndex((s) => s.t >= elapsed);
  if (i <= 0) return pointAlong(path, stops[i === 0 ? 0 : stops.length - 1].along);
  const a = stops[i - 1];
  const b = stops[i];
  const moving = b.t - a.t - DWELL;
  const f = Math.min(1, Math.max(0, (elapsed - a.t) / moving));
  return pointAlong(path, a.along + (b.along - a.along) * f);
}

export function demoRows(nowMs, net) {
  const nowS = Math.floor(nowMs / 1000);
  const event = clock(nowS * 1000).full;
  const rows = [];
  for (const run of runs(net)) {
    const dest = run.stops.at(-1).station.name;
    for (const trip of trips(run, nowS)) {
      const live = trip.elapsed >= 0;
      const at = live ? position(run, trip.elapsed) : null;
      const delay = live && trip.n % 7 === 3 ? 120 : 0;
      for (const stop of run.stops) {
        const wait = stop.t - trip.elapsed;
        if (wait < -30 || wait > run.plan.horizon) continue;
        rows.push({
          DESTINATION: dest,
          DIRECTION: run.dir,
          EVENT_TIME: event,
          IS_REALTIME: String(live),
          LINE: run.line,
          NEXT_ARR: clock((nowS + wait) * 1000).time,
          STATION: stop.station.feedNames[0],
          TRAIN_ID: trip.id,
          WAITING_SECONDS: String(wait),
          WAITING_TIME: wait <= 0 ? 'Boarding' : wait < 60 ? 'Arriving' : `${Math.round(wait / 60)} min`,
          DELAY: `T${delay}S`,
          LATITUDE: at ? at.lat.toFixed(6) : '',
          LONGITUDE: at ? at.lon.toFixed(6) : '',
        });
      }
    }
  }
  return rows;
}

// Simulated CQ400s: pre-seeded North–South IDs (#404 Red, #305 Gold) plus a rider-confirmed Blue Line (#106).
export function demoNewTrains(nowMs, net) {
  const nowS = Math.floor(nowMs / 1000);
  const lastSeen = new Date(nowMs).toISOString();
  const specs = [
    { key: 'RED:N', trainId: '404', line: 'RED', source: 'known', reports: 0 },
    { key: 'GOLD:N', trainId: '305', line: 'GOLD', source: 'known', reports: 0 },
    { key: 'BLUE:E', trainId: '106', line: 'BLUE', source: 'riders', reports: 2 },
  ];
  return specs.flatMap((spec) => {
    const [line, dir] = spec.key.split(':');
    const run = runs(net).find((r) => r.line === line && r.dir === dir);
    if (!run) return [];
    const active = trips(run, nowS).find((t) => t.id === spec.trainId && t.elapsed >= 0);
    if (!active) return [];
    const nextStop = run.stops.find((s) => s.t - active.elapsed >= -30) ?? run.stops.at(-1);
    return [{
      trainId: spec.trainId,
      line: spec.line,
      source: spec.source,
      reports: spec.reports,
      status: 'active',
      lastSeen,
      lastStationId: nextStop?.station?.id ?? null,
      lastDest: run.stops.at(-1)?.station?.name ?? null,
    }];
  });
}
