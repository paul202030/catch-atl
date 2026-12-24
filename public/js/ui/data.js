// Gets data into the page. Live data comes only from our own proxy (/api/arrivals).
// Falls back cleanly to local deterministic simulation on pure static hosts or <html data-demo>.
import { normalizeRows } from '../core/feed.js';

const localDemo = document.documentElement.hasAttribute('data-demo');
export let canReport = !localDemo;
export const pollMs = localDemo ? 5000 : 15000;

async function buildStaticDemo(net, reason = 'static_preview') {
  const { demoRows, demoNewTrains } = await import('../core/demo.js');
  const now = Date.now();
  return {
    mode: 'demo',
    reason,
    fetchedAt: new Date(now).toISOString(),
    rows: normalizeRows(demoRows(now, net), net),
    newTrains: demoNewTrains(now, net),
    knownIds: ['404', '305'],
    error: null,
  };
}

export async function getArrivals(net) {
  if (localDemo) return buildStaticDemo(net, 'static_preview');
  const qs = new URLSearchParams(location.search).get('demo') === '1' ? '?demo=1' : '';
  try {
    const res = await fetch(`api/arrivals${qs}`, { signal: AbortSignal.timeout(12000) });
    if (res.status === 404) {
      canReport = false;
      return buildStaticDemo(net, 'static_preview');
    }
    if (!res.ok) throw new Error('The train service did not answer');
    const data = await res.json();
    canReport = true;
    return data;
  } catch {
    canReport = false;
    return buildStaticDemo(net, 'static_preview');
  }
}

export async function getJSON(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error('Could not load ' + path);
  return res.json();
}

export async function reportNewTrain(trainId, line) {
  const res = await fetch('api/new-train', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trainId, line }),
  });
  if (res.ok) {
    const body = await res.json().catch(() => ({}));
    if (body.confirmed) return `Confirmed! Train #${trainId} now has the CQ400 star (${body.reports} rider reports).`;
    return `Thanks. Train #${trainId} gets the star once a second rider confirms.`;
  }
  if (res.status === 429) return 'You have already reported a few. Try again later.';
  if (res.status === 501) return 'Rider reports are not switched on here yet.';
  return 'That report did not go through.';
}
