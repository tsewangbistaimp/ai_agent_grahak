// On the website, this does the jobs that Claude does when the app runs inside a Claude account:
// asking the AI and keeping your saved work. Both go to our own server in api/.
{
  const SAY = {
    off: 'Your AI team is off. Turn it on with the button at the top, then try again.',
    signed_out: 'You are logged out. Reload the page and log in again.',
    not_ready: 'The website is not set up yet. Reload the page to see what is missing.',
    daily_limit: 'You have reached the limit for today. It protects your API credit. Try again tomorrow.',
    no_credit: 'Your Claude API credit is finished. Add credit at platform.claude.com, then try again.',
    bad_key: 'The Claude API key does not work. Check ANTHROPIC_API_KEY in Vercel, then redeploy.',
    rate_limited: 'Claude is busy. Wait a minute, then try again.',
    invalid_json: 'The answer was not complete. Please try again.',
  };
  const problem = (code) => Object.assign(new Error(code), { code, say: SAY[code] });

  async function send(url, method, body, signal) {
    let answer, data;
    try {
      answer = await fetch(url, { method, signal, headers: { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
      data = await answer.json();
    } catch (e) { throw signal?.aborted ? problem('cancelled') : e; }
    if (data.error) throw problem(data.error);
    return data;
  }

  // ---------- Asking Claude ----------
  const sample = {
    async json(turns, { signal } = {}) {
      if (team.ready && !team.on) throw problem('off');
      try { return (await send('/api/ask', 'POST', { turns, day: dayOf() }, signal)).answer; }
      finally { setTimeout(() => team.load().catch((e) => console.error(e)), signal?.aborted ? 1500 : 0); } // show the new cost
    },
  };

  // ---------- The on/off button and the money used ----------
  const team = window.team = {
    ready: false, on: false, spent: {}, changed() {},
    async load() { team.take(await send('/api/team', 'GET')); },
    async set(on) { team.take(await send('/api/team', 'PUT', { on })); },
    take({ on, spent }) {
      const before = JSON.stringify([team.ready, team.on, team.spent]);
      Object.assign(team, { ready: true, on, spent });
      if (before !== JSON.stringify([true, on, spent])) team.changed();
    },
  };

  // ---------- Saved work ----------
  const watching = {}; // box name: { tell, last }
  let writes = 0, writing = 0, reading = null;
  async function write(method, body) {
    writes++; writing++;
    try { await send('/api/data', method, body); } finally { writing--; }
  }
  function show(name, docs) {
    const w = watching[name], now = JSON.stringify(docs);
    if (!w || w.last === now) return;
    w.last = now;
    w.tell({ docs: Object.entries(docs).map(([id, data]) => ({ id, data: () => data })), metadata: { fromCache: false } });
  }
  async function load() {
    const before = writes, all = await send('/api/data', 'GET');
    if (writing || before !== writes) return; // you saved something in between, so this copy is old
    for (const name in all) show(name, all[name]);
  }
  const db = {
    doc: (path) => ({ set: (data) => write('PUT', { path, data }), delete: () => write('DELETE', { path }) }),
    collection: (name) => ({
      onSnapshot(tell, fail) {
        watching[name] = { tell, last: null };
        reading ||= Promise.resolve().then(() => { team.load().catch((e) => console.error(e)); return load(); }); // all boxes come in one answer
        reading.catch((e) => {
          if (['signed_out', 'not_ready'].includes(e.code)) location.replace('login.html');
          else fail(e);
        });
      },
    }),
  };
  // When you come back to this page, get the work you saved on another device.
  addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || !reading) return;
    for (const name in watching) watching[name].last = null;
    load().catch((e) => console.error(e));
    team.load().catch((e) => console.error(e));
  });

  window.claude = { use: async (name) => ({ db, sample })[name] || null };
  window.logOut = async () => { await send('/api/login', 'DELETE'); location.replace('login.html'); };
}
