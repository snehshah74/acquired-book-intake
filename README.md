# Acquired book intake

An onboarding agent for an AI workspace that serves insurance brokerages, built for the step an acquisitive agency hits after every deal: bringing the seller's book onto its own data model before it loads into the AMS.

Every AMS spells things its own way. The seller's production report writes one carrier five ways, files liquor liability under "MISC - see notes", keys the same client twice, and still lists policies the buyer already writes. The deal model, meanwhile, assumes a premium figure nobody has checked against the rows.

You give it three things:

- **The seller's production report:** any AMS export with a header row.
- **Your own book:** client name, FEIN, policy number and carrier.
- **The deal and kickoff notes:** the premium the deal assumes, what is carved out, where you are appointed, and what to watch.

You get back:

- **The load call:** READY TO LOAD or HOLD, and what stops it.
- **Premium against the deal:** a bridge from the simple total of the premium column to the written premium really coming over in the last twelve months, step by step, and the gap to the deal figure.
- **Carrier spellings to markets** and **lines to the product tree**, with how each was matched.
- **Renewals that need a plan:** policies expiring in the next 120 days with a market you have no policies or appointment with.
- **The first watchdogs** the notes ask for, already run on the book so you see what each flags today.
- **Clients to merge** (same FEIN under two customer numbers), **policies you already hold**, **questions for the seller**, and two CSV downloads: the book on your standard model with the scope of every row, and the mapping table.

## The demo

The sample is made up: Harbor Point Partners is buying Calloway & Pratt Insurance. 697 report rows, 26 carrier spellings, 12 note lines. Files are in `demo/` and the page loads them by default.

**The simple total of the premium column is $7.44M, 40% above the $5.3M the deal assumes. Checked, the book is 12.1% short: $4.66M.** Older terms the report reaches back to, personal lines the notes carve out, seven rows the export repeated and nine policies the buyer already writes all come out. Along the way:

- "Natl Fire Ins Co of Hartford" goes to CNA, not The Hartford, which is where plain fuzzy matching puts it.
- The agent maps "TRAV CAS & SUR" to Travelers and "Zurich Amer Ins Co of IL" to Zurich, and reads note line 5 to file the MISC rows as liquor liability. String rules alone leave $1.24M of in-scope premium unmapped; with the agent it is $106,500.
- It will not map "Acuity, A Mutual Ins Co" to Liberty Mutual on the word "Mutual", or "Westchester Fire Ins Co" to anything it cannot check. Both become questions.
- 21 renewals in the next 120 days sit with a market the buyer has no policies or appointment with, mostly Cincinnati. Hanover is left off because the notes say the buyer is appointed there.

## How the agent works

Code computes every number. The model does the reading:

1. `get_report`, `get_notes` and `get_unmapped` show the headers, the numbered note lines, and the carrier and line values the standard model does not know, each with candidates that code scored.
2. The agent picks a market for each leftover spelling from those candidates, or "none". It reads the deal figure, carve-outs, appointments and watchdogs from the notes.
3. `check_plan` runs the whole intake on its draft and says what was rejected. The agent fixes it and calls `submit_plan`.

The server rebuilds the result from the submission. A pick has to share a distinctive word with the market (generic words like Mutual or Fire do not count), or cite a note line that names both. A deal figure or watchdog threshold has to be written in the line it cites. An appointment cannot come from a line that says there is none, and a carve-out cannot come from a line that says to keep it. The model cannot change a total, the 12-month window or the load call.

## Try it

```
npm test        # 34 tests, no model needed
npm start       # http://localhost:3000
```

With no model key the page still works: the sample shows a stored reading of its notes, and other input gets keyword rules and string matching only.

## Deploy on Cloudflare

```
npm run build
npx wrangler secret put GEMINI_API_KEY     # or GROQ_API_KEY; both have free tiers
npx wrangler secret put ACCESS_CODE        # optional, gates agent runs
npx wrangler deploy
```

Optional: `LLM_PROVIDER` and `LLM_MODEL` to pick a model, `ALLOWED_ORIGIN`, `RUNS_PER_HOUR` (default 12 per address). Keys live only in Cloudflare secrets or a local `.env`, never in the repo.

To host the page on GitHub Pages instead, serve `docs/` and set `apiBase` in `docs/config.js` to the Worker's address.

## Limits

- The market list and product tree (`lib/catalog.js`) are short and illustrative. Entity-to-group links follow public carrier information; check them before a real migration.
- It reads a production report, not a live AMS connection, and it writes nothing back.
- Each intake takes a few milliseconds of CPU for the demo's 700 rows and grows with the report. A large report through the agent may need the Workers paid plan; the page runs the checks in the browser either way.
