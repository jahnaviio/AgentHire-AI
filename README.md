# AgentHire

Practise interviews that feel real — for **any job role**. Explore role-specific questions, run a spoken mock interview with a friendly interviewer who listens, follows up and answers your doubts, then get an honest report with a PDF.

* No account needed. Profile, history and saved questions live **in your browser only** (delete anytime in Settings).
* Works **without any paid service**. An optional Gemini API key upgrades feedback and personalisation (see below).

---

## Quick start

```bash
npm install
cp .env.example .env        # optional: add GEMINI_API_KEY for AI feedback
npm run dev                 # http://localhost:3000
```

Use **Chrome or Edge** for the full voice experience (speech recognition is unavailable in Firefox and limited in Safari). Every screen has a typed-answer fallback.

Production:

```bash
npm run build && npm start   # serves the app and the API from one Node process
```

Quality gate: `npm run check` (types → lint → tests → build).

---

## What works without any external service

| Feature | No API key | With `GEMINI_API_KEY` |
|---|---|---|
| Role engine for any job title (custom titles included) | ✅ | ✅ |
| Question bank (~100 curated questions over 15 role families + shared behavioural/HR set), search, filters, save, PDF/print | ✅ | ✅ + "Generate new practice set" |
| Mock interview (3 interviewers, voice, interruptions, follow-ups, adaptive difficulty) | ✅ built-in question flow | ✅ + questions tailored to a job description / resume, model-written follow-ups and explanations |
| Answer scoring | ✅ **built-in rubric** (coverage of the expected points + structure + examples; labelled an *estimate*, capped at 90, never random, never based on length) | ✅ rubric-based AI review with reasoning feedback and stated uncertainty |
| Camera feedback (face visible, framing, head direction, steadiness) | ✅ runs locally in the browser | same |
| Voice feedback (pace, filler words, long pauses, volume) | ✅ | same |
| Help assistant | ✅ answers from the open question's own notes + honest guidance when AI is off | ✅ general-purpose multi-turn AI tutor (any technical/CS/AI/ML/general topic, beginner/intermediate/advanced depth, code examples, role-aware without restricting topics) |
| Report, history, PDF | ✅ | ✅ |

The only paid-capable dependency is the **Gemini API**, and it is optional (it has a free tier; billing only happens if you enable it on your key). The key stays on the server and is never sent to the browser.

---

## How it works

```
Browser (React)                                  Server (Express, stateless)
───────────────                                  ───────────────────────────
Pages: Landing, Home, Prepare, Questions,        POST /api/plan               → Planning agent
       Interview, Report, History, Settings      POST /api/turn               → Session orchestrator
Help assistant (floating)                        POST /api/report             → Session orchestrator
                                                 POST /api/assist             → Help assistant
useInterviewSession ── state machine             POST /api/practice/evaluate  → Evaluation agent
  • VoiceOutput   (fixed voices)                 POST /api/questions/generate → Question agent (AI only)
  • Listener      (speech recognition)
  • LevelMeter    (mic level; never recorded)    Agents (server/agents/*), each with a typed contract:
  • VisionAnalyzer (face landmarks, local)         planner       role + settings → interview plan
  • PDF export    (jsPDF)                          questions     AI question & follow-up generation
                                                   conversation  turn policy: what to do next
shared/ (used by both sides)                       evaluator     answer → structured evaluation
  roles · personas · questionBank                  presentation  measured signals → observations
  intents · sessionMachine · voices                report        evaluations → report & plan
  headPose · presentation                          assistant     contextual help
                                                   orchestrator  sequencing, retries, dedupe, caching
```

* **Role-adaptive engine** – `shared/roles.ts` maps any job title to one of 15 families (plus a general fallback), each with its own competencies and rubric wording. Nothing is hard-coded to AI engineering.
* **Agents** are separate modules with validated inputs/outputs (zod). AI is *optional inside* each agent and every agent has a deterministic fallback, so a model outage never breaks an interview.
* **Conversation manager** – every candidate utterance is classified (answer, repeat, clarify, example, "take a moment", "excuse me…", correction, skip, "I don't know", pause, end). Only real answers are scored. The policy caps follow-ups per question and repeat requests, never repeats a question, and always makes progress (no loops).
* **Turn-taking** – a pure state machine (`ready → starting → interviewer_speaking ⇄ candidate_turn → processing → ending → evaluating → completed/failed`). Every async result carries the session *epoch* and *turn* number; results from an ended or older turn are discarded. Ending bumps the epoch and cancels speech, recognition, in-flight requests, timers, the camera loop and media tracks.
* **Voices** – speakers have a fixed gender (Ira & Maya female; Nick & John male). Voices are resolved **once per session** from the installed system voices and reused for every sentence; two panel speakers never share a voice. If the device lacks a voice of the right gender, the device check says so and a pitch-adjusted alternative is used — never a silent switch.
* **Computer vision** – `@vladmandic/face-api` (TinyFaceDetector + 68-point landmarks). Model files ship in `public/models`; nothing is downloaded at runtime. Head yaw/pitch/roll are computed geometrically from landmarks and judged *relative to a short calibration* where you look at the screen. Reported: face visible %, in-frame %, head facing the screen %, tilt, steadiness, leaving the frame, drifting closer/further. **We do not claim to detect confidence, emotion, honesty or eye gaze.** Voice indicators (pace, fillers, pauses, volume) come from the real transcript and microphone level. Every observation shows its measured evidence and the report carries a disclaimer.
* **Privacy** – video and audio are analysed in memory and never stored or uploaded. Transcripts go to the server only to run the interview; the server has no database. Reports are stored in your browser (`localStorage`).

---

## Configuration (`.env`)

| Variable | Purpose |
|---|---|
| `GEMINI_API_KEY` | Optional. Enables AI feedback and tailored questions. Server-side only. |
| `GEMINI_MODEL` | Default `gemini-2.5-flash` |
| `PORT` | Default `3000` |
| `CORS_ORIGINS` | Only if the frontend is on a different origin (comma-separated) |
| `LLM_TIMEOUT_MS`, `RATE_LIMIT_PER_MIN` | Tuning |

---

## Deployment

AgentHire is **one Node.js process**: Express serves the API and the built frontend. Camera, microphone and speech require **HTTPS** (localhost is exempt).

* **Single host (recommended)** – Render, Railway, Fly.io, Google Cloud Run, or a VPS: `npm ci && npm run build`, start command `npm start`, set env vars. A production Content-Security-Policy, rate limiting and security headers are enabled automatically.
* **Static frontend host + separate API** (e.g. Vercel/Netlify for the frontend) – static hosts cannot run the Express server. Deploy the Node server as above, set `CORS_ORIGINS` to the frontend origin, and point `src/lib/api.ts` at the API's absolute URL (or add a rewrite from `/api/*`). Serve `public/models/` with the frontend.
* The server is **stateless**, so it scales horizontally. (Small in-memory turn/evaluation caches save work but aren't needed for correctness.)

---

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full agent contract table, Gemini integration flow, state machine invariants, security model, and key technical decisions.

## Tests

`npm test` runs **174 tests** across 7 test files: role classification, question-bank integrity, intent detection, state machine, voice mapping, head-pose geometry on synthetic landmarks, presentation analysis, general-purpose AI chatbot (multi-turn context, role awareness without restriction, depth, code preservation, error classification, session isolation), dynamic AI question generation (role/type/level/difficulty progression, deduplication, tag stripping, fallback), answer evaluation (off-topic gating, rubric consistency, AI verdict & uncertainty handling), orchestrator fault isolation and cache safety, complete simulated interviews, live session hook lifecycle, HTTP API validation/concurrency, PDF export, and page-level UI flows.

## Known limitations (please read)

* **Live Gemini network calls were not exercised in this environment** because `GEMINI_API_KEY` is empty in `.env`. All Gemini code paths (multi-turn plain-text chat, dynamic question generation, follow-up generation, AI evaluation, error classification) are implemented and tested via mocked Gemini overrides. Add your key in `.env` and run a quick live smoke test before demoing.
* **Not verified on physical browser hardware here.** Actual microphone capture, `SpeechRecognition` accuracy, installed system voices, webcam face detection under real lighting, and mobile layouts were not exercised in a physical browser. The surrounding logic is tested with fakes and synthetic landmarks. Please do a manual run in Chrome (desktop and phone) before relying on it.
* Speech recognition needs Chrome/Edge and an internet connection (the browser uses its own speech service). Typed answers work everywhere.
* Interrupting by *speaking* only works with headphones (otherwise the mic would hear the interviewer). Without headphones use the Interrupt button or Space.
* Head direction is not eye gaze. A few degrees of error is normal; it is calibrated per person.
* Built-in (no-AI) scoring is an *estimate*: it cannot verify correctness and may under-score a right answer phrased very differently. The report says so.
* PDFs use standard Latin fonts; characters outside Latin-1 (e.g. Telugu or Hindi names) appear as “?”.
* Resume upload accepts `.txt`/`.md` or pasted text (no PDF/Word parsing).
* No user accounts: history is per browser/device. Clearing browser data deletes it (use “Download my data” in Settings).
