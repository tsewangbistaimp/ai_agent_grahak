// Talking with the Manager: your voice becomes text, and the answer is read aloud.
// Voice can give jobs and ask questions. It can never approve work.
const Voice = (() => {
  const box = document.getElementById('voice'), Browser = window.SpeechRecognition || window.webkitSpeechRecognition;
  const WORDS = {
    ne: { name: 'नेपाली', codes: ['ne-NP', 'ne', 'hi-IN'], open: 'सुन्दैछु… बोल्नुहोस्', start: 'माइक खुल्दैछ…', nothing: 'केही सुनिएन। फेरि बोल्नुहोस्।', send: 'पठाउनुहोस्', cancel: 'रद्द', again: 'फेरि बोल्नुहोस्', reply: 'अब बोल्नुहोस्', end: 'कुराकानी बन्द', voice: 'म्यानेजरको आवाज', auto: 'आफै छान्ने', sample: 'नमस्ते! म तपाईंको म्यानेजर हुँ।' },
    en: { name: 'English', codes: ['en-US'], open: 'Listening… please speak', start: 'Opening the microphone…', nothing: 'I heard nothing. Please try again.', send: 'Send', cancel: 'Cancel', again: 'Speak again', reply: 'Speak now', end: 'End talk', voice: "The Manager's voice", auto: 'Automatic', sample: 'Hello! I am your Manager.' },
  };
  const get = async (name) => { try { return (await window.claude?.use(name)) || null; } catch { return null; } };
  let claudeEars = null, claudeVoice = null, claudeLangs = [];
  get('dictation').then((d) => { claudeEars = d; });
  get('tts').then(async (t) => { claudeVoice = t; claudeLangs = (await t?.languages?.().catch(() => [])) || []; });
  window.speechSynthesis?.getVoices(); // the browser needs a moment to find its voices

  let lang = 'ne', turn = 0, now = null, done = null;
  // When the AI team is off: no microphone, and nothing is read aloud.
  let power = true;
  function turnOn(yes) {
    if (power && !yes) { cancel(); quiet(); }
    power = yes;
  }
  let talking = false, answer = ''; // talking: after the Manager answers, listen again
  try { lang = localStorage.getItem('voice-lang') === 'en' ? 'en' : 'ne'; } catch { /* no saved choice */ }
  // One problem must not close the microphone for good: you can fix it and press Speak again.
  const bad = new Set(); // Claude's ears, if they failed here and the browser can listen instead
  const code = { ne: 0, en: 0 }; // which language code this browser accepts. Hindi is the last try for Nepali.
  let reason = ''; // the browser's own word for the last problem

  // ---------- Listening ----------
  // Google's ears in Chrome know Nepali. Claude's ears are used first for English.
  const ways = () => (lang === 'ne' ? ['browser', 'claude'] : ['claude', 'browser'])
    .filter((w) => !bad.has(`${w}-${lang}`) && (w === 'browser' ? Browser : claudeEars));

  function talk(whenHeard) { // call this straight from a click
    if (!power) return;
    quiet();
    talking = true; answer = '';
    done = whenHeard;
    if (!claudeVoice && window.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance('')); // phones let a page speak only after a tap
    listen();
  }

  // byItself: the page opened the microphone after an answer, without a tap. Some phones refuse that.
  function listen(byItself = false) {
    now?.drop();
    const me = ++turn, way = ways()[0];
    if (!way) return show('none');
    let settled = '', guess = '', timer, sound = 'no sound'; // what the browser noticed, for the Reason line
    const text = () => `${settled}${guess}`.trim();
    const heard = () => { const el = document.getElementById('heard'); if (el) el.textContent = text() || WORDS[lang].open; };
    const nothing = () => { reason = way === 'browser' ? `nothing heard, ${sound}` : 'nothing heard'; show(way === 'browser' && sound === 'no sound' ? 'silent' : 'nothing'); };
    const end = () => {
      if (me !== turn) return;
      turn++; now = null; clearTimeout(timer);
      if (!text()) return nothing();
      hide();
      done(text(), lang);
    };
    const fail = (code) => {
      if (me !== turn) return;
      clearTimeout(timer);
      if (text()) return end();
      turn++; now = null;
      if (code === 'nothing') return nothing();
      if (code === 'later') return show('later');
      if (byItself) return show('tap');
      if (way === 'claude' && Browser) { bad.add(`claude-${lang}`); return show('other'); }
      show(HELP[code] ? code : 'failed');
    };
    const browserFail = async (error) => {
      clearTimeout(timer);
      if (error === 'aborted' || me !== turn) return;
      if (error === 'no-speech') return fail('nothing');
      reason = error;
      if (error === 'language-not-supported' && WORDS[lang].codes[code[lang] + 1]) { code[lang]++; turn++; return listen(byItself); }
      if (byItself) return fail(error);
      const ours = ++turn; // the end of this try must not close the panel while we look for the reason
      const found = error === 'not-allowed' || error === 'audio-capture' ? await whyNoMicrophone() : error;
      if (ours !== turn) return; // you closed the panel or tried again
      now = null;
      show(HELP[found] ? found : 'failed');
    };
    reason = '';
    show('start');

    if (way === 'browser') {
      const r = new Browser();
      Object.assign(r, { lang: WORDS[lang].codes[code[lang]], interimResults: true, continuous: false });
      r.onstart = () => { clearTimeout(timer); if (me === turn) show('open'); };
      r.onsoundstart = () => { sound = 'some sound'; };
      r.onspeechstart = () => { sound = 'a voice, but no words'; };
      // Chrome says nothing at all while it waits for your Allow, so say it here.
      timer = setTimeout(() => { if (me === turn) { reason = 'the microphone did not open'; show('waiting'); } }, 6000);
      r.onresult = (e) => {
        if (me !== turn) return;
        settled = guess = '';
        for (const x of e.results) { if (x.isFinal) settled += x[0].transcript; else guess += x[0].transcript; }
        heard();
      };
      r.onerror = (e) => browserFail(e.error);
      r.onend = end;
      now = { send: () => r.stop(), drop: () => { turn++; clearTimeout(timer); r.abort(); } };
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

  // The browser only says "not allowed". This finds out who said no: this page, the computer, or nobody.
  async function whyNoMicrophone() {
    try {
      const sound = await navigator.mediaDevices.getUserMedia({ audio: true });
      sound.getTracks().forEach((t) => t.stop());
      return 'allowed';
    } catch (e) {
      reason += `, ${e.name}: ${e.message}`;
      if (e.name === 'NotFoundError') return 'missing';
      if (e.name === 'NotReadableError') return 'later';
      return /system/i.test(e.message) ? 'computer' : 'blocked';
    }
  }

  // ---------- The panel ----------
  const HELP = {
    tap: ['Your turn', 'Press Speak again, then talk.'],
    nothing: ['', 'Speak a little louder and closer to the microphone, then press Speak again.'],
    silent: ['No sound came from the microphone', 'On a Mac: open System Settings, Sound, Input. Choose your microphone, then speak and check that the level moves. In Chrome, open Settings, Privacy and security, Site settings, Microphone, and choose the same one.'],
    waiting: ['The microphone is not open yet', 'If Chrome asks to use the microphone, choose Allow. If you see no question, press the icon on the left of the web address and turn Microphone on. Then press Speak again.'],
    none: ['This browser cannot listen', 'Open this page in Google Chrome. On a phone, you can also tap the box and use the microphone on your keyboard.'],
    blocked: ['The microphone is blocked for this page', 'Press the icon on the left of the web address, turn Microphone on, then press Speak again.'],
    computer: ['Your computer blocks the microphone', 'On a Mac: open System Settings, Privacy & Security, Microphone, and turn on Google Chrome. Then close Chrome completely and open it again.'],
    missing: ['No microphone found', 'Connect a microphone or headset, then press Speak again.'],
    allowed: ['The microphone works now', 'Press Speak again, then talk.'],
    network: ['Chrome could not reach the voice service', 'Google turns your voice into text over the internet. Check your internet, turn off any VPN or ad blocker for this page, then press Speak again. Browsers such as Brave or Arc may not have this service.'],
    'service-not-allowed': ['This browser does not allow the voice service', 'Open this page in Google Chrome, in a normal window.'],
    'language-not-supported': ['This browser does not know this language', 'Update Google Chrome, or choose the other language above.'],
    failed: ['That did not work', 'Press Speak again. If it happens again, send the reason below to Claude.'],
    other: ['That did not work', 'There is one more way to listen on this device. Press Speak again.'],
    later: ['The microphone is busy', 'Wait a few seconds, then press Speak again.'],
  };
  function el(tag, cls, text, click) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (click) { e.type = 'button'; e.onclick = () => click(); }
    return e;
  }
  // The voices come from the device, so every phone and computer has different ones.
  function voicePicker() {
    const w = WORDS[lang], list = voicesFor(lang), label = el('label', 'pick', w.voice);
    if (!list.length) return el('p', 'help', lang === 'ne' ? 'यो फोन वा कम्प्युटरमा नेपाली आवाज छैन। जवाफ लेखेर आउँछ।' : 'This device has no English voice. The answer comes as text.');
    const pick = document.createElement('select');
    pick.append(new Option(w.auto, ''), ...list.map((v) => new Option(v.name, v.voiceURI)));
    pick.value = chosen(lang)?.voiceURI || '';
    pick.onchange = () => {
      try { localStorage.setItem(`voice-name-${lang}`, pick.value); } catch { /* not saved */ }
      picks[lang] = pick.value;
      now?.drop(); now = null; hide();
      reply(w.sample, () => true); // hear it, then go on
    };
    label.append(pick);
    return label;
  }
  function hide() { box.replaceChildren(); box.className = ''; }
  function cancel() { talking = false; now?.drop(); now = null; hide(); }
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
    else if (step !== 'start' && step !== 'none') foot.append(el('button', 'go yes', w.again, () => listen()));
    panel.append(row, face, ...(answer && step !== 'none' ? [el('p', 'help', answer)] : []), said, ...(HELP[step] ? [el('p', 'help', HELP[step][1])] : []), ...(reason && HELP[step] ? [el('small', '', `Reason: ${reason}`)] : []), voicePicker(), foot);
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
    box.replaceChildren(...(on ? [
      ...(talking ? [el('button', 'chip hush', WORDS[lang].reply, () => { quiet(); listen(); })] : []),
      el('button', 'chip hush', talking ? WORDS[lang].end : 'Stop the voice', () => { talking = false; quiet(); }),
    ] : []));
  }
  function quiet() {
    reading++;
    claudeVoice?.stop().catch(() => {});
    window.speechSynthesis?.cancel();
    speaking(false);
  }
  const all = (code) => (window.speechSynthesis?.getVoices() || []).filter((v) => v.lang.toLowerCase().startsWith(code));
  // Few devices have a Nepali voice. A Hindi voice can read the same letters.
  const voicesFor = (id) => (id === 'ne' ? [...all('ne'), ...all('hi')] : all('en'));
  const picks = {};
  function chosen(id) {
    try { picks[id] ??= localStorage.getItem(`voice-name-${id}`) || ''; } catch { picks[id] ??= ''; }
    return picks[id] && voicesFor(id).find((v) => v.voiceURI === picks[id]);
  }

  // Reads the Manager's answer aloud. Then it is your turn again, if goOn says so.
  async function reply(text, goOn) {
    answer = text;
    const saying = say(text), me = reading, ok = await saying;
    if (!ok) talking = false;
    if (!ok || !talking || me !== reading) return ok;
    await new Promise((r) => setTimeout(r, 300)); // so the microphone does not hear the end of the answer
    if (talking && me === reading && !document.hidden && goOn()) listen(true);
    else if (me === reading) talking = false;
    return ok;
  }

  // Returns false if this device has no voice for the text. The text is always on the screen too.
  async function say(text) {
    if (!power) return true;
    quiet();
    const me = ++reading, nepali = /[\u0900-\u097f]/.test(text), words = text.slice(0, 1900), mine = chosen(nepali ? 'ne' : 'en');
    const over = () => { if (me === reading) speaking(false); };
    const claudeSays = async (language) => {
      speaking(true);
      try { await claudeVoice.speak(words, { language }); return true; }
      catch (e) { return ['stopped', 'not_granted'].includes(e?.code); } // you said no, so do not use another voice
      finally { over(); }
    };
    if (!mine && claudeVoice && (!nepali || claudeLangs.includes('ne')) && await claudeSays(nepali ? 'ne' : 'en')) return true;
    if (me !== reading) return true;
    const voice = mine || voicesFor(nepali ? 'ne' : 'en')[0];
    if (!voice) return !!(claudeVoice && nepali && claudeLangs.includes('hi') && await claudeSays('hi'));
    return new Promise((ok) => {
      // One sentence at a time, because Chrome can stop in the middle of a long text.
      const parts = words.split(/(?<=[.!?।])\s+/).filter((x) => x.trim()).map((x) => Object.assign(new SpeechSynthesisUtterance(x), { voice, lang: voice.lang }));
      if (!parts.length) return ok(true);
      const end = (fine) => { over(); ok(fine); };
      parts.at(-1).onend = () => end(true);
      for (const u of parts) u.onerror = (e) => end(['canceled', 'interrupted'].includes(e.error));
      Voice.last = parts; // keep them, or some browsers stop in the middle
      speaking(true);
      for (const u of parts) speechSynthesis.speak(u);
    });
  }
  return { talk, say, reply, quiet, turnOn };
})();
