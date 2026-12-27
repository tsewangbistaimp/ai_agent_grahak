// Talking with the Manager: your voice becomes text, and the answer is read aloud.
// Voice can give jobs and ask questions. It can never approve work.
const Voice = (() => {
  const box = document.getElementById('voice'), Browser = window.SpeechRecognition || window.webkitSpeechRecognition;
  const WORDS = {
    ne: { name: 'नेपाली', code: 'ne-NP', open: 'सुन्दैछु… बोल्नुहोस्', start: 'माइक खुल्दैछ…', nothing: 'केही सुनिएन। फेरि बोल्नुहोस्।', send: 'पठाउनुहोस्', cancel: 'रद्द', again: 'फेरि बोल्नुहोस्' },
    en: { name: 'English', code: 'en-US', open: 'Listening… please speak', start: 'Opening the microphone…', nothing: 'I heard nothing. Please try again.', send: 'Send', cancel: 'Cancel', again: 'Speak again' },
  };
  const get = async (name) => { try { return (await window.claude?.use(name)) || null; } catch { return null; } };
  let claudeEars = null, claudeVoice = null, claudeLangs = [];
  get('dictation').then((d) => { claudeEars = d; });
  get('tts').then(async (t) => { claudeVoice = t; claudeLangs = (await t?.languages?.().catch(() => [])) || []; });
  window.speechSynthesis?.getVoices(); // the browser needs a moment to find its voices

  let lang = 'ne', turn = 0, now = null, done = null;
  try { lang = localStorage.getItem('voice-lang') === 'en' ? 'en' : 'ne'; } catch { /* no saved choice */ }
  const bad = new Set(); // ways of listening that failed on this device

  // ---------- Listening ----------
  // Google's ears in Chrome know Nepali. Claude's ears are used first for English.
  const ways = () => (lang === 'ne' ? ['browser', 'claude'] : ['claude', 'browser'])
    .filter((w) => !bad.has(`${w}-${lang}`) && (w === 'browser' ? Browser : claudeEars));

  function talk(whenHeard) { // call this straight from a click
    quiet();
    done = whenHeard;
    if (!claudeVoice && window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance('')); // phones let a page speak only after a tap
    listen();
  }

  function listen() {
    now?.drop();
    const me = ++turn, way = ways()[0];
    if (!way) return show('none');
    let settled = '', guess = '', timer;
    const text = () => `${settled}${guess}`.trim();
    const heard = () => { const el = document.getElementById('heard'); if (el) el.textContent = text() || WORDS[lang].open; };
    const end = () => {
      if (me !== turn) return;
      turn++; now = null; clearTimeout(timer);
      if (!text()) return show('nothing');
      hide();
      done(text(), lang);
    };
    const fail = (code) => {
      if (me !== turn) return;
      clearTimeout(timer);
      if (text()) return end();
      turn++; now = null;
      if (code === 'nothing') return show('nothing');
      if (code === 'later') return show('later');
      bad.add(`${way}-${lang}`);
      show(ways().length ? 'other' : code === 'blocked' ? 'blocked' : 'none');
    };
    show('start');

    if (way === 'browser') {
      const r = new Browser();
      Object.assign(r, { lang: WORDS[lang].code, interimResults: true, continuous: false });
      r.onstart = () => me === turn && show('open');
      r.onresult = (e) => {
        if (me !== turn) return;
        settled = guess = '';
        for (const x of e.results) { if (x.isFinal) settled += x[0].transcript; else guess += x[0].transcript; }
        heard();
      };
      r.onerror = (e) => { if (e.error !== 'aborted') fail(e.error === 'no-speech' ? 'nothing' : e.error === 'not-allowed' ? 'blocked' : e.error); };
      r.onend = end;
      now = { send: () => r.stop(), drop: () => { turn++; r.abort(); } };
      try { r.start(); } catch { fail('failed'); }
      return;
    }
    const wait = (ms) => { clearTimeout(timer); timer = setTimeout(() => now?.send(), ms); };
    const off = [
      claudeEars.onPartial((e) => { if (me !== turn) return; guess = e.text; heard(); if (text()) wait(2500); }),
      claudeEars.onFinal((e) => { if (me !== turn) return; settled += e.text; guess = ''; heard(); wait(2500); }),
      claudeEars.onState((e) => {
        if (me !== turn) return;
        if (e.state === 'listening') { show('open'); wait(15000); }
        if (e.state === 'idle' && ['stopped', 'viewer_stopped', 'hidden', 'time_limit'].includes(e.reason)) { off.forEach((f) => f()); end(); }
      }),
    ];
    now = { send: () => claudeEars.stop().catch(() => {}), drop: () => { turn++; clearTimeout(timer); off.forEach((f) => f()); claudeEars.stop().catch(() => {}); } };
    claudeEars.start({ language: lang }).catch((e) => {
      off.forEach((f) => f());
      fail({ not_granted: 'blocked', dismissed: 'nothing', stopped: 'nothing', rate_limited: 'later' }[e?.code] || 'failed');
    });
  }

  // ---------- The panel ----------
  const HELP = {
    none: ['Voice does not work here', 'In Nepali it works best in the Chrome browser. Open this app at claude.ai in Chrome. On a phone, you can also tap the box and use the microphone on your keyboard.'],
    blocked: ['The microphone is blocked', 'Allow the microphone for this page, then reload it and try again. If you just pressed Allow, press Speak again after the page reloads.'],
    other: ['That did not work', 'There is one more way to listen on this device. Press Speak again.'],
    later: ['The microphone is busy', 'Wait a few seconds, then press Speak again.'],
  };
  function el(tag, cls, text, click) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (click) { e.type = 'button'; e.onclick = click; }
    return e;
  }
  function hide() { box.replaceChildren(); box.className = ''; }
  function cancel() { now?.drop(); now = null; hide(); }
  function show(step) {
    const w = WORDS[lang], live = step === 'open' || step === 'start', panel = el('div', 'panel'), row = el('div', 'langs');
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Speak to the Manager');
    for (const id of ['ne', 'en']) {
      const b = el('button', id === lang ? 'on' : '', WORDS[id].name, () => { lang = id; try { localStorage.setItem('voice-lang', id); } catch { /* not saved */ } listen(); });
      b.setAttribute('aria-pressed', id === lang);
      row.append(b);
    }
    const face = el('div', `mouth${step === 'open' ? ' live' : ''}`);
    face.innerHTML = faceArt('manager'); // our own drawing
    const said = el('p', 'heard', live ? w[step] : step === 'nothing' ? w.nothing : HELP[step][0]);
    said.id = 'heard'; said.setAttribute('aria-live', 'polite');
    const foot = el('div', 'acts');
    foot.append(el('button', 'chip', w.cancel, cancel));
    if (step === 'open') foot.append(el('button', 'go yes', w.send, () => now?.send()));
    else if (step !== 'start' && step !== 'none') foot.append(el('button', 'go yes', w.again, listen));
    panel.append(row, face, said, ...(HELP[step] ? [el('p', 'help', HELP[step][1])] : []), foot);
    box.replaceChildren(panel);
    box.className = 'on';
    foot.lastChild.focus({ preventScroll: true });
  }
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.className === 'on') { e.preventDefault(); e.stopImmediatePropagation(); cancel(); } }, true);

  // ---------- Speaking ----------
  let reading = 0;
  function speaking(on) {
    if (box.className === 'on') return;
    box.className = on ? 'say' : '';
    box.replaceChildren(...(on ? [el('button', 'chip hush', 'Stop the voice', quiet)] : []));
  }
  function quiet() {
    reading++;
    claudeVoice?.stop().catch(() => {});
    window.speechSynthesis?.cancel();
    speaking(false);
  }
  const find = (code) => window.speechSynthesis?.getVoices().find((v) => v.lang.toLowerCase().startsWith(code));

  // Returns false if this device has no voice for the text. The text is always on the screen too.
  async function say(text) {
    quiet();
    const me = ++reading, nepali = /[\u0900-\u097f]/.test(text), words = text.slice(0, 1900);
    const over = () => { if (me === reading) speaking(false); };
    const claudeSays = async (language) => {
      speaking(true);
      try { await claudeVoice.speak(words, { language }); return true; }
      catch (e) { return ['stopped', 'not_granted'].includes(e?.code); } // you said no, so do not use another voice
      finally { over(); }
    };
    if (claudeVoice && (!nepali || claudeLangs.includes('ne')) && await claudeSays(nepali ? 'ne' : 'en')) return true;
    if (me !== reading) return true;
    // Few devices have a Nepali voice. A Hindi voice can read the same letters.
    const voice = nepali ? find('ne') || find('hi') : find('en');
    if (!voice) return !!(claudeVoice && nepali && claudeLangs.includes('hi') && await claudeSays('hi'));
    return new Promise((ok) => {
      const u = new SpeechSynthesisUtterance(words);
      Object.assign(u, { voice, lang: voice.lang, onend: () => { over(); ok(true); }, onerror: (e) => { over(); ok(['canceled', 'interrupted'].includes(e.error)); } });
      Voice.last = u; // keep it, or some browsers stop in the middle
      speaking(true);
      speechSynthesis.speak(u);
    });
  }
  return { talk, say, quiet };
})();
