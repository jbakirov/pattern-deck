// Spaced-repetition scheduling: a small SM-2 variant (the classic Anki algorithm).
//
// card.srs = {
//   due:      ms timestamp when the card is next due
//   interval: days until the next review (0 = relearning, due in minutes)
//   ease:     growth factor, 1.3 – ~3.0
//   reps:     successful reviews in a row
//   lapses:   times graded "Again" after being learned
//   last:     ms timestamp of the last review, or null
// }

export const DAY = 24 * 60 * 60 * 1000;
export const RELEARN_MS = 10 * 60 * 1000;
export const MASTERED_DAYS = 21;
const MIN_EASE = 1.3;
const MAX_INTERVAL = 365;

export const GRADES = [
  { id: 0, key: 'again', label: 'Again' },
  { id: 1, key: 'hard', label: 'Hard' },
  { id: 2, key: 'good', label: 'Good' },
  { id: 3, key: 'easy', label: 'Easy' },
];

export function startOfDay(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Add calendar days (DST-safe). */
export function addDays(t, n) {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

/** Whole calendar days from a to b. */
export function daysBetween(a, b) {
  return Math.round((startOfDay(b) - startOfDay(a)) / DAY);
}

/** Initial schedule for a problem you just solved, based on how hard it felt. */
export function newSrs(confidence = 'struggled', now = Date.now()) {
  const start = {
    help: { interval: 1, ease: 2.1 },
    struggled: { interval: 2, ease: 2.3 },
    solo: { interval: 4, ease: 2.5 },
  }[confidence] || { interval: 2, ease: 2.3 };
  return {
    due: addDays(startOfDay(now), start.interval),
    interval: start.interval,
    ease: start.ease,
    reps: 0,
    lapses: 0,
    last: null,
  };
}

/** Schedule for an imported card with no history: due today. */
export function importedSrs(now = Date.now()) {
  return { due: startOfDay(now), interval: 0, ease: 2.5, reps: 0, lapses: 0, last: null };
}

export function isValidSrs(s) {
  return !!s && Number.isFinite(s.due) && Number.isFinite(s.interval) && Number.isFinite(s.ease);
}

/** Days until the next review for a grade, without changing anything. */
export function nextInterval(srs, grade) {
  if (grade === 0) return 0;
  const ivl = srs.interval || 0;
  const ease = srs.ease || 2.5;
  if (ivl < 1) {
    // New or relearning card: fixed first steps.
    return { 1: 1, 2: 1, 3: 3 }[grade];
  }
  const hard = Math.max(ivl + 1, Math.round(ivl * 1.2));
  const good = Math.max(hard + 1, Math.round(ivl * ease));
  const easy = Math.max(good + 1, Math.round(ivl * ease * 1.3));
  return Math.min(MAX_INTERVAL, { 1: hard, 2: good, 3: easy }[grade]);
}

/** Returns the card's new srs after grading. */
export function applyGrade(srs, grade, now = Date.now()) {
  const ease = srs.ease || 2.5;
  if (grade === 0) {
    return {
      ...srs,
      due: now + RELEARN_MS,
      interval: 0,
      ease: Math.max(MIN_EASE, Math.round((ease - 0.2) * 100) / 100),
      reps: 0,
      lapses: (srs.lapses || 0) + (srs.reps > 0 || srs.interval > 0 ? 1 : 0),
      last: now,
    };
  }
  const interval = nextInterval(srs, grade);
  const easeDelta = { 1: -0.15, 2: 0, 3: 0.15 }[grade];
  return {
    ...srs,
    due: addDays(startOfDay(now), interval),
    interval,
    ease: Math.max(MIN_EASE, Math.round((ease + easeDelta) * 100) / 100),
    reps: (srs.reps || 0) + 1,
    last: now,
  };
}

export function formatInterval(days) {
  if (days <= 0) return '<10 min';
  if (days === 1) return '1 day';
  if (days < 30) return `${days} days`;
  if (days < 365) return `${Math.round(days / 30)} mo`;
  return `${(days / 365).toFixed(1).replace(/\.0$/, '')} yr`;
}

export function isDue(card, now = Date.now()) {
  return card.srs.due <= now;
}

export function isMastered(card) {
  return (card.srs.interval || 0) >= MASTERED_DAYS;
}

/** Consecutive days with at least one review, ending today (or yesterday). */
export function streakDays(reviews, now = Date.now()) {
  const days = new Set(reviews.map((r) => startOfDay(r.at)));
  let d = startOfDay(now);
  if (!days.has(d)) d = addDays(d, -1);
  let n = 0;
  while (days.has(d)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}
