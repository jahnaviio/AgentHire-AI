# AgentHire V2 Architecture

AgentHire V2 runs as a single stateless Node.js/Express process serving both the REST API and the Vite-built React SPA. User profile, settings, saved questions, generated custom questions, and interview reports live exclusively in the browser (`localStorage` / `sessionStorage`).

## Multi-Agent Pipeline

All agents live under `server/agents/` with strict Zod-validated inputs/outputs at the HTTP boundary (`server/schemas.ts`).

| Agent | File | Responsibility | Fallback (no AI / outage) |
|---|---|---|---|
| Planning Agent | `server/agents/planner.ts` | Classifies role, computes target question count, generates fresh role/type/level/difficulty-tailored questions (plus JD/resume when provided), merges with bank items, orders `easy -> medium -> hard`. | Curated bank via `selectInterviewQuestions()` |
| Question Generation Agent | `server/agents/questions.ts` | Generates structured questions (`generateQuestions`) and context-aware follow-ups (`generateFollowUp`) with duplicate/paraphrase detection (`isDuplicate`). | Returns `null`; callers use curated bank |
| Conversation Agent | `server/agents/conversation.ts` | Deterministic, loop-proof turn policy (max repeats, max follow-up depth, never repeats questions/follow-ups, handles barge-in/clarify/pause/skip/don't-know/end). Uses Gemini only to phrase spoken explanations/hints. | Built-in interviewer wording |
| Answer Evaluation Agent | `server/agents/evaluator.ts` | Rubric-based AI scoring accepting paraphrased/alternative valid answers, classifying `correct` / `partially_correct` / `incorrect` / `irrelevant` / `unclear`, clamping scores `[0, 100]`, reporting missing points, weak reasoning, and uncertainty. | Deterministic keyword-coverage rubric with off-topic gating (capped at 90, labelled as an estimate) |
| Presentation Analysis Agent | `server/agents/presentation.ts` + `shared/presentation.ts` | Turns measured camera head-pose/framing samples and mic/transcript metrics into evidence-backed observations with an explicit non-psychological disclaimer. | Fully deterministic & local |
| Report Generation Agent | `server/agents/report.ts` | Aggregates actual scored evaluations deterministically (overall score, competency groups, strengths, gaps, communication cues) and optionally drafts personalized improvement plan wording with Gemini. | Deterministic plan from weakest competencies |
| General-Purpose AI Tutor & Help Assistant | `server/agents/assistant.ts` | Multi-turn Gemini chat in plain text/markdown mode (`askText`) covering any technical/CS/AI/ML/general topic at beginner/intermediate/advanced depth, with role framing that never restricts off-role questions. Strictly refuses answer-seeking queries during an active live interview (hints off) before calling any model. | Built-in question-note helper and honest message when `GEMINI_API_KEY` is unset; typed HTTP error codes (`429`/`502`/`503`/`504`) when Gemini fails |
| Session Orchestrator | `server/agents/orchestrator.ts` | Coordinates agents per turn/report with `turnId` idempotency, in-flight deduplication, parallel follow-up generation using fast rubric-derived missing points, safe profile recovery, per-item fault isolation, and cache safety (transient rubric fallbacks are never cached under the `:ai` key). | Safe fallback per agent |

## Gemini Integration (`server/llm.ts`)

- **Key security**: `GEMINI_API_KEY` is read strictly on the server from `.env` / environment variables and never exposed to the browser bundle.
- **Two modes**:
  - `askJson()`: structured JSON generation (`responseMimeType: "application/json"`) validated with Zod, with timeout (`AbortController`) and bounded retries. Returns `null` on any failure so callers fall back deterministically.
  - `askText()`: plain multi-turn conversational generation (`contents` array with normalized `user`/`model` turns, no forced JSON wrapping) so code blocks, angle brackets (`<vector>`, `<div>`), comparisons, and long explanations never break JSON parsing. Returns a typed error reason (`timeout`, `rate_limited`, `auth_error`, `network_error`, `empty_response`, `api_error`, `not_configured`).
- **Prompt-injection defense**: Untrusted user inputs (answers, resumes, job descriptions) in structured prompts are wrapped with `dataBlock()` (stripping XML-like tags) and accompanied by `SAFETY_RULES`. Chatbot messages use native Gemini `user`/`model` content roles rather than XML-escaped strings.

## Environment Variables

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | *(empty)* | Optional server-side Gemini API key enabling AI tutoring, dynamic question generation, follow-ups, AI answer evaluation, and personalized report plans. |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model ID used by the server. |
| `PORT` | `3000` | HTTP server port. |
| `CORS_ORIGINS` | *(empty)* | Comma-separated origins allowed when frontend and API are hosted separately. Empty = same-origin only. |
| `LLM_TIMEOUT_MS` | `15000` | Default timeout (ms) for structured Gemini requests. |
| `RATE_LIMIT_PER_MIN` | `120` | Per-IP rate limit on `/api/*`. |

## Session State Machine & Safety

`shared/sessionMachine.ts` enforces one active phase at a time (`ready -> checking_devices -> starting -> interviewer_speaking <-> candidate_turn -> processing -> ending -> evaluating -> completed/failed`). Every async call carries the session `epoch` and `turn` number; ending, pausing, or unmounting increments the epoch and cancels speech synthesis, speech recognition, in-flight fetches, timers, vision analysis, and media tracks.

## Key Technical Decisions

1. **Plain-text multi-turn Gemini for chat** instead of JSON-wrapped replies, avoiding JSON escaping failures on code snippets and supporting natural follow-ups.
2. **Dynamic question generation for all roles when AI is enabled** (not only custom roles/JD/resume), paired with `easy -> medium -> hard` progression and curated bank fallback.
3. **Cache poisoning prevention**: when AI is enabled, fallback rubric evaluations are never cached under the `:ai` key so final report generation can retry Gemini if a transient outage clears.
4. **Honest chatbot error handling**: when `GEMINI_API_KEY` is configured and Gemini fails, `/api/assist` returns the real HTTP error status (`429`/`502`/`503`/`504`) and the UI displays a Retry button without polluting subsequent conversation history.
5. **Off-topic gating in deterministic rubric**: prevents zero-coverage irrelevant answers from earning free structure/example/clarity points.
6. **Measured-only presentation feedback**: camera head pose (via `@vladmandic/face-api` models shipped locally in `public/models`) and mic/transcript indicators never make claims about emotion, confidence, honesty, or personality.
