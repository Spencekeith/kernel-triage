# kernel-triage

Signup triage for self-serve products. When someone signs up with a work email, this reads their company's public website in a [Kernel](https://www.kernel.sh) cloud browser, works out what kind of customer they are, and drafts the first reply.

You describe your product and your best customers in one text file, `rubric.md`. The repo ships with a rubric written for Kernel itself as the example.

A personal project built on Kernel's public SDK. Not affiliated with Kernel.

## What it does

1. **Sorts the email.** Personal addresses (Gmail and similar) go to self-serve with no research. The tool never looks up the person.
2. **Reads the company site.** Homepage first, then product, customers, docs and careers, plus up to two engineering job posts. Six pages at most. If a site returns nothing, it retries once with Kernel's stealth mode and records that it was needed.
3. **Pulls quotes.** It searches the pages for the phrases listed in your rubric and keeps the sentence around each match.
4. **Classifies and tiers.** A model reads the pages against your rubric and returns the customer type, a tier, what to lead with and a draft reply.
5. **Writes a report.** A web page with a table of accounts grouped by tier. Each row opens to show the evidence and the draft.

## Quick start

You need Node 20 or later, a Kernel API key ([dashboard.onkernel.com](https://dashboard.onkernel.com)) and an Anthropic API key ([console.anthropic.com](https://console.anthropic.com)).

```bash
git clone https://github.com/Spencekeith/kernel-triage.git
cd kernel-triage
npm install
cp .env.example .env          # paste both keys into .env
npm run triage -- --limit 3   # try three first
open out/report.html
```

`signups.csv` is sample input. It lists real company domains as stand-ins. They are not anyone's real signups. Replace it with your own file: a CSV whose first column is an email or a domain.

## Make it yours: rubric.md

`rubric.md` is the only file you need to edit. The whole file is given to the model, so write it the way you would brief a new sales hire. Keep the section headings as they are.

| Section | What goes in it |
|---|---|
| Product | `Name:` and a short description of what you sell |
| What makes a signup valuable | The questions that separate a great customer from a poor one |
| Customer types | One `### Name` per type, with what to lead with. These names appear in the report. |
| Not a fit | Who should be left alone |
| Tiers | `### A: action`, `### B: action`, `### C: action`, each with its bar |
| Reply | Who the draft is from, how long, and the voice |
| Signals to look for | Optional. A label, then phrases to search for. |
| Signals that count against | Optional. Same format. |

To keep several rubrics, pass one by name: `npm run triage -- --rubric my-rubric.md`.

## Options

- `--limit 3`: only the first three rows
- `--concurrency 3`: how many browsers run at once
- `--watch`: prints each browser's live view link so you can watch it work
- `--replay`: records each session and saves the video to `out/replays/`
- `--rubric path`: use a different rubric file
- `MODEL=` in `.env`: which Anthropic model to use

## Output

Everything lands in `out/`:

- `report.html`: the table of accounts by tier. Click a row for the evidence and the draft reply.
- `triage.csv`: one row per signup, for a spreadsheet or a CRM import
- `triage.md`: the same report as plain text
- `pages/`: the raw text the tool read from each site
- `results.json`: the saved results. `npm run report` rebuilds `report.html` from it without reading the sites again.

## How it stays honest

- **Quotes are checked.** The model has to return the sentences it relied on. Each one is matched word for word against the page text, and any that don't match are dropped and counted in a note on that account.
- **No A without a quote.** If the model gives a top tier and no supporting quote is found on the page, the account is held at B.
- **It says when it doesn't know.** Thin evidence gets "Unknown" or a lower tier with low confidence.
- **It drafts and never sends.**

## Limits

- It reads public pages only. For a real signup, the strongest signal is what they do in the product in their first days, and this tool can't see that.
- Works with Anthropic models only for now.
- Without an Anthropic key it still runs, but tiers come from keyword matches alone, it never gives an A, and no replies are drafted.
- Each signup uses one short Kernel browser session and one model call. Check both dashboards after a small run to see what a larger one will cost.

## Layout

- `rubric.md`: your product, customer types, tiers and signals
- `src/collect.ts`: the browsing, sent to Kernel's Playwright execution API so it runs next to the browser
- `src/rubric.ts`: reads `rubric.md`
- `src/evidence.ts`: the phrase search
- `src/assess.ts`: the model call and the fixed honesty rules
- `src/triage.ts`: `triageSignup(email)`, the one function a signup webhook would call
- `src/report.ts`: the web report
- `src/index.ts`: runs a list and writes the output

Built with Claude Code. MIT licensed.
