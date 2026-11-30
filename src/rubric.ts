// Reads rubric.md: what you sell, who your best customers are, what to look for, and
// how to read each site. Everything except the Settings section goes to the model.
// A few parts are also parsed so the report can use your own names for types and tiers.
import { readFileSync } from 'node:fs';

export type Tier = 'A' | 'B' | 'C';

export interface SignalRule {
  label: string;
  negative: boolean;
  scope: 'any' | 'jobs' | 'not_jobs';
  re: RegExp;
}

export interface Settings {
  pagePicking: 'script' | 'model';
  maxPages: number;
  jobPosts: number;
  jobTitles: string[]; // empty means any title
  textPerPage: number;
  waitMs: number;
  stealth: 'when blocked' | 'always' | 'never';
  deepDive: 'off' | 'low confidence' | 'all';
  deepDiveSteps: number;
}

export interface Rubric {
  text: string; // what the model sees
  product: string;
  types: string[];
  actions: Record<Tier, string>;
  signals: SignalRule[];
  settings: Settings;
  headings: string[]; // every "## " heading found, lowercased
  seenSettings: string[];
}

export const NOT_A_FIT = 'Not a fit';
export const UNKNOWN = 'Unknown';

const DEFAULTS: Settings = {
  pagePicking: 'script', maxPages: 6, jobPosts: 2, jobTitles: [], textPerPage: 3500, waitMs: 2000,
  stealth: 'when blocked', deepDive: 'off', deepDiveSteps: 20,
};

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function setting(settings: Settings, path: string, key: string, value: string) {
  const v = value.toLowerCase().replace(/`/g, '').trim();
  const oneOf = <T extends string>(options: readonly T[]): T => {
    if (!(options as readonly string[]).includes(v)) throw new Error(`${path}: "${key}" must be one of: ${options.join(', ')}. Got "${value}".`);
    return v as T;
  };
  const num = (min: number, max: number): number => {
    const n = Number(v);
    if (!Number.isFinite(n) || n < min || n > max) throw new Error(`${path}: "${key}" must be a number from ${min} to ${max}. Got "${value}".`);
    return n;
  };
  switch (key.toLowerCase()) {
    case 'page picking': settings.pagePicking = oneOf(['script', 'model'] as const); break;
    case 'pages per company': settings.maxPages = num(1, 15); break;
    case 'job posts per company': settings.jobPosts = num(0, 5); break;
    case 'job titles to open': settings.jobTitles = v === 'any' ? [] : v.split(',').map((t) => t.trim()).filter(Boolean); break;
    case 'text per page': settings.textPerPage = num(500, 15000); break;
    case 'page wait seconds': settings.waitMs = num(0, 15) * 1000; break;
    case 'stealth': settings.stealth = oneOf(['when blocked', 'always', 'never'] as const); break;
    case 'deep dive': settings.deepDive = oneOf(['off', 'low confidence', 'all'] as const); break;
    case 'deep dive steps': settings.deepDiveSteps = num(3, 60); break;
    default: throw new Error(`${path}: unknown setting "${key}".`);
  }
}

export function loadRubric(path: string): Rubric {
  const raw = readFileSync(path, 'utf8');
  const types: string[] = [];
  const actions: Record<Tier, string> = { A: 'Tier A', B: 'Tier B', C: 'Tier C' };
  const signals: SignalRule[] = [];
  const settings: Settings = { ...DEFAULTS };
  const forModel: string[] = [];
  let product = 'the product';
  let h2 = '';
  const headings: string[] = [];
  const seenSettings: string[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('## ')) { h2 = line.slice(3).toLowerCase(); headings.push(h2); }
    if (h2 !== 'settings') forModel.push(rawLine);
    if (line.startsWith('## ')) continue;
    if (h2 === 'product') {
      const m = line.match(/^name:\s*(.+)$/i);
      if (m) product = m[1].trim();
    } else if (h2 === 'customer types' && line.startsWith('### ')) {
      types.push(line.slice(4).trim());
    } else if (h2 === 'tiers' && line.startsWith('### ')) {
      // "### A" or, with a label of your own, "### A: Call today".
      const m = line.slice(4).match(/^([ABC])\s*(?::\s*(.+))?$/);
      if (m && m[2]) actions[m[1] as Tier] = m[2].trim();
    } else if (h2 === 'settings') {
      // "Key: value" lines are settings. Lines starting with "-" are the explanations.
      const m = line.match(/^([A-Za-z][A-Za-z ]+):\s*(.+)$/);
      if (m && !line.startsWith('-')) { setting(settings, path, m[1].trim(), m[2]); seenSettings.push(m[1].trim()); }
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
  return { text: forModel.join('\n').trim(), product, types, actions, signals, settings, headings, seenSettings };
}
