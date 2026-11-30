// Reads a company's public site in a Kernel cloud browser.
// Starts at the homepage and clicks through like a visitor would: product, customers,
// docs, careers, then up to two engineering job posts. Six pages at most.
import Kernel from '@onkernel/sdk';

export interface PageText {
  url: string;
  kind: 'home' | 'product' | 'customers' | 'docs' | 'careers' | 'job';
  text: string;
}

export interface Collected {
  pages: PageText[];
  usedStealth: boolean;
  replayUrl?: string;
  replayVideo?: Buffer;
  error?: string;
}

// Runs inside the browser's VM. Inputs arrive as a JSON literal.
export const PLAYWRIGHT_CODE = (input: { home: string }) => `
const input = ${JSON.stringify(input)};
const pages = [];

async function grab(url, kind, settleMs) {
  try {
    const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
    if (resp && resp.status() >= 400) return false;
    await page.waitForTimeout(settleMs);
    const bare = u => u.replace(/#.*$/, '').replace(/\\/$/, '');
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
      out.push(...(await f.$$eval('a[href]', as => as.map(a => ({ t: (a.textContent || '').trim().slice(0, 120), h: a.href })))));
    } catch (e) {}
  }
  return out.filter(l => /^https?:/.test(l.h));
}

if (!(await grab(input.home, 'home', 2000))) return pages;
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
const homeBare = page.url().replace(/[#?].*/, '').replace(/\\/$/, '');
for (const [kind, textRe, hrefRe, sameSite, guesses] of WANT) {
  const hit = homeLinks.find(l => (textRe.test(l.t) || hrefRe.test(l.h)) && (!sameSite || onSite(l)) && l.h.replace(/[#?].*/, '').replace(/\\/$/, '') !== homeBare);
  const settle = kind === 'careers' ? 3000 : 1500;
  let ok = hit ? await grab(hit.h, kind, settle) : false;
  // Menus built from buttons hide their links, so fall back to the usual paths.
  for (const g of ok ? [] : guesses) { if ((ok = await grab(origin + '/' + g, kind, settle))) break; }
  if (ok && kind === 'careers') {
    // The roles most likely to say how they run browsers and agents.
    const seen = new Set();
    const jobs = (await links()).filter(l =>
      /infrastructure|platform|agent|automation|browser|backend|founding engineer|software engineer/i.test(l.t) &&
      !seen.has(l.h) && seen.add(l.h) &&
      /(job|position|opening|role|ashbyhq|greenhouse|lever|careers\\/.+)/i.test(l.h));
    for (const j of jobs.slice(0, 2)) await grab(j.h, 'job', 1500);
  }
}
return pages;
`;

export interface CollectOpts { replay: boolean; watch: boolean }

async function runOnce(kernel: Kernel, home: string, opts: CollectOpts & { stealth: boolean }) {
  const browser = await kernel.browsers.create({
    timeout_seconds: 300,
    start_replay: opts.replay,
    stealth: opts.stealth,
    tags: { app: 'kernel-triage' },
  });
  // The browser only lives for the length of one read, so the live view link is the way to watch it.
  if (opts.watch && browser.browser_live_view_url) console.log(`  watch ${home}\n  ${browser.browser_live_view_url}`);
  try {
    const res = await kernel.browsers.playwright.execute(browser.session_id, {
      code: PLAYWRIGHT_CODE({ home }),
      timeout_sec: 180,
    });
    // Save the recording before the browser is deleted.
    let replayVideo: Buffer | undefined;
    const replayId = browser.replay?.replay_id;
    if (replayId) {
      try {
        await kernel.browsers.replays.stop(replayId, { id_or_name: browser.session_id });
        const video = await kernel.browsers.replays.download(replayId, { id_or_name: browser.session_id });
        replayVideo = Buffer.from(await video.arrayBuffer());
      } catch { /* a missing recording should not fail the read */ }
    }
    return {
      pages: res.success ? ((res.result as PageText[]) ?? []) : [],
      replayUrl: browser.replay?.replay_view_url,
      replayVideo,
      error: res.success ? undefined : res.error,
    };
  } finally {
    await kernel.browsers.deleteByID(browser.session_id).catch(() => {});
  }
}

// Default browser first. If the site gives us nothing, try once more with stealth
// (ISP proxy plus CAPTCHA solver) and record that it was needed.
export async function collect(kernel: Kernel, domain: string, opts: CollectOpts): Promise<Collected> {
  const home = `https://${domain}`;
  const first = await runOnce(kernel, home, { ...opts, stealth: false });
  if (first.pages.length) return { ...first, usedStealth: false };
  const second = await runOnce(kernel, home, { ...opts, stealth: true });
  return { ...second, usedStealth: true, error: second.pages.length ? undefined : second.error ?? first.error ?? 'no readable pages' };
}
