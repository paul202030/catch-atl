// Upcoming arrivals at one station, soonest first. A train just leaving (to -30 s) still shows.
export function arrivalsAt(rows, stationId, { dir } = {}) {
  return rows
    .filter((r) => r.stationId === stationId && r.waitSec != null && r.waitSec >= -30 && (!dir || r.dir === dir))
    .sort((a, b) => a.waitSec - b.waitSec);
}
