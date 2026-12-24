// Distances, walking times and path geometry. Points are {lat,lon}; paths are [[lat,lon]].
const R = 6371008.8;
const RAD = Math.PI / 180;

export function metres(a, b) {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function walkSeconds(a, b, { speed = 1.35, detour = 1.3 } = {}) {
  return (metres(a, b) * detour) / speed;
}

const point = ([lat, lon]) => ({ lat, lon });

export function pathLength(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) total += metres(point(path[i - 1]), point(path[i]));
  return total;
}

// Nearest point on the path: dist is the offset from it, along the distance from its start.
export function snapToPath(path, { lat, lon }) {
  const kx = Math.cos(lat * RAD);
  let best = null;
  let along = 0;
  for (let i = 0; i < Math.max(1, path.length - 1); i++) {
    const [aLat, aLon] = path[i];
    const [bLat, bLon] = path[i + 1] ?? path[i];
    const dx = (bLon - aLon) * kx;
    const dy = bLat - aLat;
    const len2 = dx * dx + dy * dy;
    const t = len2 ? Math.max(0, Math.min(1, ((lon - aLon) * kx * dx + (lat - aLat) * dy) / len2)) : 0;
    const p = { lat: aLat + t * (bLat - aLat), lon: aLon + t * (bLon - aLon) };
    const dist = metres({ lat, lon }, p);
    const seg = metres(point([aLat, aLon]), point([bLat, bLon]));
    if (!best || dist < best.dist) best = { ...p, dist, along: along + t * seg };
    along += seg;
  }
  return best;
}

// The point a given number of metres from the start, clamped to the ends.
export function pointAlong(path, along) {
  let left = Math.max(0, along);
  for (let i = 1; i < path.length; i++) {
    const a = point(path[i - 1]);
    const b = point(path[i]);
    const seg = metres(a, b);
    if (left <= seg && seg > 0) {
      const t = left / seg;
      return { lat: a.lat + t * (b.lat - a.lat), lon: a.lon + t * (b.lon - a.lon) };
    }
    left -= seg;
  }
  return point(path[path.length - 1]);
}
