import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = async (rel) => JSON.parse(await fs.readFile(path.join(ROOT, rel), 'utf8'));

test('network.json has valid stations and rail lines', async () => {
  const net = await readJson('public/data/network.json');
  assert.ok(Array.isArray(net.stations) && net.stations.length >= 38);
  const ids = new Set(net.stations.map((s) => s.id));
  assert.equal(ids.size, net.stations.length, 'station IDs must be unique');
  for (const s of net.stations) {
    assert.ok(s.lat > 33.5 && s.lat < 34.1, `lat in Atlanta range for ${s.id}`);
    assert.ok(s.lon < -84.1 && s.lon > -84.7, `lon in Atlanta range for ${s.id}`);
    assert.ok(Array.isArray(s.feedNames) && s.feedNames.length > 0);
  }
  for (const [line, info] of Object.entries(net.lines)) {
    assert.ok(['NS', 'EW', 'WE'].includes(info.axis), `valid axis for ${line}`);
    assert.ok(info.path.length >= 2, `path for ${line}`);
    for (const sid of info.stations) {
      assert.ok(ids.has(sid), `line ${line} station ${sid} must exist`);
    }
  }
});

test('cq400.json seeds #404 (Red) and #305 (Gold) with valid schema', async () => {
  const net = await readJson('public/data/network.json');
  const cq = await readJson('public/data/cq400.json');
  assert.equal(cq.fleet.ordered, 56);
  const t404 = cq.knownTrains.find((t) => t.trainId === '404');
  const t305 = cq.knownTrains.find((t) => t.trainId === '305');
  assert.equal(t404?.line, 'RED');
  assert.equal(t305?.line, 'GOLD');
  for (const t of cq.knownTrains) {
    assert.ok(/^[0-9A-Za-z-]{1,12}$/.test(t.trainId));
    assert.ok(t.line in net.lines);
  }
});

test('walks.json places reference existing stations and valid coordinates', async () => {
  const net = await readJson('public/data/network.json');
  const ids = new Set(net.stations.map((s) => s.id));
  const walks = await readJson('public/data/packs/walks.json');
  assert.ok(Array.isArray(walks.places) && walks.places.length > 0);
  const allowedKinds = new Set(['park', 'art', 'view', 'landmark', 'path']);
  for (const p of walks.places) {
    assert.ok(ids.has(p.near), `walk ${p.id} near station ${p.near} must exist`);
    assert.ok(allowedKinds.has(p.kind), `valid kind for ${p.id}`);
    assert.ok(p.lat > 33.5 && p.lat < 34.1);
    assert.ok(p.lon < -84.1 && p.lon > -84.7);
  }
});
