# AgentHire AI

**An AI-powered, multi-agent interview preparation platform for any job role — combining dynamic question generation, realistic voice mock interviews, honest answer evaluation, local computer-vision presentation feedback, and a general-purpose AI tutor.**

![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=0f172a)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![Google Gemini](https://img.shields.io/badge/Gemini_API-2.5_Flash-4285F4?logo=google&logoColor=white)
![Tests](https://img.shields.io/badge/Vitest-175_passing-059669?logo=vitest&logoColor=white)
![Privacy](https://img.shields.io/badge/Storage-Browser--Local_Only-065f46)

> No account required. Candidate profiles, saved questions, and interview reports are stored **locally in the browser**. The Gemini API key is **optional** and strictly **server-side** — core features work without any paid service using the built-in curated question bank and deterministic evaluation rubric.

---

## Table of Contents

- [Purpose and Problem Statement](#purpose-and-problem-statement)
- [Key Features](#key-features)
- [Application Screens and Visual Preview](#application-screens-and-visual-preview)
- [Architecture and Workflow](#architecture-and-workflow)
- [Technology Stack](#technology-stack)
- [AI and Multi-Agent Architecture](#ai-and-multi-agent-architecture)
- [Folder Structure](#folder-structure)
- [Prerequisites](#prerequisites)
- [Local Setup](#local-setup)
- [Environment Variables](#environment-variables)
- [Running the Application](#running-the-application)
- [How to Use AgentHire AI](#how-to-use-agenthire-ai)
- [API Reference](#api-reference)
- [Testing and Quality Checks](#testing-and-quality-checks)
- [Deployment](#deployment)
- [Security and Privacy](#security-and-privacy)
- [Known Limitations and Potential Improvements](#known-limitations-and-potential-improvements)
- [Author](#author)
- [License](#license)

---

## Purpose and Problem Statement

Most interview preparation tools are either static question lists or shallow chatbots that:
- lock candidates into software engineering templates regardless of their actual target role,
- praise vague, factually wrong, or off-topic answers instead of giving honest feedback,
- fabricate subjective metrics (such as "confidence" or "emotion") from webcam video, or
- fail completely when an LLM API is unavailable or slow.

**AgentHire AI** addresses these gaps with a role-adaptive, multi-agent interview engine built around three principles:

1. **Role-adaptive depth for any job title** — custom job titles are classified into 15 role families (plus a general fallback), each with dedicated competencies, focus areas, and rubric wording.
2. **Honest, evidence-based feedback** — AI evaluations explicitly distinguish correct, partially correct, incorrect, irrelevant, and unclear answers; deterministic fallbacks clearly label scores as estimates; camera and audio observations report only measurable physical signals.
3. **Resilient graceful degradation** — every AI-backed agent has a validated Zod schema, timeout handling, and a deterministic fallback so an API outage or missing key never crashes an interview.

---

## Key Features

### Works Without an API Key vs. With `GEMINI_API_KEY`

| Capability | Without `GEMINI_API_KEY` (Built-in Mode) | With `GEMINI_API_KEY` (AI Mode) |
|---|---|---|
| Role engine (any job title, 15 families + fallback) | Supported | Supported |
| Curated question bank (88 questions with sample answers, key points, mistakes, follow-ups) | Supported | Supported + dynamic practice-set generation |
| Mock interview (Ira, Nick, John & Maya panel; voice, captions, interruptions, typed fallback) | Supported (bank flow) | Supported + fresh role/type/level/difficulty-tailored questions, JD/resume tailoring, contextual follow-ups |
| Answer scoring and feedback | Built-in keyword rubric with off-topic gating (labelled an *estimate*, capped at 90) | Rubric-based Gemini evaluation (`correct`, `partially_correct`, `incorrect`, `irrelevant`, `unclear`) with missing concepts, weak reasoning, and uncertainty notes |
| Floating AI Tutor & Help Assistant | Answers from the open question's notes + app usage guidance | Full multi-turn Gemini technical/educational tutor (any topic, beginner/intermediate/advanced depth, code examples, role-aware without restricting topics) |
| Camera presentation feedback (local face landmarks) | Supported | Supported |
| Voice delivery metrics (pace, fillers, pauses, level) | Supported | Supported |
| Reports, history, saved questions, PDF export | Supported | Supported |

### Detailed Feature Breakdown

- **General-Purpose AI Tutor (`HelpAssistant`)** — Floating multi-turn assistant powered by Gemini in plain text/markdown mode (not brittle JSON wrapping), supporting programming, SQL, DBMS, DSA, OOP, OS, networking, math, statistics, ML, DL, NLP, CV, MLOps, LLMs, RAG, vector databases, system design, and unlisted topics. Offers `Beginner`, `Intermediate`, and `Advanced` explanation levels, preserves code snippets cleanly, keeps conversation context per client tab, includes a `Clear` reset button and `Try again` retry on errors without polluting chat history, and **strictly refuses answer-seeking prompts during an active live interview** (when hints are off).
- **Dynamic Question Generation** — Generates fresh questions tailored to job role, experience level (`student`, `entry`, `mid`, `senior`), interview type (`mixed`, `technical`, `behavioral`, `hr`), difficulty (`easy`, `medium`, `hard`), and optional pasted/uploaded `.txt`/`.md` resume or job description. Merges generated items with curated bank questions, deduplicates exact and paraphrased questions via stemmed content-token Jaccard similarity, and orders questions from easier warm-ups to harder scenarios.
- **Three Realistic Interviewer Personas** — Choose **Ira** (HR & behavioral), **Nick** (technical/role depth), or **John & Maya** (two-person panel with category-based speaker hand-offs). Matched voices stay fixed per session; acronyms such as `AI`, `SQL`, `MLOps`, `LLM`, `API`, and `HR` are expanded specifically before speech synthesis (`A.I.`, `S.Q.L.`, `M.L. Ops`, etc.) while keeping clean captions on screen.
- **Honest Turn-Taking & Interruption Handling** — Supports barge-in (`Interrupt` button or `Space`, plus voice interruption with headphones), repeat, clarify, example, pause/resume, "take a moment to think", skip, "I don't know", and end interview. Speaker-echo suppression and filler-only noise filtering reduce false triggers during silence. Off-topic answers trigger a direct prompt to answer the question or say "I don't know" once before advancing; wrong answers are explicitly called out as not correct rather than praised with vague acknowledgements.
- **Evidence-Based Camera & Voice Analysis** — Runs `@vladmandic/face-api` (TinyFaceDetector + 68-point tiny landmarks) **100% locally in the browser** using weights bundled under `public/models/`. Measures head yaw/pitch/roll relative to a personal screen-facing calibration, face visibility %, framing, steadiness, distance trend, speaking pace (WPM), filler-word estimate, long pauses, and microphone level. Explicitly disclaims that it does **not** detect emotions, honesty, confidence, or personality.
- **Structured Reports, History & PDF Export** — Deterministic score aggregation from actual evaluated answers, competency breakdowns, strengths, gaps, missed concepts, measured presentation observations with evidence, improvement plan, transcript viewer, local score-trend chart, and client-side PDF export (`jsPDF`) for both reports and question/practice sheets.

---

## Application Screens and Visual Preview

All screenshots below are genuine captures of the running AgentHire AI interface:

### 1. Landing Page (`/`)
![AgentHire AI Landing Page](docs/screenshots/01-landing.png)
*Plain-language introduction, 4-step workflow, and quick entry points to start practising or browse questions.*

### 2. Home Dashboard (`/home`)
![AgentHire AI Home Dashboard](docs/screenshots/02-home-dashboard.png)
*Role-adapted dashboard showing profile summary, practice metrics, quick actions, and recent interview reports.*

### 3. Question Bank & Practice (`/questions`)
![AgentHire AI Question Bank](docs/screenshots/03-questions-bank.png)
*Role-matched question bank with search/filters, saved and practised badges, teaching notes, sample answers, common mistakes, and likely follow-ups.*

### 4. Floating AI Tutor & Help Assistant
![AgentHire AI Tutor](docs/screenshots/04-ai-tutor.png)
*Context-aware multi-turn Gemini tutor supporting Beginner, Intermediate, and Advanced depth with live Q&A directly inside the app.*

### 5. Interview Configuration (`/prepare`)
![AgentHire AI Prepare Interview](docs/screenshots/05-prepare-interview.png)
*Setup screen for role, experience level, duration, interview type, difficulty, persona selection (Ira, Nick, or John & Maya panel), optional job description/resume, and coaching mode.*

### 6. Device Check Lobby (`/interview`)
![AgentHire AI Device Check](docs/screenshots/06-device-check.png)
*Pre-interview check for camera framing feedback, microphone access, voice testing, and headphones toggle before starting.*

### 7. Live Mock Interview (`/interview`)
![AgentHire AI Live Interview](docs/screenshots/07-live-interview.png)
*Immersive live session with the John & Maya panel asking a dynamically generated AI Engineer question, captions, transcript sidebar, and typed-answer fallback.*

### 8. Interview Feedback Report (`/report/:id`)
![AgentHire AI Feedback Report](docs/screenshots/08-report.png)
*Structured report showing overall score, competency breakdown, strengths and gaps, objective camera/voice presentation observations with disclaimer, and expandable per-question evaluations.*

### 9. Interview History (`/history`)
![AgentHire AI Interview History](docs/screenshots/09-history.png)
*Browser-local interview history listing saved reports with view/delete controls and score summary.*

### 10. Settings & Privacy Controls (`/settings`)
![AgentHire AI Settings and Privacy](docs/screenshots/10-settings.png)
*Profile editing, speech recognition accent, camera/captions/headphones preferences, live AI status indicator, JSON data export, and full local data deletion.*

All implemented routes in `src/App.tsx`:

| Route | Page | What It Provides |
|---|---|---|
| `/` | `Landing` | Plain-language overview, 4-step workflow, feature highlights, quick navigation |
| `/home` | `Home` | First-time profile setup (`Name`, `Role`, `Level`), resume banner for unfinished interviews, quick stats, recent interviews |
| `/questions` | `Questions` | Role-matched question bank (88 curated + saved custom AI sets), search/category/difficulty/saved filters, inline answer practice with evaluation, PDF/print export |
| `/prepare` | `Prepare` | Interview configuration: role, level, duration (`10`/`15`/`20`/`30` min), type, difficulty, interviewer persona, optional JD/resume text or `.txt`/`.md` upload, coaching toggle |
| `/interview` | `Interview` | Pre-interview device check (camera framing preview, calibration, mic meter, voice test, headphones toggle) and immersive live interview room with captions, transcript, typed fallback, and session controls |
| `/report/:id` | `ReportPage` | Overall score ring, competency bars, strengths/gaps, missed concepts, evidence-backed presentation observations with disclaimer, expandable per-question feedback, improvement plan, transcript, PDF/print export |
| `/history` | `History` | Saved interview reports list, score-trend bar chart (when ≥ 2 scored sessions), view/delete controls |
| `/settings` | `SettingsPage` | Profile editor, recognition accent (`en-US`, `en-IN`, `en-GB`), camera/captions/headphones toggles, live AI health indicator, JSON data export, full local data wipe |

---

## Architecture and Workflow

AgentHire AI runs as a **single stateless Node.js/Express process** that serves both the REST API and the built React SPA. All user data lives locally in the browser (`localStorage` and `sessionStorage`).

```mermaid
flowchart LR
  subgraph Browser["Browser (React 19 SPA)"]
    UI["Pages & HelpAssistant"]
    Hook["useInterviewSession + sessionMachine"]
    Voice["VoiceOutput (TTS) + Listener (STT)"]
    Vision["face-api.js (public/models) + LevelMeter"]
    Store["localStorage / sessionStorage + jsPDF"]
  end

  subgraph Server["Node.js / Express Server (Stateless)"]
    API["REST API + Zod Schemas + Helmet + Rate Limit"]
    Orch["Session Orchestrator"]
    Agents["Planner | Questions | Conversation | Evaluator | Presentation | Report | Assistant"]
    LLM["server/llm.ts (askJson + askText)"]
  end

  Gemini["Google Gemini API (optional, server-side only)"]

  UI --> Hook
  UI --> Store
  Hook --> Voice
  Hook --> Vision
  UI --> API
  Hook --> API
  API --> Orch
  API --> Agents
  Orch --> Agents
  Agents --> LLM
  LLM -. "When GEMINI_API_KEY is set" .-> Gemini
```

### Session State Machine

`shared/sessionMachine.ts` enforces one active phase at a time:

```text
ready -> checking_devices -> starting -> interviewer_speaking <-> candidate_turn -> processing -> ending -> evaluating -> completed / failed
```

Every asynchronous result carries the session `epoch` and `turn` number. Ending, pausing, or unmounting increments `epoch`, cancels speech synthesis, stops speech recognition, aborts in-flight requests, clears timers, stops vision analysis, and releases media tracks so late responses never revive an ended session.

For full agent contracts and design decisions, see [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Technology Stack

### Frontend
- **React 19** (`react`, `react-dom`) & **React Router 7** (`react-router-dom`) — component architecture and client-side routing with lazy-loaded interview view
- **TypeScript 5.8** — strict type checking across `src/`, `shared/`, `server/`, and `tests/`
- **Vite 6** — dev middleware integration and production bundling (`dist/client`)
- **Tailwind CSS 4** (`@tailwindcss/vite`) + `@fontsource-variable/inter` — utility-first styling and bundled self-hosted font
- **`@vladmandic/face-api`** — local TinyFaceDetector and 68-point facial landmark inference using weights shipped in `public/models/`
- **Web Speech API & Web Audio API** — browser speech synthesis (`speechSynthesis`), speech recognition (`SpeechRecognition` / `webkitSpeechRecognition`), and in-memory microphone level metering (`AudioContext` + `AnalyserNode`)
- **jsPDF 4** — client-side PDF export for interview reports, question banks, and practice sheets

### Backend
- **Node.js + Express 4** — stateless REST API and static production SPA host
- **Google GenAI SDK (`@google/genai`)** — server-side Gemini integration (`gemini-2.5-flash` by default)
- **Zod 4** — runtime validation for HTTP request bodies and structured LLM JSON responses
- **Helmet 9** — security headers and production Content Security Policy (CSP)
- **express-rate-limit 8** — per-IP rate limiting on `/api/*`
- **dotenv 17** & **tsx 4** — environment loading and TypeScript execution

### Testing & Tooling
- **Vitest 5** (`jsdom` + Node environments), **React Testing Library 16**, `@testing-library/jest-dom`, `@testing-library/user-event`
- **ESLint 10**, `typescript-eslint 8`, `eslint-plugin-react-hooks 7`

---

## AI and Multi-Agent Architecture

All 8 agents live under `server/agents/` with deterministic fallbacks and Zod-validated boundaries (`server/schemas.ts`):

| Agent | File | Core Responsibility | Deterministic Fallback |
|---|---|---|---|
| **Planning Agent** | `server/agents/planner.ts` | Classifies target role, sets question count from duration (`10`→4, `15`→6, `20`→8, `30`→11), generates fresh AI questions when enabled, merges with bank items, orders `easy → medium → hard`. | `selectInterviewQuestions()` from built-in bank |
| **Question Generation Agent** | `server/agents/questions.ts` | Generates structured questions (`generateQuestions`) and answer-grounded follow-ups (`generateFollowUp`). Normalizes category names, accepts object or array JSON wrappers from Gemini, and deduplicates via `isDuplicate()`. | Returns `null`; callers use curated bank |
| **Conversation Agent** | `server/agents/conversation.ts` | Deterministic, loop-proof turn policy (caps repeats & follow-ups, handles off-topic prompts, explicitly flags incorrect answers, never repeats questions). Uses Gemini only for spoken clarifications/hints. | Built-in interviewer wording |
| **Answer Evaluation Agent** | `server/agents/evaluator.ts` | Assesses correctness, relevance, completeness, and reasoning against role & level. Accepts paraphrased/alternative valid explanations, classifies verdict (`correct`, `partially_correct`, `incorrect`, `irrelevant`, `unclear`), clamps scores `[0, 100]`, reports missing concepts, weak reasoning, and uncertainty. | Off-topic-gated keyword coverage rubric (capped at 90, labelled an *estimate*) |
| **Presentation Analysis Agent** | `server/agents/presentation.ts` | Converts measured head-pose/framing samples and audio metrics into objective, evidence-backed observations with an explicit non-psychological disclaimer. | Fully local & deterministic |
| **Report Generation Agent** | `server/agents/report.ts` | Deterministically aggregates actual scored evaluations into overall score, competency groups, strengths, improvements, and missed concepts; optionally drafts the personalized improvement plan via Gemini. | Deterministic plan from weakest competency groups |
| **General-Purpose AI Tutor** | `server/agents/assistant.ts` | Multi-turn plain-text Gemini tutoring across any technical/educational topic with role-aware framing that never refuses off-role questions; enforces live-interview answer protection before calling any model. | Question-note helper + honest notice when `GEMINI_API_KEY` is unset; typed HTTP errors (`429`/`502`/`503`/`504`) on API failure |
| **Session Orchestrator** | `server/agents/orchestrator.ts` | Coordinates agents with `turnId` idempotency, in-flight deduplication, parallel follow-up generation using fast rubric-derived missing points, safe profile recovery, per-item fault isolation, and cache-poisoning protection (transient rubric fallbacks are never cached under the `:ai` key). | Safe fallback per agent |

### Dual-Mode Gemini Client (`server/llm.ts`)
- **`askJson()`** — structured JSON output (`responseMimeType: "application/json"`) validated with Zod, guarded by `AbortController` timeouts and bounded retries. Returns `null` on failure so agents fall back cleanly.
- **`askText()`** — native multi-turn conversational requests (`user`/`model` `contents` turns) without forced JSON escaping, preserving markdown code blocks and angle-bracket syntax (`<vector>`, `<div>`). Classifies failures into `not_configured`, `timeout`, `rate_limited`, `auth_error`, `network_error`, `empty_response`, and `api_error`.

---

## Folder Structure

```text
AgentHire-AI/
├── public/
│   └── models/                  # Bundled face-api model manifests & weights (local inference)
├── server/
│   ├── agents/                  # 8 modular agents + shared NLP/deduplication utilities
│   │   ├── assistant.ts         # General-purpose AI tutor & live-interview help guard
│   │   ├── conversation.ts      # Turn policy, off-topic/wrong handling, persona hand-offs
│   │   ├── evaluator.ts         # AI rubric evaluator & deterministic fallback rubric
│   │   ├── orchestrator.ts      # Turn/report coordination, idempotency, caching, fault isolation
│   │   ├── planner.ts           # Role classification, dynamic question planning & progression
│   │   ├── presentation.ts      # Wrapper over shared deterministic presentation analyzer
│   │   ├── questions.ts         # AI question & follow-up generation + category normalization
│   │   ├── report.ts            # Deterministic score aggregation + optional AI plan wording
│   │   └── util.ts              # Stemming, tokenizing, normalization, paraphrase deduplication
│   ├── app.ts                   # Express app, security headers, CSP, rate limiting, API routes
│   ├── config.ts                # Environment variable loading via dotenv
│   ├── index.ts                 # Single-process entry point (Vite dev middleware or static prod)
│   ├── llm.ts                   # Server-side Gemini SDK client (askJson + askText)
│   └── schemas.ts               # Zod validation schemas & control-character sanitization
├── shared/                      # Domain code shared by browser and server
│   ├── bankBiz.ts               # 45 curated business/functional role questions
│   ├── bankTech.ts              # 31 curated technical/engineering role questions
│   ├── headPose.ts              # Geometric yaw/pitch/roll & framing calculations (68 landmarks)
│   ├── intents.ts               # Utterance intent classification, incompleteness & filler count
│   ├── personas.ts              # Ira, Nick, and John & Maya speaker definitions & routing
│   ├── presentation.ts          # Objective camera/audio summary builders & disclaimer
│   ├── questionBank.ts          # 12 shared HR/behavioral questions + filtering & selection
│   ├── roles.ts                 # 15 role families + general fallback + 44 suggested roles
│   ├── sessionMachine.ts        # Pure state machine with epoch/turn stale-reply safety
│   ├── types.ts                 # Shared TypeScript domain interfaces
│   └── voices.ts                # Deterministic gender-aware voice resolution
├── src/
│   ├── components/              # HelpAssistant, ProfileForm, reusable UI primitives
│   ├── lib/                     # api, app-context, audio, pdf, recognition, speech, storage, useInterviewSession, vision
│   ├── pages/                   # Landing, Home, Prepare, Questions, Interview, ReportPage, History, SettingsPage
│   ├── App.tsx                  # Router shell, navigation header & floating HelpAssistant
│   ├── index.css                # Tailwind v4 theme tokens, print rules, speaking animation
│   └── main.tsx                 # React entry point + bundled Inter Variable font
├── tests/                       # 7 Vitest suites (175 automated tests)
│   ├── enhancements.test.ts     # Chatbot, dynamic generation, evaluation, orchestrator, HTTP validation
│   ├── pdf.test.ts              # PDF sanitization & multi-page question/report generation
│   ├── probe.tsx                # Test probe for live-interview HelpAssistant context
│   ├── server.test.ts           # Rubric, planner, conversation, report, AI fallback, HTTP API
│   ├── session-hook.test.tsx    # Full live session hook tests with fake voice/mic devices
│   ├── setup.ts                 # Testing Library setup + GEMINI_API_KEY test isolation
│   ├── shared.test.ts           # Roles, bank integrity, intents, state machine, voices, head pose
│   ├── ui-chatbot.test.tsx      # HelpAssistant error/retry, history isolation, depth & clear
│   └── ui.test.tsx              # Page-level UI tests across onboarding, bank, setup, reports, settings
├── .env.example                 # Safe template of supported environment variables
├── ARCHITECTURE.md              # Concise architecture & key technical decisions reference
├── eslint.config.js             # ESLint 10 flat configuration
├── index.html                   # SPA HTML shell
├── metadata.json                # App metadata & permissions declaration
├── package.json                 # Scripts and dependencies
├── tsconfig.json                # Strict TypeScript config
└── vite.config.ts               # Vite 6 + Vitest 5 configuration
```

---

## Prerequisites

- **Node.js** `>= 20` (recommended for `@google/genai`, Vite 6, and Vitest 5)
- **npm** (included with Node.js)
- **Google Chrome or Microsoft Edge** recommended for Web Speech API recognition (`SpeechRecognition` is unavailable in Firefox and limited in Safari; typed answers work everywhere)
- **Optional:** A free-tier Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey) to enable AI tutoring, dynamic questions, follow-ups, and AI evaluation

---

## Local Setup

```bash
git clone https://github.com/jahnaviio/AgentHire-AI.git
cd AgentHire-AI
npm install
cp .env.example .env
```

On Windows PowerShell:

```powershell
Copy-Item .env.example .env
```

Open `.env` and optionally add your `GEMINI_API_KEY`. Never commit `.env` (it is already listed in `.gitignore`).

---

## Environment Variables

Reference template from `.env.example`:

| Variable | Default | Required | Description |
|---|---|---|---|
| `GEMINI_API_KEY` | *(empty)* | No | Server-side Gemini API key. When empty, the app runs in built-in mode using the curated question bank and rubric. Never exposed to the browser. |
| `GEMINI_MODEL` | `gemini-2.5-flash` | No | Gemini model identifier used by `server/llm.ts`. |
| `PORT` | `3000` | No | Port for the Express server (serves both API and frontend). |
| `CORS_ORIGINS` | *(empty)* | No | Comma-separated allowed origins when hosting the frontend on a different domain than the API. Leave empty for same-origin hosting. |
| `LLM_TIMEOUT_MS` | `15000` | No | Default timeout in milliseconds for structured Gemini JSON calls. |
| `RATE_LIMIT_PER_MIN` | `120` | No | Maximum `/api/*` requests per IP per minute. |

---

## Running the Application

### Development Mode (API + Vite HMR on one port)

```bash
npm run dev
```

Open `http://localhost:3000`.

### Production Build & Start

On **macOS / Linux**:

```bash
npm run build
npm start
```

On **Windows PowerShell** (`package.json`'s `start` script uses POSIX `NODE_ENV=production` syntax):

```powershell
npm run build
$env:NODE_ENV='production'; npx tsx server/index.ts
```

Open `http://localhost:3000`. The terminal prints whether AI feedback is `ON (gemini-2.5-flash)` or `OFF — using built-in question bank and rubric`.

---

## How to Use AgentHire AI

1. **Create your local profile** — Visit `/` → **Start practising** → enter your name, target role (pick a suggestion or type any custom job title), and experience level.
2. **Explore & practise questions** — Open **Questions** to search and filter 88 curated questions, view key points, sample answers, common mistakes, and likely follow-ups, save/mark questions as practised, check written practice answers, export PDFs, or click **Generate new practice set** (with AI enabled).
3. **Ask the AI Tutor** — Click the floating **`?`** button on any screen (outside a live interview) to ask open-ended technical, coding, CS, AI/ML, SQL, or study questions, choose `Beginner`/`Intermediate`/`Advanced` depth, ask follow-ups, or reset with **Clear**.
4. **Configure a mock interview** — Open **Mock interview** (`/prepare`) to pick role, level, duration (`10`–`30` min), interview type, difficulty, interviewer (`Ira`, `Nick`, or `John & Maya`), optional job description/resume (`.txt`/`.md` or pasted), and whether you want spoken coaching after each answer.
5. **Run the device check** — Allow camera and/or microphone, verify framing and click **Calibrate (look at the screen)**, test the mic meter, click **Play voice test**, and check **I'm wearing headphones** only if wearing headphones. You can also skip devices and type your answers.
6. **Complete the mock interview** — Speak or type naturally. You can press `Space` or **Interrupt** while the interviewer speaks, ask to repeat/clarify/give an example, say *"can I take a moment?"*, pause/resume, skip, or end anytime. Off-topic answers prompt you to answer the question or say you don't know; wrong answers are flagged honestly.
7. **Review & export your report** — Inspect overall score, competency bars, strengths, missed concepts, objective camera/audio observations with evidence and disclaimer, per-question reviews, improvement plan, transcript, and click **Download PDF**.
8. **Track progress & manage privacy** — Visit **History** to review or delete past reports and **Settings** to change preferences, check AI status, download your browser-local data as JSON, or wipe all local data.

---

## API Reference

All API routes are mounted on the Express server under `/api`, validated with Zod, and rate-limited (`RATE_LIMIT_PER_MIN`).

| Method & Path | Purpose | Key Status Codes |
|---|---|---|
| `GET /api/health` | Returns `{ ok: true, ai: boolean }` indicating whether Gemini is configured. | `200` |
| `POST /api/plan` | Generates an `InterviewPlan` for `{ setup, candidateName }` (blends dynamic AI questions + curated bank when AI is on; falls back deterministically). | `200`, `400` |
| `POST /api/turn` | Executes one idempotent interview turn (`turnId`, `setup`, `plan`, `transcript`, `progress`, `utterance`), returning `{ decision, progress, evaluation }`. | `200`, `400` |
| `POST /api/report` | Evaluates remaining/cached answers, runs presentation analysis, and returns `{ report }`. | `200`, `400` |
| `POST /api/assist` | Multi-turn AI tutor / contextual help assistant (`message`, `history`, `context`). Returns `{ reply, mode }` or honest Gemini error status. | `200`, `400`, `429`, `502`, `503`, `504` |
| `POST /api/questions/generate` | Generates a fresh practice set (`role`, `level`, `difficulty`, `interviewType`, `count`, `focus`, `avoid`). Requires Gemini. | `200`, `400`, `502`, `503` |
| `POST /api/practice/evaluate` | Evaluates a single practice answer (`role`, `level`, `item`, `answer`) with AI or built-in rubric fallback. | `200`, `400` |

Invalid JSON returns `400`, oversized bodies (> `3mb`) return `413`, unknown `/api/*` paths return `404`, and unhandled errors return a sanitized `500` without stack traces.

---

## Testing and Quality Checks

Run the full quality gate:

```bash
npm run check
```

Individual commands:

```bash
npm run typecheck   # tsc --noEmit
npm run lint        # eslint .
npm test            # vitest run
npm run build       # vite build -> dist/client
```

### Automated Test Coverage (7 files, 175 tests)
- `tests/shared.test.ts` (74 tests) — role classification, question-bank integrity, intent detection, state machine safety, voice mapping, synthetic landmark head-pose geometry, presentation analysis
- `tests/server.test.ts` (37 tests) — built-in rubric, planning, full simulated interviews (`ira`, `nick`, `panel`), interruptions, idempotency, report generation, mocked AI fallback, help assistant live guard, HTTP API
- `tests/enhancements.test.ts` (30 tests) — general/unlisted chatbot topics, multi-turn history merging, role non-restriction, angle-bracket preservation, typed Gemini error codes, dynamic generation & paraphrase deduplication, off-topic gating, AI verdict/clamping, non-poisoning cache retry, corrupt profile recovery, honest wrong/irrelevant interviewer replies, acronym speech expansion, concurrency & validation
- `tests/session-hook.test.tsx` (14 tests) — full live `useInterviewSession` lifecycle with fake devices (completion, barge-in, repeat, clarify, end-mid-turn, stale reply drop, pause/resume, server failure recovery, typed fallback, silence timeout, unmount cleanup, panel switching)
- `tests/ui.test.tsx` (15 tests) — landing, onboarding, question bank filtering/saving/practice, setup validation, history, report page, settings/privacy, live-interview help guard
- `tests/pdf.test.ts` (4 tests) — ASCII sanitization, multi-page question sheet, practice sheet, report PDF
- `tests/ui-chatbot.test.tsx` (1 test) — `HelpAssistant` error/retry without history pollution, depth selector, clear chat

> **Test isolation:** `tests/setup.ts` sets `process.env.GEMINI_API_KEY = ""` before test modules load (preventing `dotenv` from reading a local `.env` key), so automated tests are deterministic and never spend API quota.

### Verified Live Validation Snapshot
Live integration tests run against `gemini-2.5-flash` confirmed:
- `GET /api/health` returning `{ ok: true, ai: true }`
- General-purpose chatbot and off-role questions (`Python`, `neural networks` as Data Analyst, `MLOps`, `SQL joins` as AI Engineer, `regression vs classification`, `RAG`, `vector database`, `clustering`, `Raft` leader election) + 3-turn follow-up context retention
- Dynamic AI question generation (`mode: "ai"`) for `AI Engineer`, `Data Analyst`, `Software Engineer`, and `/api/questions/generate`
- AI answer evaluation scoring strong paraphrased answers `95`, partial `65`, wrong `0`, and irrelevant `0`
- Live multi-persona responses (`Ira`, `Nick`, `John & Maya`) explicitly flagging wrong answers (`"That's not correct."`) and redirecting unrelated answers instead of using vague acknowledgements

---

## Deployment

AgentHire AI deploys as **one Node.js process** (Express serves both `/api/*` and `dist/client`). Camera, microphone, and speech recognition require **HTTPS** in production (`localhost` is exempt).

### Recommended: Single Node Host (Render, Railway, Fly.io, Cloud Run, VPS)
1. Build command: `npm ci && npm run build`
2. Start command: `npm start`
3. Set `GEMINI_API_KEY` (optional), `GEMINI_MODEL`, and `PORT` if required by the host.

### Separate Frontend + API
Static hosts (e.g., Vercel or Netlify) cannot execute the Express server directly. If hosting separately:
1. Deploy the Express server on a Node.js host and set `CORS_ORIGINS` to your frontend origin.
2. Serve `public/models/` with the frontend bundle and configure `/api/*` rewrites (or point `src/lib/api.ts` at the API base URL).
3. The server is stateless and scales horizontally (small in-memory TTL caches only optimize repeated turns/evaluations).

---

## Security and Privacy

- **Server-side API key:** `GEMINI_API_KEY` is read exclusively in `server/config.ts` and verified absent from `src/`, `shared/`, and built `dist/client/assets/`.
- **HTTP hardening:** `x-powered-by` disabled, Helmet security headers + production CSP enabled, `Permissions-Policy: camera=(self), microphone=(self), geolocation=()`, and `/api` rate limiting.
- **Input validation & sanitization:** All endpoints validate payloads with Zod (`server/schemas.ts`), strip control characters, bound string/array lengths, and cap JSON body size at `3mb`.
- **Prompt-injection mitigation:** Untrusted candidate inputs (answers, resumes, job descriptions) in structured prompts are wrapped with `dataBlock()` (stripping XML-like tags) alongside `SAFETY_RULES`. Conversational tutor inputs use native Gemini `user`/`model` content roles.
- **Sanitized error handling:** Central Express error handler never leaks stack traces or internal errors; Gemini failures return clean typed messages.
- **Browser-local privacy:** Video and microphone audio are analysed in memory only and never recorded or uploaded. No server database exists; user history and profiles stay in browser storage and can be exported or deleted in Settings.

---

## Known Limitations and Potential Improvements

### Known Limitations
- **Automated Chrome UI testing was not executed here** because Chrome remote debugging (`DevToolsActivePort`) was unavailable in the validation environment; physical microphone capture, `SpeechRecognition` accuracy, installed OS voice pronunciation (`A.I. Engineer`), webcam lighting, and mobile layouts should be manually verified in Chrome/Edge.
- **Speech recognition** requires Chrome/Edge and an internet connection (typed fallback works everywhere).
- **Voice barge-in** requires headphones to avoid speaker echo; without headphones, use the **Interrupt** button or `Space`.
- **Head direction is not eye gaze**, and a few degrees of geometric estimation error is normal.
- **Built-in (no-AI) scoring** matches expected-point keywords and cannot verify factual correctness or detect contradictions for arbitrary paraphrased wording.
- **PDF export** uses standard Latin fonts; characters outside Latin-1 appear as `?`.
- **Resume upload** accepts `.txt`/`.md` or pasted text only (no PDF/DOCX parsing).
- **Windows `npm start`** uses POSIX `NODE_ENV=production` syntax; PowerShell users should run `$env:NODE_ENV='production'; npx tsx server/index.ts`.
- **Transient Gemini `503 UNAVAILABLE` spikes** can occur during high upstream demand; AgentHire automatically falls back cleanly without breaking the interview or report.
- **No user accounts:** History is stored per browser/device (use **Download my data** in Settings to back it up).

### Potential Future Improvements
*(Not yet implemented)*
- Cross-platform `start` script compatibility (without adding unnecessary dependencies)
- PDF and DOCX resume parsing
- Unicode font embedding in `jsPDF` for non-Latin scripts
- End-to-end Playwright browser tests covering real-browser navigation and layouts
- Optional cloud sync/authentication if multi-device history is ever required

---

## Author

**Jahnavi**
- GitHub: [@jahnaviio](https://github.com/jahnaviio)
- Repository: [jahnaviio/AgentHire-AI](https://github.com/jahnaviio/AgentHire-AI)

---

## License

No `LICENSE` file is currently included in this repository, and `package.json` is marked `"private": true`. All rights remain with the repository author unless a license is added.
