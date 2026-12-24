import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { parseDelay, normalizeRows } from '../public/js/core/feed.js';
import { groupTrains } from '../public/js/core/trains.js';
import { arrivalsAt } from '../public/js/core/arrivals.js';
import { nudge } from '../public/js/core/nudge.js';
import { lineHealth } from '../public/js/core/health.js';
import { detours, activePlaces } from '../public/js/core/scenic.js';
import { isDaylight } from '../public/js/core/daylight.js';
import { metres, walkSeconds, snapToPath, pointAlong, pathLength } from '../public/js/core/geo.js';
import { stationById, stationByFeedName, nearestStations, linesAt } from '../public/js/core/network.js';
import { encodeShare, decodeShare } from '../public/js/core/share.js';
import { demoRows, demoNewTrains } from '../public/js/core/demo.js';
import { parseKnownIds, mergeNewTrains } from '../public/js/core/cq400.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const net = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/network.json'), 'utf8'));
const cq400Seed = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/cq400.json'), 'utf8'));
const walks = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/packs/walks.json'), 'utf8'));

test('parseDelay parses MARTA T<sec>S strings', () => {
  assert.equal(parseDelay('T582S'), 582);
  assert.equal(parseDelay('T-30S'), -30);
  assert.equal(parseDelay('T0S'), 0);
  assert.equal(parseDelay('invalid'), null);
  assert.equal(parseDelay(''), null);
});

test('normalizeRows cleans valid rows and rejects invalid positions/lines', () => {
  const rows = normalizeRows([
    {
      STATION: 'AIRPORT STATION',
      LINE: 'RED',
      DIRECTION: 'N',
      DESTINATION: 'North Springs',
      TRAIN_ID: '404',
      WAITING_SECONDS: '120',
      IS_REALTIME: 'true',
      DELAY: 'T45S',
      LATITUDE: '33.6408',
      LONGITUDE: '-84.4462',
    },
    {
      STATION: 'UNKNOWN STATION',
      LINE: 'RED',
      WAITING_SECONDS: '60',
    },
    {
      STATION: 'FIVE POINTS STATION',
      LINE: 'GOLD',
      DIRECTION: 'N',
      DESTINATION: 'Doraville',
      TRAIN_ID: '305',
      WAITING_SECONDS: '300',
      IS_REALTIME: 'true',
      LATITUDE: '0',
      LONGITUDE: '0',
    },
  ], net);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].trainId, '404');
  assert.equal(rows[0].delaySec, 45);
  assert.ok(rows[0].lat != null && rows[0].lon != null);
  assert.equal(rows[1].trainId, '305');
  assert.equal(rows[1].lat, null);
  assert.equal(rows[1].lon, null);
});

test('station lookups handle feed name variants and proximity', () => {
  assert.equal(stationByFeedName(net, 'FIVE POINTS STATION')?.id, 'five-points');
  assert.equal(stationByFeedName(net, 'five-points')?.id, 'five-points');
  assert.equal(stationById(net, 'lenox')?.name, 'Lenox');
  assert.ok(linesAt(net, 'five-points').length === 4);
  const near = nearestStations(net, { lat: 33.7539, lon: -84.3915 }, 2);
  assert.equal(near[0].station.id, 'five-points');
});

test('geo distance, snapping, and path interpolation behave consistently', () => {
  const fp = stationById(net, 'five-points');
  const mid = stationById(net, 'midtown');
  assert.ok(metres(fp, mid) > 2000 && metres(fp, mid) < 6000);
  assert.ok(walkSeconds(fp, mid) > 1000);
  const p = net.lines.RED.path;
  assert.ok(pathLength(p) > 20000);
  const snapped = snapToPath(p, mid);
  assert.ok(snapped.dist < 150);
  const pt = pointAlong(p, snapped.along);
  assert.ok(metres(pt, snapped) < 5);
});

test('nudge gives safe walking advice and never tells riders to run', () => {
  assert.equal(nudge({ waits: [30, 600], walkSec: 20 }).kind, 'board');
  const h = nudge({ waits: [310, 900], walkSec: 300, bufferSec: 45 });
  assert.equal(h.kind, 'hurry');
  assert.ok(h.paceFactor <= 1.35);
  assert.equal(nudge({ waits: [420], walkSec: 300, bufferSec: 45 }).kind, 'go');
  assert.equal(nudge({ waits: [600], walkSec: 300, bufferSec: 45 }).kind, 'time');
  assert.equal(nudge({ waits: [1000], walkSec: 300, bufferSec: 45 }).kind, 'stroll');
  assert.equal(nudge({ waits: [100], walkSec: 600, bufferSec: 45 }).kind, 'none');
});

test('arrivalsAt filters direction and sorts ascending', () => {
  const rows = [
    { stationId: 'midtown', dir: 'N', waitSec: 300 },
    { stationId: 'midtown', dir: 'N', waitSec: 60 },
    { stationId: 'midtown', dir: 'S', waitSec: 15 },
    { stationId: 'midtown', dir: 'N', waitSec: -45 },
  ];
  const res = arrivalsAt(rows, 'midtown', { dir: 'N' });
  assert.deepEqual(res.map((r) => r.waitSec), [60, 300]);
});

test('lineHealth detects 26-minute gap in simulated Gold southbound', () => {
  const now = Date.UTC(2026, 11, 24, 17, 0, 0);
  const rows = normalizeRows(demoRows(now, net), net);
  const health = lineHealth(rows, net);
  const goldS = health.find((h) => h.line === 'GOLD' && h.dir === 'S');
  assert.equal(goldS?.status, 'gap');
  assert.ok(goldS.worstGapSec >= 24 * 60);
});

test('groupTrains consolidates stops and attaches coordinates', () => {
  const now = Date.UTC(2026, 11, 24, 17, 0, 0);
  const rows = normalizeRows(demoRows(now, net), net);
  const trains = groupTrains(rows, net);
  const t404 = trains.find((t) => t.trainId === '404');
  const t305 = trains.find((t) => t.trainId === '305');
  assert.ok(t404, 'demo should include Red #404');
  assert.equal(t404.line, 'RED');
  assert.ok(t305, 'demo should include Gold #305');
  assert.equal(t305.line, 'GOLD');
});

test('demoNewTrains features #404 (Red), #305 (Gold), and #106 (Blue)', () => {
  const now = Date.UTC(2026, 11, 24, 17, 0, 0);
  const nt = demoNewTrains(now, net);
  assert.ok(nt.some((x) => x.trainId === '404' && x.source === 'known' && x.line === 'RED'));
  assert.ok(nt.some((x) => x.trainId === '305' && x.source === 'known' && x.line === 'GOLD'));
  assert.ok(nt.some((x) => x.trainId === '106' && x.source === 'riders' && x.line === 'BLUE'));
});

test('cq400 parseKnownIds and mergeNewTrains handle known IDs, 2-rider confirmation, and last-seen TTL', () => {
  const known = parseKnownIds('199', cq400Seed);
  assert.ok(known.has('404'));
  assert.ok(known.has('305'));
  assert.ok(known.has('199'));

  const lastSeenMap = new Map();
  const t0 = 1_700_000_000_000;
  const liveRows = [
    { live: true, trainId: '404', line: 'RED', stationId: 'midtown', dest: 'North Springs', waitSec: 120 },
    { live: true, trainId: '108', line: 'BLUE', stationId: 'decatur', dest: 'Indian Creek', waitSec: 90 },
    { live: true, trainId: '109', line: 'BLUE', stationId: 'ashby', dest: 'H.E. Holmes', waitSec: 60 },
  ];
  const reports = new Map([
    ['108', { line: 'BLUE', count: 2 }], // confirmed
    ['109', { line: 'BLUE', count: 1 }], // not yet confirmed
  ]);

  const first = mergeNewTrains({ knownIds: known, reports, rows: liveRows, lastSeenMap, nowMs: t0 });
  assert.deepEqual(first.map((x) => x.trainId), ['404', '108']);
  assert.equal(first[0].source, 'known');
  assert.equal(first[0].status, 'active');
  assert.equal(first[1].source, 'riders');
  assert.equal(first[1].status, 'active');

  // Drop 404 briefly from feed -> should appear as last_seen within 15 min
  const second = mergeNewTrains({ knownIds: known, reports, rows: [], lastSeenMap, nowMs: t0 + 5 * 60_000 });
  const retained = second.find((x) => x.trainId === '404');
  assert.equal(retained?.status, 'last_seen');
  assert.equal(retained?.lastStationId, 'midtown');

  // After 20 min -> should expire from last_seen
  const third = mergeNewTrains({ knownIds: known, reports, rows: [], lastSeenMap, nowMs: t0 + 20 * 60_000 });
  assert.equal(third.length, 0);
});

test('scenic detours, activePlaces, and daylight check work', () => {
  const km = stationById(net, 'king-memorial');
  const found = detours(walks.places, km, km, 30 * 60);
  assert.ok(found.length > 0);
  assert.ok(found.some((d) => d.place.id === 'oakland-cemetery'));
  const dated = [
    { id: 'past', from: '2020-01-01', until: '2020-01-02' },
    { id: 'future', from: '2099-01-01', until: '2099-01-02' },
    { id: 'always' },
  ];
  assert.deepEqual(activePlaces(dated, Date.UTC(2026, 11, 24, 17, 0, 0)).map((p) => p.id), ['always']);
  assert.equal(isDaylight(Date.UTC(2026, 11, 24, 17, 0, 0)), true);  // Noon EST
  assert.equal(isDaylight(Date.UTC(2026, 11, 24, 6, 0, 0)), false);  // 1 AM EST
});

test('share encode/decode validates inputs safely', () => {
  const hash = encodeShare({ trainId: '404', line: 'RED', stationId: 'midtown' });
  assert.equal(hash, '#train=404&line=RED&at=midtown');
  assert.deepEqual(decodeShare(hash), { trainId: '404', line: 'RED', stationId: 'midtown' });
  assert.deepEqual(decodeShare('#train=<script>&line=PURPLE&at=bad!'), { trainId: null, line: null, stationId: null });
});
