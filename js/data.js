// Export / import. The import format is deliberately forgiving so that a list of
// problems prepared elsewhere (or exported from a problem site) can be imported directly.
//
// Accepted shapes:
//   1. A backup:   { "app": "pattern-deck", "version": 1, "cards": [...], "reviews": [...] }
//   2. A card list: [ { "number": 3, "title": "...", "difficulty": "Medium", ... }, ... ]
//
// Card fields (all optional except number, slug or id; see README.md):
//   number, title, slug, difficulty, patterns (or tags / topicTags), statement, example,
//   signature (empty Java method stub), constraints (one per line),
//   examples: [{ input, output, explanation, image }], figures: [image] (images as data:image URIs),
//   insight, gotcha, url, srs, and solutions: [{ label, language, code, time, space, explanation, timeWhy, spaceWhy, source }],
//   followUps: [{ question, answer, tab, code, time, space }] (tab = the label of a solution that answers it)
//   deck: 'coding' (default) or 'design'. System design cards keep their answer in `design`:
//   { summary, functional, nonFunctional, estimates, flow, keyDecisions: [{ title, why }],
//     sections: [{ title, body, options: [{ name, summary, pros, cons }], choice, followUps: [{ question, answer }] }],
//     tech: [{ component, choice, why, alternatives }], pitfalls }
//   (a single legacy code/language/time/space is still accepted and shown as one solution)
//
// Merging rules: cards are matched by id ("p-<number>"). Non-empty incoming fields
// overwrite, empty ones never wipe what you wrote, patterns are merged, and your review
// schedule is kept unless the file carries its own (a backup).

import { getAllCards, getAllReviews, bulkPut } from './db.js';
import { importedSrs, isValidSrs } from './srs.js';
import { DIFFICULTIES, titleFromSlug, normalizeLang } from './util.js';

const TEXT_FIELDS = ['title', 'slug', 'statement', 'example', 'signature', 'constraints', 'insight', 'code', 'language', 'time', 'space', 'gotcha', 'url'];

export async function exportData() {
  const [cards, reviews] = await Promise.all([getAllCards(), getAllReviews()]);
  return {
    app: 'pattern-deck',
    version: 1,
    exportedAt: new Date().toISOString(),
    cards,
    reviews: reviews.map(({ id, ...r }) => r),
  };
}

export function blankCard(id) {
  return {
    id,
    number: null,
    title: '',
    slug: '',
    difficulty: 'Medium',
    patterns: [],
    statement: '',
    example: '',
    signature: '',
    constraints: '',
    examples: [],
    figures: [],
    followUps: [],
    insight: '',
    solutions: [],
    code: '',
    language: 'java',
    time: '',
    space: '',
    gotcha: '',
    url: '',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    srs: null,
  };
}

export const SOLUTION_LABELS = ['Brute force', 'Better', 'Optimized', 'Alternative'];

export function blankSolution(label = 'Optimized') {
  return { label, language: 'java', code: '', time: '', space: '', explanation: '', timeWhy: '', spaceWhy: '', source: 'mine' };
}

const str = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));

// Only inline pictures (data: URIs) are kept, so a card never loads anything from elsewhere.
const IMAGE_URI = /^data:image\/(webp|png|jpeg|gif);base64,[A-Za-z0-9+/=]+$/;
const cleanImage = (v) => (typeof v === 'string' && IMAGE_URI.test(v) ? v : '');

export function normalizeExample(raw) {
  if (typeof raw === 'string') raw = { input: raw };
  const ex = {
    input: str(raw?.input).trim(),
    output: str(raw?.output).trim(),
    explanation: str(raw?.explanation).trim(),
    image: cleanImage(raw?.image),
    imageWidth: Math.max(0, Math.min(2000, Number(raw?.imageWidth) || 0)),
  };
  return ex.input || ex.output || ex.image ? ex : null;
}

const textOf = (v) => str(v).trim();
const textList = (v) => (Array.isArray(v) ? v.map(textOf).filter(Boolean) : []);
const objList = (v, fn, key) => (Array.isArray(v) ? v.map(fn).filter((x) => x[key]) : []);

export function normalizeDesign(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    summary: textOf(raw.summary),
    functional: textList(raw.functional),
    nonFunctional: textList(raw.nonFunctional),
    estimates: textList(raw.estimates),
    flow: textList(raw.flow),
    keyDecisions: objList(raw.keyDecisions, (d) => ({ title: textOf(d?.title), why: textOf(d?.why) }), 'title'),
    sections: objList(raw.sections, (s) => ({
      title: textOf(s?.title),
      body: textOf(s?.body),
      options: objList(s?.options, (o) => ({ name: textOf(o?.name), summary: textOf(o?.summary), pros: textList(o?.pros), cons: textList(o?.cons), prosWhy: textList(o?.prosWhy), consWhy: textList(o?.consWhy), tradeoff: textOf(o?.tradeoff) }), 'name'),
      choice: textOf(s?.choice),
      followUps: objList(s?.followUps, (f) => ({ question: textOf(f?.question), answer: textOf(f?.answer) }), 'question'),
    }), 'title'),
    tech: objList(raw.tech, (t) => ({ component: textOf(t?.component), choice: textOf(t?.choice), why: textOf(t?.why), alternatives: textOf(t?.alternatives) }), 'component'),
    pitfalls: textList(raw.pitfalls),
  };
}

export const isDesign = (card) => card?.deck === 'design';

export function normalizeFollowUp(raw) {
  const f = {
    question: str(raw?.question).trim(),
    answer: str(raw?.answer).trim(),
    tab: str(raw?.tab).trim(),
    code: str(raw?.code).replace(/\s+$/, ''),
    time: str(raw?.time).trim(),
    space: str(raw?.space).trim(),
    timeWhy: str(raw?.timeWhy).trim(),
    spaceWhy: str(raw?.spaceWhy).trim(),
  };
  return f.question ? f : null;
}

export function normalizeSolution(raw) {
  return {
    label: str(raw?.label || raw?.name).trim() || 'Solution',
    language: normalizeLang(raw?.language || raw?.lang),
    code: str(raw?.code).replace(/\s+$/, ''),
    time: str(raw?.time).trim(),
    space: str(raw?.space).trim(),
    explanation: str(raw?.explanation ?? raw?.why).trim(),
    timeWhy: str(raw?.timeWhy).trim(),
    spaceWhy: str(raw?.spaceWhy).trim(),
    source: str(raw?.source).trim() || 'mine',
  };
}

/** A card's solutions, including the single code field older cards used. */
export function getSolutions(card) {
  if (Array.isArray(card.solutions) && card.solutions.length) return card.solutions;
  if (card.code || card.time || card.space) {
    return [normalizeSolution({ label: 'Solution', language: card.language, code: card.code, time: card.time, space: card.space })];
  }
  return [];
}

export function cardIdFor({ number, slug }) {
  if (number) return `p-${number}`;
  if (slug) return `slug-${slug}`;
  return `custom-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function parseNumber(raw) {
  const n = parseInt(raw.number ?? raw.frontendId ?? raw.questionFrontendId ?? raw.id?.toString().replace(/^p-/, ''), 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseDifficulty(value) {
  if (typeof value !== 'string') return null;
  const d = value.trim().charAt(0).toUpperCase() + value.trim().slice(1).toLowerCase();
  return DIFFICULTIES.includes(d) ? d : null;
}

function parsePatterns(raw) {
  let list = raw.patterns ?? raw.tags ?? raw.topicTags ?? (raw.pattern ? [raw.pattern] : []);
  if (typeof list === 'string') list = list.split(',');
  if (!Array.isArray(list)) return [];
  return list
    .map((p) => (typeof p === 'string' ? p : p?.name))
    .filter((p) => typeof p === 'string' && p.trim())
    .map((p) => p.trim());
}

function mergeCard(prev, raw, id) {
  const card = prev ? { ...prev } : blankCard(id);
  for (const f of TEXT_FIELDS) {
    const v = raw[f];
    if (typeof v === 'string' && v.trim()) card[f] = v;
  }
  const number = parseNumber(raw);
  if (number) card.number = number;
  const difficulty = parseDifficulty(raw.difficulty);
  if (difficulty) card.difficulty = difficulty;
  card.patterns = [...new Set([...(card.patterns || []), ...parsePatterns(raw)])];
  if (Array.isArray(raw.solutions)) {
    const sols = raw.solutions.map(normalizeSolution).filter((s) => s.code || s.explanation || s.time);
    if (sols.length) card.solutions = sols;
  }
  if (!Array.isArray(card.solutions)) card.solutions = [];
  if (Array.isArray(raw.examples)) {
    const examples = raw.examples.map(normalizeExample).filter(Boolean);
    if (examples.length) card.examples = examples;
  }
  if (Array.isArray(raw.figures)) {
    const figures = raw.figures.map(cleanImage).filter(Boolean);
    if (figures.length) card.figures = figures;
  }
  if (Array.isArray(raw.followUps)) {
    const followUps = raw.followUps.map(normalizeFollowUp).filter(Boolean);
    if (followUps.length) card.followUps = followUps;
  }
  if (!Array.isArray(card.followUps)) card.followUps = [];
  if (raw.deck === 'design' || raw.deck === 'coding') card.deck = raw.deck;
  if (Number.isFinite(raw.order)) card.order = raw.order;   // position in a curated list (easy → hard)
  if (raw.design) {
    const design = normalizeDesign(raw.design);
    if (design) card.design = design;
  }
  if (!Array.isArray(card.examples)) card.examples = [];
  if (!Array.isArray(card.figures)) card.figures = [];
  if (!card.title) card.title = titleFromSlug(card.slug) || (card.number ? `Problem ${card.number}` : 'Untitled');
  if (isValidSrs(raw.srs)) card.srs = { reps: 0, lapses: 0, last: null, ...raw.srs };
  else if (!isValidSrs(card.srs)) card.srs = importedSrs();
  if (Number.isFinite(raw.createdAt)) card.createdAt = raw.createdAt;
  card.updatedAt = Date.now();
  return card;
}

/** Parses and merges an import file. Returns { added, updated, reviews }. */
export async function importData(json) {
  let cardsIn;
  let reviewsIn = [];
  if (Array.isArray(json)) {
    cardsIn = json;
  } else if (json && Array.isArray(json.cards)) {
    cardsIn = json.cards;
    if (Array.isArray(json.reviews)) reviewsIn = json.reviews;
  } else if (json && Array.isArray(json.problems)) {
    cardsIn = json.problems;
  } else {
    throw new Error('Unrecognized file. Expected a backup or a list of problems.');
  }

  const existingCards = await getAllCards();
  const existing = new Map(existingCards.map((c) => [c.id, c]));
  const inDb = new Set(existing.keys());
  const touched = new Map();

  for (const raw of cardsIn) {
    if (!raw || typeof raw !== 'object') continue;
    const number = parseNumber(raw);
    const slug = typeof raw.slug === 'string' ? raw.slug.trim() : (raw.titleSlug || '');
    if (!number && !slug && !raw.id) continue;
    if (raw.deck === 'design' && !(typeof raw.id === 'string' && raw.id.startsWith('sd-'))) raw = { ...raw, id: `sd-${slug}` };
    const id = typeof raw.id === 'string' && !/^p-/.test(raw.id) ? raw.id : cardIdFor({ number, slug });
    const merged = mergeCard(existing.get(id), { ...raw, slug: slug || raw.slug }, id);
    existing.set(id, merged);
    touched.set(id, merged);
  }

  const reviewKeys = new Set((await getAllReviews()).map((r) => `${r.cardId}|${r.at}`));
  const newReviews = [];
  for (const r of reviewsIn) {
    if (!r || !existing.has(r.cardId) || !Number.isFinite(r.at) || !Number.isFinite(r.grade)) continue;
    const key = `${r.cardId}|${r.at}`;
    if (reviewKeys.has(key)) continue;
    reviewKeys.add(key);
    newReviews.push({ cardId: r.cardId, grade: r.grade, at: r.at, interval: r.interval ?? null });
  }

  await bulkPut([...touched.values()], newReviews);

  let added = 0;
  let updated = 0;
  for (const id of touched.keys()) (inDb.has(id) ? updated++ : added++);
  return { added, updated, reviews: newReviews.length };
}

let catalogPromise;
/** Optional offline catalog (data/catalog.json) used to auto-fill title & difficulty. */
export function loadCatalog() {
  if (!catalogPromise) {
    catalogPromise = fetch('data/catalog.json')
      .then((r) => (r.ok ? r.json() : []))
      .then((list) => (Array.isArray(list) ? list : []))
      .catch(() => []);
  }
  return catalogPromise;
}
