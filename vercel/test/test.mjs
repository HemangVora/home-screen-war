// Tests lib/war.js against the stub: run `node test/test.mjs` in vercel/. Needs redis-server on the PATH. Never touches production or a real store.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startStub } from './stub.mjs';
import { handle, clientKey, PROMPT, OPEN } from '../lib/war.js';

const RP = 16399, SP = 18499, TOKEN = 'test-token-not-a-secret';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'war-redis-'));
const redis = spawn('redis-server', ['--port', RP, '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no', '--dir', dir], { stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 600));
const stub = await startStub({ redisPort: RP, port: SP, token: TOKEN });
const env = { KV_REST_API_URL: `http://127.0.0.1:${SP}`, KV_REST_API_TOKEN: TOKEN };
let fail = 0, now = Date.UTC(2026, 11, 15, 10, 30);
const clock = () => now;
const ok = (name, cond, got) => { if (cond) console.log('  ok   ' + name); else { fail = 1; console.log('  FAIL ' + name + (got !== undefined ? ': ' + JSON.stringify(got) : '')); } };
const B = 'https://x.test';
const get = (p, e = env, init) => handle(new Request(B + p, init), e, clock);
const pull = (team, ip = '198.51.100.1', e = env, raw) => handle(new Request(B + '/api/pull', { method: 'POST', headers: { 'x-forwarded-for': ip, 'content-type': 'application/json' }, body: raw ?? JSON.stringify({ team }) }), e, clock);
const body = async (r) => { const j = await r.json(); delete j.ts; return j; };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

try {
  // no store configured
  let r = await get('/api/score', {});
  ok('score without store: 503 store_not_ready', r.status === 503 && same(await r.json(), { ok: false, error: 'store_not_ready' }));
  r = await pull('ios', '1.1.1.1', {});
  ok('pull without store: 503 store_not_ready', r.status === 503 && same(await r.json(), { ok: false, error: 'store_not_ready' }));
  ok('healthz without store 200', (await get('/healthz', {})).status === 200);
  ok('page without store 200', (await get('/', {})).status === 200);
  ok('UPSTASH_* names accepted', (await get('/api/score', { UPSTASH_REDIS_REST_URL: env.KV_REST_API_URL, UPSTASH_REDIS_REST_TOKEN: TOKEN })).status === 200);
  r = await get('/api/score', { ...env, KV_REST_API_TOKEN: 'wrong' });
  ok('wrong token: 503 store_error', r.status === 503 && (await r.json()).error === 'store_error');
  r = await get('/api/score', { KV_REST_API_URL: 'http://127.0.0.1:1', KV_REST_API_TOKEN: 'x' });
  ok('store unreachable: 503 store_error', r.status === 503 && (await r.json()).error === 'store_error');

  // contract
  r = await get('/api/score');
  let j = await body(r);
  ok('score starts 0:0', same(j, { ios: 0, android: 0, total: 0, leader: 'tie', lead: 0, today: { ios: 0, android: 0 }, history: [0] }), j);
  ok('score edge cache header', r.headers.get('cache-control') === 'public, max-age=0, s-maxage=3, stale-while-revalidate=10', r.headers.get('cache-control'));
  ok('score CORS', r.headers.get('access-control-allow-origin') === '*');
  r = await pull('ios'); j = await body(r);
  ok('pull ios', r.status === 200 && same(j, { ios: 1, android: 0, total: 1, leader: 'ios', lead: 1, today: { ios: 1, android: 0 }, history: [1], ok: true }), j);
  ok('pull is no-store', r.headers.get('cache-control') === 'no-store');
  await pull('ios'); j = await body(await pull('android'));
  ok('pull android', same(j, { ios: 2, android: 1, total: 3, leader: 'ios', lead: 1, today: { ios: 2, android: 1 }, history: [1], ok: true }), j);
  r = await pull('windows'); ok('bad team 400', r.status === 400 && (await r.json()).error === 'bad_team');
  ok('bad json 400', (await pull('', '1.1.1.1', env, 'nope')).status === 400);
  ok('null body 400', (await pull('', '1.1.1.1', env, 'null')).status === 400);
  ok('empty body 400', (await handle(new Request(B + '/api/pull', { method: 'POST' }), env, clock)).status === 400);
  ok('big body 413', (await pull('', '1.1.1.1', env, JSON.stringify({ team: 'ios', pad: 'a'.repeat(2000) }))).status === 413);
  ok('GET pull 405', (await get('/api/pull')).status === 405);
  ok('POST score 405', (await get('/api/score', env, { method: 'POST' })).status === 405);
  ok('DELETE root 405', (await get('/', env, { method: 'DELETE' })).status === 405);
  r = await get('/api/pull', env, { method: 'OPTIONS' });
  ok('OPTIONS 204 with methods', r.status === 204 && r.headers.get('access-control-allow-methods').includes('POST'));
  ok('404', (await get('/nope')).status === 404);
  r = await get('/api/score', env, { method: 'HEAD' });
  ok('HEAD score 200, no body', r.status === 200 && (await r.text()) === '');
  ok('count unchanged by bad calls', same((({ ios, android }) => [ios, android])(await body(await get('/api/score'))), [2, 1]));

  // rate limit: burst 60, one more every 20 s
  const A = '203.0.113.9';
  let codes = [];
  for (let i = 0; i < 60; i++) codes.push((await pull('android', A)).status);
  ok('60 pulls from one address pass', codes.every((c) => c === 200), codes);
  r = await pull('android', A); j = await body(r);
  ok('61st is 429 slow_down with the score', r.status === 429 && j.ok === false && j.error === 'slow_down' && j.android === 61 && j.ios === 2, j);
  ok('429 has Retry-After 20', r.headers.get('retry-after') === '20' && j.retry_after === 20, [r.headers.get('retry-after'), j.retry_after]);
  ok('429 did not count', (await body(await get('/api/score'))).android === 61);
  ok('other address still pulls', (await pull('ios', '203.0.113.10')).status === 200);
  ok('spoofed second entry in x-forwarded-for does not help', (await pull('android', A + ', 9.9.9.9')).status === 429);
  now += 19000; ok('still 429 after 19 s', (await pull('android', A)).status === 429);
  now += 1000; ok('one pull back after 20 s', (await pull('android', A)).status === 200);
  ok('and only one', (await pull('android', A)).status === 429);
  now += 60000; codes = []; for (let i = 0; i < 4; i++) codes.push((await pull('android', A)).status);
  ok('three back after 60 s', same(codes, [200, 200, 200, 429]), codes);
  codes = []; for (let i = 0; i < 60; i++) codes.push((await pull('ios', '2001:db8:1:2:aaaa::' + (i + 1))).status);
  ok('one IPv6 /64 shares a bucket', codes.every((c) => c === 200) && (await pull('ios', '2001:db8:1:2:ffff::1')).status === 429);
  ok('another /64 is free', (await pull('ios', '2001:db8:1:3::1')).status === 200);
  ok('clientKey forms', same([clientKey(new Request(B, { headers: { 'x-forwarded-for': '::ffff:1.2.3.4' } })), clientKey(new Request(B, { headers: { 'x-forwarded-for': '2001:0db8:0001:0002::1' } })), clientKey(new Request(B))], ['1.2.3.4', '2001:db8:1:2::/64', 'unknown']));
  const ttl = await stub.cmd(['PTTL', 'war:rl:' + A]);
  ok('bucket key expires (20 min)', ttl > 0 && ttl <= 1200000, ttl);

  // history and day
  j = await body(await get('/api/score'));
  const lead0 = j.ios - j.android; // signed lead in hour 10
  ok('history is one entry in the first hour', same(j.history, [lead0]), j.history);
  now = Date.UTC(2026, 11, 15, 13, 5); // three hours later, nobody pulled
  j = await body(await get('/api/score'));
  ok('quiet hours carry the lead', same(j.history, [lead0, lead0, lead0, lead0]), j.history);
  await pull('android', '192.0.2.1'); await pull('android', '192.0.2.1');
  j = await body(await get('/api/score'));
  ok('a pull moves only the current hour', same(j.history, [lead0, lead0, lead0, lead0 - 2]), j.history);
  const t1 = j.today;
  now = Date.UTC(2026, 11, 16, 0, 10);
  j = await body(await get('/api/score'));
  ok('today resets at midnight UTC', same(j.today, { ios: 0, android: 0 }) && t1.ios + t1.android > 0, [t1, j.today]);
  ok('history grows to 15 entries', j.history.length === 15 && j.history[3] === lead0 - 2 && j.history[14] === lead0 - 2, j.history);
  await pull('ios', '192.0.2.2');
  j = await body(await get('/api/score'));
  ok('today counts after midnight', same(j.today, { ios: 1, android: 0 }), j.today);
  ok('total kept across the day', j.total === t1.ios + t1.android + 1, [j.total, t1]);
  now = Date.UTC(2026, 11, 18, 9, 0); // more than two days later
  j = await body(await get('/api/score'));
  ok('long quiet: 24 entries of the current lead', j.history.length === 24 && j.history.every((v) => v === j.ios - j.android), j.history);
  await pull('ios', '192.0.2.3');
  const fields = (await stub.cmd(['HKEYS', 'war:h'])).map(Number).sort((a, b) => a - b);
  const hNow = Math.floor(now / 3600000);
  ok('old hours pruned, at most 24 kept', fields.length === 24 && fields[0] === hNow - 23 && fields[23] === hNow, fields.length);
  j = await body(await get('/api/score'));
  ok('history after the gap', j.history.length === 24 && j.history[23] === j.ios - j.android && j.history[22] === j.ios - j.android - 1, j.history);
  const dayTtl = await stub.cmd(['TTL', 'war:d:2026-12-18']);
  ok('day key expires in 2 days', dayTtl > 0 && dayTtl <= 172800, dayTtl);

  // atomic under concurrency: 200 pulls at once from 200 addresses
  const before = await body(await get('/api/score'));
  const rs = await Promise.all(Array.from({ length: 200 }, (_, i) => pull(i % 2 ? 'ios' : 'android', '10.0.' + (i >> 8) + '.' + (i & 255))));
  j = await body(await get('/api/score'));
  ok('200 concurrent pulls all counted', rs.every((x) => x.status === 200) && j.ios === before.ios + 100 && j.android === before.android + 100, [before.total, j.total]);
  const c0 = stub.calls.n; await get('/api/score'); await pull('ios', '192.0.2.50');
  ok('one store call for a read, one for a pull', stub.calls.n - c0 === 2, stub.calls.n - c0);

  // page, prompt, link
  r = await get('/', { ...env, VERCEL_PROJECT_PRODUCTION_URL: 'example.vercel.app' });
  const html = await r.text();
  ok('page is html with CSP', r.headers.get('content-type').startsWith('text/html') && r.headers.get('content-security-policy').includes("default-src 'none'"));
  ok('page has no placeholder left', !html.includes('{{'), html.match(/\{\{[^}]*\}\}/g));
  ok('page og:image', html.includes('<meta property="og:image" content="https://') && html.includes('/og.png">'));
  ok('page Enlist link is the open link', html.includes('href="' + OPEN.replace(/&/g, '&amp;') + '"'));
  r = await get('/enlist');
  ok('/enlist 302 to the open link', r.status === 302 && r.headers.get('location') === OPEN);
  ok('link decodes to the prompt', decodeURIComponent(OPEN.split('?q=')[1]) === PROMPT && PROMPT.length > 500);
  ok('/prompt.txt', (await (await get('/prompt.txt')).text()).trim() === PROMPT);
  const root = new URL('../../', import.meta.url);
  const block = (f) => /```text\n([\s\S]*?)\n```/.exec(fs.readFileSync(new URL(f, root), 'utf8'))?.[1];
  ok('prompt same in PROMPT.md and README.md', block('PROMPT.md') === PROMPT && block('README.md') === PROMPT);
  const link = (f) => /https:\/\/claude\.ai\/new\?q=[^)\s]*/.exec(fs.readFileSync(new URL(f, root), 'utf8'))?.[0];
  ok('link same in PROMPT.md and README.md (' + OPEN.length + ' chars)', link('PROMPT.md') === OPEN && link('README.md') === OPEN && OPEN.length < 6000);
} catch (e) { fail = 1; console.log('  FAIL threw:', e); }
stub.close(); redis.kill('SIGTERM'); fs.rmSync(dir, { recursive: true, force: true });
console.log(fail ? 'VERCEL TEST FAILED' : 'VERCEL TEST PASSED');
process.exit(fail);
