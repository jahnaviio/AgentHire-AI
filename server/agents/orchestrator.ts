import type { AnswerEvaluation, InterviewPlan, InterviewReport, InterviewSetup, PlanItem, RoleProfile, SessionProgress, TranscriptTurn, TurnDecision } from "../../shared/types";
import { classifyUtterance } from "../../shared/intents";
import { classifyRole } from "../../shared/roles";
import { evaluateAnswer, rubricEvaluate } from "./evaluator";
import { decideTurn } from "./conversation";
import { generateFollowUp } from "./questions";
import { analysePresentation } from "./presentation";
import { generateReport } from "./report";
import { aiEnabled } from "../llm";

/**
 * SESSION ORCHESTRATOR
 * Sequences the other agents for one request, and guarantees:
 *  - idempotency: a retried turn (same turnId) returns the stored result instead of acting twice
 *  - one in-flight computation per turnId (no duplicate/conflicting replies)
 *  - evaluations are cached per (item, answer) so the final report doesn't pay twice
 *  - the server is stateless otherwise: the client sends the session context with every call
 */
class TtlCache<V> {
  private m = new Map<string, { v: V; exp: number }>();
  constructor(private ttlMs: number, private max = 500) {}
  get(k: string): V | undefined { const e = this.m.get(k); if (!e) return; if (e.exp < Date.now()) { this.m.delete(k); return; } return e.v; }
  set(k: string, v: V) { if (this.m.size >= this.max) this.m.delete(this.m.keys().next().value as string); this.m.set(k, { v, exp: Date.now() + this.ttlMs }); }
  clear() { this.m.clear(); }
}

const turnResults = new TtlCache<{ decision: TurnDecision; progress: SessionProgress; evaluation: AnswerEvaluation | null }>(5 * 60_000);
const inflight = new Map<string, Promise<unknown>>();
const evalCache = new TtlCache<AnswerEvaluation>(60 * 60_000, 1000);
export const __clearCaches = () => { turnResults.clear(); evalCache.clear(); inflight.clear(); };

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

/** All candidate speech given for one question (main answer + follow-up answers). */
export function answerTextFor(transcript: TranscriptTurn[], itemId: string): string {
  return transcript.filter((t) => t.speaker === "candidate" && t.kind === "answer" && t.itemId === itemId).map((t) => t.text).join(" ").trim();
}

function safeProfile(plan: InterviewPlan, setup: InterviewSetup): RoleProfile {
  const p = plan?.profile;
  if (p && typeof p.family === "string" && Array.isArray(p.competencies) && typeof p.accuracyLabel === "string") return p;
  return classifyRole(setup.role);
}

async function evaluateItem(item: PlanItem, answer: string, plan: InterviewPlan, setup: InterviewSetup): Promise<AnswerEvaluation> {
  const profile = safeProfile(plan, setup);
  const aiOn = aiEnabled();
  const key = `${item.id}:${hash(answer)}:${aiOn ? "ai" : "bi"}`;
  const hit = evalCache.get(key);
  if (hit) return hit;
  let ev: AnswerEvaluation;
  try {
    ev = await evaluateAnswer({ item, answer, profile, setup });
  } catch (err) {
    console.warn("[orchestrator] evaluator error; falling back to rubric:", err);
    ev = rubricEvaluate(item, answer, profile);
  }
  // Never poison the :ai cache with a transient rubric fallback so later report generation can retry AI.
  if (!aiOn || ev.method === "ai") {
    evalCache.set(key, ev);
  }
  return ev;
}

export interface TurnRequestData { turnId: string; setup: InterviewSetup; candidateName: string; plan: InterviewPlan; transcript: TranscriptTurn[]; progress: SessionProgress; utterance: string | null }

export async function runTurn(req: TurnRequestData) {
  const cached = turnResults.get(req.turnId);
  if (cached) return cached;
  const pending = inflight.get(req.turnId);
  if (pending) return pending as Promise<ReturnType<typeof turnResults.get> & object>;

  const work = (async () => {
    const intent = req.utterance === null ? { intent: "answer" as const, confidence: 1 } : classifyUtterance(req.utterance);
    const item = req.plan.items.find((i) => i.id === req.progress.currentItemId);
    let evaluation: AnswerEvaluation | null = null;
    let generatedFollowUp: string | null = null;

    if (req.utterance !== null && intent.intent === "answer" && item) {
      // cumulative answer for this question = earlier answers (incl. follow-up answers) + this one
      const cumulative = `${answerTextFor(req.transcript, item.id)} ${req.utterance}`.trim();
      const asked = req.progress.askedFollowUps;
      const profile = safeProfile(req.plan, req.setup);
      // Fast local check (<1ms) supplies likely missing points so follow-up generation stays parallel with evaluation.
      const quickMissing = rubricEvaluate(item, cumulative, profile).missing;
      const [ev, fu] = await Promise.all([
        evaluateItem(item, cumulative, req.plan, req.setup),
        aiEnabled()
          ? generateFollowUp({ item, answer: cumulative, missing: quickMissing.length ? quickMissing : item.keyPoints, asked, setup: req.setup }).catch((err) => {
              console.warn("[orchestrator] follow-up generation failed:", err);
              return null;
            })
          : Promise.resolve(null),
      ]);
      evaluation = ev;
      generatedFollowUp = fu;
    }
    const out = await decideTurn({ ...req, utterance: req.utterance, intent, evaluation, generatedFollowUp });
    const result = { decision: out.decision, progress: out.progress, evaluation };
    turnResults.set(req.turnId, result);
    return result;
  })().finally(() => inflight.delete(req.turnId));
  inflight.set(req.turnId, work);
  return work;
}

const emptyEval = (item: PlanItem, answer: string, why: string): AnswerEvaluation => ({
  itemId: item.id, question: item.question, answer, score: null, confidence: "low", method: "rubric", criteria: [],
  explanation: why, strengths: [], missing: item.keyPoints.slice(0, 3), weakReasoning: [], improve: "Try answering this question aloud next time, even if you're unsure.",
  strongerAnswer: `A strong answer would cover: ${item.keyPoints.join("; ")}.`, practice: [`Practise answering: "${item.question}"`], note: "Not scored.",
});

export async function runReport(args: {
  setup: InterviewSetup; candidateName: string; plan: InterviewPlan; transcript: TranscriptTurn[]; durationSec: number;
  presentation: Parameters<typeof analysePresentation>[0]; reportId?: string;
}): Promise<InterviewReport> {
  const askedIds = Array.from(new Set(args.transcript.filter((t) => t.speaker !== "candidate" && t.itemId && ["question", "opening"].includes(t.kind)).map((t) => t.itemId as string)));
  const items = askedIds.map((id) => args.plan.items.find((i) => i.id === id)).filter(Boolean) as PlanItem[];

  // bounded concurrency so a long interview can't flood the model
  const evaluations: AnswerEvaluation[] = [];
  const queue = [...items];
  const worker = async () => {
    for (let it = queue.shift(); it; it = queue.shift()) {
      const answer = answerTextFor(args.transcript, it.id);
      evaluations[items.indexOf(it)] = answer ? await evaluateItem(it, answer, args.plan, args.setup) : emptyEval(it, "", "No answer was given to this question.");
    }
  };
  await Promise.all(Array.from({ length: 3 }, worker));

  const presentation = analysePresentation(args.presentation);
  return generateReport({ ...args, evaluations: evaluations.filter(Boolean), presentation });
}
