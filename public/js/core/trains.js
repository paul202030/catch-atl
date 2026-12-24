// Collects live rows into one object per train, with a position to draw.
import { snapToPath } from './geo.js';
import { stationById } from './network.js';

const SNAP_M = 400;

export function groupTrains(rows, net) {
  const groups = new Map();
  for (const row of rows) {
    if (!row.live || !row.trainId || row.waitSec == null) continue;
    const id = `${row.line}|${row.dir}|${row.trainId}`;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  const trains = [];
  for (const group of groups.values()) {
    group.sort((a, b) => a.waitSec - b.waitSec);
    const first = group[0];
    const stops = [];
    for (const { stationId, waitSec } of group) {
      if (!stops.some((s) => s.stationId === stationId)) stops.push({ stationId, waitSec });
    }
    const train = {
      trainId: first.trainId, line: first.line, dir: first.dir, dest: first.dest,
      lat: null, lon: null, next: { ...stops[0] }, stops, delaySec: first.delaySec,
    };
    const seen = group.find((r) => r.lat != null && r.lon != null);
    const path = net.lines[first.line]?.path;
    if (seen) {
      const snap = path?.length ? snapToPath(path, seen) : null;
      const at = snap && snap.dist <= SNAP_M ? snap : seen;
      train.lat = at.lat;
      train.lon = at.lon;
    } else {
      const station = stationById(net, first.stationId);
      if (!station) continue;
      Object.assign(train, { lat: station.lat, lon: station.lon, approx: true });
    }
    trains.push(train);
  }
  return trains;
}
