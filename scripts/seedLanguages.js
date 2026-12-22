// Idempotent seed loader: validates data/*.json seeds and reports what the
// API will serve. Content is served from the seed files directly (no DB
// write needed); re-running never duplicates units/lessons.
const store = require('../services/languageStore');

const loaded = store.loadAllSeeds(); // second load proves idempotency
console.log('Seeded:', JSON.stringify(loaded));
console.log('Serving:', JSON.stringify(store.counts()));
for (const lang of store.listLanguages()) {
  for (const unit of store.unitsForLanguage(lang.code)) {
    console.log(`- ${lang.code} ${unit.id} "${unit.title}": ${unit.lessonIds.length} lesson(s)`);
  }
}
console.log('Phrasebook packs:', store.phrasebookPacks().join(', '));
