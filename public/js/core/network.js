// Lookups over network.json: stations by id, feed name or distance.
import { metres, walkSeconds } from './geo.js';

export function stationById(net, id) {
  return net.stations.find((s) => s.id === id) ?? null;
}

// "Five Points Station", "FIVE-POINTS" and "five points" all reduce to "FIVEPOINTS".
const key = (str) => String(str ?? '')
  .toUpperCase()
  .replace(/[^A-Z0-9]+/g, ' ')
  .trim()
  .replace(/ STATION$/, '')
  .replace(/ /g, '');

export function stationByFeedName(net, str) {
  const wanted = key(str);
  if (!wanted) return null;
  return net.stations.find((s) => [...s.feedNames, s.name, s.id].some((n) => key(n) === wanted)) ?? null;
}

export function nearestStations(net, point, n = 3) {
  return net.stations
    .map((station) => ({ station, walkSec: walkSeconds(point, station), metres: metres(point, station) }))
    .sort((a, b) => a.metres - b.metres)
    .slice(0, n);
}

export function linesAt(net, stationId) {
  return Object.keys(net.lines).filter((line) => net.lines[line].stations.includes(stationId));
}
