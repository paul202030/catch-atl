import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createProxyHandler } from '../worker/proxy.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const net = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/network.json'), 'utf8'));
const cq400Seed = JSON.parse(await fs.readFile(path.join(ROOT, 'public/data/cq400.json'), 'utf8'));

test('GET /api/arrivals falls back to demo when no API key is configured', async () => {
  const handler = createProxyHandler({ net, cq400Seed, nowImpl: () => Date.UTC(2026, 11, 24, 17, 0, 0) });
  const res = await handler(new Request('http://localhost/api/arrivals'), {});
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.mode, 'demo');
  assert.equal(body.reason, 'no_key');
  assert.ok(body.rows.length > 0);
  assert.ok(body.newTrains.some((t) => t.trainId === '404'));
  assert.ok(body.newTrains.some((t) => t.trainId === '305'));
});

test('GET /api/arrivals falls back to demo with reason=key_pending on HTTP 400 Invalid API Key', async () => {
  const fakeFetch = async () => new Response(JSON.stringify({ ErrorCode: '400', ErrorDetails: 'Invalid API Key' }), { status: 400 });
  const handler = createProxyHandler({ net, cq400Seed, fetchImpl: fakeFetch, nowImpl: () => Date.UTC(2026, 11, 24, 17, 0, 0) });
  const res = await handler(new Request('http://localhost/api/arrivals'), { MARTA_API_KEY: 'dummy-pending-key' });
  const body = await res.json();
  assert.equal(body.mode, 'demo');
  assert.equal(body.reason, 'key_pending');
});

test('GET /api/arrivals serves live MARTA data and caches for 12s', async () => {
  let calls = 0;
  const fakeRows = [
    {
      STATION: 'MIDTOWN STATION',
      LINE: 'RED',
      DIRECTION: 'N',
      DESTINATION: 'North Springs',
      TRAIN_ID: '404',
      WAITING_SECONDS: '95',
      IS_REALTIME: 'true',
      DELAY: 'T0S',
      LATITUDE: '33.781',
      LONGITUDE: '-84.386',
    },
  ];
  const fakeFetch = async () => {
    calls++;
    return new Response(JSON.stringify(fakeRows), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };

  let now = Date.UTC(2026, 11, 24, 17, 0, 0);
  const handler = createProxyHandler({ net, cq400Seed, fetchImpl: fakeFetch, nowImpl: () => now });
  const r1 = await (await handler(new Request('http://localhost/api/arrivals'), { MARTA_API_KEY: 'fake-live-key' })).json();
  assert.equal(r1.mode, 'live');
  assert.equal(r1.newTrains[0].trainId, '404');
  assert.equal(r1.newTrains[0].source, 'known');
  assert.equal(calls, 1);

  // Within 12s TTL -> cache hit
  now += 5000;
  await handler(new Request('http://localhost/api/arrivals'), { MARTA_API_KEY: 'fake-live-key' });
  assert.equal(calls, 1);

  // After TTL -> upstream called again
  now += 10000;
  await handler(new Request('http://localhost/api/arrivals'), { MARTA_API_KEY: 'fake-live-key' });
  assert.equal(calls, 2);
});

test('POST /api/new-train requires 2 distinct reporters and enforces rate limits', async () => {
  const fakeRows = [
    {
      STATION: 'DECATUR STATION',
      LINE: 'BLUE',
      DIRECTION: 'E',
      DESTINATION: 'Indian Creek',
      TRAIN_ID: '112',
      WAITING_SECONDS: '120',
      IS_REALTIME: 'true',
      DELAY: 'T0S',
      LATITUDE: '33.774',
      LONGITUDE: '-84.297',
    },
  ];
  const fakeFetch = async () => new Response(JSON.stringify(fakeRows), { status: 200 });
  const handler = createProxyHandler({ net, cq400Seed, fetchImpl: fakeFetch, nowImpl: () => Date.UTC(2026, 11, 24, 17, 0, 0) });

  const rep1 = await (await handler(new Request('http://localhost/api/new-train', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.1' },
    body: JSON.stringify({ trainId: '112', line: 'BLUE' }),
  }), { MARTA_API_KEY: 'fake-live-key' })).json();
  assert.equal(rep1.reports, 1);
  assert.equal(rep1.confirmed, false);

  const rep2 = await (await handler(new Request('http://localhost/api/new-train', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.2' },
    body: JSON.stringify({ trainId: '112', line: 'BLUE' }),
  }), { MARTA_API_KEY: 'fake-live-key' })).json();
  assert.equal(rep2.reports, 2);
  assert.equal(rep2.confirmed, true);

  // Confirm it now shows in /api/cq400
  const cq = await (await handler(new Request('http://localhost/api/cq400'), { MARTA_API_KEY: 'fake-live-key' })).json();
  assert.ok(cq.trains.some((t) => t.trainId === '112' && t.source === 'riders'));

  // Rate limit same IP after 5 requests
  let lastStatus = 200;
  for (let i = 0; i < 6; i++) {
    const r = await handler(new Request('http://localhost/api/new-train', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '10.0.0.9' },
      body: JSON.stringify({ trainId: '115', line: 'BLUE' }),
    }), {});
    lastStatus = r.status;
  }
  assert.equal(lastStatus, 429);
});

test('GET /api/health never leaks the API key', async () => {
  const secret = 'never-leak-this-secret-value';
  const fakeFetch = async () => new Response('', { status: 400 });
  const handler = createProxyHandler({ net, cq400Seed, fetchImpl: fakeFetch });
  const text = await (await handler(new Request('http://localhost/api/health'), { MARTA_API_KEY: secret })).text();
  assert.equal(text.includes(secret), false);
  const body = JSON.parse(text);
  assert.equal(body.ok, true);
  assert.equal(body.hasKey, true);
  assert.ok(body.knownCq400Ids.includes('404'));
  assert.ok(body.knownCq400Ids.includes('305'));
});

test('GET /api/arrivals detects MARTA overnight DevelopersRailElement 500 as service_closed', async () => {
  const errPayload = {
    ErrorCode: '500',
    ErrorMessage: 'Internal server error',
    ErrorDetails: "An error occurred while converting json to xml: Target element 'DevelopersRailElement' is not nillable, but input member/item in JSON has value 'null'.",
  };
  const fakeFetch = async () => new Response(JSON.stringify(errPayload), { status: 500 });
  const handler = createProxyHandler({ net, cq400Seed, fetchImpl: fakeFetch, nowImpl: () => Date.UTC(2026, 11, 24, 10, 0, 0) });

  const body = await (await handler(new Request('http://localhost/api/arrivals'), { MARTA_API_KEY: 'live-key' })).json();
  assert.equal(body.mode, 'live');
  assert.equal(body.reason, 'service_closed');
  assert.deepEqual(body.rows, []);
  assert.deepEqual(body.newTrains, []);

  // ?demo=1 still lets overnight visitors preview simulated trains
  const demo = await (await handler(new Request('http://localhost/api/arrivals?demo=1'), { MARTA_API_KEY: 'live-key' })).json();
  assert.equal(demo.mode, 'demo');
  assert.equal(demo.reason, 'forced_demo');
  assert.ok(demo.rows.length > 0);
});

test('createProxyHandler uses storeOverride when provided', async () => {
  const fakeStore = {
    calledAdd: 0,
    async addReport() { this.calledAdd++; return { limited: false, count: 2 }; },
    async getReports() { return new Map([['120', { line: 'BLUE', count: 2 }]]); },
  };
  const fakeRows = [
    {
      STATION: 'FIVE POINTS STATION',
      LINE: 'BLUE',
      DIRECTION: 'W',
      DESTINATION: 'H.E. Holmes',
      TRAIN_ID: '120',
      WAITING_SECONDS: '45',
      IS_REALTIME: 'true',
      DELAY: 'T0S',
      LATITUDE: '33.7539',
      LONGITUDE: '-84.3915',
    },
  ];
  const fakeFetch = async () => new Response(JSON.stringify(fakeRows), { status: 200 });
  const handler = createProxyHandler({ net, cq400Seed, storeOverride: fakeStore, fetchImpl: fakeFetch });

  const res = await (await handler(new Request('http://localhost/api/new-train', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trainId: '120', line: 'BLUE' }),
  }), { MARTA_API_KEY: 'live-key' })).json();
  assert.equal(fakeStore.calledAdd, 1);
  assert.equal(res.confirmed, true);

  const cq = await (await handler(new Request('http://localhost/api/cq400'), { MARTA_API_KEY: 'live-key' })).json();
  assert.ok(cq.trains.some((t) => t.trainId === '120' && t.source === 'riders'));
});
