// Exercise scoring for seeded lessons.
// Answer shapes by type:
//   listen_choose / choose_translation / fill_blank -> option index (number)
//   match -> array of [devanagari, english] pairs (any order)
//   build_sentence -> array of tiles in order
const { wordId } = require('./languageStore');

const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function isCorrect(exercise, answer) {
  if (answer === undefined || answer === null) return false;
  if (exercise.type === 'match') {
    if (!Array.isArray(answer) || answer.length !== exercise.pairs.length) return false;
    const want = exercise.pairs.map((p) => p.join('|')).sort();
    const got = answer.map((p) => (Array.isArray(p) ? p.join('|') : String(p))).sort();
    return eq(want, got);
  }
  return eq(answer, exercise.answer);
}

// Words an exercise is testing, so misses become flashcards for those words.
function referencedWords(exercise, lesson) {
  const words = lesson.words || [];
  const byDevanagari = (d) => words.find((w) => w.devanagari === d);
  const found = new Map();
  const add = (w) => { if (w) found.set(w.devanagari, { id: wordId(lesson.id, w), ...w }); };

  if (exercise.type === 'match') {
    (exercise.pairs || []).forEach(([d]) => add(byDevanagari(d)));
  } else if (exercise.type === 'fill_blank') {
    add(byDevanagari(exercise.options?.[exercise.answer]));
  } else if (exercise.type === 'build_sentence') {
    (exercise.answer || []).forEach((tile) => add(byDevanagari(tile)));
  } else {
    // listen_choose / choose_translation: words appearing in the prompt,
    // or whose English gloss is the correct option.
    const prompt = exercise.prompt || '';
    words.forEach((w) => { if (prompt.includes(w.devanagari)) add(w); });
    if (found.size === 0) {
      const correct = exercise.options?.[exercise.answer];
      words.forEach((w) => { if (correct && w.english.toLowerCase().includes(String(correct).toLowerCase())) add(w); });
    }
  }
  return [...found.values()];
}

// answers: array aligned with lesson.exercises (missing entries = wrong).
function scoreAttempt(lesson, answers) {
  const exercises = lesson.exercises || [];
  const results = exercises.map((exercise, i) => ({
    index: i, type: exercise.type, correct: isCorrect(exercise, answers?.[i]),
  }));
  const correctCount = results.filter((r) => r.correct).length;
  const total = exercises.length;
  const score = total ? Math.round((correctCount / total) * 100) : 100;
  const missed = new Map();
  results.forEach((r, i) => {
    if (!r.correct) referencedWords(exercises[i], lesson).forEach((w) => missed.set(w.id, w));
  });
  return { results, correctCount, total, score, missedWords: [...missed.values()] };
}

module.exports = { isCorrect, referencedWords, scoreAttempt };
