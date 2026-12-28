// Node.js 22 server for Catch ATL.
// Reads optional .env file, serves ./public static files, and routes /api/* to worker/proxy.js.
// When FIRESTORE_DATABASE_ID (or firebase-applet-config.json) is present in a Google Cloud runtime,
// rider CQ400 sightings and rate limits persist in Firestore via firebase-admin.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createProxyHandler } from './worker/proxy.js';

const gzipAsync = promisify(zlib.gzip);
const COMPRESSIBLE_RE = /^(text\/|application\/(json|javascript)|image\/svg\+xml)/i;

async function sendBody(req, res, status, headers, buf) {
  const outHeaders = { ...headers };
  const ct = outHeaders['content-type'] || outHeaders['Content-Type'] || '';
  const ae = String(req.headers['accept-encoding'] || '');
  if (buf.length > 512 && COMPRESSIBLE_RE.test(ct) && /\bgzip\b/i.test(ae)) {
    const gz = await gzipAsync(buf, { level: 6 });
    delete outHeaders['content-length'];
    delete outHeaders['Content-Length'];
    outHeaders['Content-Encoding'] = 'gzip';
    outHeaders['Vary'] = 'Accept-Encoding';
    res.writeHead(status, outHeaders);
    res.end(gz);
    return;
  }
  res.writeHead(status, outHeaders);
  res.end(buf);
}

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const REPORT_WINDOW_MS = 6 * 60 * 60 * 1000;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const RATE_LIMIT_MAX = 5;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.txt': 'text/plain; charset=utf-8',
};

async function loadDotEnv() {
  try {
    const raw = await fs.readFile(path.join(ROOT, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq < 1) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in process.env)) process.env[key] = val;
    }
  } catch {
    // .env is optional
  }
}

async function initFirestoreStore() {
  let fileCfg = {};
  try {
    fileCfg = JSON.parse(await fs.readFile(path.join(ROOT, 'firebase-applet-config.json'), 'utf8'));
  } catch {
    // Optional local config
  }
  const databaseId = process.env.FIRESTORE_DATABASE_ID || fileCfg.firestoreDatabaseId || '';
  const projectId = process.env.GOOGLE_CLOUD_PROJECT || process.env.GCLOUD_PROJECT || fileCfg.projectId || '';
  const inCloud = Boolean(process.env.K_SERVICE || process.env.GOOGLE_CLOUD_PROJECT || process.env.GOOGLE_APPLICATION_CREDENTIALS);
  if (!databaseId || !projectId || !inCloud) return null;

  try {
    const { initializeApp, getApps } = await import('firebase-admin/app');
    const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
    const app = getApps().length ? getApps()[0] : initializeApp({ projectId });
    const db = getFirestore(app, databaseId);

    return {
      async addReport(trainId, line, reporterHash, nowMs) {
        const rateRef = db.collection('cq400_rate_limits').doc(reporterHash);
        const rateSnap = await rateRef.get();
        const prevTs = Array.isArray(rateSnap.data()?.timestamps) ? rateSnap.data().timestamps : [];
        const recent = prevTs.filter((t) => typeof t === 'number' && nowMs - t < RATE_LIMIT_WINDOW_MS);
        if (recent.length >= RATE_LIMIT_MAX) {
          return { limited: true, count: 0 };
        }
        recent.push(nowMs);
        await rateRef.set({
          timestamps: recent,
          updatedAt: FieldValue.serverTimestamp(),
        });

        const reportRef = db.collection('cq400_reports').doc(trainId);
        const reportSnap = await reportRef.get();
        const existing = reportSnap.exists ? reportSnap.data() : {};
        const reporters = {};
        for (const [h, ts] of Object.entries(existing.reporters || {})) {
          if (typeof ts === 'number' && nowMs - ts <= REPORT_WINDOW_MS) {
            reporters[h] = ts;
          }
        }
        reporters[reporterHash] = nowMs;
        await reportRef.set({
          trainId,
          line: line || existing.line || null,
          reporters,
          updatedAt: FieldValue.serverTimestamp(),
        });
        return { limited: false, count: Object.keys(reporters).length };
      },

      async getReports(nowMs) {
        const out = new Map();
        const snap = await db.collection('cq400_reports').limit(100).get();
        for (const doc of snap.docs) {
          const data = doc.data() || {};
          const activeCount = Object.values(data.reporters || {}).filter(
            (ts) => typeof ts === 'number' && nowMs - ts <= REPORT_WINDOW_MS,
          ).length;
          if (activeCount > 0) {
            out.set(doc.id, { line: data.line || null, count: activeCount });
          }
        }
        return out;
      },
    };
  } catch (err) {
    console.warn('Firestore store unavailable, using in-memory store:', err?.message || err);
    return null;
  }
}

await loadDotEnv();

const net = JSON.parse(await fs.readFile(path.join(PUBLIC, 'data/network.json'), 'utf8'));
const cq400Seed = JSON.parse(await fs.readFile(path.join(PUBLIC, 'data/cq400.json'), 'utf8'));
const storeOverride = await initFirestoreStore();
const handleApi = createProxyHandler({ net, cq400Seed, storeOverride });

const env = {
  MARTA_API_KEY: process.env.MARTA_API_KEY || '',
  KNOWN_CQ400_IDS: process.env.KNOWN_CQ400_IDS || '404,305',
};

function safeResolve(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const rel = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const full = path.resolve(PUBLIC, rel);
  if (!full.startsWith(PUBLIC + path.sep) && full !== PUBLIC) return null;
  return full;
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host || '127.0.0.1';
    const url = new URL(req.url || '/', `http://${host}`);

    if (url.pathname.startsWith('/api/')) {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v != null) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
      }
      if (!headers.has('x-forwarded-for') && req.socket.remoteAddress) {
        headers.set('x-forwarded-for', req.socket.remoteAddress);
      }
      let body = undefined;
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        const chunks = [];
        for await (const c of req) chunks.push(c);
        body = Buffer.concat(chunks);
      }
      const webReq = new Request(url.toString(), { method: req.method, headers, body });
      const webRes = await handleApi(webReq, env);
      const buf = Buffer.from(await webRes.arrayBuffer());
      await sendBody(req, res, webRes.status, Object.fromEntries(webRes.headers.entries()), buf);
      return;
    }

    let filePath = safeResolve(url.pathname);
    if (!filePath) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }

    let stat = await fs.stat(filePath).catch(() => null);
    if (stat?.isDirectory()) {
      filePath = path.join(filePath, 'index.html');
      stat = await fs.stat(filePath).catch(() => null);
    }
    if (!stat?.isFile()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const content = await fs.readFile(filePath);
    await sendBody(req, res, 200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300',
    }, content);
  } catch {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal server error');
  }
});

const port = Number(process.env.PORT || 8080);
const bindHost = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
server.listen(port, bindHost, () => {
  const hasKey = Boolean(env.MARTA_API_KEY);
  console.log(`Catch ATL running on http://localhost:${port} (${hasKey ? 'MARTA key loaded' : 'demo mode — no MARTA_API_KEY set'}${storeOverride ? ', shared store active' : ''})`);
});
