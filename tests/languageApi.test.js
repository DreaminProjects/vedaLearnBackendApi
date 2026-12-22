const request = require('supertest');
const app = require('../app');
const store = require('../services/languageStore');
const { INTERVALS_DAYS, reviewFlashcard } = require('../services/progressStore');

const guest = (id) => ({ 'X-Guest-Id': id });
let seq = 0;
const freshGuest = () => guest(`test-${Date.now()}-${seq++}`);

describe('seeded content (no DB)', () => {
  test('seed loader is idempotent', () => {
    const before = store.counts();
    store.loadAllSeeds();
    store.loadAllSeeds();
    expect(store.counts()).toEqual(before);
    expect(before).toEqual({ languages: 1, units: 2, lessons: 2 });
  });

  test('GET /health, /languages, units, lessons, lesson', async () => {
    await request(app).get('/health').expect(200)
      .expect((r) => expect(r.body.data.status).toBe('ok'));
    const langs = await request(app).get('/languages').expect(200);
    expect(langs.body.data[0]).toMatchObject({ code: 'ne', ttsLocale: 'ne-NP' });
    const units = await request(app).get('/languages/ne/units').expect(200);
    expect(units.body.data.map((u) => u.id)).toEqual(['ne-a1-u1', 'ne-a1-u2']);
    const lessons = await request(app).get('/units/ne-a1-u1/lessons').expect(200);
    expect(lessons.body.data[0].id).toBe('ne-a1-u1-l1');
    const lesson = await request(app).get('/api/lessons/ne-a1-u1-l1').expect(200);
    expect(lesson.body.data.exercises.length).toBe(5);
    expect(lesson.body.data.words[0].id).toBe('ne-a1-u1-l1:namaste');
    await request(app).get('/languages/xx/units').expect(404);
    await request(app).get('/lessons/nope').expect(404);
  });

  test('GET /phrasebook/:pack', async () => {
    const res = await request(app).get('/phrasebook/market').expect(200);
    expect(res.body.data.phrases.length).toBeGreaterThan(0);
    expect(res.body.data.phrases[0].devanagari).toBeTruthy();
    await request(app).get('/phrasebook/nope').expect(404);
  });
});

describe('attempts, progress, flashcards', () => {
  const allCorrect = [0,
    [['धन्यवाद', 'thank you'], ['हो', 'yes'], ['होइन', 'no'], ['नाम', 'name']],
    0, ['म', 'सन्चै', 'छु'], 0];

  test('perfect attempt scores 100, earns XP, replay earns no extra XP', async () => {
    const h = freshGuest();
    const first = await request(app).post('/lessons/ne-a1-u1-l1/attempts')
      .set(h).send({ answers: allCorrect }).expect(200);
    expect(first.body.data).toMatchObject({ score: 100, xpEarned: 10, missedWordIds: [] });
    const replay = await request(app).post('/lessons/ne-a1-u1-l1/attempts')
      .set(h).send({ answers: allCorrect }).expect(200);
    expect(replay.body.data.xpEarned).toBe(0);
    const progress = await request(app).get('/me/progress').set(h).expect(200);
    expect(progress.body.data.xp).toBe(10);
    expect(progress.body.data.streak).toBe(1);
    expect(progress.body.data.units[0]).toMatchObject({ lessonsCompleted: 1, lessonsTotal: 1 });
  });

  test('missed words become due flashcards; review schedules SM-2-lite', async () => {
    const h = freshGuest();
    const res = await request(app).post('/lessons/ne-a1-u1-l1/attempts')
      .set(h).send({ answers: [1, [], 1, ['तपाईं'], 1] }).expect(200);
    expect(res.body.data.score).toBe(0);
    expect(res.body.data.missedWordIds.length).toBeGreaterThan(0);

    const due = await request(app).get('/me/flashcards/due').set(h).expect(200);
    expect(due.body.data.length).toBe(res.body.data.missedWordIds.length);
    const card = due.body.data[0];

    const reviewed = await request(app)
      .post(`/me/flashcards/${encodeURIComponent(card.id)}/review`)
      .set(h).send({ known: true }).expect(200);
    expect(reviewed.body.data.stage).toBe(1);
    const days = (new Date(reviewed.body.data.dueAt) - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(2.9);
    expect(days).toBeLessThan(3.1);

    await request(app).post('/me/flashcards/nope/review').set(h)
      .send({ known: true }).expect(404);
  });

  test('SM-2-lite intervals 1/3/7/16/35 and reset on unknown', () => {
    expect(INTERVALS_DAYS).toEqual([1, 3, 7, 16, 35]);
    const now = new Date('2026-12-22T00:00:00Z');
    const card = { stage: 0, reviews: 0 };
    const seen = [];
    for (let i = 0; i < 5; i++) {
      reviewFlashcard(card, true, now);
      seen.push((new Date(card.dueAt) - now) / 86400000);
    }
    expect(seen).toEqual([3, 7, 16, 35, 35]);
    reviewFlashcard(card, false, now);
    expect(card.stage).toBe(0);
    expect((new Date(card.dueAt) - now) / 86400000).toBe(1);
  });

  test('guests are isolated from each other', async () => {
    const a = freshGuest(); const b = freshGuest();
    await request(app).post('/lessons/ne-a1-u1-l1/attempts').set(a)
      .send({ answers: allCorrect }).expect(200);
    const progressB = await request(app).get('/me/progress').set(b).expect(200);
    expect(progressB.body.data.xp).toBe(0);
  });
});
