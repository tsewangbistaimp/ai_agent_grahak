// Shared by everything in api/: settings, the database, the login and the limits.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = '__Host-grahak';
const DAYS = 30;
const SHORTEST_PASSWORD = 12;
const TRIES = 10, TRY_SECONDS = 15 * 60;

// Vercel can put a word in front of the database names, so only the end of the name counts.
const setting = (...ends) => Object.entries(process.env).find(([k, v]) => v && ends.some((end) => k.endsWith(end)))?.[1];
const dbUrl = () => setting('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL');
const dbToken = () => setting('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN');
const password = () => process.env.APP_PASSWORD || '';

// Names only, never values. The login page shows this list.
export function missingSettings() {
  return [
    !password() && 'APP_PASSWORD',
    password() && password().length < SHORTEST_PASSWORD && `APP_PASSWORD (make it ${SHORTEST_PASSWORD} letters or longer)`,
    !process.env.ANTHROPIC_API_KEY && 'ANTHROPIC_API_KEY',
    !(dbUrl() && dbToken()) && 'Upstash Redis database',
  ].filter(Boolean);
}

export const reply = (data, status = 200, headers = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });

// ---------- Database ----------
export async function redis(...commands) {
  const answer = await fetch(`${dbUrl().replace(/\/$/, '')}/multi-exec`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${dbToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(commands),
    signal: AbortSignal.timeout(10000),
  });
  const results = await answer.json();
  if (!answer.ok || !Array.isArray(results)) throw new Error(`Database error ${answer.status}: ${results?.error}`);
  const bad = results.find((r) => r.error);
  if (bad) throw new Error(`Database error: ${bad.error}`);
  return results.map((r) => r.result);
}

// Counts one more and says how many there are now. The count starts again after some time.
export async function count(name, seconds) {
  const key = `grahak:count:${name}`;
  const [, n] = await redis(['SET', key, '0', 'EX', String(seconds), 'NX'], ['INCR', key]);
  return n;
}

// ---------- The on/off button and the money ----------
// The button is checked here on the server, so no device can use your credit while the team is off.
export async function teamIsOn() {
  const [saved] = await redis(['HGET', 'grahak:team', 'on']);
  return saved !== 'no';
}
export const turnTeam = (on) => redis(['HSET', 'grahak:team', 'on', on ? 'yes' : 'no']);
// Saved as millionths of a dollar, because the database adds whole numbers without mistakes.
export const addCost = (day, millionths) => redis(['HINCRBY', 'grahak:spent', day, String(Math.round(millionths))]);
export async function spentByDay() {
  const [list] = await redis(['HGETALL', 'grahak:spent']), days = {};
  for (let n = 0; n < list.length; n += 2) days[list[n]] = Number(list[n + 1]) / 1e6;
  return days;
}

// ---------- Login ----------
const hash = (text) => createHash('sha256').update(text).digest();
const same = (a, b) => timingSafeEqual(hash(a), hash(b));
// A new password makes a new signature, so it also logs out every device.
const sign = (text) => createHmac('sha256', hash(`${password()}\n${dbToken()}`)).update(text).digest('base64url');
const cookie = (value, seconds) => ({ 'Set-Cookie': `${COOKIE}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Strict` });

export function newLogin() {
  const until = String(Date.now() + DAYS * 864e5);
  return cookie(`${until}.${sign(until)}`, DAYS * 86400);
}
export const endLogin = () => cookie('', 0);

export function loggedIn(request) {
  const value = (request.headers.get('cookie') || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  const [until, signature] = (value || '').split('.');
  return !!signature && same(signature, sign(until)) && Number(until) > Date.now();
}

export async function passwordIsRight(request, typed) {
  const from = request.headers.get('x-real-ip') || 'unknown'; // Vercel writes this, not the visitor
  if (await count(`login:${from}`, TRY_SECONDS) > TRIES) return 'wait';
  return same(typed, password());
}

// Everything except the login page starts with this. It returns an answer only if the visitor must stop.
export function stopVisitor(request) {
  const missing = missingSettings();
  if (missing.length) return reply({ error: 'not_ready', missing }, 503);
  if (!loggedIn(request)) return reply({ error: 'signed_out' }, 401);
  return null;
}

export async function readJson(request, most) {
  if (!request.headers.get('content-type')?.startsWith('application/json')) return null; // other websites cannot send this
  const text = await request.text();
  if (text.length > most) return null;
  try { return JSON.parse(text); } catch { return null; }
}

// Details go to the Vercel log. The visitor sees only a short code.
export const guard = (work) => async (request) => {
  try { return await work(request); }
  catch (e) { console.error(e); return reply({ error: 'server' }, 500); }
};
