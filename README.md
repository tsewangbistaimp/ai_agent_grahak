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

The two versions do not share saved work.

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

Never put your API key in these files. Your saved chats, facts and approved work stay on your computer. The `.gitignore` file tells Git to leave them out.
