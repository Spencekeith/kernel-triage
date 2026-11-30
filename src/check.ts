// Prints what the tool understood from a rubric file, and warns about likely mistakes.
// Usage: npm run check [-- my-rubric.md]
import { loadRubric } from './rubric.js';

const path = process.argv.slice(2).find((a) => a.endsWith('.md')) ?? 'rubric.md';
const r = (() => {
  try { return loadRubric(path); }
  catch (e) { console.error(`Problem in the rubric:\n- ${(e as Error).message}`); process.exit(1); }
})();
const s = r.settings;
const warn: string[] = [];

const EXPECTED = ['product', 'what makes a signup valuable', 'customer types', 'not a fit', 'tiers', 'reply', 'settings', 'signals to look for', 'signals that count against'];
for (const h of r.headings) if (!EXPECTED.includes(h)) warn.push(`Heading "## ${h}" isn't one the tool looks for. The model still reads it, but nothing is parsed from it.`);
for (const h of ['product', 'customer types', 'tiers', 'reply']) if (!r.headings.includes(h)) warn.push(`No "## ${h}" section found.`);
if (r.product === 'the product') warn.push('No "Name: ..." line under "## Product".');
if (!r.headings.includes('settings')) warn.push('No "## Settings" section, so every setting is at its default.');
if (!r.signals.length) warn.push('No signal phrases. That is allowed: the model still reads the pages, but runs without a model key will find nothing.');

console.log(`${path}\n`);
console.log(`Product         ${r.product}`);
console.log(`Customer types  ${r.types.join(', ')}`);
console.log(`Tiers           ${(['A', 'B', 'C'] as const).map((t) => r.actions[t]).join(', ')}`);
console.log(`Signals         ${r.signals.filter((x) => !x.negative).length} to look for, ${r.signals.filter((x) => x.negative).length} that count against`);
console.log(`\nSettings${r.seenSettings.length ? '' : ' (all defaults)'}`);
console.log(`  Page picking           ${s.pagePicking}`);
console.log(`  Pages per company      ${s.maxPages}`);
console.log(`  Job posts per company  ${s.jobPosts}`);
console.log(`  Job titles to open     ${s.jobTitles.length ? s.jobTitles.join(', ') : 'any'}`);
console.log(`  Text per page          ${s.textPerPage}`);
console.log(`  Page wait seconds      ${s.waitMs / 1000}`);
console.log(`  Stealth                ${s.stealth}`);
console.log(`  Deep dive              ${s.deepDive}`);
console.log(`  Deep dive steps        ${s.deepDiveSteps}`);
console.log(`\nThe model reads ${r.text.length.toLocaleString()} characters of this file (everything except Settings).`);
console.log(warn.length ? `\nCheck these:\n${warn.map((w) => `- ${w}`).join('\n')}` : '\nNo problems found.');
