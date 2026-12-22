// Local-language API (additive). Mounted at both /api and / so the spec
// paths (/languages, /me/progress, ...) and the existing /api/* convention
// both work. Seeded content needs no DB; progress uses Mongo when connected
// and falls back to in-memory guest progress otherwise.
const express = require('express');
const jwt = require('jsonwebtoken');
const store = require('../services/languageStore');
const progressStore = require('../services/progressStore');
const { scoreAttempt } = require('../services/scoring');

const router = express.Router();
const ok = (res, data) => res.json({ success: true, data });
const notFound = (res, what) => res.status(404).json({ success: false, message: `${what} not found` });

// Optional auth: a valid JWT (existing login signs {id}; middleware expects
// {_id} — accept both) keys progress to the user; otherwise guest by
// X-Guest-Id header (frontend persists one) or a shared anonymous bucket.
function userKey(req) {
  const header = req.headers.authorization;
  if (header?.startsWith('Bearer ') && process.env.JWT_SECRET) {
    try {
      const decoded = jwt.verify(header.split(' ')[1], process.env.JWT_SECRET);
      const id = decoded._id || decoded.id;
      if (id) return `user:${id}`;
    } catch { /* fall through to guest */ }
  }
  const guest = req.headers['x-guest-id'];
  return guest ? `guest:${String(guest).slice(0, 64)}` : 'guest:anonymous';
}

router.get('/health', (req, res) =>
  ok(res, { status: 'ok', ...store.counts(), time: new Date().toISOString() }));

router.get('/languages', (req, res) => ok(res, store.listLanguages()));

router.get('/languages/:code/units', (req, res) => {
  if (!store.getLanguage(req.params.code)) return notFound(res, 'Language');
  return ok(res, store.unitsForLanguage(req.params.code));
});

router.get('/units/:id/lessons', (req, res) => {
  const lessons = store.lessonsForUnit(req.params.id);
  if (!lessons) return notFound(res, 'Unit');
  return ok(res, lessons);
});

router.get('/lessons/:id', (req, res) => {
  const lesson = store.getLesson(req.params.id);
  if (!lesson) return notFound(res, 'Lesson');
  return ok(res, lesson);
});

// POST { answers: [...] } aligned with lesson.exercises.
// XP is awarded only for improvement over the learner's best score on the
// lesson, so replaying a mastered lesson cannot farm XP.
router.post('/lessons/:id/attempts', async (req, res, next) => {
  try {
    const lesson = store.getLessonRaw(req.params.id);
    if (!lesson) return notFound(res, 'Lesson');
    const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const { results, correctCount, total, score, missedWords } = scoreAttempt(lesson, answers);

    const progress = await progressStore.getProgress(userKey(req));
    const prev = progress.lessons[lesson.id] || { bestScore: 0, attempts: 0 };
    const xpFor = (s) => Math.round(((lesson.xp || 10) * s) / 100);
    const xpEarned = Math.max(0, xpFor(score) - xpFor(prev.bestScore));
    progress.lessons[lesson.id] = {
      bestScore: Math.max(prev.bestScore, score),
      attempts: prev.attempts + 1,
      completedAt: score >= 60 ? new Date().toISOString() : prev.completedAt || null,
    };
    progress.xp += xpEarned;
    progressStore.touchActivity(progress, xpEarned);
    progressStore.addFlashcards(progress, missedWords, lesson.id);
    await progressStore.saveProgress(progress);

    return ok(res, {
      lessonId: lesson.id, score, correctCount, total, xpEarned,
      totalXp: progress.xp, streak: progress.streak, results,
      missedWordIds: missedWords.map((w) => w.id),
      missedWords,
    });
  } catch (err) { return next(err); }
});

router.get('/me/progress', async (req, res, next) => {
  try {
    const progress = await progressStore.getProgress(userKey(req));
    const units = store.listLanguages().flatMap((l) =>
      store.unitsForLanguage(l.code).map((unit) => {
        const lessons = store.lessonsForUnit(unit.id) || [];
        const completed = lessons.filter(
          (les) => (progress.lessons[les.id]?.bestScore || 0) >= 60).length;
        return { unitId: unit.id, title: unit.title, languageCode: l.code,
                 lessonsTotal: lessons.length, lessonsCompleted: completed };
      }));
    return ok(res, {
      xp: progress.xp, streak: progress.streak,
      dailyGoal: progress.dailyGoal, todayXp: progress.todayXp,
      lessons: progress.lessons, units,
      flashcardsDue: progress.flashcards.filter((c) => new Date(c.dueAt) <= new Date()).length,
      flashcardsTotal: progress.flashcards.length,
    });
  } catch (err) { return next(err); }
});

router.get('/me/flashcards/due', async (req, res, next) => {
  try {
    const progress = await progressStore.getProgress(userKey(req));
    const now = new Date();
    const due = progress.flashcards
      .filter((c) => new Date(c.dueAt) <= now)
      .sort((a, b) => new Date(a.dueAt) - new Date(b.dueAt));
    return ok(res, due);
  } catch (err) { return next(err); }
});

// POST { known: true|false } (also accepts { grade: 'know'|'dont_know' })
router.post('/me/flashcards/:id/review', async (req, res, next) => {
  try {
    const progress = await progressStore.getProgress(userKey(req));
    const card = progress.flashcards.find((c) => c.id === req.params.id);
    if (!card) return notFound(res, 'Flashcard');
    const known = req.body?.known === true || req.body?.grade === 'know';
    progressStore.reviewFlashcard(card, known);
    await progressStore.saveProgress(progress);
    return ok(res, card);
  } catch (err) { return next(err); }
});

router.get('/phrasebook', (req, res) => ok(res, store.phrasebookPacks()));

router.get('/phrasebook/:pack', (req, res) => {
  const pack = store.phrasebookPack(req.params.pack);
  if (!pack) return notFound(res, 'Phrasebook pack');
  return ok(res, { pack: req.params.pack, ...pack });
});

module.exports = router;
