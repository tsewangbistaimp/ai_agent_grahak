// Asks Claude with your API key. The key stays on the server and is never sent to the browser.
import Anthropic from '@anthropic-ai/sdk';
import { count, guard, readJson, reply, stopVisitor } from '../lib/server.js';

const MODEL = 'claude-sonnet-5-6'; // the same as in grahak_manager.py
const DAILY_LIMIT = Number(process.env.DAILY_LIMIT) || 100; // protects your API credit

const goodTurns = (turns) => Array.isArray(turns) && turns.length > 0 && turns.length <= 200 && turns[0]?.role === 'user'
  && turns.every((t) => ['user', 'assistant'].includes(t?.role) && typeof t.content === 'string' && t.content);

function errorCode(e) {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return 'bad_key';
  if (e instanceof Anthropic.RateLimitError) return 'rate_limited';
  if (e instanceof Anthropic.APIError && (e.status === 402 || e.type === 'billing_error' || /credit balance/i.test(e.message))) return 'no_credit';
  return 'server';
}

async function ask(turns, signal) {
  const answer = await new Anthropic().messages.stream({
    model: MODEL,
    max_tokens: 16000,
    output_config: { effort: 'medium' },
    messages: turns.map(({ role, content }) => ({ role, content })),
  }, { signal }).finalMessage();
  if (answer.stop_reason === 'refusal') return { error: 'refused' };
  const text = answer.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  try { return { answer: JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)) }; }
  catch { console.error(`The answer was not JSON. stop_reason: ${answer.stop_reason}`); return { error: 'invalid_json' }; }
}

export const POST = guard(async (request) => {
  const stop = stopVisitor(request);
  if (stop) return stop;
  const body = await readJson(request, 400000);
  if (!goodTurns(body?.turns)) return reply({ error: 'bad_request' }, 400);
  const day = new Date().toISOString().slice(0, 10);
  if (await count(`ask:${day}`, 2 * 86400) > DAILY_LIMIT) return reply({ error: 'daily_limit' }, 429);

  // Phones close a connection that is silent for a minute, so spaces are sent while Claude writes.
  // JSON ignores spaces at the start.
  const stopper = new AbortController(), bytes = new TextEncoder();
  request.signal?.addEventListener('abort', () => stopper.abort());
  let timer;
  return new Response(new ReadableStream({
    async start(out) {
      const send = (text) => { try { out.enqueue(bytes.encode(text)); } catch { /* the visitor left */ } };
      send(' ');
      timer = setInterval(() => send(' '), 10000);
      let result;
      try { result = await ask(body.turns, stopper.signal); }
      catch (e) {
        if (!stopper.signal.aborted) console.error(e);
        result = { error: errorCode(e) };
      }
      clearInterval(timer);
      send(JSON.stringify(result));
      try { out.close(); } catch { /* the visitor left */ }
    },
    cancel() { clearInterval(timer); stopper.abort(); },
  }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
});
