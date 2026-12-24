// Shared Fetch-standard API handler for Catch ATL.
// Runs identically in Cloudflare Workers and Node.js 22 (via server.mjs).
import { normalizeRows } from '../public/js/core/feed.js';
import { groupTrains } from '../public/js/core/trains.js';
import { demoRows, demoNewTrains } from '../public/js/core/demo.js';
import { parseKnownIds, mergeNewTrains } from '../public/js/core/cq400.js';

const MARTA_URL =
  'https://developerservices.itsmarta.com/mcsmrail/itsmarta/railrealtimearrivals/developerservices/traindata';
const CACHE_TTL_MS = 12_000;
const REPORT_WINDOW_MS = 6 * 60 * 60 * 1000; // 6h
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1h
const RATE_LIMIT_MAX = 5;
const CONFIRM_THRESHOLD = 2;
const VALID_ID = /^[0-9A-Za-z-]{1,12}$/;
const VALID_LINE = /^(RED|GOLD|BLUE|GREEN)$/;

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

async function hashClient(ip, salt = 'catch-atl') {
  const data = new TextEncoder().encode(`${salt}:${ip || 'unknown'}`);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)].slice(0, 8).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return String(ip || 'unknown').slice(0, 16);
}

/**
 * In-memory default store (works per-isolate on Workers or single-process on Node).
 * When env.REPORTS_KV (Cloudflare KV) or storeOverride (e.g. Firestore) is provided, reports persist.
 */
function createMemoryStore() {
  const reports = new Map(); // trainId -> { line, reporters: Map<hash, ts> }
  const rateLimits = new Map(); // reporterHash -> number[]
  return {
    async addReport(trainId, line, reporterHash, nowMs) {
      const recent = (rateLimits.get(reporterHash) || []).filter((t) => nowMs - t < RATE_LIMIT_WINDOW_MS);
      if (recent.length >= RATE_LIMIT_MAX) {
        return { limited: true, count: 0 };
      }
      recent.push(nowMs);
      rateLimits.set(reporterHash, recent);

      const entry = reports.get(trainId) || { line, reporters: new Map() };
      for (const [h, ts] of entry.reporters) {
        if (nowMs - ts > REPORT_WINDOW_MS) entry.reporters.delete(h);
      }
      if (line) entry.line = line;
      entry.reporters.set(reporterHash, nowMs);
      reports.set(trainId, entry);
      return { limited: false, count: entry.reporters.size };
    },
    async getReports(nowMs) {
      const out = new Map();
      for (const [trainId, entry] of reports) {
        for (const [h, ts] of entry.reporters) {
          if (nowMs - ts > REPORT_WINDOW_MS) entry.reporters.delete(h);
        }
        if (entry.reporters.size > 0) {
          out.set(trainId, { line: entry.line, count: entry.reporters.size });
        } else {
          reports.delete(trainId);
        }
      }
      return out;
    },
  };
}

function createKvStore(kv, fallback) {
  if (!kv) return fallback;
  const REPORTS_KEY = 'cq400:reports:v1';
  const RATE_PREFIX = 'cq400:rate:';
  return {
    async addReport(trainId, line, reporterHash, nowMs) {
      const rKey = `${RATE_PREFIX}${reporterHash}`;
      const recentRaw = await kv.get(rKey, { type: 'json' });
      const recent = (Array.isArray(recentRaw) ? recentRaw : []).filter((t) => nowMs - t < RATE_LIMIT_WINDOW_MS);
      if (recent.length >= RATE_LIMIT_MAX) return { limited: true, count: 0 };
      recent.push(nowMs);
      await kv.put(rKey, JSON.stringify(recent), { expirationTtl: 3600 });

      const all = (await kv.get(REPORTS_KEY, { type: 'json' })) || {};
      const existing = all[trainId] || { line, reporters: {} };
      for (const [h, ts] of Object.entries(existing.reporters)) {
        if (nowMs - ts > REPORT_WINDOW_MS) delete existing.reporters[h];
      }
      if (line) existing.line = line;
      existing.reporters[reporterHash] = nowMs;
      all[trainId] = existing;
      await kv.put(REPORTS_KEY, JSON.stringify(all), { expirationTtl: 86400 });
      return { limited: false, count: Object.keys(existing.reporters).length };
    },
    async getReports(nowMs) {
      const all = (await kv.get(REPORTS_KEY, { type: 'json' })) || {};
      const out = new Map();
      for (const [trainId, entry] of Object.entries(all)) {
        const active = Object.entries(entry.reporters || {}).filter(([, ts]) => nowMs - ts <= REPORT_WINDOW_MS);
        if (active.length > 0) {
          out.set(trainId, { line: entry.line, count: active.length });
        }
      }
      return out;
    },
  };
}

/**
 * Factory creating a reusable API handler with isolated cache/state (easy to unit test).
 */
export function createProxyHandler({
  net,
  cq400Seed = null,
  storeOverride = null,
  fetchImpl = fetch,
  nowImpl = () => Date.now(),
} = {}) {
  const memStore = createMemoryStore();
  const lastSeenMap = new Map();
  let cache = { at: 0, payload: null };

  function pickStore(env) {
    if (storeOverride) return storeOverride;
    return createKvStore(env.REPORTS_KV, memStore);
  }

  function buildDemoPayload(nowMs, knownIds, reason, error = null) {
    return {
      mode: 'demo',
      reason,
      fetchedAt: new Date(nowMs).toISOString(),
      rows: normalizeRows(demoRows(nowMs, net), net),
      newTrains: demoNewTrains(nowMs, net),
      knownIds,
      error,
    };
  }

  async function buildArrivalsPayload(env = {}, { forceDemo = false } = {}) {
    const nowMs = nowImpl();
    const knownMap = parseKnownIds(env.KNOWN_CQ400_IDS, cq400Seed);
    const knownIds = [...knownMap.keys()];

    if (forceDemo) {
      return buildDemoPayload(nowMs, knownIds, 'forced_demo');
    }

    if (cache.payload && nowMs - cache.at < CACHE_TTL_MS) {
      return cache.payload;
    }

    const key = String(env.MARTA_API_KEY ?? '').trim();
    const store = pickStore(env);
    let reports = new Map();
    try {
      reports = await store.getReports(nowMs);
    } catch {
      reports = await memStore.getReports(nowMs);
    }
    const fetchedAt = new Date(nowMs).toISOString();

    if (!key) {
      const payload = buildDemoPayload(nowMs, knownIds, 'no_key');
      cache = { at: nowMs, payload };
      return payload;
    }

    let upstreamRes;
    try {
      const url = `${MARTA_URL}?apiKey=${encodeURIComponent(key)}`;
      upstreamRes = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      const payload = buildDemoPayload(
        nowMs,
        knownIds,
        'upstream_error',
        'Live MARTA feed timed out. Showing simulated trains until it responds.',
      );
      cache = { at: nowMs, payload };
      return payload;
    }

    if (upstreamRes.status === 400 || upstreamRes.status === 401 || upstreamRes.status === 403) {
      const payload = buildDemoPayload(nowMs, knownIds, 'key_pending');
      cache = { at: nowMs, payload };
      return payload;
    }

    if (!upstreamRes.ok) {
      let errText = '';
      try {
        errText = await upstreamRes.text();
      } catch {
        errText = '';
      }
      // MARTA's ESB returns HTTP 500 with "DevelopersRailElement ... value 'null'" when zero trains are running (overnight / holiday shutdown).
      if (upstreamRes.status === 500 && (errText.includes('DevelopersRailElement') || errText.includes("value 'null'"))) {
        const payload = {
          mode: 'live',
          reason: 'service_closed',
          fetchedAt,
          rows: [],
          newTrains: [],
          knownIds,
          error: 'MARTA rail is currently closed (overnight or holiday schedule). Live trains will appear automatically once service begins.',
        };
        cache = { at: nowMs, payload };
        return payload;
      }
      const payload = buildDemoPayload(
        nowMs,
        knownIds,
        'upstream_error',
        `MARTA feed returned HTTP ${upstreamRes.status}. Showing simulated trains.`,
      );
      cache = { at: nowMs, payload };
      return payload;
    }

    let raw;
    try {
      raw = await upstreamRes.json();
    } catch {
      raw = null;
    }

    if (!Array.isArray(raw)) {
      const payload = buildDemoPayload(
        nowMs,
        knownIds,
        raw && raw.ErrorCode ? 'key_pending' : 'upstream_error',
      );
      cache = { at: nowMs, payload };
      return payload;
    }

    const rows = normalizeRows(raw, net);
    const newTrains = mergeNewTrains({
      knownIds: knownMap,
      reports,
      rows,
      lastSeenMap,
      nowMs,
      confirmThreshold: CONFIRM_THRESHOLD,
    });

    const payload = {
      mode: 'live',
      reason: null,
      fetchedAt,
      rows,
      newTrains,
      knownIds,
      error: null,
    };
    cache = { at: nowMs, payload };
    return payload;
  }

  return async function handleApi(request, env = {}) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: JSON_HEADERS });
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const forceDemo = url.searchParams.get('demo') === '1';

    if (path === '/api/health' && request.method === 'GET') {
      const payload = await buildArrivalsPayload(env, { forceDemo });
      const knownMap = parseKnownIds(env.KNOWN_CQ400_IDS, cq400Seed);
      return json({
        ok: true,
        mode: payload.mode,
        reason: payload.reason,
        hasKey: Boolean(String(env.MARTA_API_KEY ?? '').trim()),
        knownCq400Ids: [...knownMap.keys()],
        activeCq400Count: (payload.newTrains || []).filter((t) => t.status !== 'last_seen').length,
        timestamp: new Date(nowImpl()).toISOString(),
      }, 200, { 'Cache-Control': 'no-store' });
    }

    if (path === '/api/arrivals' && request.method === 'GET') {
      const payload = await buildArrivalsPayload(env, { forceDemo });
      return json(payload, 200, { 'Cache-Control': forceDemo ? 'no-store' : 'public, max-age=10' });
    }

    if (path === '/api/cq400' && request.method === 'GET') {
      const payload = await buildArrivalsPayload(env, { forceDemo });
      const trains = groupTrains(payload.rows, net);
      const byId = new Map(trains.map((t) => [t.trainId, t]));
      const knownMap = parseKnownIds(env.KNOWN_CQ400_IDS, cq400Seed);
      const active = (payload.newTrains || []).map((n) => {
        const live = byId.get(n.trainId) || null;
        return {
          ...n,
          next: live?.next ?? null,
          stops: live?.stops ?? [],
          lat: live?.lat ?? null,
          lon: live?.lon ?? null,
          dir: live?.dir ?? null,
          dest: live?.dest ?? n.lastDest ?? null,
          delaySec: live?.delaySec ?? 0,
        };
      });
      return json({
        mode: payload.mode,
        reason: payload.reason,
        fetchedAt: payload.fetchedAt,
        error: payload.error,
        fleet: cq400Seed?.fleet ?? null,
        knownTrains: [...knownMap.values()],
        corridorNotes: cq400Seed?.corridorNotes ?? null,
        trains: active,
      }, 200, { 'Cache-Control': forceDemo ? 'no-store' : 'public, max-age=10' });
    }

    if (path === '/api/new-train' && request.method === 'POST') {
      let body;
      try {
        body = await request.json();
      } catch {
        return json({ error: 'Invalid JSON body' }, 400);
      }
      const trainId = String(body?.trainId ?? '').trim();
      const line = String(body?.line ?? '').trim().toUpperCase();
      if (!VALID_ID.test(trainId)) {
        return json({ error: 'Invalid trainId' }, 400);
      }
      if (line && !VALID_LINE.test(line)) {
        return json({ error: 'Invalid line' }, 400);
      }

      const ip = request.headers.get('CF-Connecting-IP')
        || request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim()
        || 'local';
      const reporterHash = await hashClient(ip);
      const store = pickStore(env);
      const nowMs = nowImpl();
      const res = await store.addReport(trainId, line || null, reporterHash, nowMs);
      if (res.limited) {
        return json({ error: 'Rate limit exceeded. Try again later.' }, 429);
      }
      cache = { at: 0, payload: null };
      return json({
        ok: true,
        trainId,
        line: line || null,
        reports: res.count,
        confirmed: res.count >= CONFIRM_THRESHOLD,
      }, 200, { 'Cache-Control': 'no-store' });
    }

    return json({ error: 'Not found' }, 404);
  };
}
