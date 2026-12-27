import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { startSite } from './site.mjs';

let site, cookie, claudeSays = { text: '{"reply":"hello"}' };
before(async () => { site = await startSite({ claude: () => claudeSays }); });
after(() => site.close());

const call = async (path, method = 'GET', body, headers = { cookie }) => {
  const r = await fetch(site.url + path, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  return { status: r.status, cookie: r.headers.get('set-cookie'), data: await r.json() };
};
const turns = [{ role: 'user', content: 'hi' }];
const out = {};

test('without a login nothing works, and Claude is never asked', async () => {
  for (const [path, method, body] of [['/api/data', 'GET'], ['/api/data', 'PUT', { path: 'work/a', data: {} }], ['/api/data', 'DELETE', { path: 'work/a' }], ['/api/ask', 'POST', { turns }], ['/api/team', 'GET'], ['/api/team', 'PUT', { on: true }]]) {
    for (const c of ['', '__Host-grahak=9999999999999.fake', '__Host-grahak=9999999999999.']) assert.equal((await call(path, method, body, { cookie: c })).status, 401);
  }
  assert.equal(site.asked.length, 0);
});

test('a wrong password is refused and the right one logs in', async () => {
  assert.equal((await call('/api/login', 'POST', { password: 'wrong' }, out)).status, 401);
  assert.equal((await call('/api/login', 'POST', {}, out)).status, 400);
  const r = await call('/api/login', 'POST', { password: 'a-long-test-password' }, out);
  assert.equal(r.status, 200);
  for (const word of ['HttpOnly', 'Secure', 'SameSite=Strict']) assert.ok(r.cookie.includes(word));
  cookie = r.cookie.split(';')[0];
  assert.equal((await call('/api/login')).data.logged_in, true);
});

test('an old login and a login from an old password do not work', async () => {
  const { newLogin } = await import('../lib/server.js'), now = Date.now;
  Date.now = () => now() - 31 * 864e5;
  const old = newLogin()['Set-Cookie'].split(';')[0];
  Date.now = now;
  assert.equal((await call('/api/data', 'GET', null, { cookie: old })).status, 401);
  process.env.APP_PASSWORD = 'another-long-password';
  assert.equal((await call('/api/data')).status, 401);
  process.env.APP_PASSWORD = 'a-long-test-password';
});

test('after 10 tries one address must wait, but others can log in', async () => {
  const bad = { 'x-test-ip': '2.2.2.2' };
  for (let i = 0; i < 10; i++) assert.equal((await call('/api/login', 'POST', { password: 'x' }, bad)).status, 401);
  assert.equal((await call('/api/login', 'POST', { password: 'a-long-test-password' }, bad)).status, 429);
  assert.equal((await call('/api/login', 'POST', { password: 'a-long-test-password' }, { 'x-test-ip': '3.3.3.3' })).status, 200);
});

test('work is saved, read and deleted, and strange places are refused', async () => {
  const data = { answers: { price: 'रु १५,०००' } };
  assert.equal((await call('/api/data', 'PUT', { path: 'facts/abc-1', data })).status, 200);
  assert.deepEqual((await call('/api/data')).data.facts, { 'abc-1': data });
  await call('/api/data', 'DELETE', { path: 'facts/abc-1' });
  assert.deepEqual((await call('/api/data')).data.facts, {});
  for (const path of ['count/x', 'facts/a/b', 'facts/', '../x', 5]) assert.equal((await call('/api/data', 'PUT', { path, data })).status, 400);
  assert.equal((await call('/api/data', 'PUT', { path: 'facts/a', data }, { cookie, 'Content-Type': 'text/plain' })).status, 400);
});

test('Claude is asked with the secret key, and the answer comes back', async () => {
  claudeSays = { text: 'Here it is:\n```json\n{"reply":"नमस्ते {ok}"}\n```' };
  assert.deepEqual((await call('/api/ask', 'POST', { turns })).data, { answer: { reply: 'नमस्ते {ok}' } });
  const { body, key } = site.asked.at(-1);
  assert.equal(key, 'Bearer test-key');
  assert.deepEqual(body.messages, turns);
  assert.equal((await call('/api/ask', 'POST', { turns: [{ role: 'system', content: 'x' }] })).status, 400);
});

test('problems with Claude become clear codes, without the key or details', async () => {
  for (const [says, code] of [
    [{ text: 'no json' }, 'invalid_json'], [{ text: '', stop_reason: 'refusal' }, 'refused'],
    [{ status: 401, error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 'bad_key'],
    [{ status: 429, error: { type: 'rate_limit_error', message: 'slow' } }, 'rate_limited'],
    [{ status: 400, error: { type: 'invalid_request_error', message: 'Your credit balance is too low' } }, 'no_credit'],
    [{ status: 500, error: { type: 'api_error', message: 'secret detail' } }, 'server'],
  ]) { claudeSays = says; assert.deepEqual((await call('/api/ask', 'POST', { turns })).data, { error: code }); }
});

test('when the team is off, Claude is never asked, on any device', async () => {
  claudeSays = { text: '{}' };
  assert.equal((await call('/api/team')).data.on, true);
  assert.equal((await call('/api/team', 'PUT', { on: 'no' })).status, 400);
  assert.equal((await call('/api/team', 'PUT', { on: false })).data.on, false);
  const before = site.asked.length;
  assert.deepEqual(await call('/api/ask', 'POST', { turns }).then((r) => [r.status, r.data.error]), [403, 'off']);
  assert.equal(site.asked.length, before);
  assert.equal((await call('/api/team', 'PUT', { on: true })).data.on, true);
  assert.equal((await call('/api/ask', 'POST', { turns })).status, 200);
});

test('the cost is added to the right day', async () => {
  const today = new Date().toISOString().slice(0, 10), tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  site.store.delete('grahak:spent');
  claudeSays = { text: '{}' }; // 1000 tokens in and 300 out: $0.002 + $0.003
  await call('/api/ask', 'POST', { turns, day: tomorrow });
  for (const day of [today, '2001-01-01', 'total']) await call('/api/ask', 'POST', { turns, day });
  assert.deepEqual((await call('/api/team')).data.spent, { [tomorrow]: 0.005, [today]: 0.015 });
});

test('the daily limit protects the API credit', async () => {
  claudeSays = { text: '{}' };
  const key = `grahak:count:ask:${new Date().toISOString().slice(0, 10)}`;
  site.store.set(key, '99');
  assert.equal((await call('/api/ask', 'POST', { turns })).status, 200);
  assert.equal((await call('/api/ask', 'POST', { turns })).data.error, 'daily_limit');
});

test('missing settings are listed by name only', async () => {
  delete process.env.ANTHROPIC_API_KEY; process.env.APP_PASSWORD = 'short';
  const r = await call('/api/login');
  assert.equal(r.data.missing.length, 2);
  assert.ok(!JSON.stringify(r.data).includes('short'));
  assert.equal((await call('/api/data')).status, 503);
  Object.assign(process.env, { ANTHROPIC_API_KEY: 'test-key', APP_PASSWORD: 'a-long-test-password' });
});
