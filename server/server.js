'use strict';
// Home Screen War: one shared rope, two counters. Node 22, no dependencies.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = Number(process.env.PORT) || 8080;
const DATA_DIR = process.env.DATA_DIR || '/data';
const FILE = path.join(DATA_DIR, 'state.json');
const TEAMS = ['ios', 'android'];
const HOUR = 3600000;
const BODY_CAP = 1024;
const BURST = 60; // pulls one address may send at once
const REFILL_MS = 20000; // then one more every 20 seconds
const MAX_IPS = 50000; // upper bound of the rate-limit map

// ---- state: two counters, today's pulls (UTC day) and the lead at the end of each of the last 24 hours
const state = { ios: 0, android: 0, day: '', today: { ios: 0, android: 0 }, hist: [] };

function loadState() {
  let raw;
  try {
    raw = fs.readFileSync(FILE, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') console.error('state read failed, starting at 0:', e.message);
    return;
  }
  try {
    const s = JSON.parse(raw);
    const n = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);
    state.ios = n(s.ios);
    state.android = n(s.android);
    state.day = typeof s.day === 'string' ? s.day : '';
    state.today = { ios: n(s.today?.ios), android: n(s.today?.android) };
    state.hist = (Array.isArray(s.hist) ? s.hist : [])
      .filter((e) => Array.isArray(e) && Number.isSafeInteger(e[0]) && Number.isSafeInteger(e[1]))
      .slice(-24);
  } catch (e) {
    // keep the unreadable file for a person to look at; never overwrite it silently
    console.error('state file is not valid JSON, set aside:', e.message);
    try { fs.renameSync(FILE, FILE + '.bad-' + Date.now()); } catch {}
  }
}

let isDirty = false;
let flushTimer = null;
let lastFlush = 0;
function dirty() {
  isDirty = true;
  if (!flushTimer) flushTimer = setTimeout(flush, Math.max(0, 1000 - (Date.now() - lastFlush)));
}
function flush() {
  flushTimer = null;
  if (!isDirty) return;
  isDirty = false;
  lastFlush = Date.now();
  const tmp = FILE + '.tmp';
  try {
    fs.writeFileSync(tmp, JSON.stringify(state));
    fs.renameSync(tmp, FILE); // atomic: readers see the old file or the new one
  } catch (e) {
    isDirty = true;
    console.error('flush failed:', e.message);
  }
}

// Opens the entry of the current hour and the current day. Hours with no visit carry the last lead.
function roll(now) {
  const day = new Date(now).toISOString().slice(0, 10);
  if (state.day !== day) {
    state.day = day;
    state.today = { ios: 0, android: 0 };
    dirty();
  }
  const h = Math.floor(now / HOUR);
  const last = state.hist[state.hist.length - 1];
  if (last && last[0] >= h) return;
  if (last) for (let i = Math.max(last[0] + 1, h - 23); i < h; i++) state.hist.push([i, last[1]]);
  state.hist.push([h, state.ios - state.android]);
  state.hist = state.hist.slice(-24);
  dirty();
}

function score(now) {
  roll(now);
  const { ios, android } = state;
  const d = ios - android;
  return {
    ios,
    android,
    total: ios + android,
    leader: d > 0 ? 'ios' : d < 0 ? 'android' : 'tie',
    lead: Math.abs(d),
    today: { ios: state.today.ios, android: state.today.android },
    history: state.hist.map((e) => e[1]),
    ts: now,
  };
}

function pull(team, now) {
  roll(now);
  state[team] += 1;
  state.today[team] += 1;
  state.hist[state.hist.length - 1][1] = state.ios - state.android;
  dirty();
}

// ---- rate limit: a token bucket for each address. The Map stays ordered by last use.
const buckets = new Map();
function clientKey(req) {
  const ip = String(req.headers['fly-client-ip'] || req.socket.remoteAddress || '').trim().toLowerCase().slice(0, 64);
  if (!ip.includes(':')) return ip;
  if (ip.startsWith('::ffff:') && ip.includes('.')) return ip.slice(7);
  // IPv6: one bucket for a /64, so one network cannot walk through its own addresses
  const [head, tail = ''] = ip.split('::');
  const h = head ? head.split(':') : [];
  const t = tail ? tail.split(':') : [];
  const all = ip.includes('::') ? [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill('0'), ...t] : h;
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}
function prune(now) {
  for (const [ip, b] of buckets) {
    if (now - b.at <= BURST * REFILL_MS) break; // the rest was used later
    buckets.delete(ip); // idle long enough to be full again: nothing is lost
  }
  if (buckets.size < MAX_IPS) return;
  let drop = MAX_IPS / 10; // still full: forget the tenth that was used longest ago
  for (const ip of buckets.keys()) {
    buckets.delete(ip);
    if (--drop <= 0) break;
  }
}
// Returns 0 if the pull may pass, else the seconds until the next one.
function take(ip, now) {
  let b = buckets.get(ip);
  if (b) {
    b.n = Math.min(BURST, b.n + (now - b.at) / REFILL_MS);
    b.at = now;
    buckets.delete(ip);
  } else {
    if (buckets.size >= MAX_IPS) prune(now);
    b = { n: BURST, at: now };
  }
  buckets.set(ip, b);
  if (b.n < 1) return Math.ceil(((1 - b.n) * REFILL_MS) / 1000);
  b.n -= 1;
  return 0;
}
setInterval(() => prune(Date.now()), 60000).unref();

// ---- the scoreboard page and its files, read once
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const readOr = (name, enc) => {
  try { return fs.readFileSync(path.join(__dirname, name), enc); } catch { return null; }
};
const PUBLIC_URL = (process.env.PUBLIC_URL || 'https://home-screen-war.fly.dev').replace(/\/+$/, '');
const PROMPT = (readOr('prompt.txt', 'utf8') || '').trim();
// A link that opens a new Claude chat with the prompt filled in. Encoded as Python's quote(prompt, safe="") does, so it is the same link as in the README.
const OPEN = 'https://claude.ai/new?q=' + encodeURIComponent(PROMPT).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const OG = readOr('og.png');
const OGIMG = OG
  ? `<meta property="og:image" content="${PUBLIC_URL}/og.png">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta name="twitter:image" content="${PUBLIC_URL}/og.png">`
  : '';
const PAGE = (readOr('page.html', 'utf8') || '<!doctype html><title>Home Screen War</title>')
  .replace('{{PROMPT}}', () => esc(PROMPT))
  .replaceAll('{{OPEN}}', () => esc(OPEN))
  .replaceAll('{{URL}}', () => esc(PUBLIC_URL))
  .replace('{{OGIMG}}', () => OGIMG)
  .replaceAll('{{CARD}}', OG ? 'summary_large_image' : 'summary');

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};
function send(res, status, body, headers) {
  res.writeHead(status, { 'X-Content-Type-Options': 'nosniff', ...headers, 'Content-Length': Buffer.byteLength(body) });
  res.end(res.req.method === 'HEAD' ? undefined : body);
}
function json(res, status, obj, extra) {
  send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS, ...extra });
}
function readBody(req, done) {
  if (Number(req.headers['content-length']) > BODY_CAP) return done('too_large');
  let size = 0;
  const parts = [];
  let over = false;
  req.on('data', (c) => {
    if (over) return;
    size += c.length;
    if (size > BODY_CAP) { over = true; return done('too_large'); }
    parts.push(c);
  });
  req.on('end', () => { if (!over) done(null, Buffer.concat(parts).toString('utf8')); });
  req.on('error', () => { if (!over) { over = true; done('aborted'); } });
}

const server = http.createServer((req, res) => {
  const route = (req.url || '/').split('?')[0];
  const m = req.method;
  const read = m === 'GET' || m === 'HEAD';
  const now = Date.now();

  if (route.startsWith('/api/') && m === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }

  if (route === '/api/score') {
    if (!read) return json(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'GET, HEAD, OPTIONS' });
    return json(res, 200, score(now));
  }

  if (route === '/api/pull') {
    if (m !== 'POST') return json(res, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST, OPTIONS' });
    return readBody(req, (err, text) => {
      if (err === 'too_large') {
        res.on('finish', () => req.destroy()); // answer first, then stop reading
        return json(res, 413, { ok: false, error: 'body_too_large' }, { Connection: 'close' });
      }
      if (err) return;
      let team;
      try { team = JSON.parse(text)?.team; } catch {}
      if (!TEAMS.includes(team)) return json(res, 400, { ok: false, error: 'bad_team', hint: 'send {"team":"ios"} or {"team":"android"}' });
      const t = Date.now();
      const wait = take(clientKey(req), t);
      if (wait) return json(res, 429, { ...score(t), ok: false, error: 'slow_down', retry_after: wait }, { 'Retry-After': String(wait) });
      pull(team, t);
      json(res, 200, { ...score(t), ok: true });
    });
  }

  if (!read) return send(res, 405, 'method not allowed\n', { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
  if (route === '/healthz') return send(res, 200, 'ok\n', { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
  if (route === '/' || route === '/index.html') {
    return send(res, 200, PAGE, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
  }
  if (route === '/prompt.txt') return send(res, 200, PROMPT + '\n', { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=300', ...CORS });
  if (route === '/enlist') return send(res, 302, 'Opening Claude\n', { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', Location: OPEN });
  if (route === '/og.png' && OG) return send(res, 200, OG, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
  send(res, 404, 'not found\n', { 'Content-Type': 'text/plain; charset=utf-8' });
});
server.headersTimeout = 10000;
server.requestTimeout = 10000;
server.keepAliveTimeout = 5000;

// The machine stops when nobody calls it: write what is not yet on the disk, then leave.
function shutdown() {
  if (flushTimer) clearTimeout(flushTimer);
  flush();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

loadState();
server.listen(PORT, '0.0.0.0', () => console.log(`home-screen-war on :${PORT}, data in ${DATA_DIR}, ${state.ios} : ${state.android}`));
