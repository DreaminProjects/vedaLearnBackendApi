# VedaLearn Backend API

Existing course/auth API plus the **local-language API**: learn Nepal's
local languages (Nepali first; Maithili, Nepal Bhasa, Tharu, Tamang are
added as seed data, not code).

## Run locally ($0, no DB needed for seeded content)

```bash
npm ci
cp .env.example .env   # optional; defaults work for local dev
npm run seed           # validate/report seeded content (idempotent)
npm start              # http://localhost:3000
npm run test:language  # language API tests
```

Without `MONGO_URI` the server still starts: seeded lessons/phrasebook are
served from `data/*.json` and learner progress is kept in memory (guest
mode). With MongoDB connected, progress persists in the `LanguageProgress`
collection and the existing auth/course features work as before.

## Local-language endpoints

Mounted at both `/` and `/api` (e.g. `GET /languages` = `GET /api/languages`).
Responses are `{ success: true, data: ... }`.

| Method | Path | Notes |
|---|---|---|
| GET | `/health` | status + seeded counts (Render health check) |
| GET | `/languages` | code, name, nativeName, ttsLocale |
| GET | `/languages/:code/units` | units in order |
| GET | `/units/:id/lessons` | lesson summaries |
| GET | `/lessons/:id` | words, phrases, exercises, dialogue inline |
| POST | `/lessons/:id/attempts` | `{answers:[...]}` aligned with exercises → score, xpEarned (improvement-only, no farming), missedWordIds |
| GET | `/me/progress` | XP, streak, daily goal, today XP, unit completion |
| GET | `/me/flashcards/due` | cards due now (from missed words) |
| POST | `/me/flashcards/:id/review` | `{known:true\|false}` — SM-2-lite intervals 1→3→7→16→35 days |
| GET | `/phrasebook/:pack` | market, transport, office, festivals, emergency |

Answer shapes: option index for `listen_choose` / `choose_translation` /
`fill_blank`; array of `[devanagari, english]` pairs for `match`; array of
tiles for `build_sentence`.

Identity: send `Authorization: Bearer <JWT>` (existing login) to key
progress to the user, or `X-Guest-Id: <stable id>` for guest progress.

Audio is the browser's `speechSynthesis` with the language's `ttsLocale`
(`ne-NP`) — $0, no audio files needed.

## Adding content

Add units/lessons to `data/nepali-a1-seed.json` (same shape), or a new
`data/<lang>-a1-seed.json` listed in `SEED_FILES` in
`services/languageStore.js`. The seed loader is idempotent (keyed by id).

## Deploy (Render free + MongoDB Atlas M0)

1. Render → New → Blueprint → this repo (`render.yaml` is included), or a
   Web Service with build `npm ci --omit=dev`, start `npm start`,
   health check `/health`.
2. Set env vars in the Render dashboard: `MONGO_URI`, `JWT_SECRET`,
   `CLIENT_URL` (frontend origin; comma-separate multiple origins).
   Never commit real values — `.env*` is gitignored except `.env.example`.
3. Point the frontend's API URL at the Render URL.

## Security note

`.env.test` was previously committed with real-looking credentials. It is
now untracked and gitignored, but git history still contains it: **rotate
the MongoDB password, JWT secret, email app password and eSewa secret**,
and consider history rewriting if the repo is/was public. `uploads/` media
is also gitignored for new files; the 38 already-tracked files were left
in place (review the screenshot among them before making the repo public).
