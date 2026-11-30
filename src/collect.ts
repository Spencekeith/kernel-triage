// Reads a company's public site in a Kernel cloud browser.
// Two ways to choose pages, set in rubric.md:
//   script: follow links named product, customers, docs and careers
//   model:  read the homepage, let the model choose which links to open
// Either way the browsing itself is a fixed Playwright script that runs next to the browser.
import Kernel from '@onkernel/sdk';
import type { Settings } from './rubric.js';

export type PageKind = 'home' | 'product' | 'customers' | 'docs' | 'careers' | 'job' | 'other' | 'agent';

export interface PageText {
  url: string;
  kind: PageKind;
  text: string;
}

export interface Collected {
  pages: PageText[];
  usedStealth: boolean;
  pickedBy: 'script' | 'model';
  replayVideo?: Buffer;
  error?: string;
}

export interface CollectOpts {
  replay: boolean;
  watch: boolean;
  settings: Settings;
  // Present when page picking is set to "model" and a model key is available.
  pick?: (home: PageText, links: { t: string; h: string }[], max: number) => Promise<{ url: string; kind: PageKind }[]>;
}

type Cfg = { waitMs: number; maxPages: number; jobPosts: number; jobTitles: string[] };

// Shared by every script below. Runs inside the browser's VM.
const HELPERS = (cfg: Cfg) => `
const cfg = ${JSON.stringify(cfg)};
const pages = [];
const bare = u => u.replace(/#.*$/, '').replace(/\\/$/, '');

async function grab(url, kind, settleMs) {
  if (pages.length >= cfg.maxPages) return false;
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    if (resp && resp.status() >= 400) return false;
    await page.waitForTimeout(settleMs);
    if (pages.some(p => bare(p.url) === bare(page.url()))) return false; // same page again (redirect or #anchor)
    // Job boards (Ashby, Greenhouse, Lever) often render inside iframes, so read every frame.
    let text = '';
    for (const f of page.frames()) {
      try { text += '\\n' + (await f.evaluate(() => document.body ? document.body.innerText : '')); } catch (e) {}
    }
    text = text.replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
    if (text.length < 40) return false;
    pages.push({ url: page.url(), kind, text: text.slice(0, 15000) });
    return true;
  } catch (e) { return false; }
}

async function links() {
  const out = [];
  for (const f of page.frames()) {
    try {
      out.push(...(await f.$$eval('a[href]', as => as.map(a => ({ t: (a.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 120), h: a.href })))));
    } catch (e) {}
  }
  return out.filter(l => /^https?:/.test(l.h));
}

// On a careers page: open the roles most likely to say how they build.
async function jobPosts() {
  const seen = new Set();
  const wanted = t => !cfg.jobTitles.length || cfg.jobTitles.some(w => t.toLowerCase().includes(w));
  const jobs = (await links()).filter(l =>
    wanted(l.t) &&
    !seen.has(l.h) && seen.add(l.h) &&
    /(job|position|opening|role|ashbyhq|greenhouse|lever|careers\\/.+)/i.test(l.h));
  for (const j of jobs.slice(0, cfg.jobPosts)) await grab(j.h, 'job', Math.max(1000, cfg.waitMs - 500));
}
`;



// Script picking: the whole read in one go.
export const SCRIPT_CODE = (home: string, cfg: Cfg) => `${HELPERS(cfg)}
if (!(await grab(${JSON.stringify(home)}, 'home', cfg.waitMs))) return pages;
const homeLinks = await links();
const host = new URL(page.url()).hostname.replace(/^www\\./, '');
const onSite = l => { try { return new URL(l.h).hostname.endsWith(host); } catch (e) { return false; } };

const WANT = [
  ['product',   /^(product|platform|solutions?|how it works|features|use cases)$/i, /\\/(product|platform|solutions?|how-it-works|features|use-cases)(\\/|$|\\?)/i, true, ['product', 'platform', 'solutions', 'how-it-works', 'about']],
  ['customers', /^(customers|case studies|customer stories)$/i,                    /\\/(customers|case-studies|customer-stories)(\\/|$|\\?)/i, true, ['customers', 'case-studies']],
  ['docs',      /^(docs|documentation|developers)$/i,                              /(^https?:\\/\\/docs\\.|\\/(docs|developers)(\\/|$|\\?))/i, false, []],
  ['careers',   /^(careers|jobs|join us|open roles|we're hiring|join the team)$/i, /(\\/(careers|jobs)(\\/|$|\\?)|ashbyhq\\.com|greenhouse\\.io|lever\\.co)/i, false, ['careers', 'jobs']],
];

const origin = new URL(page.url()).origin;
const homeBare = bare(page.url().replace(/\\?.*/, ''));
for (const [kind, textRe, hrefRe, sameSite, guesses] of WANT) {
  const hit = homeLinks.find(l => (textRe.test(l.t) || hrefRe.test(l.h)) && (!sameSite || onSite(l)) && bare(l.h.replace(/\\?.*/, '')) !== homeBare);
  const settle = kind === 'careers' ? cfg.waitMs + 1000 : Math.max(1000, cfg.waitMs - 500);
  let ok = hit ? await grab(hit.h, kind, settle) : false;
  // Menus built from buttons hide their links, so fall back to the usual paths.
  for (const g of ok ? [] : guesses) { if ((ok = await grab(origin + '/' + g, kind, settle))) break; }
  if (ok && kind === 'careers') await jobPosts();
}
return pages;
`;

// Model picking, step 1: the homepage and every link on it.
export const HOME_CODE = (home: string, cfg: Cfg) => `${HELPERS(cfg)}
if (!(await grab(${JSON.stringify(home)}, 'home', cfg.waitMs))) return { pages, links: [] };
const homeBare = bare(page.url().replace(/\\?.*/, ''));
const seen = new Set();
const all = (await links()).filter(l => {
  const b = bare(l.h.replace(/\\?.*/, ''));
  return b !== homeBare && !seen.has(b) && seen.add(b);
});
return { pages, links: all };
`;

// Model picking, step 2: open the pages the model chose.
export const VISIT_CODE = (targets: { url: string; kind: PageKind }[], have: string[], cfg: Cfg) => `${HELPERS(cfg)}
for (const u of ${JSON.stringify(have)}) pages.push({ url: u, kind: 'seen', text: '' }); // already read; don't repeat
for (const t of ${JSON.stringify(targets)}) {
  const ok = await grab(t.url, t.kind, t.kind === 'careers' ? cfg.waitMs + 1000 : Math.max(1000, cfg.waitMs - 500));
  if (ok && t.kind === 'careers') await jobPosts();
}
return pages.filter(p => p.kind !== 'seen');
`;

// Stops the recording and downloads it. Call before the browser is deleted.
export async function saveReplay(kernel: Kernel, sessionId: string, replayId?: string): Promise<Buffer | undefined> {
  if (!replayId) return undefined;
  try {
    await kernel.browsers.replays.stop(replayId, { id_or_name: sessionId });
    const video = await kernel.browsers.replays.download(replayId, { id_or_name: sessionId });
    return Buffer.from(await video.arrayBuffer());
  } catch { return undefined; } // a missing recording should not fail the read
}

async function runOnce(kernel: Kernel, home: string, opts: CollectOpts, stealth: boolean) {
  const s = opts.settings;
  const cfg: Cfg = { waitMs: s.waitMs, maxPages: s.maxPages, jobPosts: s.jobPosts, jobTitles: s.jobTitles };
  const browser = await kernel.browsers.create({
    timeout_seconds: 300,
    start_replay: opts.replay,
    stealth,
    tags: { app: 'kernel-triage' },
  });
  // The browser only lives for the length of one read, so the live view link is the way to watch it.
  if (opts.watch && browser.browser_live_view_url) console.log(`  watch ${home}\n  ${browser.browser_live_view_url}`);
  const run = async <T>(code: string): Promise<{ result?: T; error?: string }> => {
    const res = await kernel.browsers.playwright.execute(browser.session_id, { code, timeout_sec: 180 });
    return res.success ? { result: res.result as T } : { error: res.error ?? 'script failed' };
  };
  try {
    let pages: PageText[] = [];
    let error: string | undefined;
    let pickedBy: 'script' | 'model' = 'script';
    if (opts.pick) {
      const first = await run<{ pages: PageText[]; links: { t: string; h: string }[] }>(HOME_CODE(home, cfg));
      pages = first.result?.pages ?? [];
      error = first.error;
      if (pages.length) {
        let targets: { url: string; kind: PageKind }[] = [];
        try { targets = await opts.pick(pages[0], first.result!.links, s.maxPages - 1); pickedBy = 'model'; } catch { /* fall back to the script below */ }
        if (pickedBy === 'model' && targets.length) {
          const more = await run<PageText[]>(VISIT_CODE(targets, pages.map((p) => p.url), cfg));
          pages = [...pages, ...(more.result ?? [])].slice(0, s.maxPages);
        }
      }
    }
    if (pickedBy === 'script') {
      const res = await run<PageText[]>(SCRIPT_CODE(home, cfg));
      pages = res.result ?? [];
      error = res.error;
    }
    const replayVideo = await saveReplay(kernel, browser.session_id, browser.replay?.replay_id);
    return { pages, pickedBy, replayVideo, error };
  } finally {
    await kernel.browsers.deleteByID(browser.session_id).catch(() => {});
  }
}

// Stealth adds Kernel's ISP proxy and CAPTCHA solver. By default it is only used when a
// plain browser gets nothing back, and the result records that it was needed.
export async function collect(kernel: Kernel, domain: string, opts: CollectOpts): Promise<Collected> {
  const home = `https://${domain}`;
  const mode = opts.settings.stealth;
  const first = await runOnce(kernel, home, opts, mode === 'always');
  if (first.pages.length || mode !== 'when blocked') {
    return { ...first, usedStealth: mode === 'always', error: first.pages.length ? undefined : first.error ?? 'no readable pages' };
  }
  const second = await runOnce(kernel, home, opts, true);
  return { ...second, usedStealth: true, error: second.pages.length ? undefined : second.error ?? first.error ?? 'no readable pages' };
}
