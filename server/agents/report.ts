import { z } from "zod";
import type { AnswerEvaluation, Category, InterviewPlan, InterviewReport, InterviewSetup, PresentationReport, TranscriptTurn } from "../../shared/types";
import { getPersona } from "../../shared/personas";
import { askJson, SAFETY_RULES } from "../llm";
import { clip } from "./util";

/**
 * REPORT GENERATION AGENT
 * Contract: (setup, plan, transcript, evaluations, presentation) -> InterviewReport
 * Aggregation is deterministic (so numbers always trace back to evaluations);
 * AI, when available, only writes the personalised improvement plan wording.
 */
const GROUPS: { label: string; cats: Category[] }[] = [
  { label: "Role knowledge", cats: ["Fundamentals", "Technical knowledge", "Advanced", "Industry"] },
  { label: "Practical problem solving", cats: ["Practical application", "Problem solving", "Scenario", "System design", "Project"] },
  { label: "Behaviour & teamwork", cats: ["Behavioral", "Leadership", "HR"] },
  { label: "Communication", cats: ["Communication"] },
];

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
const uniq = <T,>(xs: T[]) => Array.from(new Set(xs));

const PlanSchema = z.object({ improvementPlan: z.array(z.object({ title: z.string().max(80), detail: z.string().max(400) })).min(2).max(5), nextPractice: z.array(z.string().max(160)).max(6) });

function readiness(overall: number | null, answered: number): string {
  if (overall === null || answered === 0) return "Not enough answers were given to assess your readiness. Try another session and aim to answer each question out loud.";
  const note = " This is a practice score based on this one session, not a prediction of any hiring decision.";
  if (overall >= 75) return `Strong showing in this session — your answers covered most of what interviewers look for.${note}`;
  if (overall >= 55) return `You're getting there. The foundations are present; focused practice on the gaps below should lift your answers.${note}`;
  return `There's clear room to grow. Use the plan below and revisit the question bank before your next attempt.${note}`;
}

export async function generateReport(args: {
  setup: InterviewSetup; plan: InterviewPlan; candidateName: string; transcript: TranscriptTurn[];
  evaluations: AnswerEvaluation[]; presentation: PresentationReport; durationSec: number; reportId?: string;
}): Promise<InterviewReport> {
  const { setup, plan, evaluations, presentation } = args;
  const scored = evaluations.filter((e) => e.score !== null) as (AnswerEvaluation & { score: number })[];
  const overall = avg(scored.map((e) => e.score));
  const catOf = (id: string) => plan.items.find((i) => i.id === id)?.category;

  const competencyScores = GROUPS.map((g) => ({ label: g.label, score: avg(scored.filter((e) => { const c = catOf(e.itemId); return c && g.cats.includes(c); }).map((e) => e.score)) })).filter((g) => g.score !== null);

  const strengths = uniq(scored.sort((a, b) => b.score - a.score).flatMap((e) => e.strengths)).slice(0, 6);
  const missed = uniq(evaluations.flatMap((e) => e.missing)).slice(0, 8);
  const improvements = uniq([...evaluations.filter((e) => e.score !== null && e.score < 70).map((e) => e.improve), ...evaluations.flatMap((e) => e.weakReasoning)]).filter(Boolean).slice(0, 6);
  const communication: string[] = presentation.observations.filter((o) => ["Speaking pace", "Filler words", "Pauses", "Voice level"].includes(o.area)).map((o) => `${o.text} (${o.evidence})`);
  const answeredCount = evaluations.filter((e) => e.answer.trim().length > 0).length;
  if (answeredCount < evaluations.length) communication.push(`${evaluations.length - answeredCount} question${evaluations.length - answeredCount > 1 ? "s were" : " was"} skipped or left unanswered.`);

  // deterministic plan from weakest areas
  const weakest = [...competencyScores].sort((a, b) => (a.score ?? 0) - (b.score ?? 0)).slice(0, 2);
  const fallbackPlan = [
    ...weakest.map((w) => ({ title: `Strengthen: ${w.label}`, detail: `This was your lowest area in this session (${w.score}/100). Revisit the matching questions in the question bank and practise answering them aloud, then compare with the sample answers.` })),
    ...(missed.length ? [{ title: "Close the gaps in your answers", detail: `Concepts that came up but weren't covered: ${missed.slice(0, 3).join("; ")}.` }] : []),
    { title: "Practise out loud", detail: "Record yourself answering one question a day. Structure each answer as: main point, reason, example." },
  ].slice(0, 4);
  const fallbackNext = [...weakest.map((w) => `${w.label} questions for ${setup.role}`), "Behavioural stories: one example each for challenge, teamwork and learning"].slice(0, 4);

  const ai = scored.length ? await askJson({
    schema: PlanSchema, timeoutMs: 15000, retries: 0,
    system: `You are a supportive interview coach. ${SAFETY_RULES} Using ONLY the evaluation summary, write a short personalised improvement plan for a ${setup.role} candidate. Be specific and practical, no invented facts. Return JSON only.`,
    prompt: `Scores by area: ${JSON.stringify(competencyScores)}\nStrengths: ${strengths.join(" | ")}\nMissed points: ${missed.join(" | ")}\nImprovement notes: ${improvements.join(" | ")}\nJSON: {"improvementPlan":[{"title":"","detail":""}],"nextPractice":[""]}`,
  }) : null;

  return {
    id: args.reportId ?? `r-${Date.now().toString(36)}`,
    candidate: args.candidateName, role: setup.role, level: setup.level, interviewer: getPersona(setup.interviewerId).name,
    type: setup.type, date: new Date().toISOString(), durationSec: Math.round(args.durationSec), setup,
    transcript: args.transcript, evaluations, overall, readiness: readiness(overall, scored.length),
    competencyScores, strengths, improvements, missedConcepts: missed, communication, presentation,
    improvementPlan: ai?.improvementPlan ?? fallbackPlan, nextPractice: ai?.nextPractice ?? fallbackNext,
    mode: plan.mode === "ai" || evaluations.some((e) => e.method === "ai") ? "ai" : "built-in",
    notes: [
      ...(evaluations.some((e) => e.method === "rubric") ? ["Some or all answers were scored with the built-in keyword rubric, which is an estimate. Enable AI feedback for a deeper review."] : []),
      ...(scored.length < evaluations.length ? ["Unanswered or very short answers were not scored and are excluded from the overall result."] : []),
    ].map((n) => clip(n, 300)),
  };
}
