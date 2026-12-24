// Turns raw MARTA rail rows (all strings) into clean Row objects.
import { stationByFeedName } from './network.js';

// "T582S" -> 582, "T-30S" -> -30, anything else -> null.
export function parseDelay(str) {
  const m = /^T(-?\d+)S$/.exec(String(str ?? '').trim());
  return m ? Number(m[1]) : null;
}

const text = (v) => String(v ?? '').trim();
const number = (v) => (text(v) !== '' && Number.isFinite(Number(text(v))) ? Number(text(v)) : null);

// "", "0" and out-of-range values mean no position; half a position is no position.
function position(rawLat, rawLon) {
  const lat = number(rawLat);
  const lon = number(rawLon);
  const ok = lat && lon && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
  return ok ? { lat, lon } : { lat: null, lon: null };
}

export function normalizeRows(raw, net) {
  if (!Array.isArray(raw)) return [];
  const rows = [];
  for (const r of raw) {
    const station = stationByFeedName(net, r?.STATION);
    const line = text(r?.LINE).toUpperCase();
    if (!station || !Object.hasOwn(net.lines, line)) continue;
    rows.push({
      stationId: station.id,
      line,
      dir: text(r.DIRECTION).toUpperCase(),
      dest: text(r.DESTINATION),
      trainId: text(r.TRAIN_ID) || null,
      waitSec: number(r.WAITING_SECONDS),
      live: text(r.IS_REALTIME).toLowerCase() === 'true',
      delaySec: parseDelay(r.DELAY),
      ...position(r.LATITUDE, r.LONGITUDE),
    });
  }
  // Rows without a wait go last.
  return rows.sort((a, b) => (a.waitSec ?? Infinity) - (b.waitSec ?? Infinity));
}
