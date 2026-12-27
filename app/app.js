// The screens. Everything you see is made here, and only you can approve work.
{
  const $app = document.getElementById('app'), $toast = document.getElementById('toast');

  // ---------- Making page parts ----------
  // Text always goes in as text, so nothing in an ad or a message can run as code.
  function h(tag, props, ...kids) {
    const [name, ...classes] = tag.split('.');
    const el = document.createElement(name || 'div');
    if (classes.length) el.className = classes.join(' ');
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === 'html') el.innerHTML = v; // only for our own drawings
      else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    el.append(...kids.flat(3).filter((x) => x != null && x !== false && x !== ''));
    return el;
  }
  const art = (id) => h('span.face', { html: faceArt(id) });
  const ic = (name) => h('span.i', { html: icon(name) });
  const btn = (kind, label, onclick, iconName, extra) => h(`button.${kind}`, { type: 'button', onclick, ...extra }, iconName && ic(iconName), h('span', null, label));

  let toastTimer;
  function toast(text) {
    $toast.textContent = text;
    $toast.className = 'on';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { $toast.className = ''; }, 4500);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it where you need it.'); }
    catch { toast('Copy did not work here. Hold your finger on the text to select it.'); }
  }

  // ---------- Saved data ----------
  const S = { app: {}, profiles: {}, facts: {}, private: {}, work: {}, drafts: {}, log: {} };
  const answered = new Set();
  let db = null, problem = '', loaded = false;
  const queue = {};
  function put(path, data) { // one write at a time for each place
    const [box, id] = path.split('/');
    if (data) S[box] = { ...S[box], [id]: data };
    else { const { [id]: _, ...rest } = S[box]; S[box] = rest; }
    const go = async () => {
      try { await (data ? db.doc(path).set(data) : db.doc(path).delete()); }
      catch (e) { console.error(e); toast('Not saved. Check your internet, then try again.'); throw e; }
    };
    return (queue[path] = (queue[path] || Promise.resolve()).catch(() => {}).then(go));
  }
  const quiet = (p) => p.catch(() => {});

  window.countWork = (agent) => {
    const day = dayOf(), counts = { ...S.log[day]?.counts };
    counts[LOG_NAMES[agent]] = (counts[LOG_NAMES[agent]] || 0) + 1;
    quiet(put(`log/${day}`, { counts }));
  };

  const bid = () => S.app.state?.bid || '';
  const profile = () => S.profiles[bid()];
  const facts = () => ({ answers: {}, extra: [], wishes: {}, ...S.facts[bid()], lowest: S.private[bid()]?.lowest });
  const draftOf = (kind) => { const d = S.drafts[kind]; return d && (d.bid === bid() || d.fresh) ? d : null; };
  const kindsOf = (agent) => (agent === 'messages' ? ['messages', 'reply'] : [TEAM[agent].key]);
  const workOf = (agent) => Object.entries(S.work).filter(([, w]) => w.bid === bid() && kindsOf(agent).includes(w.kind))
    .map(([id, w]) => ({ id, ...w })).sort((a, b) => (a.approved_on < b.approved_on ? 1 : -1));
  const newest = (kind) => Object.values(S.work).filter((w) => w.bid === bid() && w.kind === kind).sort((a, b) => (a.approved_on < b.approved_on ? 1 : -1))[0]?.data;
  const made = (agent) => workOf(agent).reduce((n, w) => n + ((w.data.ads || w.data.messages || w.data.reels)?.length || 1), 0);
  const calls = (agent, day) => Object.entries(S.log).reduce((n, [d, l]) => n + (!day || d === day ? l.counts?.[LOG_NAMES[agent]] || 0 : 0), 0);
  const newId = () => `${stamp().replace(/\D/g, '')}-${Math.random().toString(36).slice(2, 7)}`;

  function when(t) {
    const d = new Date(t), s = (Date.now() - d) / 1000;
    if (Math.abs(s) < 60) return 'just now';
    if (s > 0 && s < 3600) return `${Math.floor(s / 60)} min ago`;
    if (t.slice(0, 10) === dayOf()) return `today, ${t.slice(11, 16)}`;
    return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })}, ${t.slice(11, 16)}`;
  }

  // ---------- Typed text is kept while the screen changes ----------
  let typed = {};
  const field = (id, props = {}, tag = 'input') => {
    const { start = '', ...rest } = props;
    return h(tag, { id, autocomplete: 'off', ...rest, value: typed[id] ?? start,
      oninput: (e) => { typed[id] = e.target.value; if (tag === 'textarea') grow(e.target); } });
  };
  const val = (id) => (typed[id] ?? document.getElementById(id)?.value ?? '').trim();
  const grow = (el) => { el.style.height = 'auto'; el.style.height = `${Math.min(el.scrollHeight + 2, 200)}px`; };
  const clear = (...ids) => ids.forEach((id) => delete typed[id]);

  // ---------- Moving between screens ----------
  const NAMES = { home: '', manager: 'manager', facts: 'facts', ...Object.fromEntries(IDS.map((id) => [id, TEAM[id].name.toLowerCase().replaceAll(' ', '-')])) };
  const readHash = () => Object.keys(NAMES).find((k) => NAMES[k] && NAMES[k] === location.hash.slice(1)) || 'home';
  let screen = 'home', picked = {}, toTop = true;
  function open(name) {
    toTop = name !== screen;
    screen = name;
    if (location.hash.slice(1) !== NAMES[name]) location.hash = NAMES[name];
    render();
  }
  addEventListener('hashchange', () => { const next = readHash(); if (next !== screen) { screen = next; toTop = true; render(); } });
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && screen !== 'home') open('home'); });

  // ---------- Jobs ----------
  const jobs = {}; // one job for each agent
  const M = { busy: false, news: [], error: '' };
  const WHY = {
    no_claude: 'Claude is not available here. Open this page in Claude, signed in to your account.',
    not_granted: 'The app needs your permission to use Claude. Reload the page, try again and choose Allow.',
    rate_limited: 'You have used Claude a lot just now. Wait a while, then try again.',
    session_expired: 'Please sign in to Claude again, then try again.',
    refused: 'Claude did not want to write this. Change the words of the job.',
    sampling_disabled: 'Claude is not available for this account.',
  };
  const why = (e) => { console.error(e); return e?.say || WHY[e?.code] || 'The work was not finished. Check your internet and try again.'; };
  const stop = (agent) => { jobs[agent]?.ctl?.abort(); };

  function factsFor(agent, job) {
    if (agent !== 'avatar') return facts();
    if (job.fresh) return { answers: job.answers || {}, extra: [], wishes: {}, lowest: facts().lowest };
    const p = profile();
    return { answers: job.answers || p.answers, extra: p.extra || [], wishes: p.wishes || {}, lowest: facts().lowest };
  }
  const known = (agent, f) => (k) => (k === PRIVATE ? S.private[bid()]?.lowest != null : f.answers[k] != null);

  function startJob(agent, job, { customer = '', fresh = false, voice = '' } = {}) {
    if (jobs[agent]?.step === 'writing') return toast(`${TEAM[agent].name} is still working.`);
    if (agent !== 'avatar' && !profile()) { toast('First make your customer profile. The other agents need it.'); return open('avatar'); }
    if (agent === 'avatar' && !profile()) fresh = true;
    if (agent === 'chatbot') { jobs.chatbot = { step: 'chat', chat: [], questions: [] }; return open('chatbot'); }
    if (agent === 'publisher') {
      if (!newest('ads')) { toast('There is no approved ad yet.'); return open('ads'); }
      jobs.publisher = { step: 'form' };
      return open('publisher');
    }
    const kind = customer ? 'reply' : TEAM[agent].key;
    const j = (jobs[agent] = { agent, kind, job, customer, fresh, voice, requests: [job], old: customer || fresh ? null : draftOf(kind)?.data || (agent === 'avatar' ? profile()?.avatar : newest(kind)) });
    j.missing = Object.keys(QUESTIONS[agent]).filter((k) => !known(agent, factsFor(agent, j))(k));
    open(agent);
    if (j.missing.length) { j.step = 'ask'; render(); } else write(j);
  }

  async function answerQuestions(j) {
    const got = Object.fromEntries(j.missing.map((k) => [k, val(`ask-${k}`) || '(skipped)']));
    if (j.agent === 'avatar' && got.business === '(skipped)') return toast('Please write the business name first.');
    if (j.agent === 'avatar') { j.answers = got; if (j.work) j.requests.push('I corrected the facts. Change the work to match them.'); }
    else {
      const { [PRIVATE]: lowest, ...rest } = got;
      const f = S.facts[bid()] || { extra: [], wishes: {} };
      quiet(put(`facts/${bid()}`, { ...f, answers: { ...f.answers, ...rest } }));
      if (lowest) quiet(put(`private/${bid()}`, { lowest }));
    }
    clear(...j.missing.map((k) => `ask-${k}`));
    write(j);
  }

  async function write(j) {
    Object.assign(j, { step: 'writing', error: '', ctl: new AbortController() });
    const f = factsFor(j.agent, j);
    j.factsUsed = JSON.stringify(f);
    render();
    try {
      const { work, news } = await writeWork(j.kind, { profile: profile()?.avatar, facts: f, requests: j.requests, old: j.old, customer: j.customer }, j.ctl.signal);
      if (jobs[j.agent] !== j) return;
      Object.assign(j, { work, old: work, news, step: 'review' });
      if (j.voice) readAloud(j.voice === 'ne' ? 'तपाईंको ड्राफ्ट तयार भयो। पढ्नुहोस्, अनि स्वीकृत गर्ने बटन थिच्नुहोस्।' : 'Your draft is ready. Please read it, then press Approve or write what to change.');
      j.voice = '';
      const draft = { bid: bid(), data: work, requests: j.requests, news, saved_on: stamp() };
      if (j.fresh) draft.fresh = true;
      if (j.answers) draft.answers = j.answers;
      if (j.kind !== 'reply') quiet(put(`drafts/${j.kind}`, draft));
    } catch (e) {
      if (jobs[j.agent] !== j) return;
      if (e?.code === 'cancelled') { j.step = j.work ? 'review' : ''; if (!j.work) delete jobs[j.agent]; }
      else Object.assign(j, { step: 'error', error: why(e) });
    }
    render();
  }

  function change(j) {
    const text = val('change');
    if (!text) return toast('Write what to change first.');
    clear('change');
    j.requests.push(text);
    write(j);
  }

  function continueDraft(agent) {
    const kind = TEAM[agent].key, d = draftOf(kind);
    jobs[agent] = { agent, kind, customer: '', fresh: !!d.fresh, answers: d.answers, requests: d.requests || [], work: d.data, old: d.data, news: d.news || [], step: 'review' };
    jobs[agent].factsUsed = JSON.stringify(factsFor(agent, jobs[agent]));
    render();
  }

  // Only the Approve button comes here. No agent can do it.
  async function approve(j) {
    if (j.saving) return;
    const f = factsFor(j.agent, j);
    if (privatePriceIn(j.work, f).length && !j.sure) { j.sure = true; return render(); }
    j.saving = true;
    const now = stamp();
    try {
      let home = bid();
      if (j.kind === 'avatar') {
        const old = profile();
        if (j.fresh) home = newId();
        await put(`profiles/${home}`, { ...(j.fresh ? { extra: [], wishes: {} } : old), answers: f.answers, business: f.answers.business, avatar: j.work, approved_on: now });
        if (j.fresh) await put('app/state', { ...S.app.state, bid: home });
      }
      await put(`work/${newId()}`, { bid: home, kind: j.kind, approved_on: now, data: j.work, ...(j.customer && { customer: j.customer }) });
      if (j.kind !== 'reply') await put(`drafts/${j.kind}`, null);
    } catch { j.saving = false; return; }
    j.fresh = false;
    picked[j.agent] = null;
    toast('Approved and saved. Nothing was sent or posted.');
    j.news = realNews(j.agent, factsFor(j.agent, j), j.news || []);
    if (j.news.length) j.step = 'news'; else delete jobs[j.agent];
    toTop = true;
    render();
  }

  function saveNews(agent, news) {
    const inProfile = agent === 'avatar';
    const base = inProfile ? profile() : { answers: {}, extra: [], wishes: {}, ...S.facts[bid()] };
    const next = structuredClone(base);
    next.extra ||= []; next.wishes ||= {};
    news.forEach(({ about, fact }, i) => {
      if (!(typed[`news-${i}`] ?? true)) return;
      if (about === 'wish') (next.wishes[TEAM[agent].name] ||= []).push(fact);
      else if (about === 'other' || (inProfile && !(about in QUESTIONS.avatar))) next.extra.push(fact);
      else next.answers[about] = fact;
    });
    if (inProfile) next.business = next.answers.business;
    quiet(put(`${inProfile ? 'profiles' : 'facts'}/${bid()}`, next).then(() => toast('Saved. All your agents will use it.')));
    clear(...news.map((_, i) => `news-${i}`));
  }

  const speakUp = () => { if (M.busy) return toast('The Manager is still thinking.'); if (!loaded) return toast('Your saved work is still loading.'); Voice.talk((text, lang) => tellManager(text, lang)); };
  const mic = () => aiOn() && h('button.mic', { type: 'button', onclick: speakUp, 'aria-label': 'Speak to the Manager in Nepali or English', title: 'Speak in Nepali or English' }, ic('mic'));

  // ---------- The on/off button and the money (only on the website, where questions cost API credit) ----------
  const team = window.team;
  const aiOn = () => !team || team.on;
  const dollars = (n) => (n > 0 && n < 0.01 ? 'under $0.01' : `$${n.toFixed(2)}`);
  let flipping = false;
  async function flip() {
    if (flipping) return;
    flipping = true;
    const on = !team.on;
    if (!on) { M.ctl?.abort(); IDS.forEach(stop); Voice.turnOn(false); } // stop at once, also work that is running
    try { await team.set(on); toast(on ? 'Your AI team is on.' : 'Your AI team is off. It cannot use your Claude credit now.'); }
    catch (e) { console.error(e); toast(e.say || 'The button did not work. Check your internet and try again.'); }
    flipping = false;
    Voice.turnOn(aiOn());
    render();
  }
  if (team) team.changed = () => { Voice.turnOn(aiOn()); fresh(); };
  const power = () => team?.ready && h(`button.power${team.on ? '.on' : ''}`, { type: 'button', role: 'switch', 'aria-checked': String(team.on), 'aria-label': 'AI team', title: team.on ? 'Turn the AI team off' : 'Turn the AI team on', onclick: flip }, h('i'), h('span', null, team.on ? 'AI is on' : 'AI is off'));
  function money() {
    if (!team?.ready) return null;
    const today = dayOf(), first = Object.keys(team.spent).sort()[0];
    const sum = (start) => dollars(Object.entries(team.spent).reduce((n, [d, x]) => n + (d.startsWith(start) ? x : 0), 0));
    return h('section.glass.money', null, h('h2', null, 'Money used'),
      h('p', null, h('b', null, sum(today)), h('small', null, 'today')), h('p', null, h('b', null, sum(today.slice(0, 7))), h('small', null, 'this month')), h('p', null, h('b', null, sum('')), h('small', null, first ? `since ${first}` : 'in total')),
      h('small', null, 'Claude credit used by this website. This is an estimate. ', h('a', { href: 'https://platform.claude.com/', target: '_blank', rel: 'noopener' }, 'See the exact cost')));
  }
  const noVoice = () => toast('This device has no voice for this language. Please read the answer.');
  async function readAloud(text) { if (!(await Voice.say(text))) noVoice(); }

  // voice is ne or en when you spoke, and empty when you typed
  async function tellManager(text, voice = '') {
    if (M.busy || !text) return;
    if (!loaded) return toast('Your saved work is still loading.');
    if (!voice) clear('tell'); // the box is empty again
    const turns = [...(S.app.chat?.turns || []), { role: 'user', content: text, at: stamp() }].slice(-30);
    quiet(put('app/chat', { turns }));
    Object.assign(M, { busy: true, error: '', news: [], ctl: new AbortController() });
    open('manager');
    try {
      const p = profile(), f = S.facts[bid()];
      const a = await askManager(turns.slice(-16).map(({ role, content }) => ({ role, content })), {
        business: p?.business || 'No customer profile yet', customer_profile: p?.avatar, facts: f?.answers, other_facts: f?.extra, wishes: f?.wishes,
        approved: { ads: newest('ads'), messages: newest('messages'), reels: newest('reels') },
        drafts_waiting: Object.keys(S.drafts).filter(draftOf), work_counts: Object.fromEntries(IDS.map((id) => [id, workOf(id).length])),
      }, M.ctl.signal, voice);
      const said = a.reply || `I am giving this job to the ${TEAM[a.give_job_to].name}.`;
      quiet(put('app/chat', { turns: [...S.app.chat.turns, { role: 'assistant', content: said, at: stamp(), ...(a.give_job_to && { to: a.give_job_to }) }] }));
      M.busy = false;
      M.news = profile() ? realNews('manager', facts(), a.new_facts) : [];
      // Work and new facts need your eyes, so then the microphone stays closed.
      if (voice) Voice.reply(said, () => !a.give_job_to && !M.news.length && !M.busy && screen === 'manager').then((ok) => ok || noVoice());
      if (a.give_job_to && !M.news.length) { if (screen === 'manager') return startJob(a.give_job_to, a.job || text, { customer: a.customer_message, voice }); toast(`${TEAM[a.give_job_to].name} is ready for this job. Open Manager.`); }
    } catch (e) {
      M.busy = false;
      if (e?.code !== 'cancelled') { M.error = why(e); }
      typed.tell ??= text; // so you do not need to type it again
      quiet(put('app/chat', { turns: S.app.chat.turns.slice(0, -1) }));
    }
    toEnd = true;
    render();
  }

  async function customerSays() {
    const j = jobs.chatbot, text = val('say');
    if (!text || j.busy) return;
    clear('say');
    j.chat.push({ who: 'customer', text });
    Object.assign(j, { busy: true, error: '', ctl: new AbortController() });
    toEnd = true;
    render();
    try {
      const a = await askChatbot(j.chat, { profile: profile().avatar, facts: facts(), business: profile().business, approved: newest('messages') }, j.ctl.signal);
      j.chat.push({ who: 'bot', text: a.reply });
      if (a.stopped) j.chat.push({ who: 'note', text: 'Stopped: the reply had your private lowest price, so it was changed.' });
      if (a.needs_owner) {
        j.chat.push({ who: 'note', text: `It would call you: ${a.question_for_owner}` });
        if (!j.questions.includes(a.question_for_owner)) j.questions.push(a.question_for_owner);
      }
      if (a.customer_said_stop) j.chat.push({ who: 'note', text: 'The customer said stop. The chatbot would send nothing more.' });
    } catch (e) { // forget the message that failed
      j.chat.pop();
      typed.say ??= text;
      if (e?.code !== 'cancelled') j.error = why(e);
    }
    j.busy = false;
    toEnd = true;
    render();
  }
  function endChat() {
    const j = jobs.chatbot;
    if (j.busy) return toast('Wait for the answer first.');
    if (!j.chat.length) { delete jobs.chatbot; return render(); }
    quiet(put(`work/${newId()}`, { bid: bid(), kind: 'practice', approved_on: stamp(), data: { chat: j.chat, questions: j.questions } }));
    j.step = 'teach';
    toTop = true;
    render();
  }
  function teach() {
    const j = jobs.chatbot, f = structuredClone({ answers: {}, extra: [], wishes: {}, ...S.facts[bid()] });
    j.questions.forEach((q, i) => { if (val(`teach-${i}`)) f.extra.push(`${q} ${val(`teach-${i}`)}`); });
    if (val('teach-wish')) (f.wishes.Chatbot ||= []).push(val('teach-wish'));
    quiet(put(`facts/${bid()}`, f));
    clear('teach-wish', ...j.questions.map((_, i) => `teach-${i}`));
    delete jobs.chatbot;
    toast('Saved. The chatbot will know this next time.');
    render();
  }

  async function runCheck() {
    const j = jobs.publisher, num = (id) => { const t = plainDigits(val(id)).replaceAll(',', ''); return /^\d+(\.\d+)?$/.test(t) ? +t : NaN; };
    const form = { ad: newest('ads').ads[+(typed['pub-ad'] ?? 0)], called: typed['pub-called'], free: typed['pub-free'], photo: typed['pub-photo'],
      places: val('pub-places'), money: typed['pub-money'] || 'NPR', daily: num('pub-daily'), days: num('pub-days'), most: num('pub-most') };
    if (!form.places) return toast('Write where people should see the ad.');
    if (!(form.daily >= 0.5) || !(form.most >= 0.5)) return toast('Write the money as numbers only.');
    if (!Number.isInteger(form.days) || form.days < 1 || form.days > 30) return toast('Days must be a whole number from 1 to 30.');
    Object.assign(j, { step: 'writing', ctl: new AbortController() });
    render();
    try { Object.assign(j, { step: 'result', result: await checkAd(form, { profile: profile().avatar, facts: facts() }, j.ctl.signal) }); }
    catch (e) { j.step = 'form'; if (e?.code !== 'cancelled') j.error = why(e); }
    toTop = true;
    render();
  }

  // ---------- Showing work ----------
  const title = (key) => { const t = key.replaceAll('_', ' '); return t[0].toUpperCase() + t.slice(1); };
  const words = (v) => (Array.isArray(v) ? (v.length ? h('ul', null, v.map((x) => h('li', null, x))) : h('p.dim', null, 'Nothing')) : h('p.words', null, v || '(none)'));
  const part = (k, v) => h('.part', null, h('h4', null, title(k)), words(v));
  const card = (cls, head, kids, text) => h(`article.card${cls}`, null, h('header', null, h('h3', null, head), text && btn('round', 'Copy', () => copy(text), 'copy', { 'aria-label': 'Copy' })), kids);
  const list = (name, items) => items?.length ? card('.small', name, words(items)) : null;

  function showWork(kind, d) {
    if (kind === 'ads') return h('.cards', null,
      d.ads.map((a, i) => card('.ad', a.headline, [h('p.words', null, a.main_text), h('.tags', null, h('span.tag', null, a.button), h('span.tag', null, a.language)), part('picture_or_video', a.picture_or_video)], `${a.headline}\n\n${a.main_text}`)),
      card('', 'Ad plan', Object.entries(d.plan).map(([k, v]) => part(k, v))),
      list('Check before posting', d.check_before_posting), list('Facts still missing', d.facts_still_missing));
    if (kind === 'messages' || kind === 'reply') return h('.cards', null,
      d.messages.map((m) => card('.msg', m.when_to_use, [h('p.words.bubble', null, m.text), h('.tags', null, h('span.tag', null, m.language))], m.text)),
      list('Check before sending', d.check_before_sending), list('Facts still missing', d.facts_still_missing));
    if (kind === 'reels') return h('.cards', null,
      d.reels.map((r) => card('.reel', r.title, [h('.tags', null, h('span.tag', null, r.length)), ...['first_3_seconds', 'what_to_film', 'words_on_screen', 'what_to_say', 'caption', 'hashtags'].map((k) => part(k, r[k]))], `${r.caption}\n${r.hashtags}`)),
      list('Posting plan', d.posting_plan), list('Check before posting', d.check_before_posting), list('Facts still missing', d.facts_still_missing));
    if (kind === 'avatar') return h('.cards', null,
      card('.wide', d.title, [h('p.words', null, d.who_they_are), h('.two', null, part('where_they_live', d.where_they_live), part('who_helps_them_decide', d.who_helps_them_decide))]),
      ['what_they_want', 'what_worries_them', 'languages', 'where_to_reach_them', 'message_ideas', 'questions_to_check_a_lead', 'never_promise', 'my_guesses'].map((k) => list(title(k), d[k])));
    if (kind === 'practice') return h('.cards', null, card('.wide', 'Practice chat', chatLines(d.chat)), list('It needed you for', d.questions));
    return h('.cards', null, card('.wide', d.headline, [h('p.words', null, d.main_text), h('.two', null, Object.entries(d).filter(([k]) => !['headline', 'main_text'].includes(k)).map(([k, v]) => part(k, v)))], `${d.headline}\n\n${d.main_text}`));
  }
  const chatLines = (chat) => h('.chat', null, chat.map((c) => h(`p.line.${c.who}`, null, c.text)));

  function summary(w) {
    const d = w.data, n = (x, one, many) => `${x.length} ${x.length === 1 ? one : many}`;
    return {
      ads: () => [n(d.ads, 'ad', 'ads'), d.ads.map((a) => a.headline)], messages: () => [n(d.messages, 'message', 'messages'), d.messages.map((m) => m.when_to_use)],
      reply: () => ['Reply to a customer', d.messages.map((m) => m.text)], reels: () => [n(d.reels, 'reel', 'reels'), d.reels.map((r) => r.title)],
      avatar: () => ['Customer profile', [d.title]], practice: () => ['Practice chat', [n(d.questions, 'question for you', 'questions for you'), d.chat[0]?.text]],
      publish: () => ['Ad passed all checks', [d.headline]],
    }[w.kind]();
  }

  // ---------- Home, like picture 1 ----------
  const status = (id) => {
    const j = jobs[id];
    if (j?.step === 'writing' || j?.busy) return ['busy', 'Working'];
    if (j?.step === 'ask' || j?.step === 'news') return ['you', 'Needs you'];
    if (j?.step === 'review' || draftOf(TEAM[id].key)) return ['you', 'Draft waiting'];
    if (!profile() && id !== 'avatar') return ['off', 'Needs profile'];
    return TEAM[id].practice ? ['blue', 'Practice'] : ['ok', 'Ready'];
  };
  const week = () => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return dayOf(d); });

  function person(id) {
    const t = TEAM[id], [tone, label] = status(id), days = week().map((d) => calls(id, d)), top = Math.max(1, ...days);
    return h('button.person', { type: 'button', onclick: () => open(id), 'aria-label': `Open ${t.name}` },
      h('.who', null, h('.ring', null, art(id), h(`span.state.${tone}`, null, label)), h('strong', null, t.name), h('small', null, t.does)),
      h('.nums', null, h('small', null, t.made), h('b', null, String(made(id))),
        h('.week', { title: 'Work in the last 7 days' }, days.map((n) => h('i', { style: `height:${n ? 18 + 82 * n / top : 6}%` }))),
        h('small', null, 'Times worked'), h('b', null, String(calls(id)))));
  }

  function home() {
    const totals = IDS.map((id) => calls(id)), top = Math.max(1, ...totals), waiting = IDS.filter((id) => draftOf(TEAM[id].key));
    const feed = Object.values(S.work).filter((w) => w.bid === bid()).sort((a, b) => (a.approved_on < b.approved_on ? 1 : -1)).slice(0, 4);
    const hour = new Date().getHours();
    return h('.home', null,
      h('nav.side', null, sideButton('home', 'Home'), sideButton('manager', 'Manager'), sideButton('facts', 'Facts')),
      h('header.top', null, h('.brand', null, h('span.mark', { html: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><path d="M12 2l8.5 5v10L12 22l-8.5-5V7Z"/><path d="M16 9.5A4.5 4.5 0 1 0 16 15v-3h-3.5"/></svg>' }), 'Grahak Manager'),
        h('.hello', null, h('p', null, hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'), h('small', null, profile()?.business || 'Your business is not set up yet')), power()),
      h('.row', null, IDS.slice(0, 3).map(person)),
      h('.mid', null,
        h('section.glass.over', null, h('h2', null, 'Team overview'), h('small', null, 'How many times each agent worked'),
          h('.bars', null, IDS.map((id, i) => h('.col', { title: `${TEAM[id].name}: ${totals[i]}` }, h('b', null, String(totals[i])), h('i', { style: `height:${Math.max(3, 74 * totals[i] / top)}%` }), h('span', null, ic(id))))),
          h('p.sum', null, h('b', null, String(totals.reduce((a, b) => a + b, 0))), h('small', null, 'times in total'))),
        h('section.hero', null, h('canvas', { 'aria-hidden': true }), h('h1', null, 'What should your', h('br'), 'AI team do?'),
          h('form.tell', { onsubmit: (e) => { e.preventDefault(); tellManager(val('tell')); } },
            field('tell', { placeholder: 'Write 2 ads for my room…', 'aria-label': 'Tell the Manager what you need' }), mic(), h('button.glow', { type: 'submit' }, h('span', null, 'Ask Manager'), ic('go'))),
          h('p.sub', null, 'Nothing is sent or posted without you.')),
        h('section.glass.feed', null, h('h2', null, 'Activity'),
          waiting.map((id) => h('button.ev.you', { type: 'button', onclick: () => open(id) }, `${TEAM[id].name}: a draft is waiting for you`, h('small', null, when(draftOf(TEAM[id].key).saved_on)))),
          feed.map((w) => { const id = IDS.find((x) => kindsOf(x).includes(w.kind)); return h('button.ev', { type: 'button', onclick: () => { picked[id] = null; open(id); } }, `${TEAM[id].name}: ${summary(w)[0].toLowerCase()}${w.kind === 'practice' || w.kind === 'publish' ? '' : ' approved'}`, h('small', null, when(w.approved_on))); }),
          !feed.length && !waiting.length && h('p.dim', null, 'Your approved work will show here. Start with the Avatar builder.'))),
      h('.row', null, IDS.slice(3).map(person)),
      money(),
      h('footer.foot', null, h('span', null, 'Drafts wait for your approval'), h('span', null, ic('lock'), 'Private to you'), window.logOut && btn('out', 'Log out', () => window.logOut().catch(() => toast('Not logged out. Check your internet and try again.')))));
  }
  const sideButton = (name, label) => h(`button.nav${screen === name ? '.on' : ''}`, { type: 'button', onclick: () => open(name), 'aria-label': label, 'aria-current': screen === name ? 'page' : null }, ic(name), h('span', null, label));

  // ---------- Agent pages, like picture 2 ----------
  function sheet(name, body, bar) {
    return h('.sheet', null,
      h('.frame', null,
        h('button.x', { type: 'button', onclick: () => open('home'), 'aria-label': 'Close and go home' }, ic('close')),
        h('h1.tab', null, name, h('span.curve', { html: '<svg viewBox="0 0 90 60" preserveAspectRatio="none"><path d="M0 0C46 0 40 60 90 60H0Z" fill="currentColor"/></svg>' })),
        h('nav.pills', null, ['manager', ...IDS, 'facts'].map((id) => h(`button.pill${screen === id ? '.on' : ''}`, { type: 'button', onclick: () => open(id), 'aria-current': screen === id ? 'page' : null }, ic(id), h('span', null, { manager: 'Manager', facts: 'Facts', avatar: 'Avatar', ads: 'Ads', messages: 'Messages', reels: 'Reels', chatbot: 'Chatbot', publisher: 'Publisher' }[id])))), power()),
      h('main.body', { id: 'body' }, body), bar && h('.dock', null, bar));
  }
  const box = (id, placeholder, label, go, iconName, extra) => h('form.bar', { onsubmit: (e) => { e.preventDefault(); go(); } },
    h('span.dot', null, ic(iconName)),
    field(id, { placeholder, 'aria-label': placeholder, rows: 1, onkeydown: (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); go(); } } }, 'textarea'), extra,
    h('button.go', { type: 'submit' }, h('span', null, label), ic('go')));
  const wait = (text, agent) => h('.wait', null, h('span.pulse', null, art(agent)), h('h2', null, text), h('p.dim', null, 'This can take a minute or two. Keep this page open.'), btn('chip', 'Stop', () => (agent === 'manager' ? M.ctl.abort() : stop(agent)), 'stop'));

  function agentPage(id) {
    const t = TEAM[id], j = jobs[id], items = workOf(id), d = draftOf(t.key);
    const last = items[0];
    const head = h('.head', null,
      h('.idcard', null, art(id), h('div', null, h('small', null, t.does), h('strong', null, t.name))),
      h('.facts', null, [[t.made, made(id)], ['Times worked', calls(id)], ['Last time', last ? when(last.approved_on) : 'not yet'], ['Now', status(id)[1]]].map(([a, b]) => h('div', null, h('small', null, a), h('b', null, String(b))))));
    if (j?.step) return sheet(t.name, [head, jobPage(id, j)], jobBar(id, j));

    const start = {
      chatbot: () => btn('go.alone', 'Start a practice chat', () => startJob('chatbot'), 'go'),
      publisher: () => btn('go.alone', 'Check an ad', () => startJob('publisher'), 'go'),
      messages: () => (typed.mode === 'customer' ? box('job', "Paste the customer's words, without their name or number", 'Write reply', () => { const c = val('job'); if (!c) return toast("Paste the customer's words first."); clear('job'); startJob('messages', 'Write a reply to this customer', { customer: c }); }, 'messages') : null),
    }[id]?.() || box('job', profile() ? t.hint : id === 'avatar' ? 'Tell me about your business' : 'First make your customer profile', 'Start', () => { const text = val('job') || t.jobs[0]; clear('job'); startJob(id, text); }, id);
    const chips = h('.chips', null,
      id === 'messages' && [h(`button.chip${typed.mode === 'customer' ? '' : '.on'}`, { type: 'button', onclick: () => { typed.mode = ''; render(); } }, 'Ready messages'), h(`button.chip${typed.mode === 'customer' ? '.on' : ''}`, { type: 'button', onclick: () => { typed.mode = 'customer'; render(); document.getElementById('job')?.focus(); } }, 'A customer wrote to me')],
      typed.mode !== 'customer' || id !== 'messages' ? t.jobs.map((x) => btn('chip', x, () => startJob(id, x), 'plus')) : null,
      id === 'avatar' && profile() && btn('chip', 'Start a different business', () => startJob('avatar', 'Make a profile for this business', { fresh: true }), 'plus'));
    const now = items.find((w) => w.id === picked[id]) || last;
    const steps = [d && { draft: true, at: d.saved_on }, ...items].filter(Boolean);
    return sheet(t.name, [head, chips,
      t.practice && h('p.note', null, id === 'chatbot' ? 'You play the customer. It is not connected to WhatsApp.' : 'It checks an approved ad and posts nothing. It is not connected to Facebook.'),
      steps.length ? h('.line-wrap', { id: `time-${id}` }, h('.time', null, steps.map((w) => w.draft
        ? h('button.step.draft', { type: 'button', onclick: () => continueDraft(id) }, h('span.node', null, ic(id)), h('span.date', null, when(w.at)), h('span.hook'), h('span.mini', null, h('em', null, 'Draft'), h('b', null, 'Waiting for your approval'), h('span', null, 'Tap to read it')))
        : h(`button.step${w === now ? '.on' : ''}`, { type: 'button', onclick: () => { picked[id] = w.id; render(); }, 'aria-pressed': w === now }, h('span.node', null, ic(id)), h('span.date', null, when(w.approved_on)), h('span.hook'), h('span.mini', null, h('em', null, summary(w)[0]), summary(w)[1].slice(0, 3).filter(Boolean).map((x) => h('span', null, x)))))))
        : h('.empty', null, h('h2', null, id === 'avatar' ? 'Start here' : 'Nothing approved yet'), h('p', null, id === 'avatar' ? 'I ask you 6 short questions and make a profile of your best customer. The other agents use it.' : 'Your approved work will stand here in a line, newest first.')),
      now && h('section.detail', null, now.customer && h('p.note', null, `The customer wrote: ${now.customer}`), showWork(now.kind, now.data))], start);
  }

  function jobPage(id, j) {
    if (j.step === 'writing') return wait(id === 'publisher' ? 'Checking your ad…' : `${TEAM[id].name} is writing…`, id);
    if (j.step === 'ask') return h('form.formcard', { id: 'askform', onsubmit: (e) => { e.preventDefault(); answerQuestions(j); } },
      h('h2', null, j.work ? 'Correct your answers' : `${j.missing.length} short question${j.missing.length > 1 ? 's' : ''}`), h('p.dim', null, 'Leave a box empty to skip it. All agents remember your answers.'), j.missing.map((k) => ask(`ask-${k}`, QUESTIONS[id][k], k, j.work && factsFor(id, j).answers[k])));
    if (j.step === 'error') return h('.empty', null, h('h2', null, 'That did not work'), h('p', null, j.error));
    if (j.step === 'news') return newsCard(j.news, factsFor(id, j).answers, () => { saveNews(id, j.news); delete jobs[id]; render(); }, () => { delete jobs[id]; render(); });
    if (j.step === 'review') {
      const secret = privatePriceIn(j.work, factsFor(id, j)), changed = j.factsUsed !== JSON.stringify(factsFor(id, j));
      return h('section.detail', null, h('.draftnote', null, h('em', null, 'Draft'), h('span', null, 'Read it. Then approve it, or say what to change.'),
        btn('chip', 'Fix a fact', () => { if (id !== 'avatar') return open('facts'); j.missing = Object.keys(QUESTIONS.avatar); j.step = 'ask'; toTop = true; render(); }, 'facts'), btn('chip', 'Close, decide later', () => { delete jobs[id]; render(); }), j.kind !== 'reply' && btn('chip', 'Delete draft', () => { delete jobs[id]; quiet(put(`drafts/${j.kind}`, null)); render(); }),
        changed && btn('chip.on', 'Facts changed. Update this draft', () => { j.requests.push('I corrected the facts. Change the work to match them.'); write(j); })),
        secret.length > 0 && h('p.warn', { role: 'alert' }, `Careful: this shows your private lowest price (${secret.join(', ')}). ${j.sure ? 'Press Approve again only if customers may see it.' : 'Ask for a change before you approve.'}`),
        j.customer && h('p.note', null, `The customer wrote: ${j.customer}`), showWork(j.kind, j.work));
    }
    if (j.step === 'chat') return h('.chatbox', null, h('p.note', null, 'You are the customer now. Nothing goes to WhatsApp.'), chatLines(j.chat), j.busy && h('p.line.bot.dots', null, 'Writing…'), j.error && h('p.warn', { role: 'alert' }, j.error));
    if (j.step === 'teach') return h('.formcard', null, h('h2', null, 'Teach your chatbot'), h('p.dim', null, j.questions.length ? 'It needed you for these. If the answer is the same for every customer, write it here and all agents will know it.' : 'It answered everything by itself.'),
      j.questions.map((q, i) => ask(`teach-${i}`, q)), ask('teach-wish', 'What should the chatbot do better next time?'));
    if (j.step === 'form') return publishForm(j);
    if (j.step === 'result') { const { problems, plan } = j.result; return h('section.detail', null, h(`.verdict${problems.length ? '' : '.good'}`, null, h('h2', null, problems.length ? 'Not ready' : 'All checks passed'), problems.length ? h('ol', null, problems.map((p) => h('li', null, p))) : h('p', null, 'Copy the ad and post it by hand. Nothing was posted and no money was spent.')), showWork('publish', plan)); }
  }
  function jobBar(id, j) {
    const close = () => { delete jobs[id]; render(); };
    return {
      ask: () => h('.bar.end', null, btn('chip', 'Stop', close), h('button.go', { type: 'submit', form: 'askform' }, h('span', null, 'Continue'), ic('go'))),
      error: () => h('.bar.end', null, btn('chip', 'Close', close), btn('go', 'Try again', () => write(j), 'go')),
      review: () => h('.bar.review', null, h('form.inner', { onsubmit: (e) => { e.preventDefault(); change(j); } }, field('change', { placeholder: 'What should change?', 'aria-label': 'What should change?', rows: 1 }, 'textarea'), h('button.chip', { type: 'submit' }, 'Change it')), btn('go.yes', j.sure ? 'Approve anyway' : 'Approve', () => approve(j), 'check')),
      chat: () => [box('say', 'Write as a customer…', 'Send', customerSays, 'messages'), btn('chip.endchat', 'End chat', endChat)],
      teach: () => h('.bar.end', null, btn('chip', 'Skip', close), btn('go', 'Save', teach, 'check')),
      form: () => h('.bar.end', null, btn('chip', 'Stop', close), btn('go', 'Check this ad', runCheck, 'go')),
      result: () => h('.bar.end', null, btn('chip', j.result.problems.length ? 'Close' : 'Close, do not save', close), j.result.problems.length ? btn('go', 'Change the answers', () => { j.step = 'form'; render(); }, 'back') : btn('go', 'Finish and save', () => { quiet(put(`work/${newId()}`, { bid: bid(), kind: 'publish', approved_on: stamp(), data: j.result.plan })); close(); toast('Saved. You must post this ad by hand.'); }, 'check')),
    }[j.step]?.();
  }
  const ask = (id, question, key, start) => h('label.ask', { for: id }, h('span', null, question), field(id, { rows: 1, start, class: key === PRIVATE ? 'secret' : null }, 'textarea'), key === PRIVATE && h('small', null, 'Hidden until you tap it. No agent sees it.'));
  const check = (id, text, start = false) => h('label.check', { for: id }, h('input', { type: 'checkbox', id, checked: typed[id] ?? start, onchange: (e) => { typed[id] = e.target.checked; } }), h('span', null, text));
  const choose = (id, options, now) => h('.chips', { role: 'group' }, options.map(([v, label]) => h(`button.chip${String(typed[id] ?? now) === String(v) ? '.on' : ''}`, { type: 'button', 'aria-pressed': String(typed[id] ?? now) === String(v), onclick: () => { typed[id] = v; render(); } }, label)));

  function publishForm(j) {
    const phone = facts().answers.contact || '(no number)', ads = newest('ads').ads;
    return h('.formcard', null, h('h2', null, 'Check an ad before you post it'), j.error && h('p.warn', { role: 'alert' }, j.error),
      h('.ask', null, h('span', null, 'Which ad?'), choose('pub-ad', ads.map((a, i) => [i, a.headline]), 0)),
      looksLikeSample(phone) && h('p.warn', null, `Careful: ${phone} looks like a sample number. Change it in Facts if it is not yours.`),
      check('pub-called', `I called ${phone} and my own phone rang`), check('pub-free', 'It is still free, with the same price, today'), check('pub-photo', 'I have a real photo or video of it, as it looks now'),
      ask('pub-places', 'Where should people see the ad? (for example: Kathmandu, Nepal)'),
      h('.ask', null, h('span', null, 'Which money do you pay with?'), choose('pub-money', [['NPR', 'NPR'], ['USD', 'USD']], 'NPR')),
      h('.three', null, ask('pub-daily', 'Money for one day'), ask('pub-days', 'How many days? (1 to 30)'), ask('pub-most', 'The most you want to spend')));
  }
  function newsCard(news, answers, yes, no) {
    return h('.formcard', null, h('h2', null, 'Shall I remember this?'), h('p.dim', null, 'All agents will use it next time.'),
      news.map(({ about, fact }, i) => check(`news-${i}`, about === 'wish' ? `Your wish: ${fact}` : about === 'other' ? fact : `${ALL_QUESTIONS[about] || QUESTIONS.avatar[about]} New: ${fact}${answers[about] ? ` (old: ${answers[about]})` : ''}`, true)),
      h('.chips', null, btn('go', 'Save', yes, 'check'), btn('chip', 'No', no)));
  }

  function managerPage() {
    const turns = S.app.chat?.turns || [];
    return sheet('Manager', [h('.chatbox', null,
      !turns.length && h('.empty', null, art('manager'), h('h2', null, 'Tell me what you need'), h('p', null, 'I choose the right agent and give it the job. Write or press the microphone and speak, in Nepali or English.')),
      h('.chat', null, turns.map((t) => h(`p.line.${t.role === 'user' ? 'customer' : 'bot'}`, null, t.content, t.role !== 'user' && aiOn() && btn('listen', 'Listen', () => readAloud(t.content), 'sound'), t.to && TEAM[t.to] && btn('chip', `Open ${TEAM[t.to].name}`, () => open(t.to), 'go')))),
      M.busy && h('.dots', null, h('p.line.bot', null, 'Thinking…'), btn('chip', 'Stop', () => M.ctl.abort(), 'stop')), M.error && h('p.warn', { role: 'alert' }, M.error),
      M.news.length > 0 && newsCard(M.news, facts().answers, () => { saveNews('manager', M.news); M.news = []; render(); }, () => { M.news = []; render(); })),
      turns.length > 0 && !M.busy && h('.chips.mid', null, btn('chip', 'Clear this chat', () => { quiet(put('app/chat', { turns: [] })); render(); }))],
      box('tell', 'Tell the Manager what you need…', 'Ask', () => tellManager(val('tell')), 'manager', mic()));
  }

  function factsPage() {
    const p = profile(), f = facts();
    if (!p) return sheet('Facts', h('.empty', null, h('h2', null, 'No facts yet'), h('p', null, 'Start with the Avatar builder. It asks about your business.'), btn('go', 'Open Avatar builder', () => open('avatar'), 'go')));
    const wishes = Object.entries(f.wishes).flatMap(([who, l]) => l.map((w, i) => ({ who, w, i })));
    const save = () => {
      const base = S.facts[bid()] || {}, answers = { ...base.answers };
      for (const k of Object.keys(ALL_QUESTIONS)) if (k !== PRIVATE && typed[`fact-${k}`] != null) answers[k] = typed[`fact-${k}`].trim() || '(skipped)';
      const extra = (f.extra || []).map((x, i) => (typed[`extra-${i}`] ?? x).trim()).concat(val('extra-new')).filter(Boolean);
      const next = structuredClone(f.wishes);
      wishes.forEach(({ who, i }) => { next[who][i] = (typed[`wish-${who}-${i}`] ?? next[who][i]).trim(); });
      for (const who in next) next[who] = next[who].filter(Boolean);
      const jobs = [put(`facts/${bid()}`, { answers, extra, wishes: next })];
      if (typed[`fact-${PRIVATE}`] != null) jobs.push(put(`private/${bid()}`, { lowest: val(`fact-${PRIVATE}`) || '(skipped)' }));
      clear(...Object.keys(typed).filter((k) => /^(fact|extra|wish)-/.test(k)));
      Promise.all(jobs).then(() => toast('Facts saved. Old approved work does not change by itself.')).catch(() => {});
      render();
    };
    const others = Object.entries(S.profiles);
    return sheet('Facts', [h('.head', null, h('.idcard.plain', null, h('div', null, h('small', null, 'Business'), h('strong', null, p.business))), h('p.lead', null, 'Every agent uses these facts. Correct them here once.')),
      others.length > 1 && h('.chips', null, others.map(([id, x]) => h(`button.chip${id === bid() ? '.on' : ''}`, { type: 'button', onclick: () => { for (const a in jobs) { stop(a); delete jobs[a]; } typed = {}; quiet(put('app/state', { ...S.app.state, bid: id })); render(); } }, x.business))),
      looksLikeSample(f.answers.contact) && h('p.warn', null, `Careful: ${f.answers.contact} looks like a sample number. Customers will use the number written here.`),
      h('.formcard.grid', null, Object.entries(ALL_QUESTIONS).map(([k, q]) => ask(`fact-${k}`, q, k, k === PRIVATE ? f.lowest : f.answers[k] === '(skipped)' ? '' : f.answers[k]))),
      h('.formcard.grid', null, h('h2', null, 'Other facts and wishes'), f.extra.map((x, i) => ask(`extra-${i}`, 'Other fact (empty it to remove it)', '', x)), wishes.map(({ who, w, i }) => ask(`wish-${who}-${i}`, `Your wish for ${who}`, '', w)), ask('extra-new', 'Add a new fact (for example: bike parking)'))],
      h('.bar.end', null, h('span.dim', null, 'Press Save after you change something'), btn('go', 'Save facts', save, 'check')));
  }

  // ---------- Drawing the screen ----------
  let toEnd = false, later = false, composing = false;
  function render() {
    const old = document.activeElement, keep = old?.id && $app.contains(old) ? [old.id, old.selectionStart, old.selectionEnd] : null;
    const scroll = document.getElementById('body')?.scrollTop || 0, side = document.querySelector('.line-wrap')?.scrollLeft || 0, pills = document.querySelector('.pills')?.scrollLeft;
    later = false;
    const page = !loaded ? h('.boot', null, problem || 'Opening your saved work…') : screen === 'home' ? home() : screen === 'manager' ? managerPage() : screen === 'facts' ? factsPage() : agentPage(screen);
    $app.replaceChildren(page);
    document.body.className = loaded && screen !== 'home' ? 'light' : '';
    document.querySelectorAll('textarea').forEach((el) => { if (el.scrollHeight > el.clientHeight) grow(el); });
    const body = document.getElementById('body'), row = document.querySelector('.pills');
    if (row) { if (pills == null || toTop) row.querySelector('.on')?.scrollIntoView({ block: 'nearest', inline: 'center' }); else row.scrollLeft = pills; }
    if (body) body.scrollTop = toEnd || (toTop && screen === 'manager') ? body.scrollHeight : toTop ? 0 : scroll;
    else if (toTop) scrollTo(0, 0);
    const line = document.querySelector('.line-wrap'); if (line && !toTop) line.scrollLeft = side;
    if (keep && !toTop) { const el = document.getElementById(keep[0]); if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep[1], keep[2]); } catch { /* not a text box */ } } }
    toTop = toEnd = false;
    wave();
  }
  // News from another device waits until you stop typing.
  function fresh() {
    const el = document.activeElement;
    if (composing || (el && $app.contains(el) && /INPUT|TEXTAREA/.test(el.tagName))) later = true; else render();
  }
  addEventListener('compositionstart', () => { composing = true; });
  addEventListener('compositionend', () => { composing = false; });
  addEventListener('focusout', () => setTimeout(() => { if (later) fresh(); }, 250));

  // The moving dots behind the question on the home screen.
  let frame;
  function wave() {
    cancelAnimationFrame(frame);
    const c = document.querySelector('.hero canvas');
    if (!c) return;
    const g = c.getContext('2d'), calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
    let last = 0;
    const draw = (t) => {
      if (!c.isConnected) return;
      frame = calm ? 0 : requestAnimationFrame(draw);
      if (t - last < 40 && last) return;
      last = t;
      const w = (c.width = c.clientWidth), hh = (c.height = c.clientHeight), s = t / 4200;
      for (let row = 0; row < 16; row++) {
        g.fillStyle = `hsl(${212 + row * 3.6} 95% 64% / ${0.62 - row * 0.03})`;
        for (let x = 0; x < w; x += 7) {
          const p = x / w, y = hh * 0.62 + Math.sin(p * 7 + s + row * 0.09) * hh * 0.17 * Math.sin(p * 3.1 + 0.4) + (row - 8) * (3 + 7 * Math.abs(Math.sin(p * 5 + s * 0.7)));
          g.fillRect(x, y, 1.5, 1.5);
        }
      }
    };
    draw(performance.now());
  }

  // ---------- Start ----------
  const BOXES = Object.keys(S);
  async function start(saved) {
    typed = saved?.typed || {};
    screen = saved?.screen || readHash();
    render();
    db = await claude_use('db');
    if (!db) { problem = 'Open this page in Claude, signed in to your account, to see your work.'; return render(); }
    const slow = setTimeout(() => { problem = 'This is slow. Check your internet. I am still trying…'; if (!loaded) render(); }, 10000);
    for (const name of BOXES) {
      db.collection(name).onSnapshot((snap) => {
        S[name] = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
        if (!snap.metadata.fromCache) answered.add(name);
        if (!loaded && answered.size === BOXES.length) { loaded = true; clearTimeout(slow); toTop = true; render(); }
        else if (loaded) fresh();
      }, (e) => { console.error(e); if (loaded) toast('Saving stopped. Reload the page.'); else { problem = 'Your saved work could not be opened. Reload the page.'; render(); } });
    }
  }
  const claude_use = async (name) => { try { return (await window.claude?.use(name)) || null; } catch { return null; } };
  window.claudeReady = claude_use('sample');
  const hot = window.claude?.hot;
  hot?.snapshot(() => ({ screen, typed: Object.fromEntries(Object.entries(typed).filter(([k]) => !k.includes(PRIVATE))) }));
  if (hot?.ready) hot.ready(start); else start(hot?.data);
}
