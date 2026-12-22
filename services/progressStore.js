// Progress persistence: MongoDB (via LanguageProgress) when connected,
// otherwise an in-memory store so the API works with no DB at all
// (guest mode, local dev, free-tier cold start before DB connects).
const mongoose = require('mongoose');

const INTERVALS_DAYS = [1, 3, 7, 16, 35]; // SM-2-lite

const memory = new Map();

const blank = (userKey) => ({
  userKey, xp: 0, dailyGoal: 20, streak: 0,
  lastActiveDay: null, todayXp: 0, todayDay: null,
  lessons: {}, flashcards: [],
});

const dbReady = () => mongoose.connection.readyState === 1;

async function getProgress(userKey) {
  if (dbReady()) {
    const LanguageProgress = require('../models/languageProgressModel');
    let doc = await LanguageProgress.findOne({ userKey }).lean();
    if (!doc) doc = (await LanguageProgress.create(blank(userKey))).toObject();
    return normalize(doc);
  }
  if (!memory.has(userKey)) memory.set(userKey, blank(userKey));
  return memory.get(userKey);
}

async function saveProgress(progress) {
  if (dbReady()) {
    const LanguageProgress = require('../models/languageProgressModel');
    const { _id, __v, createdAt, updatedAt, ...fields } = progress;
    await LanguageProgress.findOneAndUpdate(
      { userKey: progress.userKey }, fields, { upsert: true }
    );
  } else {
    memory.set(progress.userKey, progress);
  }
  return progress;
}

function normalize(doc) {
  return { ...blank(doc.userKey), ...doc, lessons: doc.lessons || {}, flashcards: doc.flashcards || [] };
}

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

// Record activity for streak + daily XP. Returns nothing; mutates progress.
function touchActivity(progress, xpEarned, now = new Date()) {
  const today = dayKey(now);
  if (progress.todayDay !== today) { progress.todayDay = today; progress.todayXp = 0; }
  progress.todayXp += xpEarned;
  if (progress.lastActiveDay !== today) {
    const yesterday = dayKey(new Date(now.getTime() - 86400000));
    progress.streak = progress.lastActiveDay === yesterday ? progress.streak + 1 : 1;
    progress.lastActiveDay = today;
  }
}

// Add/refresh flashcards for missed words; existing cards keep their stage.
function addFlashcards(progress, missedWords, lessonId, now = new Date()) {
  for (const word of missedWords) {
    if (progress.flashcards.some((c) => c.id === word.id)) continue;
    progress.flashcards.push({
      id: word.id, lessonId,
      devanagari: word.devanagari, roman: word.roman, english: word.english,
      stage: 0, dueAt: now.toISOString(), reviews: 0,
    });
  }
}

// SM-2-lite review: known advances 1d -> 3d -> 7d -> 16d -> 35d (then stays
// at 35d), unknown resets to stage 0 due in 1d.
function reviewFlashcard(card, known, now = new Date()) {
  card.reviews = (card.reviews || 0) + 1;
  if (known) {
    card.stage = Math.min((card.stage || 0) + 1, INTERVALS_DAYS.length - 1);
    card.dueAt = new Date(now.getTime() + INTERVALS_DAYS[card.stage] * 86400000).toISOString();
  } else {
    card.stage = 0;
    card.dueAt = new Date(now.getTime() + INTERVALS_DAYS[0] * 86400000).toISOString();
  }
  return card;
}

module.exports = {
  INTERVALS_DAYS, getProgress, saveProgress, touchActivity,
  addFlashcards, reviewFlashcard, _memory: memory,
};
