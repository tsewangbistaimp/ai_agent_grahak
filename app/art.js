// The drawn faces of the team, and the small icons.
const FACES = {
  avatar:    { skin: ['#e2ad84', '#a86a49'], hair: '#2a1c1a', top: '#15181f', style: 'bun', glasses: true, rim: ['#38a4ff', '#6a5cff'] },
  ads:       { skin: ['#d79c72', '#94593a'], hair: '#15161c', top: '#8d2f3c', style: 'curly', rim: ['#4f7dff', '#a45cff'] },
  messages:  { skin: ['#dba57b', '#9a6040'], hair: '#14151b', top: '#24497f', style: 'short', headset: true, rim: ['#38a4ff', '#5a7bff'] },
  reels:     { skin: ['#e6b48d', '#ad7150'], hair: '#1b1719', top: '#c9862e', style: 'long', rim: ['#7a5cff', '#c25cff'] },
  chatbot:   { skin: ['#dfe8ff', '#7f92c9'], hair: '#27355f', top: '#39508f', style: 'bot', rim: ['#38a4ff', '#7a5cff'] },
  publisher: { skin: ['#cf9468', '#8a5234'], hair: '#17171b', top: '#2f3543', style: 'topi', tie: true, rim: ['#8a5cff', '#3f8cff'] },
  manager:   { skin: ['#d9a077', '#965c3d'], hair: '#1a1a20', top: '#1d2434', style: 'side', tie: true, rim: ['#38a4ff', '#a45cff'] },
};

const HAIR = {
  bun: { back: 'M100 14c13 0 20 9 17 19-3 9-31 9-34 0-3-10 4-19 17-19Z M66 92C58 40 80 27 100 27s42 13 34 65l-8 14H74Z',
    front: 'M70 82c-2-32 10-47 31-47s32 16 29 47c-5-17-14-27-26-31-10 11-27 13-34 31Z' },
  curly: { back: 'M100 25c-15-6-31 4-34 17-13 5-14 20-8 28-9 9-7 24 2 30-2 13 9 23 20 21h40c11 2 22-8 20-21 9-6 11-21 2-30 6-8 5-23-8-28-3-13-19-23-34-17Z',
    front: 'M69 84c-5-14 2-24 10-26-1-10 10-17 19-12 9-7 23-2 24 8 9 3 13 16 8 30-4-9-9-15-16-17-7 4-15 3-20-1-7 6-19 6-25 18Z' },
  short: { back: 'M68 82c-6-36 11-50 33-50s37 15 31 50Z',
    front: 'M69 80c-6-32 9-49 33-49 22 0 34 17 29 49-3-9-5-16-9-20-15 1-32 0-42-7-6 7-9 15-11 27Z' },
  long: { back: 'M60 150c4-22-2-40 2-68 4-34 18-52 39-52s36 18 39 52c3 28-3 46 3 68-14 8-26 8-30 4H88c-6 4-18 3-28-4Z',
    front: 'M69 92c-4-34 8-54 32-55 24 1 35 21 31 55-4-22-14-36-31-43-16 8-27 20-32 43Z' },
  topi: { back: 'M69 84c-3-18 0-30 6-34h51c6 5 8 16 6 34Z', front: 'M69 83c-1-10 0-18 4-24h55c4 6 5 14 4 24-3-7-5-11-9-14-14 3-32 3-45 0-4 3-7 7-9 14Z' },
  side: { back: 'M68 84c-5-36 11-52 34-52 21 0 36 16 30 52Z',
    front: 'M69 82c-7-34 10-53 35-52 21 1 33 18 27 52-2-10-4-18-9-23-17 2-31-3-38-11-3 11-12 18-15 34Z' },
};

function faceArt(id) {
  const f = FACES[id], u = 'f' + id, bot = f.style === 'bot', hair = HAIR[f.style];
  const eye = (x) => `<path d="M${x - 6} 87q6-6 12 0-6 4-12 0Z" fill="#fff"/><circle cx="${x}" cy="86.3" r="2.9" fill="#21140f"/><path d="M${x - 7} 86.5q7-7 14 0" stroke="#21140f" stroke-width="1.7" fill="none"/><path d="M${x - 8} 77.5q8-5 15-1" stroke="${f.hair}" stroke-width="2.6" fill="none" stroke-linecap="round"/>`;
  const head = 'M71 80c0-28 12-41 30-41s30 13 30 41c0 13-3 24-10 33-6 8-13 13-20 13s-14-5-20-13c-7-9-10-20-10-33Z';
  const human = !bot && `
    <path d="${hair.back}" fill="${f.hair}"/>
    <path d="M85 108h32v36c-6 12-26 12-32 0Z" fill="${f.skin[1]}"/>
    <path d="M18 204c1-34 20-47 66-61 5 11 29 11 34 0 46 14 65 27 66 61Z" fill="url(#${u}t)"/>
    ${f.tie ? '<path d="M84 142l17 22 17-22 5 3-9 26-13-9-13 9-9-26Z" fill="#e9eef8"/><path d="M97 163h8l5 41H92Z" fill="#33508f"/>'
      : `<path d="M82 143c6 15 32 15 38 0" stroke="#fff" stroke-opacity=".18" stroke-width="3" fill="none"/>`}
    <ellipse cx="69.5" cy="88" rx="5" ry="9" fill="${f.skin[1]}"/><ellipse cx="132.5" cy="88" rx="5" ry="9" fill="${f.skin[1]}"/>
    <path d="${head}" fill="url(#${u}s)"/>
    ${eye(87)}${eye(115)}
    <path d="M101 86c-1 7-4 11-3 14 2 2 5 2 7 0" stroke="${f.skin[1]}" stroke-width="2" fill="none" stroke-linecap="round"/>
    <path d="M90 108q11 8 22 0-11 3-22 0Z" fill="#fff" stroke="#8c3f38" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="${hair.front}" fill="${f.hair}"/>
    ${f.style === 'topi' ? '<path d="M70 62c-1-17 8-34 34-37 20 4 29 18 28 37-20 6-42 6-62 0Z" fill="#b8434e"/><path d="M72 50l10-9 9 11 10-12 10 12 10-11 10 10M70 60c20 6 42 6 62 0" stroke="#f3d9a4" stroke-width="2.6" fill="none"/>' : ''}
    ${f.glasses ? '<g fill="#bcd6ff" fill-opacity=".1" stroke="#0f1218" stroke-width="2.4"><rect x="76" y="78" width="22" height="18" rx="7"/><rect x="104" y="78" width="22" height="18" rx="7"/><path d="M98 85q3-3 6 0"/></g>' : ''}
    ${f.headset ? '<path d="M66 86c-3-37 13-58 35-58s38 21 35 58" stroke="#0c0f16" stroke-width="5" fill="none"/><rect x="60" y="78" width="12" height="24" rx="6" fill="#0c0f16"/><rect x="130" y="78" width="12" height="24" rx="6" fill="#0c0f16"/><path d="M135 100c-2 13-10 17-21 17" stroke="#0c0f16" stroke-width="3" fill="none"/><circle cx="113" cy="117" r="3.5" fill="#0c0f16"/>' : ''}`;
  const robot = bot && `
    <path d="M88 122h26v22H88Z" fill="#53669f"/>
    <path d="M24 204c2-36 26-54 60-60h34c34 6 58 24 60 60Z" fill="url(#${u}t)"/>
    <circle cx="101" cy="176" r="9" fill="#0d1430"/><circle cx="101" cy="176" r="4.5" fill="#56e0ff"/>
    <path d="M101 40V24" stroke="#aebfee" stroke-width="4"/><circle cx="101" cy="21" r="6" fill="#56e0ff"/>
    <rect x="52" y="74" width="14" height="28" rx="7" fill="#7084bd"/><rect x="136" y="74" width="14" height="28" rx="7" fill="#7084bd"/>
    <rect x="60" y="40" width="82" height="86" rx="33" fill="url(#${u}s)"/>
    <rect x="69" y="60" width="64" height="48" rx="22" fill="#0d1430"/>
    <path d="M81 82q5-8 10 0M111 82q5-8 10 0" stroke="#56e0ff" stroke-width="4" fill="none" stroke-linecap="round"/>
    <path d="M91 95q10 7 20 0" stroke="#56e0ff" stroke-width="3.4" fill="none" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 200 200" aria-hidden="true"><defs>
    <linearGradient id="${u}b" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#46506a"/><stop offset="1" stop-color="#141824"/></linearGradient>
    <linearGradient id="${u}s" x1=".15" y1="0" x2="1" y2=".9"><stop offset=".35" stop-color="${f.skin[0]}"/><stop offset="1" stop-color="${f.skin[1]}"/></linearGradient>
    <linearGradient id="${u}t" x1="0" y1="0" x2="1" y2="1"><stop stop-color="${f.top}"/><stop offset="1" stop-color="#0c0f18"/></linearGradient>
    <linearGradient id="${u}l"><stop stop-color="${f.rim[0]}" stop-opacity=".5"/><stop offset=".3" stop-color="${f.rim[0]}" stop-opacity="0"/><stop offset=".72" stop-color="${f.rim[1]}" stop-opacity="0"/><stop offset="1" stop-color="${f.rim[1]}" stop-opacity=".5"/></linearGradient>
    <clipPath id="${u}c"><circle cx="100" cy="100" r="100"/></clipPath></defs>
    <g clip-path="url(#${u}c)"><rect width="200" height="200" fill="url(#${u}b)"/><path d="M0 0h34v200H0ZM150 0h22v200h-22Z" fill="#fff" fill-opacity=".045"/>
    ${human || robot}<rect width="200" height="200" fill="url(#${u}l)"/></g></svg>`;
}

const ICONS = {
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4Z',
  manager: 'M4 5h16v11H11l-5 4v-4H4ZM8 9h8M8 12h5',
  facts: 'M6 3h9l4 4v14H6ZM9 11h7M9 15h7M9 7h3',
  avatar: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-5 4-7 8-7s8 2 8 7',
  ads: 'M4 10v5h3l9 4V6L7 10ZM19 10v5M8 15l1 5h3',
  messages: 'M4 20l1.5-4A8 8 0 1 1 8.5 19ZM9 11h6M9 14h4',
  reels: 'M5 4h14v16H5ZM10 9l5 3-5 3Z',
  chatbot: 'M5 8h14v10H5ZM12 8V4M9 12v2M15 12v2M2 12v3M22 12v3',
  publisher: 'M4 12l16-8-5 16-3-6ZM12 14l8-10',
  mic: 'M12 3a3 3 0 0 1 3 3v6a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3ZM5 11a7 7 0 0 0 14 0M12 18v3M9 21h6',
  sound: 'M4 10v4h3l5 4V6l-5 4ZM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  close: 'M6 6l12 12M18 6L6 18', plus: 'M12 5v14M5 12h14', go: 'M5 12h14M13 6l6 6-6 6', check: 'M5 13l4 4L19 7',
  copy: 'M9 9h11v11H9ZM5 15H4V4h11v1', back: 'M19 12H5M11 6l-6 6 6 6', lock: 'M6 11h12v9H6ZM9 11V8a3 3 0 0 1 6 0v3', stop: 'M7 7h10v10H7Z',
};
const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`;
