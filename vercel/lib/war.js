// Home Screen War: one shared rope, two counters. Node 22, no dependencies.
// The score lives in a Redis store that is reached over Upstash's REST API. One request to this
// server is one script call there, and the script runs as a unit, so no pull is lost or counted twice.
import fs from 'node:fs';

const TEAMS = ['ios', 'android'];
const HOUR = 3600000;
const BODY_CAP = 1024;
const BURST = 60; // pulls one address may send at once
const REFILL_MS = 20000; // then one more every 20 seconds
const FALLBACK_URL = 'https://home-screen-war.vercel.app';

// KEYS: 1 totals (ios, android, h = the last hour with a pull), 2 today's pulls, 3 lead by hour, 4 the caller's bucket
// ARGV: 1 team ('' only reads), 2 now in ms, 3 the hour now, 4 burst, 5 refill in ms
// Returns: seconds to wait (0 = the pull counted), totals, today's pulls, the lead of each of the last 24 hours.
export const SCRIPT = `
local team = ARGV[1]
local h = tonumber(ARGV[3])
local wait = 0
if team ~= '' then
  local now = tonumber(ARGV[2])
  local burst = tonumber(ARGV[4])
  local refill = tonumber(ARGV[5])
  local b = redis.call('HMGET', KEYS[4], 'n', 'at')
  local n = burst
  if b[1] and b[2] then
    n = math.min(burst, tonumber(b[1]) + math.max(0, now - tonumber(b[2])) / refill)
  end
  if n < 1 then
    wait = math.ceil((1 - n) * refill / 1000)
  else
    n = n - 1
  end
  redis.call('HSET', KEYS[4], 'n', tostring(n), 'at', ARGV[2])
  redis.call('PEXPIRE', KEYS[4], burst * refill)
  if wait == 0 then
    local t = redis.call('HMGET', KEYS[1], 'ios', 'android', 'h')
    local lead = (tonumber(t[1]) or 0) - (tonumber(t[2]) or 0)
    local last = tonumber(t[3])
    if last and last < h then
      for i = math.max(last + 1, h - 23), h - 1 do
        redis.call('HSET', KEYS[3], tostring(i), lead)
      end
      for _, f in ipairs(redis.call('HKEYS', KEYS[3])) do
        if tonumber(f) < h - 23 then redis.call('HDEL', KEYS[3], f) end
      end
    end
    redis.call('HINCRBY', KEYS[1], team, 1)
    if team == 'ios' then lead = lead + 1 else lead = lead - 1 end
    redis.call('HSET', KEYS[3], tostring(h), lead)
    redis.call('HSET', KEYS[1], 'h', tostring(h))
    redis.call('HINCRBY', KEYS[2], team, 1)
    redis.call('EXPIRE', KEYS[2], 172800)
  end
end
local hours = {}
for i = h - 23, h do hours[#hours + 1] = tostring(i) end
return {
  wait,
  redis.call('HMGET', KEYS[1], 'ios', 'android'),
  redis.call('HMGET', KEYS[2], 'ios', 'android'),
  redis.call('HMGET', KEYS[3], unpack(hours))
}`;

function store(env) {
  const url = env.KV_REST_API_URL || env.UPSTASH_REDIS_REST_URL;
  const token = env.KV_REST_API_TOKEN || env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

// One script call. team '' reads the score; 'ios' or 'android' asks for one pull.
async function call(st, team, ip, now) {
  const h = Math.floor(now / HOUR);
  const day = new Date(now).toISOString().slice(0, 10);
  const r = await fetch(st.url, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + st.token, 'Content-Type': 'application/json' },
    body: JSON.stringify(['EVAL', SCRIPT, 4, 'war:t', 'war:d:' + day, 'war:h', 'war:rl:' + ip, team, String(now), String(h), String(BURST), String(REFILL_MS)]),
    signal: AbortSignal.timeout(6000),
  });
  const out = await r.json();
  if (!r.ok || !Array.isArray(out.result)) throw new Error('store answered ' + r.status + ': ' + String(out.error || '').slice(0, 200));
  const [wait, totals, today, hist] = out.result;
  const n = (v) => { const x = Number(v); return Number.isSafeInteger(x) ? x : 0; };
  const ios = Math.max(0, n(totals[0]));
  const android = Math.max(0, n(totals[1]));
  const d = ios - android;
  // Hours before the first pull are left out. Hours with no pull carry the lead before them.
  let history = [];
  const first = hist.findIndex((v) => v !== null);
  if (first < 0) history = ios + android > 0 ? Array(24).fill(d) : [0];
  else for (let i = first, last = 0; i < hist.length; i++) history.push((last = hist[i] === null ? last : n(hist[i])));
  history[history.length - 1] = d;
  return {
    wait: n(wait),
    score: {
      ios,
      android,
      total: ios + android,
      leader: d > 0 ? 'ios' : d < 0 ? 'android' : 'tie',
      lead: Math.abs(d),
      today: { ios: Math.max(0, n(today[0])), android: Math.max(0, n(today[1])) },
      history,
      ts: now,
    },
  };
}

// The caller's address, as the platform reports it in x-forwarded-for.
export function clientKey(request) {
  const ip = String(request.headers.get('x-forwarded-for') || '').split(',')[0].trim().toLowerCase().slice(0, 64).replace(/[^0-9a-f:.]/g, '');
  if (!ip) return 'unknown';
  if (!ip.includes(':')) return ip;
  if (ip.startsWith('::ffff:') && ip.includes('.')) return ip.slice(7);
  // IPv6: one bucket for a /64, so one network cannot walk through its own addresses
  const [head, tail = ''] = ip.split('::');
  const hd = head ? head.split(':') : [];
  const tl = tail ? tail.split(':') : [];
  const all = ip.includes('::') ? [...hd, ...Array(Math.max(0, 8 - hd.length - tl.length)).fill('0'), ...tl] : hd;
  return all.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':') + '::/64';
}

// ---- the scoreboard page and its files, read once for each instance
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const readOr = (name) => {
  try { return fs.readFileSync(new URL('./' + name, import.meta.url), 'utf8'); } catch { return null; }
};
export const PROMPT = (readOr('prompt.txt') || '').trim();
// A link that opens a new Claude chat with the prompt filled in. Encoded as Python's quote(prompt, safe="") does, so it is the same link as in the README.
export const OPEN = 'https://claude.ai/new?q=' + encodeURIComponent(PROMPT).replace(/[!'()*]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const RAW_PAGE = readOr('page.html') || '<!doctype html><title>Home Screen War</title>';
let page = null;
function pageFor(env) {
  if (page) return page;
  const host = env.VERCEL_PROJECT_PRODUCTION_URL;
  const base = (env.PUBLIC_URL || (host ? 'https://' + host : FALLBACK_URL)).replace(/\/+$/, '');
  page = RAW_PAGE.replace('{{PROMPT}}', () => esc(PROMPT))
    .replaceAll('{{OPEN}}', () => esc(OPEN))
    .replaceAll('{{URL}}', () => esc(base));
  return page;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};
const TEXT = { 'Content-Type': 'text/plain; charset=utf-8' };
function send(request, status, body, headers) {
  return new Response(request.method === 'HEAD' ? null : body, { status, headers: { 'X-Content-Type-Options': 'nosniff', ...headers } });
}
function json(request, status, obj, extra) {
  return send(request, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...CORS, ...extra });
}
const notReady = (request) => json(request, 503, { ok: false, error: 'store_not_ready' }, { 'Retry-After': '300' });
function storeError(request, e) {
  console.error('store call failed:', e?.message || e);
  return json(request, 503, { ok: false, error: 'store_error' }, { 'Retry-After': '30' });
}

export async function handle(request, env = process.env, clock = Date.now) {
  const route = new URL(request.url).pathname;
  const m = request.method;
  const read = m === 'GET' || m === 'HEAD';

  if (route.startsWith('/api/') && m === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

  if (route === '/api/score') {
    if (!read) return json(request, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'GET, HEAD, OPTIONS' });
    const st = store(env);
    if (!st) return notReady(request);
    try {
      const { score } = await call(st, '', 'none', clock());
      // The edge keeps this answer for 3 seconds, so many readers cost one call to the store.
      return json(request, 200, score, { 'Cache-Control': 'public, max-age=0, s-maxage=3, stale-while-revalidate=10' });
    } catch (e) {
      return storeError(request, e);
    }
  }

  if (route === '/api/pull') {
    if (m !== 'POST') return json(request, 405, { ok: false, error: 'method_not_allowed' }, { Allow: 'POST, OPTIONS' });
    if (Number(request.headers.get('content-length')) > BODY_CAP) return json(request, 413, { ok: false, error: 'body_too_large' });
    let text = '';
    try { text = await request.text(); } catch {}
    if (text.length > BODY_CAP) return json(request, 413, { ok: false, error: 'body_too_large' });
    let team;
    try { team = JSON.parse(text)?.team; } catch {}
    if (!TEAMS.includes(team)) return json(request, 400, { ok: false, error: 'bad_team', hint: 'send {"team":"ios"} or {"team":"android"}' });
    const st = store(env);
    if (!st) return notReady(request);
    try {
      const { wait, score } = await call(st, team, clientKey(request), clock());
      if (wait) return json(request, 429, { ...score, ok: false, error: 'slow_down', retry_after: wait }, { 'Retry-After': String(wait) });
      return json(request, 200, { ...score, ok: true });
    } catch (e) {
      return storeError(request, e);
    }
  }

  if (!read) return send(request, 405, 'method not allowed\n', { ...TEXT, Allow: 'GET, HEAD' });
  if (route === '/healthz') return send(request, 200, 'ok\n', { ...TEXT, 'Cache-Control': 'no-store' });
  if (route === '/' || route === '/index.html') {
    return send(request, 200, pageFor(env), {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=300',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    });
  }
  if (route === '/prompt.txt') return send(request, 200, PROMPT + '\n', { ...TEXT, 'Cache-Control': 'public, max-age=300, s-maxage=300', ...CORS });
  if (route === '/enlist') return send(request, 302, 'Opening Claude\n', { ...TEXT, 'Cache-Control': 'no-store', Location: OPEN });
  return send(request, 404, 'not found\n', TEXT);
}
