// Runs the website on this computer with a pretend database and a pretend Claude. For tests only.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';
import { Readable } from 'node:stream';

const listen = (handler) => new Promise((ok) => { const s = createServer(handler).listen(0, '127.0.0.1', () => ok({ server: s, url: `http://localhost:${s.address().port}` })); });
const bodyOf = async (req) => { let t = ''; for await (const c of req) t += c; return t; };

export async function startSite({ claude, port = 0 }) {
  const store = new Map();
  const box = (k) => store.get(k) || store.set(k, new Map()).get(k);
  const run = ([name, key, ...a]) => ({
    SET: () => (store.has(key) ? null : (store.set(key, a[0]), 'OK')), // only used with NX
    INCR: () => { const n = +store.get(key) + 1; store.set(key, String(n)); return n; },
    HGET: () => box(key).get(a[0]) ?? null,
    HINCRBY: () => { const n = Number(box(key).get(a[0]) || 0) + Number(a[1]); box(key).set(a[0], String(n)); return n; },
    HGETALL: () => [...box(key)].flat(),
    HSET: () => { box(key).set(a[0], a[1]); return 1; },
    HDEL: () => +box(key).delete(a[0]),
  })[name]();
  const db = await listen(async (req, res) => {
    const right = req.headers.authorization === 'Bearer db-token' && req.url === '/multi-exec';
    const commands = JSON.parse(await bodyOf(req));
    res.writeHead(right ? 200 : 401, { 'Content-Type': 'application/json' }).end(JSON.stringify(right ? commands.map((c) => ({ result: run(c) })) : { error: 'Unauthorized' }));
  });

  const asked = [];
  const ai = await listen(async (req, res) => {
    const body = JSON.parse(await bodyOf(req));
    asked.push({ body, key: req.headers.authorization });
    const { status, error, text, stop_reason = 'end_turn' } = await claude(body, asked.length);
    if (status) return res.writeHead(status, { 'Content-Type': 'application/json', 'x-should-retry': 'false' }).end(JSON.stringify({ type: 'error', error }));
    res.writeHead(200, { 'Content-Type': 'text/event-stream' });
    const event = (e) => res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
    event({ type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1000, output_tokens: 1 } } });
    event({ type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } });
    event({ type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } });
    event({ type: 'content_block_stop', index: 0 });
    event({ type: 'message_delta', delta: { stop_reason, stop_sequence: null }, usage: { output_tokens: 300 } });
    event({ type: 'message_stop' });
    res.end();
  });

  Object.assign(process.env, { APP_PASSWORD: 'a-long-test-password', ANTHROPIC_API_KEY: 'test-key', ANTHROPIC_BASE_URL: ai.url, MY_KV_REST_API_URL: db.url, MY_KV_REST_API_TOKEN: 'db-token' });
  const api = Object.fromEntries(await Promise.all(['login', 'data', 'ask', 'team'].map(async (n) => [n, await import(`../api/${n}.js`)])));
  const { headers } = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url))).headers[0];
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

  const site = await listen(async (req, res) => {
    for (const { key, value } of headers) res.setHeader(key, value);
    const path = new URL(req.url, 'http://x').pathname, name = /^\/api\/(\w+)$/.exec(path)?.[1];
    if (!name) {
      const file = path === '/' ? '/index.html' : path;
      try { return res.setHeader('Content-Type', types[extname(file)] || 'text/plain').end(await readFile(new URL(`../public${file}`, import.meta.url))); }
      catch { return res.writeHead(404).end(); }
    }
    const work = api[name]?.[req.method];
    if (!work) return res.writeHead(405).end();
    const left = new AbortController();
    res.on('close', () => left.abort());
    const answer = await work(new Request(`http://localhost${req.url}`, { method: req.method, signal: left.signal, headers: { ...req.headers, 'x-real-ip': req.headers['x-test-ip'] || '1.1.1.1' }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : await bodyOf(req) }));
    res.writeHead(answer.status, Object.fromEntries(answer.headers));
    Readable.fromWeb(answer.body).on('error', () => {}).pipe(res);
  });
  return { url: site.url, store, asked, close: () => [db, ai, site].forEach(({ server }) => { server.close(); server.closeAllConnections(); }) };
}
