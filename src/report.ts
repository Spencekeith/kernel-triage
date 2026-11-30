// Builds out/report.html: one self-contained page a founder could work from.
// The page is a table grouped by tier. Each row opens to show the detail for that account.
import type { TriageResult } from './triage.js';

export interface Meta { product: string; actions: Record<string, string>; sample: boolean }

const KIND: Record<string, string> = {
  home: 'Homepage', product: 'Product', customers: 'Customers', docs: 'Docs', careers: 'Careers', job: 'Job post',
  other: 'Page', agent: 'Found by agent',
};

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function detail(r: TriageResult, videos: string[], meta: Meta): string {
  const a = r.assessment;
  if (!a) return `<p class="note">${esc(r.note ?? 'No detail.')}</p>`;
  const kindOf = new Map((r.pages ?? []).map((p) => [p.url, KIND[p.kind] ?? 'Page']));
  const quote = (e: TriageResult['evidence'][number]) =>
    `<li><q>${esc(e.quote)}</q><a class="src" href="${esc(e.url)}">${esc(kindOf.get(e.url) ?? 'Source')}</a></li>`;
  const pos = r.evidence.filter((e) => !e.negative);
  const neg = r.evidence.filter((e) => e.negative);
  const sources = [
    ...(r.pages ?? []).map((p) => `<a href="${esc(p.url)}">${esc(KIND[p.kind] ?? 'Page')}</a>`),
    ...videos.map((f) => `<a href="replays/${esc(f)}">${f.includes('-agent') ? 'Agent recording' : 'Recording'}</a>`),
    `<a href="pages/${esc(r.domain)}.txt">Raw text</a>`,
  ].filter(Boolean).join('');
  const d = r.deepDive;
  const dive = d ? `<p class="note">Deep dive: an agent browsed the site for ${d.steps} actions and read ${d.pagesAdded} more page${d.pagesAdded === 1 ? '' : 's'}.${d.changed ? ` Result changed: ${esc(d.changed)}.` : ' The result did not change.'}${d.error ? ` It stopped early (${esc(d.error)}).` : ''}</p>` : '';
  return `${r.note ? `<p class="note">${esc(r.note)}</p>` : ''}${dive}
  <div class="cols">
    <dl>
      <dt class="m-only">Description</dt><dd class="m-only">${esc(a.what_they_build)}</dd>
      <dt>${esc(meta.product)} best use case</dt><dd>${esc(a.best_use_case)}</dd>
      <dt>Lead with</dt><dd>${esc(a.lead_with)}</dd>
      <dt>Why this tier</dt><dd>${esc(a.reasoning)}</dd>
    </dl>
    <div class="ev">
      ${pos.length ? `<h4>Evidence from their site</h4><ul>${pos.map(quote).join('')}</ul>` : '<h4>No supporting quotes found</h4>'}
      ${neg.length ? `<h4>Counts against</h4><ul>${neg.map(quote).join('')}</ul>` : ''}
    </div>
  </div>
  ${a.reply_draft ? `<div class="reply"><div class="replyhead"><h4>Draft reply</h4><button type="button" data-copy>Copy</button></div><pre>${esc(a.reply_draft)}</pre></div>` : ''}
  <p class="sources"><span>Pages read</span>${sources}</p>`;
}

function rows(r: TriageResult, i: number, videos: string[], meta: Meta): string {
  const a = r.assessment;
  const selfServe = r.track === 'self_serve';
  const name = selfServe ? esc(r.email) : `<a href="https://${esc(r.domain)}">${esc(r.domain)}</a>`;
  const desc = a ? esc(a.what_they_build) : `<span class="muted">${esc(r.note ?? '')}</span>`;
  return `<tr class="row" data-row="${i}">
    <td class="tog">${a ? `<button type="button" aria-expanded="false" aria-controls="d${i}" aria-label="Show detail for ${esc(r.domain)}">+</button>` : ''}</td>
    <td class="co">${name}${a ? '' : `<span class="m-only muted" style="font-weight:400">${esc(r.note ?? '')}</span>`}</td>
    <td>${esc(r.archetype)}</td>
    <td>${a ? cap(esc(a.confidence)) : ''}</td>
    <td class="desc">${desc}</td>
  </tr>${a ? `
  <tr class="detail" id="d${i}" hidden><td></td><td colspan="4">${detail(r, videos, meta)}</td></tr>` : ''}`;
}

export function renderHtml(results: TriageResult[], videos: Record<string, string[]>, meta: Meta): string {
  const date = new Date().toISOString().slice(0, 10);
  const count = (t: string) => results.filter((r) => r.tier === t).length;
  const order: Record<string, number> = { high: 0, medium: 1, low: 2 };
  const groups = (['A', 'B', 'C'] as const).map((t) => {
    const group = results.map((r, i) => ({ r, i })).filter((x) => x.r.tier === t)
      .sort((x, y) => (order[x.r.assessment?.confidence ?? ''] ?? 3) - (order[y.r.assessment?.confidence ?? ''] ?? 3));
    if (!group.length) return '';
    return `<tbody data-tier="${t}" class="tier-${t}">
  <tr class="group"><th colspan="5"><span class="badge">${t}</span>${esc(meta.actions[t] ?? `Tier ${t}`)}<span class="n">${group.length}</span></th></tr>
  ${group.map((x) => rows(x.r, x.i, videos[x.r.domain] ?? [], meta)).join('\n')}
</tbody>`;
  }).join('\n');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Signup triage</title>
<style>
:root { --bg:#f6f7f8; --panel:#fff; --ink:#16202b; --soft:#586574; --line:#dde2e7; --a:#0f7b5f; --b:#b26a00; --c:#7a8591; --quote:#f1f4f6; --link:#1d5fd1; --hover:#f3f6f9; }
@media (prefers-color-scheme: dark) { :root { --bg:#10151b; --panel:#182029; --ink:#e7ecf1; --soft:#9aa7b4; --line:#2a3541; --a:#3ecf9f; --b:#f0a93b; --c:#8793a0; --quote:#1f2933; --link:#7fb0ff; --hover:#1d2731; } }
* { box-sizing: border-box; }
body { margin:0; background:var(--bg); color:var(--ink); font:15px/1.5 -apple-system, "Segoe UI", system-ui, sans-serif; }
main { max-width:1080px; margin:0 auto; padding:32px 16px 64px; }
a { color:var(--link); }
h1 { font-size:28px; margin:0 0 4px; letter-spacing:-.01em; }
.sub { color:var(--soft); margin:0 0 20px; max-width:70ch; }
.bar { display:flex; flex-wrap:wrap; gap:8px; align-items:center; margin-bottom:16px; }
.bar button { font:inherit; padding:6px 12px; border:1px solid var(--line); border-radius:6px; background:var(--panel); color:var(--ink); cursor:pointer; }
.bar button[aria-pressed="true"] { border-color:var(--ink); font-weight:600; }
.bar .files { margin-left:auto; display:flex; gap:14px; align-items:center; }
.wrap { background:var(--panel); border:1px solid var(--line); border-radius:8px; overflow-x:auto; }
table { width:100%; border-collapse:collapse; }
thead th { text-align:left; font-size:13px; font-weight:600; color:var(--soft); padding:10px 12px; border-bottom:1px solid var(--line); white-space:nowrap; }
td { padding:10px 12px; vertical-align:top; border-top:1px solid var(--line); }
.group th { text-align:left; padding:14px 12px 10px; font-size:15px; border-top:1px solid var(--line); background:var(--bg); }
tbody:first-of-type .group th { border-top:0; }
.group .n { color:var(--soft); font-weight:400; margin-left:8px; }
.badge { font-weight:700; width:22px; height:22px; border-radius:50%; display:inline-grid; place-items:center; color:#fff; background:var(--c); font-size:12px; margin-right:10px; }
.tier-A .badge { background:var(--a); } .tier-B .badge { background:var(--b); }
@media (prefers-color-scheme: dark) { .badge { color:#10151b; } }
.row { cursor:pointer; } .row:hover { background:var(--hover); }
.tog { width:36px; padding-right:0; }
.tog button { font:inherit; width:24px; height:24px; line-height:1; border:1px solid var(--line); border-radius:5px; background:transparent; color:var(--ink); cursor:pointer; }
.co { font-weight:600; white-space:nowrap; }
.desc { max-width:52ch; } .muted, .note { color:var(--soft); }
.detail > td { border-top:0; padding:2px 16px 20px 12px; }
.note { font-style:italic; margin:0 0 10px; }
.cols { display:grid; grid-template-columns:1fr 1fr; gap:28px; }
.m-only { display:none; }
dl { margin:0; } dt { font-weight:600; font-size:13px; color:var(--soft); margin-top:10px; } dt:first-child { margin-top:0; } dd { margin:2px 0 0; }
h4 { margin:0 0 6px; font-size:13px; color:var(--soft); font-weight:600; }
.ev ul { list-style:none; padding:0; margin:0 0 12px; }
.ev li { background:var(--quote); border-radius:4px; padding:8px 10px; margin-bottom:6px; }
.ev q { display:block; } .src { display:inline-block; font-size:12px; margin-top:4px; }
.reply { margin-top:14px; border-top:1px solid var(--line); padding-top:12px; }
.replyhead { display:flex; justify-content:space-between; align-items:center; }
.reply button { font:inherit; font-size:13px; padding:3px 10px; border:1px solid var(--line); border-radius:5px; background:transparent; color:var(--ink); cursor:pointer; }
.reply pre { white-space:pre-wrap; font:inherit; margin:6px 0 0; max-width:75ch; }
.sources { display:flex; flex-wrap:wrap; gap:4px 14px; margin:14px 0 0; font-size:13px; }
.sources span { color:var(--soft); }
button:focus-visible, a:focus-visible { outline:2px solid var(--link); outline-offset:2px; }
footer { color:var(--soft); font-size:13px; margin-top:28px; max-width:75ch; }
@media (max-width:760px) {
  .cols { grid-template-columns:1fr; gap:14px; }
  thead .c-conf, thead .c-desc, .row td:nth-child(4), .row .desc { display:none; }
  .m-only { display:block; }
  .co { white-space:normal; overflow-wrap:anywhere; }
  .bar .files { margin-left:0; flex-wrap:wrap; }
  .detail > td { padding-right:12px; }
}
</style></head><body><main>
<h1>Signup triage</h1>
<p class="sub">${results.length} signups read on ${date}. Each company's public site was opened in a Kernel browser, then classified and tiered for ${esc(meta.product)}.${meta.sample ? ' Sample input: these are stand-in domains, not real signups.' : ''}</p>
<div class="bar" role="group" aria-label="Filter by tier">
  <button type="button" data-filter="all" aria-pressed="true">All ${results.length}</button>
  <button type="button" data-filter="A" aria-pressed="false">Tier A · ${count('A')}</button>
  <button type="button" data-filter="B" aria-pressed="false">Tier B · ${count('B')}</button>
  <button type="button" data-filter="C" aria-pressed="false">Tier C · ${count('C')}</button>
  <span class="files"><button type="button" id="all" aria-pressed="false">Open all</button><a href="triage.csv">Spreadsheet</a><a href="https://dashboard.onkernel.com/browsers">Kernel dashboard</a></span>
</div>
<div class="wrap"><table>
<thead><tr><th></th><th>Company</th><th>Type</th><th class="c-conf">Confidence</th><th class="c-desc">Description</th></tr></thead>
${groups}
</table></div>
<footer>Click a row for the evidence and a draft reply. Quotes are checked word for word against the page before they are shown. The tool reads company sites only. It never looks up the person who signed up, and it drafts replies without sending them.</footer>
</main>
<script>
function setOpen(row, open) {
  var btn = row.querySelector('.tog button'); if (!btn) return;
  document.getElementById(btn.getAttribute('aria-controls')).hidden = !open;
  btn.setAttribute('aria-expanded', String(open)); btn.textContent = open ? '\\u2212' : '+';
}
document.querySelectorAll('.row').forEach(function (row) {
  row.addEventListener('click', function (e) {
    if (e.target.closest('a')) return;
    var btn = row.querySelector('.tog button');
    if (btn) setOpen(row, btn.getAttribute('aria-expanded') !== 'true');
  });
});
var all = document.getElementById('all');
all.addEventListener('click', function () {
  var open = all.getAttribute('aria-pressed') !== 'true';
  all.setAttribute('aria-pressed', String(open)); all.textContent = open ? 'Close all' : 'Open all';
  document.querySelectorAll('.row').forEach(function (r) { setOpen(r, open); });
});
document.querySelectorAll('[data-filter]').forEach(function (b) {
  b.addEventListener('click', function () {
    var t = b.dataset.filter;
    document.querySelectorAll('[data-filter]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
    document.querySelectorAll('tbody[data-tier]').forEach(function (s) { s.hidden = t !== 'all' && s.dataset.tier !== t; });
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
