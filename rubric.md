# Triage rubric

This file tells the tool what you sell and who your best customers are. Edit it for
your own product. The whole file is given to the model, so write it the way you would
brief a new sales hire. The section headings must stay as they are.

## Product

Name: Kernel

Kernel (kernel.sh) sells cloud browsers for AI agents. Each browser runs in its own
small VM and starts fast. It comes with saved logins (profiles, managed auth), stealth
and proxies, pools of ready browsers, live view and replays. Customers can also deploy
their agent code to run next to the browser.

## What makes a signup valuable

Three questions decide value:

1. Is a browser in the critical path of their product? Without a browser, is there a product?
2. How much will usage multiply? Look for sessions per end customer using that customer's
   own logins, a user waiting in real time, or regulated buyers who need isolation and
   audit trails.
3. Are they in pain now and able to pay? Look for hiring to build browser or agent
   infrastructure, funding, and named customers.

A mention of Playwright in a QA or test-engineer job post means they test their own app.
That is not a buying signal.

## Customer types

### Portal agent

A vertical agent company doing logged-in work on other companies' portals, such as
insurance filings, payer portals or procurement. Highest value.
Lead with profiles, managed auth, isolation and replays.

### Volume platform

A platform that runs huge numbers of short, mostly public sessions: QA agents, coding
agents that check the app they built, AI-search monitoring, GTM research.
Lead with start speed, pools and price at volume.

### Enterprise team

A large company with an internal agent or automation team.
Lead with security, isolation and private networking.

## Not a fit

No need for a cloud browser. This includes products that run on the user's own device,
companies that only test their own app, and sellers of proxies or scraped data.

## Tiers

Tiers are a priority order for working through signups. Every company gets a draft reply.

### A

Clear evidence for question 1, plus at least one of questions 2 or 3.

### B

A plausible need, with thinner evidence.

### C

Everything else.

## Reply

Written by a Kernel founder to the person who signed up. Three sentences at most:
one specific thing from their site, the one Kernel feature that fits it, and one
question about what they are building. Plain words. No hype and no exclamation marks.
Sign off "[Founder name]".

## Settings

How the tool reads each site. One setting per line.

Page picking: script
Pages per company: 6
Job posts per company: 2
Job titles to open: infrastructure, platform, agent, automation, browser, backend, founding engineer, software engineer
Text per page: 3500
Page wait seconds: 2
Stealth: when blocked
Deep dive: low confidence
Deep dive steps: 20

- Page picking: `script` follows links named product, customers, docs and careers.
  `model` shows the model the homepage and its links and lets it choose which pages
  to open. It costs one more model call per company and finds pages with unusual names.
- Pages per company: the most pages to read, counting the homepage.
- Job posts per company: how many job posts to open from the careers page.
- Job titles to open: only job posts whose title contains one of these words are opened.
  Pick the roles that reveal how a company builds. Use `any` to open the first ones listed.
- Text per page: how many characters of each page the model reads.
- Page wait seconds: how long to let a page load before reading it.
- Stealth: `when blocked` retries with Kernel's stealth mode if a site returns nothing.
  `always` uses it from the start. `never` turns it off.
- Deep dive: sends a computer-use agent to browse the site by sight, with mouse and
  keyboard, when the first read leaves the answer unclear. `off`, `low confidence`
  (only accounts the model was unsure about) or `all`. It is slower and costs more.
- Deep dive steps: the most actions the agent may take on one site.

## Signals to look for

Optional. Each line is a label, then phrases to search the pages for. The tool shows the
sentence around each match as evidence. Start a label with [jobs] to search only careers
pages and job posts, or [not jobs] to skip them.

- [not jobs] Works inside other companies' sites or portals: payer portal, carrier portal, vendor portal, supplier portal, government portal, navigates your portals, navigate portals, logs into portals, no api, without an api, without apis, legacy portal, legacy systems, replace rpa, regulatory filing
- Ships agents that operate a browser: computer use, computer-use, browser agent, web agent, browser use, agents that browse, agents that navigate, fills forms, fill out forms
- [not jobs] Acts with each customer's own logins: on your behalf, on behalf of your, your customers' accounts, using your credentials, using your logins
- [not jobs] Runs many short browser sessions as a platform: qa agent, ai qa, ai testing, end-to-end tests, test your app, live preview, cited by llms, ai visibility, ai search visibility, crawl the web
- [not jobs] Volume or real-time language: millions of, thousands of, 24/7, around the clock, in real time, in real-time, at scale, in parallel
- [not jobs] Sells into regulated buyers: hipaa, soc 2, soc2, payer, payor, prior authorization, prior auth, claims, revenue cycle, insurance carrier, insurance agencies, underwriting, compliance, credit union
- [jobs] Hiring to build browser or agent infrastructure: browser infrastructure, browser automation, agent infrastructure, headless chrome, headless browser, playwright, puppeteer, chrome devtools protocol, anti-bot, captcha, proxies
- [not jobs] Funding or named customers: series a, series b, series c, backed by, trusted by, customers include, case study, case studies
- Names a cloud-browser vendor: browserbase, steel.dev, hyperbrowser, anchor browser, browserless

## Signals that count against

- [jobs] Browser automation only for testing their own app: sdet, qa engineer, quality assurance, test automation engineer, software engineer in test
- [not jobs] Runs on the user's own device: chrome extension, browser extension, desktop app, runs locally, on your device, on your machine
- [not jobs] Sells scraped data or proxies: proxy network, residential proxies, web scraping api, scraping api, web data provider, datasets marketplace
