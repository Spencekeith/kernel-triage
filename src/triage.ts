// One signup in, one triage result out. This is the function a signup webhook would call,
// and the function a Kernel App action would wrap if this were deployed.
import Kernel from '@onkernel/sdk';
import Anthropic from '@anthropic-ai/sdk';
import { collect, type PageText } from './collect.js';
import { findEvidence, keywordTier, type Evidence } from './evidence.js';
import { assess, type Assessment } from './assess.js';
import { pickPages } from './pick.js';
import { deepDive } from './agent.js';
import { NOT_A_FIT, UNKNOWN, type Rubric, type Tier } from './rubric.js';

const PERSONAL = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'icloud.com', 'me.com', 'proton.me', 'protonmail.com', 'aol.com', 'hey.com', 'pm.me']);

export interface TriageResult {
  email: string;
  domain: string;
  track: 'researched' | 'self_serve' | 'unreadable';
  tier: Tier;
  archetype: string;
  assessment: Assessment | null;
  evidence: Evidence[];
  pagesRead: string[];
  pages?: PageText[];
  usedStealth: boolean;
  pickedBy?: 'script' | 'model';
  deepDive?: { steps: number; pagesAdded: number; notes: string; changed?: string; error?: string };
  note?: string;
  replayVideo?: Buffer;
  agentVideo?: Buffer;
}

export interface Deps { kernel: Kernel; llm: Anthropic | null; model: string; rubric: Rubric; replay: boolean; watch?: boolean }

const norm = (t: string) => t.toLowerCase().replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();

export async function triageSignup(email: string, deps: Deps): Promise<TriageResult> {
  const { kernel, llm, model, rubric } = deps;
  const s = rubric.settings;
  const domain = (email.includes('@') ? email.split('@')[1] : email).trim().toLowerCase();
  const base = { email, domain, evidence: [], pagesRead: [], usedStealth: false, assessment: null };

  // Personal email: there is no company to read, and we don't go looking for the person.
  if (PERSONAL.has(domain)) {
    return { ...base, track: 'self_serve', tier: 'C', archetype: UNKNOWN,
      note: 'Personal email. Leave on self-serve, ask "What are you building?" at signup, and watch first-week usage.' };
  }

  const got = await collect(kernel, domain, {
    replay: deps.replay, watch: !!deps.watch, settings: s,
    pick: s.pagePicking === 'model' && llm ? (home, links, max) => pickPages(llm, model, rubric, domain, home, links, max) : undefined,
  });
  if (!got.pages.length) {
    return { ...base, track: 'unreadable', tier: 'C', archetype: UNKNOWN, usedStealth: got.usedStealth,
      note: `Could not read the site (${got.error ?? 'no pages'}). Needs a human look.`, replayVideo: got.replayVideo };
  }

  let pages = got.pages;
  let evidence = findEvidence(pages, rubric);
  const guess = keywordTier(evidence);
  let assessment: Assessment | null = null;
  let modelError: string | undefined;
  if (llm) {
    try { assessment = await assess(llm, model, rubric, domain, pages, evidence); }
    catch (e) { modelError = (e as Error).message.slice(0, 200); }
  }

  // Deep dive: send the computer-use agent when the first read left the answer unclear.
  let dive: TriageResult['deepDive'];
  let agentVideo: Buffer | undefined;
  const unsure = assessment && (assessment.confidence === 'low' || assessment.archetype === UNKNOWN);
  if (llm && assessment && (s.deepDive === 'all' || (s.deepDive === 'low confidence' && unsure))) {
    const before = `${assessment.tier}, ${assessment.archetype}, ${assessment.confidence} confidence`;
    const d = await deepDive(kernel, llm, model, rubric, domain, { pages, question: assessment.reasoning },
      { replay: deps.replay, watch: !!deps.watch, stealth: got.usedStealth });
    agentVideo = d.replayVideo;
    dive = { steps: d.steps, pagesAdded: d.pages.length, notes: d.notes, error: d.error };
    if (d.pages.length || d.notes) {
      pages = [...pages, ...d.pages];
      evidence = findEvidence(pages, rubric);
      try {
        assessment = await assess(llm, model, rubric, domain, pages, evidence, d.notes);
        const after = `${assessment.tier}, ${assessment.archetype}, ${assessment.confidence} confidence`;
        if (after !== before) dive.changed = `${before} -> ${after}`;
      } catch (e) { modelError = (e as Error).message.slice(0, 200); }
    }
  }

  // Keep only the model's quotes that really appear on a page we read.
  const cited = assessment?.quotes ?? [];
  const verified: Evidence[] = [];
  for (const q of cited) {
    const want = norm(q.quote).replace(/[.!?]+$/, '');
    const page = want.length >= 12 ? pages.find((p) => norm(p.text).includes(want)) : undefined;
    if (page && !verified.some((v) => norm(v.quote) === norm(q.quote))) {
      verified.push({ label: 'Cited by the model, found on the page', fromModel: true, negative: false, url: page.url, quote: q.quote.trim().slice(0, 300) });
    }
  }
  const dropped = cited.length - verified.length;
  // When the model has two or more checked quotes, they carry the case. Keyword matches
  // are kept only as a fallback, plus anything that counts against.
  const keyword = evidence.filter((e) => (e.negative || verified.length < 2) && !verified.some((v) => norm(v.quote).includes(norm(e.quote)) || norm(e.quote).includes(norm(v.quote))));
  const allEvidence = [...verified, ...keyword];

  let tier = assessment?.tier ?? guess.tier;
  let note: string | undefined;
  if (dropped > 0) note = `${dropped} quote${dropped > 1 ? 's' : ''} the model cited did not match the page text and ${dropped > 1 ? 'were' : 'was'} dropped.`;
  // The model can't hand out an A without a single supporting quote on the page.
  if (assessment?.tier === 'A' && !allEvidence.some((e) => !e.negative)) {
    tier = 'B';
    note = 'Model said A but no supporting quote was found on the page, so held at B.';
  }
  if (modelError) note = `Model step failed (${modelError}).${assessment ? '' : ' Tier is from keywords only.'}`;
  // No reply to a company that isn't a fit.
  if (assessment?.archetype === NOT_A_FIT) assessment.reply_draft = '';

  return {
    ...base, track: 'researched', tier, archetype: assessment?.archetype ?? guess.archetype, assessment, evidence: allEvidence,
    pagesRead: pages.map((p) => p.url), pages, usedStealth: got.usedStealth, pickedBy: got.pickedBy, deepDive: dive, note,
    replayVideo: got.replayVideo, agentVideo,
  };
}
