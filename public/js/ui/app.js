// Ties the page together: state, polling and rendering. All decisions live in js/core.
import { stationById, nearestStations, linesAt } from '../core/network.js';
import { walkSeconds } from '../core/geo.js';
import { arrivalsAt } from '../core/arrivals.js';
import { groupTrains } from '../core/trains.js';
import { nudge } from '../core/nudge.js';
import { lineHealth } from '../core/health.js';
import { detours, activePlaces } from '../core/scenic.js';
import { isDaylight } from '../core/daylight.js';
import { encodeShare, decodeShare } from '../core/share.js';
import { getArrivals, getJSON, reportNewTrain, canReport, pollMs } from './data.js';
import { createMap } from './map.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const cap = (l) => l[0] + l.slice(1).toLowerCase();
const mins = (s) => Math.max(0, Math.floor(s / 60));
const wait = (s) => (s < 45 ? 'Now' : s < 90 ? '1 min' : `${Math.round(s / 60)} min`);
const DIR = { N: 'Northbound', S: 'Southbound', E: 'Eastbound', W: 'Westbound' };
const FIELD = { RED: ['#b51c25', '#fff'], GOLD: ['#e2b130', '#16181a'], BLUE: ['#005f94', '#fff'], GREEN: ['#00703a', '#fff'] };
const PACKS = ['data/packs/walks.json']; // add a pack: drop the file in and list it here

let saved = {};
try { saved = JSON.parse(localStorage.getItem('catch') || '{}'); } catch { /* storage is optional */ }
const askShow = new URLSearchParams(location.search).get('show'); // ?show=all or ?show=new overrides the saved choice
const st = { show: (askShow || saved.show) === 'all' ? 'all' : 'new', station: saved.station || 'five-points', dir: saved.dir || 'S', line: saved.line || '', walk: saved.walk ?? 5, me: null, data: null, at: 0, open: null, friend: null };
const keep = () => { try { localStorage.setItem('catch', JSON.stringify({ show: st.show, station: st.station, dir: st.dir, line: st.line, walk: st.walk })); } catch { /* fine */ } };

let net, map, places = [];
// Rows aged by the seconds since we got them, so countdowns run between polls.
const age = () => (Date.now() - st.at) / 1000;
const rowsNow = () => (st.data?.rows || []).map((r) => (r.waitSec == null ? r : { ...r, waitSec: r.waitSec - age() }));
const newIds = () => new Set((st.data?.newTrains || []).map((t) => t.trainId));
const station = () => stationById(net, st.station);
const walkSec = () => (st.me ? walkSeconds(st.me, station()) : st.walk * 60);
const last = {};
function put(id, html) { // only touch the page when something changed; keep keyboard focus
  if (last[id] === html) return; last[id] = html;
  const f = document.activeElement?.id; $(id).innerHTML = html; if (f && !document.activeElement?.id) $(f)?.focus();
}

function dirsHere() {
  const out = new Set();
  for (const l of linesAt(net, st.station)) for (const d of net.lines[l].axis === 'NS' ? 'NS' : 'EW') out.add(d);
  return [...out];
}

// Lines leaving this station in the chosen direction, and arrivals after the rider's line choice.
const linesDir = () => linesAt(net, st.station).filter((l) => (net.lines[l].axis === 'NS' ? 'NS' : 'EW').includes(st.dir));
const mineAt = (rows) => arrivalsAt(rows, st.station, { dir: st.dir }).filter((r) => r.waitSec != null && (!st.line || r.line === st.line));

function renderHero() {
  const all = mineAt(rowsNow());
  const n = nudge({ waits: all.map((r) => r.waitSec), walkSec: walkSec() });
  const r = all[n.index], w = walkSec(), easy = all.find((x) => x.waitSec >= w + 45);
  const [field, on] = FIELD[r?.line] || ['#16181a', '#fff'];
  $('hero').style.setProperty('--field', field); $('hero').style.setProperty('--on', on);
  let big = 'No train to catch', why = st.data ? 'Nothing is listed in this direction right now. Try the other direction or check the line below.' : 'Loading';
  if (all.length && n.kind === 'none') [big, why] = ['Too far for these', 'You would not reach any listed train on foot. Pick a closer station or wait for the next ones to be listed.'];
  if (r && n.kind !== 'none') {
    const train = `${cap(r.line)} to ${r.dest}`, src = r.live ? '' : ' This is a timetable time, the train is not being tracked.';
    const base = `${train} is ${r.waitSec < 45 ? 'at the platform' : `at the station in ${wait(r.waitSec)}`}.`;
    const walk = `Your walk takes ${Math.max(1, Math.round(w / 60))} min.`;
    if (n.kind === 'board') [big, why] = ['Get on', `${train} is here.`];
    if (n.kind === 'hurry') [big, why] = ['Walk a bit faster', `${base} About ${Math.max(5, Math.round((n.paceFactor - 1) * 100))}% quicker than your normal pace makes it. ${easy ? `Otherwise the next one you can make is in ${wait(easy.waitSec)}.` : ''}`];
    if (n.kind === 'go') [big, why] = [n.leaveInSec < 45 ? 'Leave now' : 'Leave in 1 min', `${base} ${walk}`];
    if (n.kind === 'time') [big, why] = [`Leave in ${mins(n.leaveInSec)} min`, `${base} ${walk}`];
    if (n.kind === 'stroll') [big, why] = [`${mins(n.leaveInSec)} min to spare`, `${base} ${walk} Take the long way.`];
    why += src;
  }
  if ($('verdict').textContent !== big) $('verdict').textContent = big;
  $('why').textContent = why;
  const span = Math.max(600, r ? r.waitSec * 1.15 : 0, w * 1.15), pos = (s) => `${Math.max(16, 100 - (Math.max(0, s) / span) * 84)}%`;
  $('race').hidden = !r; $('r-train').style.left = pos(r?.waitSec ?? span); $('r-you').style.left = pos(w);
  $('walk').textContent = `${Math.max(1, Math.round(w / 60))} min`; $('walk-label').textContent = st.me ? 'Your walk, from your location' : 'Your walk to the station';
  const fresh = newIds(), nextCq = all.find((x) => x.live && fresh.has(x.trainId));
  const cqBtn = $('hero-cq');
  if (cqBtn) {
    if (nextCq) {
      cqBtn.hidden = false;
      cqBtn.dataset.train = nextCq.trainId;
      cqBtn.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1l3.2 7.3 7.8.7-5.9 5.2 1.7 7.8L12 17.9 5.2 22l1.7-7.8L1 9l7.8-.7z"/></svg><span>New CQ400 <b>#${esc(nextCq.trainId)}</b> (${cap(nextCq.line)}) in ${wait(nextCq.waitSec)}</span><span class="cq-go" aria-hidden="true">Track &rarr;</span>`;
    } else {
      cqBtn.hidden = true;
      delete cqBtn.dataset.train;
    }
  }
  const mf = $('map-fresh');
  if (mf && st.data) {
    const s = Math.max(0, Math.round(age()));
    mf.textContent = st.data.mode === 'demo' ? 'Simulated feed' : s < 3 ? 'Updated just now' : `Updated ${s}s ago`;
  }
  return { ...n, waits: all.map((x) => x.waitSec) };
}

function renderDetour(n) {
  const here = station(), from = st.me || here;
  const demo = st.data?.mode === 'demo', light = isDaylight(Date.now());
  // First what fits before the train you can catch, then what fits if you let one go by.
  let pick = null, later = null;
  if ((light || demo) && n && ['go', 'time', 'stroll'].includes(n.kind)) {
    const open = activePlaces(places, Date.now());
    for (const [i, w] of n.waits.slice(n.index, n.index + 3).entries()) {
      pick = detours(open, from, here, w - walkSec() - 45)[0];
      if (pick) { later = i ? w : null; break; }
    }
  }
  $('detour-title').textContent = later ? 'Worth letting one go by' : 'You have time for this';
  $('detour').hidden = !pick; if (!pick) return;
  const p = pick.place, link = /^https:\/\//.test(p.source || '') ? ` <a href="${esc(p.source)}" rel="noopener" target="_blank">More about it</a>` : '';
  put('detour-body', `<p><b>${esc(p.name)}</b></p><p>${esc(p.blurb)}</p>${later ? `<p>Fits if you take the train in ${wait(later)}.</p>` : ''}<p class="src">Adds about ${Math.max(1, Math.round((pick.extraSec + (p.dwellSec || 0)) / 60))} min, including time to look. Walking time is an estimate.${light ? '' : ' Shown as if it were daytime because this is a demo. Real detours stop at sunset.'}${link}</p>`);
}

const row = ({ id, train, line, title, sub, time }) => `<li><button class="row" type="button" ${id ? `id="${esc(id)}"` : ''} ${train ? `data-train="${esc(train)}"` : 'disabled'}><span class="bar" style="background:${net.lines[line].color}"></span><span><b>${esc(title)}</b><small>${sub}</small></span><time>${esc(time)}</time></button></li>`;
const late = (s) => (s > 90 ? `, ${Math.round(s / 60)} min late` : '');

function renderLists() {
  const rows = rowsNow(), fresh = newIds(), trains = groupTrains(rows, net), byId = new Map(trains.map((t) => [t.trainId, t]));
  const here = mineAt(rows).slice(0, 6);
  $('arr-title').textContent = `${DIR[st.dir]} from ${station().name}`;
  put('arrivals', here.map((r, i) => row({ id: `a-${i}`, train: r.live ? r.trainId : null, line: r.line, title: r.dest, time: wait(r.waitSec), sub: `${fresh.has(r.trainId) ? '<span class="new">New train</span>, ' : ''}${r.live ? `${st.data.mode === 'demo' ? 'simulated' : 'live'}, train ${esc(r.trainId)}${late(r.delaySec)}` : 'timetable time, not tracked'}` })).join('') || '<li>No trains listed.</li>');

  const news = (st.data?.newTrains || []).map((n) => ({ n, t: byId.get(n.trainId) })).filter((x) => x.t || x.n.status === 'last_seen');
  put('new-list', news.map(({ n, t }) => {
    const how = n.source === 'known' ? 'known CQ400 ID' : n.source === 'riders' ? `confirmed by ${n.reports} riders` : n.source === 'demo' ? 'simulated' : 'from the train feed';
    if (!t) {
      const lastSt = n.lastStationId ? stationById(net, n.lastStationId)?.name : 'unknown station';
      const lineKey = n.line && net.lines[n.line] ? n.line : 'GOLD';
      return row({ id: `n-${n.trainId}`, train: null, line: lineKey, title: `#${n.trainId} · Last seen near ${lastSt}`, sub: `${cap(lineKey)}${n.lastDest ? ` to ${esc(n.lastDest)}` : ''}, ${how} (briefly dropped from feed)`, time: '—' });
    }
    const mine = t.stops.find((s) => s.stationId === st.station);
    return row({ id: `n-${n.trainId}`, train: t.trainId, line: t.line, title: `#${t.trainId} · ${t.next.waitSec < 45 ? 'At' : 'Next stop'} ${stationById(net, t.next.stationId).name}`, sub: `${cap(t.line)} to ${esc(t.dest)}, ${how}`, time: mine ? wait(mine.waitSec) : '' });
  }).join('') || '<li class="src">None spotted right now. On one? Tap your train in the list and report it.</li>');

  put('health', lineHealth(rows, net).map((h) => {
    const at = h.atStationId && stationById(net, h.atStationId)?.name;
    const text = { ok: 'Trains running', gap: `${Math.round(h.worstGapSec / 60)} min gap at ${at}. Expect a fuller train.`, nolive: 'Timetable only, no live trains', quiet: 'No trains listed' }[h.status];
    return `<li><span>${cap(h.line)} ${DIR[h.dir].toLowerCase()}</span><span class="${h.status === 'ok' ? 'src' : 'warn'}">${esc(text)}</span></li>`;
  }).join(''));
  // By default the map shows only the new CQ400 trains; "All trains" brings back everything.
  const onlyNew = st.show === 'new', lost = onlyNew ? news.filter((x) => !x.t).map((x) => x.n) : [];
  const drawn = onlyNew ? trains.filter((t) => fresh.has(t.trainId)) : trains;
  map.trains(drawn, fresh, lost);
  $('map-title').textContent = onlyNew ? 'New trains on the map' : 'Every live train';
  const none = onlyNew && !drawn.some((t) => t.lat != null) && !lost.length;
  $('map-empty').hidden = !none;
  if (none) $('map-empty').innerHTML = st.data?.reason === 'service_closed'
    ? '<b>Trains are resting overnight</b>The new trains show up here once service starts.'
    : '<b>No new trains on the line right now</b>They may be in the yard. Tap “All trains” to see everything running.';

  const f = st.friend && byId.get(st.friend.trainId);
  const old = st.data && Date.now() - Date.parse(st.data.fetchedAt) > 60000;
  let note = st.error || st.data?.error || (old ? 'These times are more than a minute old.' : '');
  if (!note && st.friend) {
    const s = st.friend.stationId && f?.stops.find((x) => x.stationId === st.friend.stationId);
    note = f ? `Your friend's train ${f.trainId} (${cap(f.line)} to ${f.dest}): ${f.next.waitSec < 45 ? 'at' : 'next stop'} ${stationById(net, f.next.stationId).name}${s ? `, ${stationById(net, s.stationId).name} in ${wait(s.waitSec)}` : ''}.` : `Your friend's train ${st.friend.trainId} is not in the live feed right now.`;
  }
  $('notice').hidden = !note; $('notice').textContent = note;
  const demo = st.data?.mode === 'demo';
  const modeLabel = !st.data
    ? 'No data'
    : !demo
      ? st.data.reason === 'service_closed'
        ? 'Live · Overnight'
        : 'Live'
      : st.data.reason === 'key_pending'
        ? 'Simulated · key activating'
        : 'Demo data';
  $('mode').textContent = modeLabel;
  $('mode').className = st.data ? (demo ? 'demo' : st.error || st.data.error ? '' : 'live') : '';
  if (st.open) fillSheet(byId.get(st.open));
}

function fillSheet(t) {
  if (!t) { $('sheet-body').textContent = 'This train has left the live feed.'; return; }
  $('sheet-title').textContent = `${newIds().has(t.trainId) ? 'New CQ400' : 'Train'} #${t.trainId}, ${cap(t.line)} to ${t.dest}`;
  put('sheet-body', `<p class="src">${t.approx ? 'Position estimated from its next stop' : st.data.mode === 'demo' ? 'Simulated position' : 'Live position'}${late(t.delaySec)}</p><ul>${t.stops.map((s) => `<li><span>${esc(stationById(net, s.stationId).name)}</span><b>${wait(s.waitSec)}</b></li>`).join('')}</ul>`);
  $('report').hidden = !canReport || newIds().has(t.trainId); st.openTrain = t;
}
function openTrain(id) { st.open = id; $('sheet-msg').textContent = ''; last['sheet-body'] = null; renderLists(); if (!$('sheet').open) $('sheet').showModal(); }

function renderPick() {
  const ds = dirsHere(); if (!ds.includes(st.dir)) st.dir = ds[0];
  const ls = linesDir(); if (!ls.includes(st.line)) st.line = '';
  put('dirs', ds.map((d) => `<button type="button" id="d-${d}" data-dir="${d}" aria-pressed="${d === st.dir}">${DIR[d]}</button>`).join(''));
  $('lines').hidden = ls.length < 2;
  put('lines', ['', ...ls].map((l) => `<button type="button" id="l-${l || 'any'}" data-line="${l}" aria-pressed="${l === st.line}">${l ? `${cap(l)} only` : 'Any line'}</button>`).join(''));
  $('station').value = st.station; map.station(station()); keep(); all();
}
const all = () => { const n = renderHero(); renderDetour(n); renderLists(); };

async function poll() {
  if (!document.hidden) {
    try { st.data = await getArrivals(net); st.at = Date.now(); st.error = ''; } catch { st.error = 'Cannot reach live train data. Check station signs.'; if (age() > 90 && st.data) st.data = { ...st.data, rows: [] }; }
    all();
  }
}

async function start() {
  net = await getJSON('data/network.json');
  map = createMap($('map'), net, openTrain, (id) => { st.station = id; renderPick(); });
  $('station').innerHTML = [...net.stations].sort((a, b) => a.name.localeCompare(b.name)).map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('');
  if (!station()) st.station = 'five-points';
  const shared = decodeShare(location.hash); if (shared?.trainId) st.friend = shared;
  $('station').onchange = (e) => { st.station = e.target.value; renderPick(); };
  $('dirs').onclick = (e) => { const d = e.target.closest('[data-dir]')?.dataset.dir; if (d) { st.dir = d; renderPick(); } };
  $('lines').onclick = (e) => { const b = e.target.closest('[data-line]'); if (b) { st.line = b.dataset.line; renderPick(); } };
  const step = (by) => { st.walk = Math.min(60, Math.max(1, Math.round(walkSec() / 60) + by)); st.me = null; keep(); all(); };
  $('less').onclick = () => step(-1); $('more').onclick = () => step(1);
  $('locate').onclick = () => {
    $('locate').textContent = 'Finding';
    const done = (t) => { $('locate').textContent = t; };
    if (!navigator.geolocation) return done('Not available');
    navigator.geolocation.getCurrentPosition((p) => {
      const at = { lat: p.coords.latitude, lon: p.coords.longitude }, [near] = nearestStations(net, at, 1);
      if (near.metres > 30000) return done('Not in Atlanta');
      st.me = at; st.station = near.station.id; map.me(at); done('Nearest'); renderPick();
    }, () => done('No location'), { maximumAge: 30000, timeout: 10000 });
  };
  const showBtns = () => { for (const b of $('show').children) b.setAttribute('aria-pressed', b.dataset.show === st.show); };
  showBtns();
  $('show').onclick = (e) => { const v = e.target.closest('[data-show]')?.dataset.show; if (!v) return; st.show = v; showBtns(); keep(); renderLists(); };
  $('zoom').onclick = (e) => { const z = e.target.dataset.z; if (!z) return; for (const b of $('zoom').children) b.setAttribute('aria-pressed', b === e.target); map.zoom(z); };
  document.addEventListener('click', (e) => { const t = e.target.closest('[data-train]')?.dataset.train; if (t) openTrain(t); });
  $('close').onclick = () => $('sheet').close(); $('sheet').onclose = () => { st.open = null; };
  $('share').onclick = async () => {
    const t = st.openTrain; if (!t) return;
    if (!canReport) { $('sheet-msg').textContent = 'On the live site this sends a friend a link that follows your train.'; return; }
    const url = location.origin + location.pathname + encodeShare({ trainId: t.trainId, line: t.line, stationId: st.station });
    const text = `I'm on ${cap(t.line)} train ${t.trainId} to ${t.dest}. Follow it here:`;
    try { if (navigator.share) { await navigator.share({ text, url }); return; } } catch (e) { if (e.name === 'AbortError') return; }
    try { await navigator.clipboard.writeText(`${text} ${url}`); $('sheet-msg').textContent = 'Link copied.'; } catch { $('sheet-msg').textContent = url; }
  };
  $('report').onclick = async () => { const t = st.openTrain; if (!t) return; try { $('sheet-msg').textContent = await reportNewTrain(t.trainId, t.line); } catch { $('sheet-msg').textContent = 'That report did not go through.'; } };
  renderPick();
  await poll(); setInterval(poll, pollMs); setInterval(() => { if (!document.hidden && st.data) renderHero(); }, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) poll(); });
  for (const p of PACKS) getJSON(p).then((pack) => { places = places.concat(pack.places); all(); }).catch(() => {});
  if ('serviceWorker' in navigator && canReport) navigator.serviceWorker.register('sw.js').catch(() => {});
}
start().catch(() => { $('verdict').textContent = 'Could not load'; $('why').textContent = 'Check your connection and reload.'; });
