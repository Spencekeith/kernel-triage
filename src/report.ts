// Builds out/report.html: one self-contained page a founder could work from.
import type { TriageResult } from './triage.js';

const TYPE: Record<string, string> = {
  portal_agent: 'Portal agent', volume_platform: 'Volume platform', enterprise_team: 'Enterprise team',
  not_a_fit: 'Not a fit', unknown: 'Unknown',
};
const ACTION: Record<string, string> = {
  A: 'Founder writes personally today', B: 'Send a tailored note with docs', C: 'Leave on self-serve',
};

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const short = (u: string) => u.replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/$/, '').slice(0, 48);

function card(r: TriageResult, hasVideo: boolean): string {
  const a = r.assessment;
  const facts = a ? [
    ['Builds', a.what_they_build], ['Would run on Kernel', a.kernel_use_case],
    ['Lead with', a.lead_with], ['Why this tier', a.reasoning],
  ].map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('') : '';
  const pos = r.evidence.filter((e) => !e.negative);
  const neg = r.evidence.filter((e) => e.negative);
  const quote = (e: TriageResult['evidence'][number]) =>
    `<li><q>${esc(e.quote)}</q><span class="src">${esc(e.label)} · <a href="${esc(e.url)}">${esc(short(e.url))}</a></span></li>`;
  const links = [
    r.track === 'researched' ? `<a href="pages/${esc(r.domain)}.txt">Text the tool read</a>` : '',
    hasVideo ? `<a href="replays/${esc(r.domain)}.mp4">Session recording</a>` : '',
    ...r.pagesRead.map((u) => `<a href="${esc(u)}">${esc(short(u))}</a>`),
  ].filter(Boolean).join('');
  return `<article class="card tier-${r.tier}" data-tier="${r.tier}">
  <header>
    <span class="badge">${r.tier}</span>
    <h3>${r.track === 'self_serve' ? esc(r.email) : `<a href="https://${esc(r.domain)}">${esc(r.domain)}</a>`}</h3>
    <span class="meta">${esc(TYPE[r.archetype])}${a ? `, ${esc(a.confidence)} confidence` : ''}${r.usedStealth ? ', needed stealth' : ''}</span>
    ${r.track === 'self_serve' ? '' : `<span class="email">${esc(r.email)}</span>`}
  </header>
  ${r.note ? `<p class="note">${esc(r.note)}</p>` : ''}
  ${a ? `<div class="cols"><dl>${facts}</dl><div class="ev">
    ${pos.length ? `<h4>Evidence from their site</h4><ul>${pos.map(quote).join('')}</ul>` : '<h4>No supporting quotes found</h4>'}
    ${neg.length ? `<h4>Counts against</h4><ul>${neg.map(quote).join('')}</ul>` : ''}
  </div></div>` : ''}
  ${a?.reply_draft ? `<div class="reply"><div class="replyhead"><h4>Draft reply</h4><button type="button" data-copy>Copy</button></div><pre>${esc(a.reply_draft)}</pre></div>` : ''}
  ${links ? `<nav class="links">${links}</nav>` : ''}
</article>`;
}

export function renderHtml(results: TriageResult[], videos: Set<string>): string {
  const date = new Date().toISOString().slice(0, 10);
  const count = (t: string) => results.filter((r) => r.tier === t).length;
  const sections = (['A', 'B', 'C'] as const).map((t) => {
    const group = results.filter((r) => r.tier === t);
    return group.length ? `<section data-tier="${t}"><h2>Tier ${t}<span>${ACTION[t]}</span></h2>${group.map((r) => card(r, videos.has(r.domain))).join('\n')}</section>` : '';
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Signup triage</title>
<style>
:root { --bg:#f6f7f8; --panel:#fff; --ink:#16202b; --soft:#586574; --line:#dde2e7; --a:#0f7b5f; --b:#b26a00; --c:#7a8591; --quote:#f1f4f6; --link:#1d5fd1; }
@media (prefers-color-scheme: dark) { :root { --bg:#10151b; --panel:#182029; --ink:#e7ecf1; --soft:#9aa7b4; --line:#2a3541; --a:#3ecf9f; --b:#f0a93b; --c:#8793a0; --quote:#1f2933; --link:#7fb0ff; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.5 -apple-system, "Segoe UI", system-ui, sans-serif; }
main { max-width:1040px; margin:0 auto; padding:32px 16px 64px; }
a { color:var(--link); }
h1 { font-size:28px; margin:0 0 4px; letter-spacing:-.01em; }
.sub { color:var(--soft); margin:0 0 20px; max-width:70ch; }
.bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:28px; }
.bar button { font:inherit; padding:6px 12px; border:1px solid var(--line); border-radius:6px; background:var(--panel); color:var(--ink); cursor:pointer; }
.bar button[aria-pressed="true"] { border-color:var(--ink); font-weight:600; }
.bar .files { margin-left:auto; display:flex; gap:14px; }
h2 { font-size:18px; margin:32px 0 12px; }
h2 span { font-weight:400; color:var(--soft); margin-left:10px; font-size:15px; }
.card { background:var(--panel); border:1px solid var(--line); border-left:4px solid var(--c); border-radius:6px; padding:16px 18px; margin-bottom:14px; }
.card.tier-A { border-left-color:var(--a); } .card.tier-B { border-left-color:var(--b); }
.card header { display:flex; flex-wrap:wrap; align-items:baseline; gap:6px 12px; }
.card h3 { margin:0; font-size:18px; }
.badge { font-weight:700; width:24px; height:24px; border-radius:50%; display:inline-grid; place-items:center; color:#fff; background:var(--c); font-size:13px; align-self:center; }
.tier-A .badge { background:var(--a); } .tier-B .badge { background:var(--b); }
@media (prefers-color-scheme: dark) { .badge { color:#10151b; } }
.meta { color:var(--soft); } .email { color:var(--soft); margin-left:auto; font-size:13px; }
.note { color:var(--soft); font-style:italic; margin:10px 0 0; }
.cols { display:grid; grid-template-columns:1fr 1fr; gap:24px; margin-top:14px; }
@media (max-width:760px) { .cols { grid-template-columns:1fr; } .email { margin-left:0; } }
dl { margin:0; } dt { font-weight:600; font-size:13px; color:var(--soft); margin-top:10px; } dt:first-child { margin-top:0; } dd { margin:2px 0 0; }
h4 { margin:0 0 6px; font-size:13px; color:var(--soft); font-weight:600; }
.ev ul { list-style:none; padding:0; margin:0 0 12px; }
.ev li { background:var(--quote); border-radius:4px; padding:8px 10px; margin-bottom:6px; }
.ev q { display:block; } .src { display:block; font-size:12px; color:var(--soft); margin-top:4px; overflow-wrap:anywhere; }
.reply { margin-top:14px; border-top:1px solid var(--line); padding-top:12px; }
.replyhead { display:flex; justify-content:space-between; align-items:center; }
.reply button { font:inherit; font-size:13px; padding:3px 10px; border:1px solid var(--line); border-radius:5px; background:transparent; color:var(--ink); cursor:pointer; }
.reply pre { white-space:pre-wrap; font:inherit; margin:6px 0 0; max-width:75ch; }
.links { display:flex; flex-wrap:wrap; gap:4px 14px; margin-top:12px; font-size:13px; overflow-wrap:anywhere; }
button:focus-visible, a:focus-visible { outline:2px solid var(--link); outline-offset:2px; }
footer { color:var(--soft); font-size:13px; margin-top:36px; max-width:75ch; }
</style></head><body><main>
<h1>Signup triage</h1>
<p class="sub">${results.length} signups read on ${date}. Each company's public site was opened in a Kernel browser, then classified and tiered. Sample input: these are stand-in domains, not real Kernel signups.</p>
<div class="bar" role="group" aria-label="Filter by tier">
  <button type="button" data-filter="all" aria-pressed="true">All ${results.length}</button>
  <button type="button" data-filter="A" aria-pressed="false">Tier A · ${count('A')}</button>
  <button type="button" data-filter="B" aria-pressed="false">Tier B · ${count('B')}</button>
  <button type="button" data-filter="C" aria-pressed="false">Tier C · ${count('C')}</button>
  <span class="files"><a href="triage.csv">Spreadsheet</a><a href="triage.md">Plain text</a><a href="https://dashboard.onkernel.com/browsers">Kernel dashboard</a></span>
</div>
${sections}
<footer>Quotes marked "Cited by the model" were checked word for word against the page text before being shown. The tool reads company sites only. It never looks up the person who signed up, and it drafts replies without sending them.</footer>
</main>
<script>
document.querySelectorAll('[data-filter]').forEach(function (b) {
  b.addEventListener('click', function () {
    var t = b.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    document.querySelectorAll('section[data-tier]').forEach(function (s) { s.hidden = t !== 'all' && s.dataset.tier !== t; });
  });
});
document.querySelectorAll('[data-copy]').forEach(function (b) {
  b.addEventListener('click', function () {
    navigator.clipboard.writeText(b.closest('.reply').querySelector('pre').textContent).then(function () {
      b.textContent = 'Copied'; setTimeout(function () { b.textContent = 'Copy'; }, 1500);
    });
  });
});
</script></body></html>`;
}
