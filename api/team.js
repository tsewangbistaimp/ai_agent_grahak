// The on/off button for the whole AI team, and the money it has used on this website.
import { guard, readJson, reply, spentByDay, stopVisitor, teamIsOn, turnTeam } from '../lib/server.js';

const now = async () => { const [on, spent] = await Promise.all([teamIsOn(), spentByDay()]); return reply({ on, spent }); };

export const GET = guard(async (request) => stopVisitor(request) || now());

export const PUT = guard(async (request) => {
  const stop = stopVisitor(request);
  if (stop) return stop;
  const body = await readJson(request, 1000);
  if (typeof body?.on !== 'boolean') return reply({ error: 'bad_request' }, 400);
  await turnTeam(body.on);
  return now();
});
