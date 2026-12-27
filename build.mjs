// Makes the website for Vercel: the same app as in app/, plus the login and the link to our server.
import { cp, readFile, rm, writeFile } from 'node:fs/promises';

await rm('public', { recursive: true, force: true });
await cp('app', 'public', { recursive: true });
await cp('web', 'public', { recursive: true });

const page = await readFile('public/index.html', 'utf8');
const first = '<script src="prompts.js"></script>';
if (!page.includes(first)) throw new Error(`app/index.html has no ${first}`);
await writeFile('public/index.html', page
  .replace(/<meta name="claude:search"[^>]*>\n/, '')
  .replace(first, `<script src="web.js"></script>\n${first}`));
