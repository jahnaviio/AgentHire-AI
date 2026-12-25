import { z } from "zod";
import type { BankQuestion, Category, Difficulty, InterviewSetup, InterviewType, Level, PlanItem, RoleProfile } from "../../shared/types";
import { LEVEL_LABELS } from "../../shared/roles";
import { askJson, dataBlock, SAFETY_RULES } from "../llm";
import { isDuplicate, uid } from "./util";

/**
 * QUESTION GENERATION AGENT
 * Contract: (role, profile, level, difficulty, interviewType, context, avoid[]) -> questions | null
 * Returns null when AI is unavailable or fails; callers then use the built-in bank.
 */
const ALLOWED_CATEGORIES: Category[] = [
  "Fundamentals", "Technical knowledge", "Practical application", "Problem solving",
  "Scenario", "Project", "System design", "Behavioral", "HR", "Communication",
  "Leadership", "Industry", "Advanced",
];

function normalizeCategory(raw: string, interviewType: InterviewType): Category {
  const s = raw.trim().toLowerCase();
  const exact = ALLOWED_CATEGORIES.find((c) => c.toLowerCase() === s);
  if (exact) return exact;
  if (/behav|conflict|team/.test(s)) return "Behavioral";
  if (/\bhr\b|culture|motivat|fit/.test(s)) return "HR";
  if (/lead|manage|mentor/.test(s)) return "Leadership";
  if (/comm|stakeholder|explain/.test(s)) return "Communication";
  if (/system|architect|scal|design/.test(s)) return "System design";
  if (/scenario|case|situat/.test(s)) return "Scenario";
  if (/project|portfolio|experience/.test(s)) return "Project";
  if (/problem|debug|algo|dsa/.test(s)) return "Problem solving";
  if (/practic|hand.?on|applied|sql|cod/.test(s)) return "Practical application";
  if (/fundament|basic|core/.test(s)) return "Fundamentals";
  if (/advanc|deep|research/.test(s)) return "Advanced";
  if (/industr|domain|business/.test(s)) return "Industry";
  if (interviewType === "behavioral") return "Behavioral";
  if (interviewType === "hr") return "HR";
  return "Technical knowledge";
}

const GenQ = z.object({
  question: z.string().min(10).max(500),
  category: z.string().min(1).max(60),
  difficulty: z.enum(["easy", "medium", "hard"]),
  tests: z.string().max(300),
  keyPoints: z.array(z.string().max(250)).min(2).max(6),
  sampleAnswer: z.string().max(1800),
  example: z.string().max(600).nullable().optional(),
  mistakes: z.array(z.string().max(250)).max(4),
  followUps: z.array(z.string().max(250)).min(1).max(3),
});
const GenSchema = z.union([
  z.object({ questions: z.array(GenQ).min(1).max(14) }),
  z.array(GenQ).min(1).max(14).transform((questions) => ({ questions })),
]);

const TYPE_GUIDANCE: Record<InterviewType, string> = {
  mixed: "Create a realistic balanced mix: roughly 60% role-specific technical/practical/scenario/problem-solving questions and 40% behavioral/HR/communication questions.",
  technical: "Focus strictly on role-specific Fundamentals, Technical knowledge, Practical application, Problem solving, Scenario, System design, and Project questions.",
  behavioral: "Focus on Behavioral, Leadership, Communication, and workplace Scenario questions requiring real past examples (STAR-style).",
  hr: "Focus on HR, motivation, strengths/weaknesses, culture/team fit, communication, and situational judgment questions.",
};

export async function generateQuestions(args: {
  role: string; profile: RoleProfile; level: Level; difficulty: Difficulty; count: number;
  interviewType?: InterviewType; focus?: string; jobDescription?: string; resumeText?: string; avoid?: string[];
}): Promise<BankQuestion[] | null> {
  const { role, profile, level, difficulty, count, interviewType = "mixed", focus, jobDescription, resumeText, avoid = [] } = args;
  const out = await askJson({
    schema: GenSchema, timeoutMs: 25000,
    system: `You write fresh, realistic interview questions for the role "${role}" (${profile.familyLabel}). ${SAFETY_RULES}
Candidate level: ${LEVEL_LABELS[level]}; target difficulty: ${difficulty}; interview type: ${interviewType}.
${TYPE_GUIDANCE[interviewType]}
Role competencies: ${profile.competencies.map((c) => c.label).join(", ")}.
Requirements:
- Questions must be specific to THIS role (not generic template questions), distinct from each other, and answerable verbally.
- Order questions in a logical progression: warm-up / foundational first, then core practical or scenario questions, then deeper or challenging ones appropriate for ${difficulty} difficulty and ${LEVEL_LABELS[level]} level.
- Use ONLY these exact values for "category": ${ALLOWED_CATEGORIES.join(" | ")}.
- Include realistic follow-ups for each question.
- sampleAnswer must be honest and generic — never invent achievements, numbers or employers; use placeholders such as [your example] where personal experience is needed.
- Return a JSON OBJECT with a top-level "questions" array (not a bare array).`,
    prompt: `Generate ${count} questions.${focus ? ` Focus area: ${focus}.` : ""}
${jobDescription ? `Tailor questions closely to this job description:\n${dataBlock("job_description", jobDescription.slice(0, 4000))}` : ""}
${resumeText ? `Ask specific project/experience questions grounded in this resume where useful:\n${dataBlock("resume", resumeText.slice(0, 5000))}` : ""}
Do not repeat or closely paraphrase these existing questions: ${avoid.slice(0, 35).join(" || ") || "none"}
JSON: {"questions":[{"question":"","category":"${ALLOWED_CATEGORIES.join("|")}","difficulty":"easy|medium|hard","tests":"what the interviewer tests","keyPoints":[""],"sampleAnswer":"","example":"","mistakes":[""],"followUps":[""]}]}`,
  });
  if (!out) return null;
  const seen = [...avoid];
  const result: BankQuestion[] = [];
  for (const g of out.questions) {
    const qText = g.question.trim();
    if (!qText || isDuplicate(qText, seen)) continue;
    seen.push(qText);
    result.push({
      id: `gen-${uid()}`,
      question: qText,
      category: normalizeCategory(g.category, interviewType),
      difficulty: g.difficulty,
      tests: g.tests.trim(),
      keyPoints: g.keyPoints.map((k) => k.trim()).filter(Boolean),
      sampleAnswer: g.sampleAnswer.trim(),
      example: g.example?.trim() || undefined,
      mistakes: g.mistakes.map((m) => m.trim()).filter(Boolean),
      followUps: g.followUps.map((f) => f.trim()).filter(Boolean),
    });
  }
  return result.length ? result.slice(0, count) : null;
}

export const toGeneratedPlanItem = (b: BankQuestion): PlanItem => ({
  id: b.id, question: b.question, category: b.category, difficulty: b.difficulty, tests: b.tests,
  keyPoints: b.keyPoints, followUps: b.followUps, source: "generated",
});

const FollowSchema = z.object({ followUp: z.string().min(8).max(400).nullable() });

/** Generate ONE natural follow-up that probes what the candidate actually said. */
export async function generateFollowUp(args: { item: PlanItem; answer: string; missing: string[]; asked: string[]; setup: InterviewSetup }): Promise<string | null> {
  const out = await askJson({
    schema: FollowSchema, timeoutMs: 10000, retries: 0,
    system: `You are a human interviewer for the role "${args.setup.role}" (${LEVEL_LABELS[args.setup.level]}, ${args.setup.difficulty} difficulty, ${args.setup.type} interview). ${SAFETY_RULES} Ask ONE short, natural spoken follow-up question (max 30 words) that probes something specific the candidate actually said, or tests a gap in the answer. Do not reveal the answer. Do not repeat earlier questions or follow-ups. Return {"followUp": string|null}; null if no follow-up is warranted.`,
    prompt: `Main question: ${args.item.question}\n${dataBlock("candidate_answer", args.answer)}\nPoints not yet covered: ${args.missing.join(" | ") || "none"}\nFollow-ups already asked: ${args.asked.join(" || ") || "none"}`,
  });
  const f = out?.followUp?.trim() ?? null;
  if (!f || isDuplicate(f, [...args.asked, args.item.question])) return null;
  return f;
}
