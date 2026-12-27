// Your saved work: read all of it, save one piece, or delete one piece.
import { guard, readJson, redis, reply, stopVisitor } from '../lib/server.js';

const BOXES = ['app', 'profiles', 'facts', 'private', 'work', 'drafts', 'log'];
const place = (path) => {
  const [, box, id] = /^([a-z]+)\/([\w-]{1,80})$/.exec(path) || [];
  return BOXES.includes(box) ? { key: `grahak:${box}`, id } : null;
};

export const GET = guard(async (request) => {
  const stop = stopVisitor(request);
  if (stop) return stop;
  const all = await redis(...BOXES.map((box) => ['HGETALL', `grahak:${box}`]));
  return reply(Object.fromEntries(BOXES.map((box, i) => {
    const list = all[i] || [], docs = {};
    for (let n = 0; n < list.length; n += 2) docs[list[n]] = JSON.parse(list[n + 1]);
    return [box, docs];
  })));
});

export const PUT = guard(async (request) => {
  const stop = stopVisitor(request);
  if (stop) return stop;
  const body = await readJson(request, 1e6), to = place(body?.path);
  if (!to || !body.data || typeof body.data !== 'object' || Array.isArray(body.data)) return reply({ error: 'bad_request' }, 400);
  await redis(['HSET', to.key, to.id, JSON.stringify(body.data)]);
  return reply({ ok: true });
});

export const DELETE = guard(async (request) => {
  const stop = stopVisitor(request);
  if (stop) return stop;
  const body = await readJson(request, 2000), to = place(body?.path);
  if (!to) return reply({ error: 'bad_request' }, 400);
  await redis(['HDEL', to.key, to.id]);
  return reply({ ok: true });
});
