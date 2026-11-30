// kernel-triage: runs triageSignup over a list and writes a report.
// Usage: npm run triage -- [signups.csv] [--limit 3] [--concurrency 3] [--replay] [--watch] [--rubric my-rubric.md]
import 'dotenv/config';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import Kernel from '@onkernel/sdk';
import Anthropic from '@anthropic-ai/sdk';
import { triageSignup, type TriageResult } from './triage.js';
import { renderHtml } from './report.js';
import { loadRubric, UNKNOWN, type Rubric } from './rubric.js';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? Number(process.argv[i + 1]) : fallback;
}

function readEmails(path: string): string[] {
  return readFileSync(path, 'utf8').split(/\r?\n/).slice(1)
    .map((l) => l.split(',')[0].trim()).filter((l) => l && !l.startsWith('#'));
}

async function pool<T, R>(items: T[], n: number, fn: (t: T, i: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const csv = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;

function section(r: TriageResult, rubric: Rubric): string {
  const a = r.assessment;
  const lines = [`### ${r.domain}: ${r.archetype}${a ? ` (confidence ${a.confidence})` : ''}`];
  if (a) {
    lines.push(`**Description:** ${a.what_they_build}`, `**${rubric.product} best use case:** ${a.best_use_case}`,
      `**Lead with:** ${a.lead_with}`, `**Why this tier:** ${a.reasoning}`);
  }
  if (r.note) lines.push(`_${r.note}_`);
  const pos = r.evidence.filter((e) => !e.negative);
  const neg = r.evidence.filter((e) => e.negative);
  if (pos.length) lines.push(`**Evidence**\n${pos.map((e) => `- ${e.label}: "${e.quote}" ([source](${e.url}))`).join('\n')}`);
  if (neg.length) lines.push(`**Counts against**\n${neg.map((e) => `- ${e.label}: "${e.quote}" ([source](${e.url}))`).join('\n')}`);
  if (a?.reply_draft) lines.push(`**Draft reply**\n\n> ${a.reply_draft.replace(/\n/g, '\n> ')}`);
  if (r.track === 'researched') lines.push(`_Read ${r.pagesRead.length} pages${r.usedStealth ? ', needed stealth' : ''}._`);
  return lines.join('\n\n');
}

async function main() {
  if (!process.env.KERNEL_API_KEY) throw new Error('Set KERNEL_API_KEY in .env (dashboard.onkernel.com).');
  const file = process.argv.slice(2).find((a) => a.endsWith('.csv')) ?? 'signups.csv';
  const emails = readEmails(file).slice(0, arg('limit', Infinity));
  const rubricArg = process.argv.indexOf('--rubric');
  const rubric = loadRubric(rubricArg > -1 ? process.argv[rubricArg + 1] : 'rubric.md');
  const deps = {
    kernel: new Kernel(),
    rubric,
    llm: process.env.ANTHROPIC_API_KEY ? new Anthropic() : null,
    model: process.env.MODEL ?? 'claude-sonnet-5-5',
    replay: process.argv.includes('--replay'),
    watch: process.argv.includes('--watch'),
  };
  const st = rubric.settings;
  console.log(`Rubric: ${rubric.product}. Page picking: ${deps.llm ? st.pagePicking : 'script'}. Deep dive: ${deps.llm ? st.deepDive : 'off'}. Up to ${st.maxPages} pages per company.`);
  if (!deps.llm) console.log('No ANTHROPIC_API_KEY: tiers come from keywords only, and no replies are drafted.');

  const results = await pool(emails, arg('concurrency', 3), async (email, i) => {
    const tag = `[${i + 1}/${emails.length}] ${email}`;
    try {
      const r = await triageSignup(email, deps);
      console.log(`${tag}: tier ${r.tier}, ${r.archetype}, ${r.pagesRead.length} pages, ${r.evidence.length} quotes${r.usedStealth ? ', stealth' : ''}${r.deepDive ? `, deep dive ${r.deepDive.steps} actions${r.deepDive.changed ? ` (${r.deepDive.changed})` : ''}` : ''}${r.note ? ` (${r.note})` : ''}`);
      return r;
    } catch (e) {
      console.log(`${tag}: failed (${(e as Error).message})`);
      return { email, domain: email.split('@')[1] ?? email, track: 'unreadable', tier: 'C', archetype: UNKNOWN, assessment: null,
        evidence: [], pagesRead: [], usedStealth: false, note: `Error: ${(e as Error).message}` } as TriageResult;
    }
  });

  mkdirSync('out/pages', { recursive: true });
  // The raw text of every page read, one file per company, for checking the tool's work.
  for (const r of results) {
    if (r.pages?.length) writeFileSync(`out/pages/${r.domain}.txt`, r.pages.map((p) => `=== ${p.kind} ${p.url} ===\n${p.text}`).join('\n\n'));
  }
  // Session recordings, when --replay was passed.
  const videos: Record<string, string[]> = {};
  for (const r of results) {
    for (const [buf, name] of [[r.replayVideo, `${r.domain}.mp4`], [r.agentVideo, `${r.domain}-agent.mp4`]] as const) {
      if (!buf?.length) continue;
      mkdirSync('out/replays', { recursive: true });
      writeFileSync(`out/replays/${name}`, buf);
      (videos[r.domain] ??= []).push(name);
    }
  }
  const meta = { product: rubric.product, actions: rubric.actions, sample: file === 'signups.csv' };
  // Saved so the page can be rebuilt with `npm run report` without reading the sites again.
  writeFileSync('out/results.json', JSON.stringify({ results: results.map(({ replayVideo, agentVideo, ...r }) => r), videos, meta }));
  writeFileSync('out/report.html', renderHtml(results, videos, meta));
  const md = [`# Signup triage`, `${results.length} signups, ${new Date().toISOString().slice(0, 10)}. Company sites read with Kernel browsers.`];
  for (const t of ['A', 'B', 'C'] as const) {
    const group = results.filter((r) => r.tier === t);
    if (group.length) md.push(`## ${rubric.actions[t] === `Tier ${t}` ? `Tier ${t}` : `Tier ${t}: ${rubric.actions[t]}`} (${group.length})`, ...group.map((r) => section(r, rubric)));
  }
  writeFileSync('out/triage.md', md.join('\n\n'));
  writeFileSync('out/triage.csv', ['email,domain,tier,type,confidence,description,best_use_case,lead_with,reply_draft,pages_read,picked_by,deep_dive_actions,deep_dive_changed,used_stealth,note']
    .concat(results.map((r) => [r.email, r.domain, r.tier, r.archetype, r.assessment?.confidence, r.assessment?.what_they_build,
      r.assessment?.best_use_case, r.assessment?.lead_with, r.assessment?.reply_draft, r.pagesRead.length, r.pickedBy, r.deepDive?.steps, r.deepDive ? (r.deepDive.changed ?? 'no change') : '', r.usedStealth, r.note].map(csv).join(',')))
    .join('\n'));
  const count = (t: string) => results.filter((r) => r.tier === t).length;
  console.log(`\nWrote out/report.html, out/triage.csv and out/triage.md${Object.keys(videos).length ? ', plus recordings in out/replays' : ''}. A: ${count('A')}, B: ${count('B')}, C: ${count('C')}.`);
}

main().catch((e) => { console.error(e.message); process.exit(1); });
