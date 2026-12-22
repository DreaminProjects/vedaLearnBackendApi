const mongoose = require('mongoose');

// Per-learner progress for the local-language API. userKey is the existing
// User _id when authenticated, or "guest:<id>" for guest learners.
const LanguageProgressSchema = new mongoose.Schema(
  {
    userKey: { type: String, required: true, unique: true, index: true },
    xp: { type: Number, default: 0 },
    dailyGoal: { type: Number, default: 20 },
    streak: { type: Number, default: 0 },
    lastActiveDay: { type: String }, // YYYY-MM-DD (UTC)
    todayXp: { type: Number, default: 0 },
    todayDay: { type: String },
    // lessonId -> { bestScore, attempts, completedAt }
    lessons: { type: mongoose.Schema.Types.Mixed, default: {} },
    // [{ id, lessonId, devanagari, roman, english, stage, dueAt, reviews }]
    flashcards: { type: [mongoose.Schema.Types.Mixed], default: [] },
  },
  { timestamps: true }
);

module.exports =
  mongoose.models.LanguageProgress ||
  mongoose.model('LanguageProgress', LanguageProgressSchema);
