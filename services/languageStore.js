// Seeded local-language content, served from data/*.json with no DB needed.
// Adding a language (Maithili, Nepal Bhasa, Tharu, Tamang, ...) is adding a
// seed file in the same shape and listing it in SEED_FILES — no new code.
const fs = require('fs');
const path = require('path');

const SEED_FILES = ['nepali-a1-seed.json'];

const languages = new Map(); // code -> {code,name,nativeName,ttsLocale}
const units = new Map(); // unitId -> unit (with languageCode, lessonIds)
const lessons = new Map(); // lessonId -> lesson (with unitId, languageCode)
let phrasebook = {};

// Idempotent: loading the same seed again overwrites by id, never duplicates.
function loadSeed(seed) {
  const lang = seed.language;
  languages.set(lang.code, lang);
  for (const unit of seed.units || []) {
    const lessonIds = [];
    for (const lesson of unit.lessons || []) {
      lessons.set(lesson.id, { ...lesson, unitId: unit.id, languageCode: lang.code });
      lessonIds.push(lesson.id);
    }
    const { lessons: _inline, ...unitMeta } = unit;
    units.set(unit.id, { ...unitMeta, languageCode: lang.code, lessonIds });
  }
  return { language: lang.code, units: (seed.units || []).length };
}

function loadAllSeeds(dataDir = path.join(__dirname, '..', 'data')) {
  const loaded = [];
  for (const file of SEED_FILES) {
    const seed = JSON.parse(fs.readFileSync(path.join(dataDir, file), 'utf8'));
    loaded.push(loadSeed(seed));
  }
  try {
    phrasebook = JSON.parse(fs.readFileSync(path.join(dataDir, 'phrasebook.json'), 'utf8'));
  } catch { phrasebook = {}; }
  return loaded;
}

loadAllSeeds();

const wordId = (lessonId, word) => `${lessonId}:${word.roman}`;

function publicLesson(lesson) {
  return {
    ...lesson,
    words: (lesson.words || []).map((w) => ({ id: wordId(lesson.id, w), ...w })),
  };
}

module.exports = {
  loadSeed,
  loadAllSeeds,
  wordId,
  listLanguages: () => [...languages.values()],
  getLanguage: (code) => languages.get(code),
  unitsForLanguage: (code) =>
    [...units.values()].filter((u) => u.languageCode === code).sort((a, b) => a.order - b.order),
  getUnit: (id) => units.get(id),
  lessonsForUnit: (unitId) => {
    const unit = units.get(unitId);
    if (!unit) return null;
    return unit.lessonIds
      .map((id) => lessons.get(id))
      .sort((a, b) => a.order - b.order)
      .map(({ id, title, order, xp, unitId: u, languageCode }) =>
        ({ id, title, order, xp, unitId: u, languageCode, wordCount: (lessons.get(id).words || []).length }));
  },
  getLesson: (id) => {
    const lesson = lessons.get(id);
    return lesson ? publicLesson(lesson) : null;
  },
  getLessonRaw: (id) => lessons.get(id),
  phrasebookPack: (pack) => phrasebook[pack] || null,
  phrasebookPacks: () => Object.keys(phrasebook),
  counts: () => ({ languages: languages.size, units: units.size, lessons: lessons.size }),
};
