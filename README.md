# Grahak Manager

You talk to one Manager, and the Manager gives work to 6 AI agents. You check and approve everything before it is used.

| Agent | What it does |
| --- | --- |
| Avatar builder | Describes your best customer |
| Ad drafter | Writes Facebook and Instagram ads |
| Message drafter | Writes WhatsApp messages |
| Reels and content | Writes short video ideas and scripts |
| Chatbot | Answers customers (practice only) |
| Ads publisher | Checks an ad before you post it (practice only: posts nothing, spends nothing) |

## What is here

- `grahak_manager.py`: the Terminal version, with the Manager and all 6 agents.
- `app/`: the code of the phone and computer app. It runs as a private page inside a Claude account. If you open `app/index.html` straight from your computer, the AI will not answer.

- `web/`, `api/` and `lib/`: the login, the database and the secret key for your own website on Vercel. The website uses the same `app/`.

The versions do not share saved work.

## Put it on Vercel

1. Import this repository in Vercel. The settings are already in `vercel.json`.
2. In the Vercel project, open **Storage** and add **Upstash for Redis**. It keeps your saved work.
3. Open **Settings**, then **Environment Variables**, and add:

   | Name | Value |
   | --- | --- |
   | `APP_PASSWORD` | The password you will log in with, 12 letters or longer |
   | `ANTHROPIC_API_KEY` | Your Claude API key. Every question uses your API credit |
   | `DAILY_LIMIT` | You can skip this. The most questions in one day (100 if you skip it) |

4. Redeploy, then open the website and log in. If something is missing, the website tells you what.

**AI is on / AI is off:** this button turns the whole team on or off, on every device. While it is off, the server refuses every question, so the website cannot use your API credit.

**Money used** on the home screen is an estimate: the tokens of each answer times the price in `api/ask.js`. It starts from zero when this version goes live. An answer you stop half way is a guess. The exact cost is in the Claude Console.

Vercel's free Hobby plan is only for personal or non-commercial use. For a business, you need Pro.

To test a change on your computer: `npm ci`, then `npm test`.

## Start the Terminal version (Mac)

You need Python 3 and a Claude API key.

1. Open Terminal in this folder.
2. Install what it needs:

   ```
   python3 -m venv venv
   venv/bin/pip install -r requirements.txt
   ```

3. Give it your API key. Use your own key in place of `your-key`:

   ```
   export ANTHROPIC_API_KEY="your-key"
   ```

4. Start it:

   ```
   venv/bin/python3 grahak_manager.py
   ```

Type `quit` to stop.

## Keep private things private

Never put your API key in these files. With the Terminal version, your saved chats, facts and approved work stay on your computer. On the website, they are in your own database. The `.gitignore` file tells Git to leave them out.
