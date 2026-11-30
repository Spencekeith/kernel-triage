# kernel-triage

Triage for new Kernel signups. For each signup it reads the company's public website in a Kernel browser, works out what kind of customer they are, and drafts the first reply.

A personal project built on Kernel's public SDK. Not affiliated with Kernel. The sample input uses real company domains as stand-ins. They are not Kernel signups.

## What it does

1. **Sorts the email.** Personal addresses (Gmail and similar) go to self-serve with no research. It never looks up the person.
2. **Reads the company site.** Homepage first, then product, customers, docs and careers, plus up to two engineering job posts. Six pages at most. If the site returns nothing, it retries once with stealth and records that it was needed.
3. **Pulls quotes** that bear on three questions: is a browser in the critical path of the product, how much will usage multiply, and are they in pain now.
4. **Classifies and tiers.** A model reads the pages and quotes and returns the customer type, a tier, the Kernel feature to lead with and a draft reply.

| Type | Example | Lead with |
|---|---|---|
| Portal agent | Agents doing logged-in work on carrier or payer portals | Profiles, managed auth, isolation, replays |
| Volume platform | QA agents, coding agents checking their own output, AI-search monitoring | Start speed, pools, price at volume |
| Enterprise team | Internal agent team at a large company | Security, isolation, private networking |

| Tier | Action |
|---|---|
| A | Founder writes personally today |
| B | Send a tailored note with docs |
| C | Leave on self-serve |

The model can't give an A unless at least one supporting quote was found on the page. Every claim in the report links to its source.

## Run it

```bash
npm install
cp .env.example .env          # add KERNEL_API_KEY and ANTHROPIC_API_KEY
npm run triage -- --limit 3   # try three first
npm run triage                # the full list in signups.csv
```

Options:
- `--concurrency 3`: how many browsers run at once
- `--watch`: prints each browser's live view link so you can watch it work
- `--replay`: records each session and saves the video to `out/replays/`
- a path to another CSV whose first column is an email or a domain

Output, all in `out/`:
- `report.html`: a table of accounts grouped by tier. Click a row for the evidence and a draft reply. Open it with `open out/report.html`. `npm run report` rebuilds it from the last run without reading the sites again.
- `triage.csv`: one row per signup, for a spreadsheet or CRM import
- `triage.md`: the same report as plain text
- `pages/`: the raw text the tool read from each site

Without an Anthropic key it still runs. Tiers then come from keywords alone and no replies are drafted.

## What it can't see

The best signal for a real signup is what they do in their first days: browsers created, concurrency limits hit, a profile saved. This tool covers the outside-in half only.

## Layout

- `src/collect.ts`: the browsing, sent to Kernel's Playwright execution API so it runs next to the browser
- `src/evidence.ts`: the quote rules and a keyword-only fallback tier
- `src/assess.ts`: the rubric and the model call
- `src/triage.ts`: `triageSignup(email)`, the one function a signup webhook or a Kernel App action would call
- `src/index.ts`: runs a list and writes the report
