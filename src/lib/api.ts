import type { InterviewPlan, InterviewReport, InterviewSetup, SessionProgress, TranscriptTurn, TurnDecision, AnswerEvaluation, BankQuestion } from "../../shared/types";

export class ApiError extends Error {
  constructor(message: string, public status = 0, public code = "network") { super(message); }
}

async function call<T>(path: string, body?: unknown, opts: { timeoutMs?: number; signal?: AbortSignal } = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 30000);
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(path, { method: body === undefined ? "GET" : "POST", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl.signal });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(data?.message || "Something went wrong. Please try again.", res.status, data?.error || "error");
    return data as T;
  } catch (e: any) {
    if (e instanceof ApiError) throw e;
    if (opts.signal?.aborted) throw new ApiError("Cancelled", 0, "cancelled");
    throw new ApiError(e?.name === "AbortError" ? "This is taking longer than expected." : "Can't reach the server. Check your connection.", 0, e?.name === "AbortError" ? "timeout" : "network");
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener("abort", onAbort);
  }
}

export interface TurnResult { decision: TurnDecision; progress: SessionProgress; evaluation: AnswerEvaluation | null }

export const api = {
  health: () => call<{ ok: boolean; ai: boolean }>("/api/health", undefined, { timeoutMs: 6000 }),
  plan: (setup: InterviewSetup, candidateName: string) => call<{ plan: InterviewPlan }>("/api/plan", { setup, candidateName }, { timeoutMs: 40000 }),
  turn: (body: { turnId: string; setup: InterviewSetup; candidateName: string; plan: InterviewPlan; transcript: TranscriptTurn[]; progress: SessionProgress; utterance: string | null }, signal?: AbortSignal) =>
    call<TurnResult>("/api/turn", body, { timeoutMs: 30000, signal }),
  report: (body: unknown) => call<{ report: InterviewReport }>("/api/report", body, { timeoutMs: 90000 }),
  assist: (body: { message: string; history: { role: "user" | "assistant"; text: string }[]; context: unknown }) => call<{ reply: string; mode: "ai" | "built-in" }>("/api/assist", body, { timeoutMs: 35000 }),
  practice: (body: unknown) => call<{ evaluation: AnswerEvaluation }>("/api/practice/evaluate", body, { timeoutMs: 40000 }),
  generateQuestions: (body: unknown) => call<{ questions: BankQuestion[] }>("/api/questions/generate", body, { timeoutMs: 60000 }),
};
