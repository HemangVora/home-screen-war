// A stand-in for Upstash's REST API: POST a JSON array, get {"result":...}. It passes the command to a
// private local redis-server (so the Lua script really runs). Test only.
import http from 'node:http';
import net from 'node:net';

function parse(buf, at = 0) { // one RESP value; returns [value, next] or null if incomplete
  const nl = buf.indexOf('\r\n', at);
  if (nl < 0) return null;
  const line = buf.toString('utf8', at + 1, nl), next = nl + 2;
  switch (String.fromCharCode(buf[at])) {
    case '+': return [line, next];
    case '-': return [new Error(line), next];
    case ':': return [Number(line), next];
    case '$': { const n = Number(line); if (n < 0) return [null, next]; if (buf.length < next + n + 2) return null; return [buf.toString('utf8', next, next + n), next + n + 2]; }
    case '*': { const n = Number(line); if (n < 0) return [null, next]; const out = []; let p = next; for (let i = 0; i < n; i++) { const r = parse(buf, p); if (!r) return null; out.push(r[0]); p = r[1]; } return [out, p]; }
  }
  throw new Error('bad RESP');
}
export function startStub({ redisPort, port, token }) {
  const calls = { n: 0 };
  const sock = net.connect(redisPort, '127.0.0.1');
  let buf = Buffer.alloc(0); const waiting = [];
  sock.on('data', (d) => { buf = Buffer.concat([buf, d]); let r; while (waiting.length && (r = parse(buf))) { buf = buf.subarray(r[1]); waiting.shift()(r[0]); } });
  const cmd = (args) => new Promise((res) => { waiting.push(res); sock.write(`*${args.length}\r\n` + args.map((a) => `$${Buffer.byteLength(String(a))}\r\n${a}\r\n`).join('')); });
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', async () => {
      const send = (s, o) => { res.writeHead(s, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(o)); };
      if (req.headers.authorization !== 'Bearer ' + token) return send(401, { error: 'WRONGPASS' });
      calls.n++;
      const out = await cmd(JSON.parse(body));
      if (out instanceof Error) return send(400, { error: out.message });
      send(200, { result: out });
    });
  });
  return new Promise((ok) => server.listen(port, '127.0.0.1', () => ok({ calls, cmd, close: () => { server.close(); sock.destroy(); } })));
}
