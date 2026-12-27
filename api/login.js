import { endLogin, guard, loggedIn, missingSettings, newLogin, passwordIsRight, readJson, reply } from '../lib/server.js';

// Tells the login page if the website is ready.
export const GET = guard(async (request) => {
  const missing = missingSettings();
  return reply({ missing, logged_in: !missing.length && loggedIn(request) });
});

export const POST = guard(async (request) => {
  const missing = missingSettings();
  if (missing.length) return reply({ error: 'not_ready', missing }, 503);
  const body = await readJson(request, 2000);
  if (typeof body?.password !== 'string') return reply({ error: 'bad_request' }, 400);
  const right = await passwordIsRight(request, body.password);
  if (right === 'wait') return reply({ error: 'wait' }, 429);
  if (!right) return reply({ error: 'wrong' }, 401);
  return reply({ ok: true }, 200, newLogin());
});

export const DELETE = guard(async () => reply({ ok: true }, 200, endLogin()));
