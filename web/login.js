const form = document.getElementById('login'), said = document.getElementById('said');
const SAY = {
  wrong: 'That password is not right. Please try again.',
  wait: 'Too many tries. Wait 15 minutes, then try again.',
};
const failed = 'That did not work. Check your internet and try again.';

function showSetup(missing) {
  form.hidden = true;
  document.getElementById('missing').replaceChildren(...missing.map((name) => Object.assign(document.createElement('li'), { textContent: name })));
  document.getElementById('setup').hidden = false;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  said.textContent = '';
  try {
    const answer = await fetch('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: form.password.value }) });
    const data = await answer.json();
    if (data.ok) return location.replace('/');
    if (data.missing) return showSetup(data.missing);
    said.textContent = SAY[data.error] || failed;
  } catch { said.textContent = failed; }
  button.disabled = false;
});

fetch('/api/login').then((r) => r.json()).then(({ missing, logged_in }) => {
  if (logged_in) return location.replace('/');
  if (missing?.length) return showSetup(missing);
  form.hidden = false;
  form.password.focus();
}).catch(() => { form.hidden = false; said.textContent = failed; });
