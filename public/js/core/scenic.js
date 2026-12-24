// Places worth a detour on the way to a station, if the spare time allows.
import { walkSeconds } from './geo.js';

const MARGIN_SEC = 90;
// Kinds that are outdoors or free, so opening hours do not matter.
const ALWAYS_OPEN = new Set(['park', 'art', 'view', 'landmark', 'path']);

export function detours(places, from, station, spareSec) {
  if (!Number.isFinite(spareSec)) return [];
  const direct = walkSeconds(from, station);
  return places
    .filter((place) => ALWAYS_OPEN.has(place.kind))
    .map((place) => {
      const totalWalkSec = walkSeconds(from, place) + walkSeconds(place, station);
      return { place, totalWalkSec, extraSec: Math.max(0, totalWalkSec - direct) };
    })
    .map((d) => ({ d, left: spareSec - d.extraSec - (d.place.dwellSec ?? 0) - MARGIN_SEC }))
    .filter((x) => x.left >= 0)
    .sort((a, b) => a.left - b.left)
    .map((x) => x.d);
}

// Atlanta's calendar date, so a date-only "until" lasts through that whole day.
const atlantaDay = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function activePlaces(places, nowMs) {
  const today = atlantaDay.format(nowMs);
  const dateOnly = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
  const started = (s) => !s || (dateOnly(s) ? today >= s : !(nowMs < Date.parse(s)));
  const notOver = (s) => !s || (dateOnly(s) ? today <= s : !(nowMs > Date.parse(s)));
  return places.filter((p) => started(p.from) && notOver(p.until));
}
