// One signup in, one triage result out. This is the function a signup webhook would call,
// and the function a Kernel App action will wrap once it's deployed.
import Kernel from '@onkernel/sdk';
import Anthropic from '@anthropic-ai/sdk';
import { collect, type PageText } from './collect.js';
import { findEvidence, keywordTier, type Evidence } from './evidence.js';
import { UNKNOWN, type Rubric, type Tier } from './rubric.js';
import { assess, type Assessment } from './assess.js';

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
  note?: string;
  replayUrl?: string;
  replayVideo?: Buffer;
}

export interface Deps { kernel: Kernel; llm: Anthropic | null; model: string; rubric: Rubric; replay: boolean; watch?: boolean }

export async function triageSignup(email: string, deps: Deps): Promise<TriageResult> {
  const domain = (email.includes('@') ? email.split('@')[1] : email).trim().toLowerCase();
  const base = { email, domain, evidence: [], pagesRead: [], usedStealth: false, assessment: null };

  // Personal email: there is no company to read, and we don't go looking for the person.
  if (PERSONAL.has(domain)) {
    return { ...base, track: 'self_serve', tier: 'C', archetype: UNKNOWN,
      note: 'Personal email. Leave on self-serve, ask "What are you building?" at signup, and watch first-week usage.' };
  }

  const got = await collect(deps.kernel, domain, { replay: deps.replay, watch: !!deps.watch });
  if (!got.pages.length) {
    return { ...base, track: 'unreadable', tier: 'C', archetype: UNKNOWN, usedStealth: got.usedStealth,
      note: `Could not read the site (${got.error ?? 'no pages'}). Needs a human look.`, replayUrl: got.replayUrl };
  }

  const evidence = findEvidence(got.pages, deps.rubric);
  const guess = keywordTier(evidence);
  let assessment: Assessment | null = null;
  let modelError: string | undefined;
  if (deps.llm) {
    try { assessment = await assess(deps.llm, deps.model, deps.rubric, domain, got.pages, evidence); }
    catch (e) { modelError = (e as Error).message.slice(0, 200); }
  }

  // Keep only the model's quotes that really appear on a page we read.
  const norm = (t: string) => t.toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim();
  const cited = assessment?.quotes ?? [];
  const verified: Evidence[] = [];
  for (const q of cited) {
    const want = norm(q.quote).replace(/[.!?]+$/, '');
    const page = want.length >= 12 ? got.pages.find((p) => norm(p.text).includes(want)) : undefined;
    if (page && !verified.some((v) => norm(v.quote) === norm(q.quote))) {
      verified.push({ label: 'Cited by the model, found on the page', fromModel: true, negative: false, url: page.url, quote: q.quote.trim().slice(0, 300) });
    }
  }
  const dropped = cited.length - verified.length;
  const keyword = evidence.filter((e) => !verified.some((v) => norm(v.quote).includes(norm(e.quote)) || norm(e.quote).includes(norm(v.quote))));
  const allEvidence = [...verified, ...keyword];

  let tier = assessment?.tier ?? guess.tier;
  let note: string | undefined;
  if (dropped > 0) note = `${dropped} quote${dropped > 1 ? 's' : ''} the model cited did not match the page text and ${dropped > 1 ? 'were' : 'was'} dropped.`;
  // The model can't hand out an A without a single supporting quote on the page.
  if (assessment?.tier === 'A' && !allEvidence.some((e) => !e.negative)) {
    tier = 'B';
    note = 'Model said A but no supporting quote was found on the page, so held at B.';
  }
  if (modelError) note = `Model step failed (${modelError}). Tier is from keywords only.`;

  return {
    ...base, track: 'researched', tier, archetype: assessment?.archetype ?? guess.archetype, assessment, evidence: allEvidence,
    pagesRead: got.pages.map((p) => p.url), pages: got.pages, usedStealth: got.usedStealth, note, replayUrl: got.replayUrl, replayVideo: got.replayVideo,
  };
}
