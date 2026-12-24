// Per line and direction: is there a long wait anywhere, or no live data?
const GAP_SEC = 20 * 60;

export function lineHealth(rows, net) {
  const out = [];
  for (const [line, { axis, stations }] of Object.entries(net.lines)) {
    for (const dir of axis === 'NS' ? ['N', 'S'] : ['E', 'W']) {
      const mine = rows.filter((r) => r.line === line && r.dir === dir);
      const entry = { line, dir, status: 'ok', worstGapSec: null, atStationId: null };
      out.push(entry);
      if (!mine.length) entry.status = 'quiet';
      else if (!mine.some((r) => r.live)) entry.status = 'nolive';
      if (entry.status !== 'ok') continue;

      // Stations run north->south or west->east, so N and W end at the first one.
      const served = dir === 'N' || dir === 'W' ? stations.slice(1) : stations.slice(0, -1);
      for (const stationId of served) {
        const waits = mine
          .filter((r) => r.stationId === stationId && r.waitSec != null)
          .map((r) => Math.max(0, r.waitSec))
          .sort((a, b) => a - b);
        let previous = 0;
        for (const wait of waits) {
          if (entry.worstGapSec == null || wait - previous > entry.worstGapSec) {
            entry.worstGapSec = wait - previous;
            entry.atStationId = stationId;
          }
          previous = wait;
        }
      }
      if (entry.worstGapSec > GAP_SEC) entry.status = 'gap';
    }
  }
  return out;
}
