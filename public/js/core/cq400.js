// Merges pre-seeded known CQ400 IDs, rider confirmations, and brief last-seen retention.
const DEFAULT_LAST_SEEN_MS = 15 * 60 * 1000;
const CONFIRM_THRESHOLD = 2;
const VALID_ID = /^[0-9A-Za-z-]{1,12}$/;

export function parseKnownIds(envStr = '', seedJson = null) {
  const map = new Map();
  const list = Array.isArray(seedJson?.knownTrains) ? seedJson.knownTrains : [];
  for (const item of list) {
    const id = String(item?.trainId ?? '').trim();
    if (!VALID_ID.test(id)) continue;
    map.set(id, {
      trainId: id,
      line: item.line ? String(item.line).toUpperCase() : null,
      corridor: item.corridor ?? null,
      route: item.route ?? null,
      note: item.note ?? null,
      source: 'known',
    });
  }
  if (typeof envStr === 'string' && envStr.trim()) {
    for (const part of envStr.split(',')) {
      const id = part.trim();
      if (!VALID_ID.test(id) || map.has(id)) continue;
      map.set(id, {
        trainId: id,
        line: id.startsWith('4') ? 'RED' : id.startsWith('3') ? 'GOLD' : id.startsWith('1') ? 'BLUE' : null,
        corridor: id.startsWith('1') ? 'EW' : 'NS',
        route: null,
        note: 'Configured via KNOWN_CQ400_IDS.',
        source: 'known',
      });
    }
  }
  return map;
}

/**
 * Combines live rows, known CQ400 IDs, and community rider reports into a sorted list.
 * Each entry has: { trainId, line, source, reports, status, lastSeen, lastStationId, lastDest }
 * - status: 'active' if currently in live rows, 'last_seen' if seen within lastSeenTtlMs.
 */
export function mergeNewTrains({
  knownIds = [],
  reports = new Map(),
  rows = [],
  lastSeenMap = new Map(),
  nowMs = Date.now(),
  confirmThreshold = CONFIRM_THRESHOLD,
  lastSeenTtlMs = DEFAULT_LAST_SEEN_MS,
} = {}) {
  const knownSet = knownIds instanceof Map
    ? knownIds
    : new Map(
      (Array.isArray(knownIds) ? knownIds : []).map((k) => {
        if (typeof k === 'string') return [k, { trainId: k, line: null, source: 'known' }];
        return [String(k.trainId), { ...k, trainId: String(k.trainId), source: 'known' }];
      }),
    );

  // Index currently live rows by trainId (pick soonest stop per train).
  const liveByTrain = new Map();
  for (const r of rows) {
    if (!r?.live || !r.trainId) continue;
    const prev = liveByTrain.get(r.trainId);
    const w = r.waitSec ?? Infinity;
    if (!prev || w < (prev.waitSec ?? Infinity)) {
      liveByTrain.set(r.trainId, r);
    }
  }

  const out = [];
  const seen = new Set();

  const candidateIds = new Set([...knownSet.keys()]);
  for (const [id, countOrInfo] of reports instanceof Map ? reports.entries() : Object.entries(reports || {})) {
    const count = typeof countOrInfo === 'number' ? countOrInfo : (countOrInfo?.count ?? 0);
    if (count >= confirmThreshold) candidateIds.add(String(id));
  }

  const nowIso = new Date(nowMs).toISOString();

  for (const trainId of candidateIds) {
    if (seen.has(trainId)) continue;
    seen.add(trainId);

    const known = knownSet.get(trainId) ?? null;
    const reportEntry = reports instanceof Map ? reports.get(trainId) : reports?.[trainId];
    const reportCount = typeof reportEntry === 'number' ? reportEntry : (reportEntry?.count ?? 0);
    const source = known ? 'known' : 'riders';
    const liveRow = liveByTrain.get(trainId);

    if (liveRow) {
      const record = {
        trainId,
        line: liveRow.line || known?.line || (typeof reportEntry === 'object' ? reportEntry?.line : null) || null,
        source,
        reports: reportCount,
        status: 'active',
        lastSeen: nowIso,
        lastStationId: liveRow.stationId ?? null,
        lastDest: liveRow.dest ?? null,
      };
      lastSeenMap.set(trainId, { ...record, seenMs: nowMs });
      out.push(record);
      continue;
    }

    // Retain known or confirmed trains briefly if they transiently drop from MARTA's feed.
    const prior = lastSeenMap.get(trainId);
    if (prior && nowMs - prior.seenMs <= lastSeenTtlMs) {
      out.push({
        trainId,
        line: prior.line || known?.line || null,
        source,
        reports: Math.max(reportCount, prior.reports ?? 0),
        status: 'last_seen',
        lastSeen: prior.lastSeen,
        lastStationId: prior.lastStationId ?? null,
        lastDest: prior.lastDest ?? null,
      });
    }
  }

  // Sort: active first, then known before riders, then numeric trainId.
  out.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
    if (a.source !== b.source) return a.source === 'known' ? -1 : 1;
    return a.trainId.localeCompare(b.trainId, undefined, { numeric: true });
  });
  return out;
}
