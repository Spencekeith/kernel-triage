// One signup in, one triage result out. This is the function a signup webhook would call,
// and the function a Kernel App action will wrap once it's deployed.
import Kernel from '@onkernel/sdk';
import Anthropic from '@anthropic-ai/sdk';
import { collect, type PageText } from './collect.js';
import { findEvidence, heuristic, type Archetype, type Evidence, type Tier } from './evidence.js';
import { assess, type Assessment } from './assess.js';

const PERSONAL = new Set(['gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'yahoo.com', 'icloud.com', 'me.com', 'proton.me', 'protonmail.com', 'aol.com', 'hey.com', 'pm.me']);

export interface TriageResult {
  email: string;
  domain: string;
  track: 'researched' | 'self_serve' | 'unreadable';
  tier: Tier;
  archetype: Archetype;
  assessment: Assessment | null;
  evidence: Evidence[];
  pagesRead: string[];
  pages?: PageText[];
  usedStealth: boolean;
  note?: string;
  replayUrl?: string;
}

export interface Deps { kernel: Kernel; llm: Anthropic | null; model: string; replay: boolean }

export async function triageSignup(email: string, deps: Deps): Promise<TriageResult> {
  const domain = (email.includes('@') ? email.split('@')[1] : email).trim().toLowerCase();
  const base = { email, domain, evidence: [], pagesRead: [], usedStealth: false, assessment: null };

  // Personal email: there is no company to read, and we don't go looking for the person.
  if (PERSONAL.has(domain)) {
    return { ...base, track: 'self_serve', tier: 'C', archetype: 'unknown',
      note: 'Personal email. Leave on self-serve, ask "What are you building?" at signup, and watch first-week usage.' };
  }

  const got = await collect(deps.kernel, domain, { replay: deps.replay });
  if (!got.pages.length) {
    return { ...base, track: 'unreadable', tier: 'C', archetype: 'unknown', usedStealth: got.usedStealth,
      note: `Could not read the site (${got.error ?? 'no pages'}). Needs a human look.`, replayUrl: got.replayUrl };
  }

  const evidence = findEvidence(got.pages);
  const guess = heuristic(evidence);
  let assessment: Assessment | null = null;
  let modelError: string | undefined;
  if (deps.llm) {
    try { assessment = await assess(deps.llm, deps.model, domain, got.pages, evidence); }
    catch (e) { modelError = (e as Error).message.slice(0, 200); }
  }

  let tier = assessment?.tier ?? guess.tier;
  let note: string | undefined;
  // The model can't hand out an A without a single supporting quote on the page.
  if (assessment?.tier === 'A' && !evidence.some((e) => !e.negative)) {
    tier = 'B';
    note = 'Model said A but no supporting quote was found, so held at B.';
  }
  if (modelError) note = `Model step failed (${modelError}). Tier is from keywords only.`;

  return {
    ...base, track: 'researched', tier, archetype: assessment?.archetype ?? guess.archetype, assessment, evidence,
    pagesRead: got.pages.map((p) => p.url), pages: got.pages, usedStealth: got.usedStealth, note, replayUrl: got.replayUrl,
  };
}
