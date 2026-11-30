// Pulls quotes from the pages that bear on the three questions the rubric asks:
// is the browser in the critical path, how much will usage multiply, are they in pain now.
// This step does not decide the tier. It gives the model (and the reader) quotes to check.
import type { PageText } from './collect.js';

export type EvidenceKey =
  | 'portal_work' | 'agent_product' | 'per_user_logins' | 'platform_volume'
  | 'scale_realtime' | 'regulated' | 'infra_hiring' | 'traction' | 'competitor'
  | 'own_app_qa' | 'on_device' | 'scraping_reseller' | 'model_quote';

export interface Evidence {
  key: EvidenceKey;
  label: string;
  negative: boolean;
  url: string;
  quote: string;
}

interface Rule { key: EvidenceKey; label: string; re: RegExp; negative?: boolean; jobsOnly?: boolean; notJobs?: boolean }

const RULES: Rule[] = [
  // Critical path
  { key: 'portal_work', label: 'Works inside other companies\' sites or portals', notJobs: true,
    re: /\b(navigat(e|es|ing) (your |the |their |carrier |payer |web )*portals?|(payer|carrier|vendor|supplier|government|customer|provider|state|bank(ing)?) portals?|portals? (with no|without) apis?|log(s|ging)? in(to)? (to )?(portals?|websites?|systems?|accounts?)|no api|without (an )?apis?|legacy (portals?|systems?|websites?|web apps?)|replac(e|es|ing) rpa|regulatory filings?)\b/i },
  { key: 'agent_product', label: 'Ships agents that operate a browser',
    re: /\b(computer[- ]use|browser agents?|web agents?|agents? that (browse|navigate|click|fill|log in|use the web|operate)|navigat(e|es|ing) (websites?|web apps?|portals?)|fill(s|ing)? (out )?(web )?forms)\b/i },
  // Multipliers
  { key: 'per_user_logins', label: 'Acts with each customer\'s own logins', notJobs: true,
    re: /\b(on (your|their|behalf of) (behalf|users?|customers?|patients?|members?|clients?)|on behalf of|your (customers'|clients'|users') (accounts?|logins?|credentials)|using your (credentials|logins?|accounts?))\b/i },
  { key: 'platform_volume', label: 'Runs many short browser sessions as a platform', notJobs: true,
    re: /\b(qa agents?|ai (qa|testing)|end[- ]to[- ]end tests?|test(s|ing)? (your|any|every) (web )?(app|site|product)|live previews?|preview (your|every) (app|site)|monitor(s|ing)? (how|what) (ai|llms?|chatgpt)|cited by (llms?|ai)|ai (search )?visibility|crawl(s|ing)? (the web|websites|millions))\b/i },
  { key: 'scale_realtime', label: 'Volume or real-time language', notJobs: true,
    re: /\b(millions of|thousands of|24\/7|around the clock|in real[- ]time|at scale|concurrent(ly)?|in seconds)\b/i },
  { key: 'regulated', label: 'Sells into regulated buyers', notJobs: true,
    re: /\b(hipaa|soc ?2|payers?|prior auth(orization)?s?|claims?|revenue cycle|insurance (carriers?|agenc(y|ies)|brokers?)|underwriting|compliance|banks?|credit unions?|healthcare providers?)\b/i },
  // Timing and ability to pay
  { key: 'infra_hiring', label: 'Hiring to build browser or agent infrastructure', jobsOnly: true,
    re: /\b(browser (infrastructure|automation|fleet|orchestration)|agent infrastructure|headless (chrome|chromium|browsers?)|playwright|puppeteer|chrome devtools protocol|\bcdp\b|anti[- ]bot|captchas?|prox(y|ies))\b/i },
  { key: 'traction', label: 'Funding or named customers', notJobs: true,
    re: /\b(series [a-e]\b|backed by|raised \$\d|trusted by|customers include|case stud(y|ies))/i },
  { key: 'competitor', label: 'Names a cloud-browser vendor (rare bonus)',
    re: /\b(browserbase|steel\.dev|hyperbrowser|anchor ?browser|browserless)\b/i },
  // Reasons to score lower
  { key: 'own_app_qa', label: 'Browser automation only for testing their own app', negative: true, jobsOnly: true,
    re: /\b(sdet|qa engineer|quality assurance|test automation engineer|software engineer in test)\b/i },
  { key: 'on_device', label: 'Runs on the user\'s own device', negative: true, notJobs: true,
    re: /\b(chrome extension|browser extension|desktop app|runs? (locally|on your (device|machine|computer)))\b/i },
  { key: 'scraping_reseller', label: 'Sells scraped data or proxies', negative: true, notJobs: true,
    re: /\b(proxy network|residential proxies|web scraping api|scraping api|web data (provider|platform)|datasets? marketplace)\b/i },
];

export function findEvidence(pages: PageText[]): Evidence[] {
  const out: Evidence[] = [];
  for (const p of pages) {
    const isJob = p.kind === 'job' || p.kind === 'careers';
    const sentences = p.text.split(/(?<=[.!?])\s+|\n+/).filter((s) => s.length > 15);
    for (const r of RULES) {
      if ((r.jobsOnly && !isJob) || (r.notJobs && isJob)) continue;
      if (out.filter((o) => o.key === r.key).length >= 2) continue; // two quotes per signal is plenty
      const hit = sentences.find((s) => r.re.test(s));
      if (hit && !out.some((o) => o.key === r.key && o.quote === hit.trim().slice(0, 260))) out.push({ key: r.key, label: r.label, negative: !!r.negative, url: p.url, quote: hit.trim().slice(0, 260) });
    }
  }
  return out;
}

export type Archetype = 'portal_agent' | 'volume_platform' | 'enterprise_team' | 'not_a_fit' | 'unknown';
export type Tier = 'A' | 'B' | 'C';

// Used when no model key is set, and as a sanity check on the model when one is.
export function heuristic(ev: Evidence[]): { archetype: Archetype; tier: Tier } {
  const has = (k: EvidenceKey) => ev.some((e) => e.key === k);
  const portal = has('portal_work') && (has('per_user_logins') || has('regulated') || has('agent_product'));
  const platform = has('platform_volume') || (has('agent_product') && !has('portal_work'));
  const pain = has('infra_hiring') || has('traction') || has('scale_realtime');
  const blocked = (has('on_device') || has('scraping_reseller')) && !portal;
  if (blocked) return { archetype: 'not_a_fit', tier: 'C' };
  if (portal) return { archetype: 'portal_agent', tier: pain ? 'A' : 'B' };
  if (platform) return { archetype: 'volume_platform', tier: 'B' };
  return { archetype: 'unknown', tier: 'C' };
}
