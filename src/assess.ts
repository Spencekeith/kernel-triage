// The judgment step. A model reads the pages and the quotes and applies the rubric.
// Skipped when no ANTHROPIC_API_KEY is set; a cautious keyword tier is used instead.
import Anthropic from '@anthropic-ai/sdk';
import type { PageText } from './collect.js';
import type { Evidence } from './evidence.js';
import { NOT_A_FIT, UNKNOWN, type Rubric, type Tier } from './rubric.js';

export interface Assessment {
  archetype: string;
  tier: Tier;
  what_they_build: string;
  best_use_case: string;
  lead_with: string;
  reasoning: string;
  reply_draft: string;
  confidence: 'high' | 'medium' | 'low';
  quotes: { quote: string; url: string }[];
}

// The rubric is the user's. These rules are fixed, because they keep the output honest.
function systemPrompt(rubric: Rubric, kinds: string[]): string {
  return `You triage new signups for ${rubric.product}. You get text from a company's public website plus quotes pulled from it by keyword. Using the rubric below, decide what kind of customer this is and how much attention the signup deserves.

<rubric>
${rubric.text}
</rubric>

Rules:
- Use only what is in the pages and quotes. Never invent customers, funding, numbers or vendors.
- If the evidence is thin, say so, choose "${UNKNOWN}" or a lower tier, and set confidence low.
- archetype must be exactly one of: ${kinds.map((k) => `"${k}"`).join(', ')}.
- reply_draft follows the rubric's Reply section. Leave it empty for "${NOT_A_FIT}".
- quotes: the two to four sentences from the pages that best support your tier. Copy each one word for word, with the URL of the page it came from. They are checked against the page text, and any that do not match are thrown out. If nothing on the pages supports a need for the product, return an empty list.

Answer with one JSON object and nothing else, with exactly these keys:
{"archetype":"...","tier":"A|B|C","what_they_build":"one sentence","best_use_case":"what they would use ${rubric.product} for, one sentence","lead_with":"feature and why, one sentence","reasoning":"two sentences citing the evidence","reply_draft":"...","confidence":"high|medium|low","quotes":[{"quote":"...","url":"..."}]}`;
}

export async function assess(
  client: Anthropic,
  model: string,
  rubric: Rubric,
  domain: string,
  pages: PageText[],
  evidence: Evidence[],
): Promise<Assessment> {
  const kinds = [...rubric.types, NOT_A_FIT, UNKNOWN];
  const str = { type: 'string' } as const;
  const schema = {
    type: 'object',
    properties: {
      archetype: { type: 'string', enum: kinds },
      tier: { type: 'string', enum: ['A', 'B', 'C'] },
      what_they_build: str, best_use_case: str, lead_with: str, reasoning: str, reply_draft: str,
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      quotes: { type: 'array', items: { type: 'object', properties: { quote: str, url: str }, required: ['quote', 'url'], additionalProperties: false } },
    },
    required: ['archetype', 'tier', 'what_they_build', 'best_use_case', 'lead_with', 'reasoning', 'reply_draft', 'confidence', 'quotes'],
    additionalProperties: false,
  };
  const budget: Record<string, number> = { home: 3500, product: 3500, customers: 2000, docs: 1500, careers: 800, job: 1500 };
  const body = pages.map((p) => `--- ${p.kind} (${p.url}) ---\n${p.text.slice(0, budget[p.kind] ?? 1000)}`).join('\n\n');
  const quotes = evidence.length
    ? evidence.map((e) => `- ${e.negative ? '[counts against] ' : ''}${e.label}: "${e.quote}" (${e.url})`).join('\n')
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
        system: systemPrompt(rubric, kinds),
        messages,
        ...(structured ? { output_config: { format: { type: 'json_schema' as const, schema } } } : {}),
      });
      const text = msg.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
      const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
      try {
        const out = JSON.parse(json) as Assessment;
        if (out.tier && out.archetype) {
          if (!kinds.includes(out.archetype)) out.archetype = UNKNOWN;
          return out;
        }
      } catch { /* fall through to the error below */ }
      lastErr = `answer was not valid JSON (stop_reason ${msg.stop_reason}, ${text.length} chars)`;
    } catch (e) {
      lastErr = (e as Error).message;
    }
  }
  throw new Error(lastErr);
}
