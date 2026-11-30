// One place for "ask the model, get JSON back".
import Anthropic from '@anthropic-ai/sdk';

// First try asks the API to enforce the schema. If the model doesn't support that, the
// second try relies on the prompt alone. The token limit is generous because the model
// may spend some of it reasoning before it answers.
export async function askJson<T>(
  client: Anthropic,
  model: string,
  system: string,
  user: string,
  schema: Record<string, unknown>,
  check: (out: T) => boolean,
): Promise<T> {
  let lastErr = '';
  for (const structured of [true, false]) {
    try {
      const msg = await client.messages.create({
        model,
        max_tokens: 4000,
        system,
        messages: [{ role: 'user', content: user }],
        ...(structured ? { output_config: { format: { type: 'json_schema' as const, schema } } } : {}),
      });
      const text = msg.content.map((c) => (c.type === 'text' ? c.text : '')).join('');
      const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
      try {
        const out = JSON.parse(json) as T;
        if (check(out)) return out;
      } catch { /* fall through to the error below */ }
      lastErr = `answer was not valid JSON (stop_reason ${msg.stop_reason}, ${text.length} chars)`;
    } catch (e) {
      lastErr = (e as Error).message;
    }
  }
  throw new Error(lastErr);
}
