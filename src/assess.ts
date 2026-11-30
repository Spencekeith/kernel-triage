// The judgment step. A model reads the pages and the quotes and answers the rubric.
// Skipped when no ANTHROPIC_API_KEY is set; the heuristic tier is used instead.
import Anthropic from '@anthropic-ai/sdk';
import type { PageText } from './collect.js';
import type { Archetype, Evidence, Tier } from './evidence.js';

export interface Assessment {
  archetype: Archetype;
  tier: Tier;
  what_they_build: string;
  kernel_use_case: string;
  lead_with: string;
  reasoning: string;
  reply_draft: string;
  confidence: 'high' | 'medium' | 'low';
  quotes: { quote: string; url: string }[];
}

const SYSTEM = `You triage new signups for Kernel (kernel.sh): cloud browsers for AI agents. Each browser runs in its own small VM, starts fast, and comes with saved logins (profiles, managed auth), stealth and proxies, pools of ready browsers, live view and replays. Customers can also deploy their agent code to run next to the browser.

You get text from a company's public website plus quotes pulled from it. Decide how much founder attention this signup deserves.

Three questions decide value:
1. Is a browser in the critical path of their product? (Without a browser, is there a product?)
2. How much will usage multiply? (Sessions per end customer with that customer's own logins; a user waiting in real time; regulated buyers who need isolation and audit trails.)
3. Are they in pain now and able to pay? (Hiring to build browser or agent infrastructure; funding; named customers.)

Customer types:
- portal_agent: vertical agent company doing logged-in work on other companies' portals (insurance filings, payer portals, procurement). Highest value. Lead with profiles, managed auth, isolation, replays.
- volume_platform: platform that runs huge numbers of short, mostly public sessions (QA agents, coding agents that check the app they built, AI-search monitoring, GTM research). Lead with start speed, pools, price at volume.
- enterprise_team: large company with an internal agent or automation team. Lead with security, isolation, private networking.
- not_a_fit: no cloud browser need. Includes products that run on the user's own device, companies that only test their own app, and proxy or scraped-data sellers.
- unknown: the pages don't say enough.

Tiers:
- A: a founder should write personally today. Needs clear evidence for question 1 and at least one of questions 2 or 3.
- B: send a tailored note with the right docs. Plausible need, thinner evidence.
- C: leave on the standard self-serve track.

Rules:
- Use only what is in the pages and quotes. Never invent customers, funding, numbers or vendors.
- A mention of Playwright in a QA or test-engineer job post means they test their own app. That is not a buying signal.
- If evidence is thin, say so, choose unknown or a lower tier, and set confidence low.
- reply_draft: 3 to 5 short sentences from a Kernel founder to the person who signed up. Plain words. Mention one specific thing from their site and the one Kernel feature that fits it. Ask one question about what they're building. No hype, no exclamation marks. Sign off "[Founder name]".

Answer with one JSON object and nothing else, with exactly these keys:
{"archetype":"portal_agent|volume_platform|enterprise_team|not_a_fit|unknown","tier":"A|B|C","what_they_build":"one sentence","kernel_use_case":"one sentence","lead_with":"feature and why, one sentence","reasoning":"two sentences citing the evidence","reply_draft":"...","confidence":"high|medium|low","quotes":[{"quote":"...","url":"..."}]}

quotes: the two to four sentences from the pages that best support your tier. Copy each one word for word, with the URL of the page it came from. They are checked against the page text, and any that do not match are thrown out. If nothing on the pages supports a browser need, return an empty list.`;

const str = { type: 'string' } as const;
const SCHEMA = {
  type: 'object',
  properties: {
    archetype: { type: 'string', enum: ['portal_agent', 'volume_platform', 'enterprise_team', 'not_a_fit', 'unknown'] },
    tier: { type: 'string', enum: ['A', 'B', 'C'] },
    what_they_build: str,
    kernel_use_case: str,
    lead_with: str,
    reasoning: str,
    reply_draft: str,
    confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
    quotes: { type: 'array', items: { type: 'object', properties: { quote: str, url: str }, required: ['quote', 'url'], additionalProperties: false } },
  },
  required: ['archetype', 'tier', 'what_they_build', 'kernel_use_case', 'lead_with', 'reasoning', 'reply_draft', 'confidence', 'quotes'],
  additionalProperties: false,
};

export async function assess(
  client: Anthropic,
  model: string,
  domain: string,
  pages: PageText[],
  evidence: Evidence[],
): Promise<Assessment> {
  const budget: Record<string, number> = { home: 3500, product: 3500, customers: 2000, docs: 1500, careers: 800, job: 1500 };
  const body = pages.map((p) => `--- ${p.kind} (${p.url}) ---\n${p.text.slice(0, budget[p.kind] ?? 1000)}`).join('\n\n');
  const quotes = evidence.length
    ? evidence.map((e) => `- ${e.negative ? '[lowers score] ' : ''}${e.label}: "${e.quote}" (${e.url})`).join('\n')
    : '(none found)';
  const messages = [{ role: 'user' as const, content: `Signup domain: ${domain}\n\nPages:\n${body}\n\nQuotes pulled by keyword:\n${quotes}` }];
  // First try asks the API to enforce the schema. If the model doesn't support that, the
  // second try relies on the prompt alone. The token limit is generous because the model
  // may spend some of it reasoning before it answers.
  let lastErr = '';
  for (const structured of [true, false]) {
    try {
      const msg = await client.messages.create({
        model,
        max_tokens: 4000,
        system: SYSTEM,
        messages,
        ...(structured ? { output_config: { format: { type: 'json_schema' as const, schema: SCHEMA } } } : {}),
      });
      const text = msg.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
      const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
      try {
        const out = JSON.parse(json) as Assessment;
        if (out.tier && out.archetype) return out;
      } catch { /* fall through to the error below */ }
      lastErr = `answer was not valid JSON (stop_reason ${msg.stop_reason}, ${text.length} chars)`;
    } catch (e) {
      lastErr = (e as Error).message;
    }
  }
  throw new Error(lastErr);
}
