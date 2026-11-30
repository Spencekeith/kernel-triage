// Reads rubric.md: what you sell, who your best customers are, and what to look for.
// The full text goes to the model. A few parts are also parsed so the report can use
// your own names for customer types and tiers.
import { readFileSync } from 'node:fs';

export type Tier = 'A' | 'B' | 'C';

export interface SignalRule {
  label: string;
  negative: boolean;
  scope: 'any' | 'jobs' | 'not_jobs';
  re: RegExp;
}

export interface Rubric {
  text: string;
  product: string;
  types: string[];
  actions: Record<Tier, string>;
  signals: SignalRule[];
}

export const NOT_A_FIT = 'Not a fit';
export const UNKNOWN = 'Unknown';

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function loadRubric(path: string): Rubric {
  const text = readFileSync(path, 'utf8');
  const types: string[] = [];
  const actions: Record<Tier, string> = { A: 'Tier A', B: 'Tier B', C: 'Tier C' };
  const signals: SignalRule[] = [];
  let product = 'the product';
  let h2 = '';
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith('## ')) { h2 = line.slice(3).toLowerCase(); continue; }
    if (h2 === 'product') {
      const m = line.match(/^name:\s*(.+)$/i);
      if (m) product = m[1].trim();
    } else if (h2 === 'customer types' && line.startsWith('### ')) {
      types.push(line.slice(4).trim());
    } else if (h2 === 'tiers' && line.startsWith('### ')) {
      const m = line.slice(4).match(/^([ABC])\s*:\s*(.+)$/);
      if (m) actions[m[1] as Tier] = m[2].trim();
    } else if (h2.startsWith('signals') && line.startsWith('- ')) {
      const m = line.slice(2).match(/^(\[(?:not )?jobs\]\s*)?([^:]+):\s*(.+)$/i);
      if (!m) continue;
      const tag = (m[1] ?? '').toLowerCase();
      const phrases = m[3].split(',').map((p) => p.trim()).filter(Boolean);
      if (!phrases.length) continue;
      signals.push({
        label: m[2].trim(),
        negative: h2.includes('against'),
        scope: tag.includes('not jobs') ? 'not_jobs' : tag.includes('jobs') ? 'jobs' : 'any',
        // Whole words only, so "claims" doesn't match inside "reclaims".
        re: new RegExp(`(?<![a-z0-9])(${phrases.map(escapeRe).join('|')})(?![a-z0-9])`, 'i'),
      });
    }
  }
  if (!types.length) throw new Error(`${path}: add at least one "### Name" under "## Customer types".`);
  return { text, product, types, actions, signals };
}
