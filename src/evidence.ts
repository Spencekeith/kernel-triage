// Searches the pages for the phrases listed in the rubric and keeps the sentence around
// each match. This step does not decide the tier. It gives the model, and the reader,
// quotes to check.
import type { PageText } from './collect.js';
import type { Rubric, Tier } from './rubric.js';
import { NOT_A_FIT, UNKNOWN } from './rubric.js';

export interface Evidence {
  label: string;
  negative: boolean;
  fromModel?: boolean;
  url: string;
  quote: string;
}

export function findEvidence(pages: PageText[], rubric: Rubric): Evidence[] {
  const out: Evidence[] = [];
  for (const p of pages) {
    const isJob = p.kind === 'job' || p.kind === 'careers';
    const sentences = p.text.split(/(?<=[.!?])\s+|\n+/).filter((s) => s.length >= 25); // shorter fragments are menu items and headings
    for (const r of rubric.signals) {
      if ((r.scope === 'jobs' && !isJob) || (r.scope === 'not_jobs' && isJob)) continue;
      if (out.filter((o) => o.label === r.label).length >= 2) continue; // two quotes per signal is plenty
      const hit = sentences.find((s) => r.re.test(s));
      const quote = hit?.trim().slice(0, 260);
      if (quote && !out.some((o) => o.label === r.label && o.quote === quote)) {
        out.push({ label: r.label, negative: r.negative, url: p.url, quote });
      }
    }
  }
  return out;
}

// Used only when no model key is set. It can't tell customer types apart, so it stays
// cautious: never an A, and a B only when several different signals show up.
export function keywordTier(ev: Evidence[]): { archetype: string; tier: Tier } {
  const positives = new Set(ev.filter((e) => !e.negative).map((e) => e.label)).size;
  const negatives = ev.some((e) => e.negative);
  if (negatives && positives < 2) return { archetype: NOT_A_FIT, tier: 'C' };
  return { archetype: UNKNOWN, tier: positives >= 3 ? 'B' : 'C' };
}
