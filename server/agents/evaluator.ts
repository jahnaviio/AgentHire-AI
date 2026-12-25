import { z } from "zod";
import type { AnswerEvaluation, CriterionScore, InterviewSetup, PlanItem, RoleProfile } from "../../shared/types";
import { findQuestion } from "../../shared/questionBank";
import { LEVEL_LABELS } from "../../shared/roles";
import { askJson, dataBlock, SAFETY_RULES } from "../llm";
import { clip, tokens, words } from "./util";

/**
 * ANSWER EVALUATION AGENT
 * Contract: (item, answer, role profile, setup) -> AnswerEvaluation
 * Two engines behind the same contract:
 *  - "ai": rubric-based judgement by the language model (validated JSON)
 *  - "rubric": transparent keyword-coverage rubric used when AI is unavailable or fails.
 * The rubric engine never uses answer length as a quality signal (length only gates "too short to assess")
 * and says so, because it cannot verify correctness of a paraphrased answer.
 */

const BEHAVIOURAL = new Set(["Behavioral", "HR", "Leadership", "Communication"]);
const CONNECTORS = /\b(because|therefore|so that|as a result|trade-?off|however|which means|for this reason|depends on|in order to|first|second|then|finally|on the other hand|instead of)\b/gi;
const EXAMPLE_CUES = /\b(for example|for instance|such as|in my (project|last|previous|internship|role|team)|when i|i once|i worked|i built|i used|in one case|at my|during my)\b/i;
const STAR = { situation: /\b(situation|when|at the time|we were|there was|project|team|context)\b/i, task: /\b(my (task|role|responsibility)|i was (responsible|asked|assigned)|needed to|had to|goal)\b/i, action: /\b(i (decided|created|built|led|organised|organized|talked|asked|proposed|implemented|set up|started|wrote|analysed|analyzed|fixed|planned|called|spoke))\b/i, result: /\b(result|outcome|as a result|ended up|achieved|improved|reduced|learned|learnt|resolved|delivered|successful)\b/i };

function coverageOf(point: string, answerStems: Set<string>): number {
  const pts = Array.from(new Set(tokens(point)));
  if (!pts.length) return 0;
  const hit = pts.filter((p) => answerStems.has(p)).length;
  return hit / pts.length;
}

export function rubricEvaluate(item: PlanItem, answer: string, profile: RoleProfile, referenceAnswer?: string): AnswerEvaluation {
  const n = words(answer);
  const base: Omit<AnswerEvaluation, "score" | "confidence" | "criteria" | "explanation" | "strengths" | "missing" | "weakReasoning" | "improve" | "practice"> = {
    itemId: item.id, question: item.question, answer, method: "rubric",
    strongerAnswer: referenceAnswer ?? `A strong answer would cover: ${item.keyPoints.join("; ")}.`,
  };

  if (n < 8) {
    return {
      ...base, score: null, confidence: "low", criteria: [],
      explanation: n === 0 ? "No answer was given to this question." : "The answer was too brief to assess fairly.",
      strengths: [], missing: item.keyPoints.slice(0, 3), weakReasoning: [],
      improve: "Aim to answer in a few clear sentences: give your main point, a reason, and an example.",
      practice: [`Practise answering: "${item.question}"`],
      note: "Not scored.",
    };
  }

  const stems = new Set(tokens(answer));
  const cov = item.keyPoints.map((kp) => ({ kp, c: coverageOf(kp, stems) }));
  const covered = cov.filter((x) => x.c >= 0.45);
  const partial = cov.filter((x) => x.c >= 0.25 && x.c < 0.45);
  const missing = cov.filter((x) => x.c < 0.25).map((x) => x.kp);
  const coverage = item.keyPoints.length ? (covered.length + 0.5 * partial.length) / item.keyPoints.length : 0;

  const qStems = new Set([...tokens(item.question), ...tokens(item.tests)]);
  const relevantHits = [...stems].filter((s) => qStems.has(s) || cov.some((x) => tokens(x.kp).includes(s))).length;
  const relevance = Math.min(1, relevantHits / 4);

  const behavioural = BEHAVIOURAL.has(item.category);
  let structure: number;
  if (behavioural) {
    structure = Object.values(STAR).filter((re) => re.test(answer)).length / 4;
  } else {
    const conns = (answer.match(CONNECTORS) ?? []).length;
    structure = Math.min(1, conns / 3);
  }
  const hasExample = EXAMPLE_CUES.test(answer);
  const application = hasExample ? 1 : 0.2;
  const sentences = answer.split(/[.!?]+/).filter((x) => x.trim().length > 3).length;
  const clarity = n > 220 ? 0.6 : sentences >= 2 ? 1 : 0.6; // very long, unbroken answers are harder to follow

  const rawBase = 0.5 * coverage + 0.15 * relevance + 0.15 * structure + 0.12 * application + 0.08 * clarity;
  // Off-topic / zero-coverage answers must not earn free structure, example, or clarity marks.
  // If relevance to the question itself is high (>= 0.5) despite 0 keyword hits, dampen less harshly
  // because the candidate may have used valid paraphrased terminology.
  const topicFactor = coverage === 0 && relevance < 0.25 ? 0.2 : coverage === 0 && relevance < 0.5 ? 0.35 : coverage === 0 ? 0.5 : relevance < 0.25 && coverage < 0.25 ? 0.6 : 1;
  const raw = rawBase * topicFactor;
  // Cap: without a language model we cannot verify correctness, so we never award top marks.
  const score = Math.round(Math.min(0.9, raw) * 100);
  const confidence: AnswerEvaluation["confidence"] = coverage > 0.6 || (coverage < 0.15 && relevance < 0.25) ? "medium" : "low";
  const statusLabel = coverage === 0 && relevance < 0.25
    ? "This appears off-topic relative to the expected points."
    : coverage >= 0.7
      ? "Most expected points were touched on."
      : coverage >= 0.3
        ? "This covers part of what interviewers look for, with some gaps."
        : "Few expected points matched by keyword.";

  const c = (key: string, label: string, v: number, comment: string): CriterionScore => ({ key, label, score: Math.round(v * 5 * 10) / 10, comment });
  const criteria: CriterionScore[] = [
    c("accuracy", profile.accuracyLabel, coverage, `${covered.length} of ${item.keyPoints.length} expected points clearly covered${partial.length ? `, ${partial.length} partly` : ""}.`),
    c("relevance", "Relevance to the question", relevance, relevance > 0.6 ? "Your answer stayed on topic." : "Try to connect each point directly to what was asked."),
    c("structure", behavioural ? "Story structure (situation, action, result)" : "Reasoning & structure", structure, structure > 0.6 ? "Your answer had a clear line of reasoning." : behavioural ? "Add the missing parts of the story: situation, your action and the result." : "Explain your reasoning with 'because' and 'so that' links."),
    c("application", "Examples & practical application", application, hasExample ? "You supported your answer with an example." : "Add a concrete example from your own work or study."),
    c("clarity", "Clarity", clarity, clarity < 1 ? "Break the answer into shorter, clearer sentences." : "Clear and easy to follow."),
  ];

  const strengths: string[] = [];
  covered.slice(0, 3).forEach((x) => strengths.push(`Covered: ${x.kp.charAt(0).toLowerCase()}${x.kp.slice(1)}`));
  if (hasExample && topicFactor === 1) strengths.push("Used an example to support your answer.");
  if (behavioural && structure >= 0.75 && topicFactor === 1) strengths.push("Told a well-structured story.");

  const improve = missing.length
    ? `Try to also address: ${missing.slice(0, 2).map((m) => m.charAt(0).toLowerCase() + m.slice(1)).join("; ")}.`
    : "Good coverage — now focus on adding depth and a concrete example.";

  return {
    ...base, score, confidence, criteria,
    explanation: `${statusLabel} Estimated from expected-point coverage (${covered.length}/${item.keyPoints.length}), relevance, structure, and whether an example was included.`,
    strengths, missing, weakReasoning: [], improve,
    practice: missing.slice(0, 3).map((m) => `Practise explaining: ${m}`),
    note: "Built-in estimate: it matches your words against expected points, so a correct answer phrased very differently may score lower, and it cannot check whether a statement is actually correct or detect contradictions. Turn on AI feedback for a deeper review.",
  };
}

const AiEval = z.object({
  verdict: z.enum(["correct", "partially_correct", "incorrect", "irrelevant", "unclear"]).nullable().optional(),
  score: z.number().min(0).max(100).nullable(),
  confidence: z.enum(["low", "medium", "high"]),
  criteria: z.array(z.object({ key: z.string(), label: z.string(), score: z.number().min(0).max(5), comment: z.string() })).max(8),
  explanation: z.string(), strengths: z.array(z.string()).max(6), missing: z.array(z.string()).max(6),
  weakReasoning: z.array(z.string()).max(5), improve: z.string(), strongerAnswer: z.string(), practice: z.array(z.string()).max(5),
  uncertainty: z.string().nullable().optional(),
});

const VERDICT_LABEL: Record<NonNullable<z.infer<typeof AiEval>["verdict"]>, string> = {
  correct: "Assessment: Correct.",
  partially_correct: "Assessment: Partially correct.",
  incorrect: "Assessment: Incorrect.",
  irrelevant: "Assessment: Off-topic / irrelevant.",
  unclear: "Assessment: Unclear / too ambiguous.",
};

export async function evaluateAnswer(args: { item: PlanItem; answer: string; profile: RoleProfile; setup: InterviewSetup }): Promise<AnswerEvaluation> {
  const { item, answer, profile, setup } = args;
  const ref = findQuestion(item.id);
  const fallback = rubricEvaluate(item, answer, profile, ref?.sampleAnswer);
  if (words(answer) < 8) return fallback; // nothing to judge; don't spend a model call

  const ai = await askJson({
    schema: AiEval,
    system: `You are a fair, rigorous interviewer and assessor for the role "${setup.role}" (${profile.familyLabel}). Candidate level: ${LEVEL_LABELS[setup.level]}. Question difficulty: ${item.difficulty}. ${SAFETY_RULES}
Assess ONLY against this role, question, and level. Rubric priorities: ${profile.competencies.map((c) => `${c.label} (${c.weight}%)`).join(", ")}.
Evaluation standards:
- Judge correctness, relevance, completeness, and conceptual understanding — NOT length or exact wording.
- Accept valid alternative explanations, analogies, and paraphrased answers even if they don't copy the reference key points word-for-word.
- Classify "verdict" as one of: "correct", "partially_correct", "incorrect", "irrelevant", "unclear".
- Penalize factual mistakes, misleading claims, and verbose off-topic answers. Long irrelevant answers must receive low scores (0-14).
- Consistent scoring anchors: 90-100 = accurate, complete, and well-reasoned; 70-89 = solid core understanding with minor gaps; 45-69 = partially correct with notable missing concepts or imprecise reasoning; 15-44 = mostly incorrect, confused, or very incomplete; 0-14 = wrong, contradictory, or irrelevant; null = genuinely unassessable.
- If uncertain or the answer is ambiguous, lower "confidence" to "low" and explain why in "uncertainty".
- Explicitly list missing important concepts in "missing" and any factual errors or flawed logic in "weakReasoning".
- In "strongerAnswer", write a clear example of a stronger answer using honest, generic content — use placeholders like [your example] where personal experience is needed; never invent numbers, achievements, or employers.
Return JSON only.`,
    prompt: `Question: ${item.question}
Category: ${item.category} | Difficulty: ${item.difficulty}
What the question tests: ${item.tests}
Reference key points (non-exhaustive — valid alternatives are allowed): ${item.keyPoints.join(" | ") || "none"}
${dataBlock("candidate_answer", answer)}

Return JSON: {"score":0-100|null,"verdict":"correct|partially_correct|incorrect|irrelevant|unclear","confidence":"low|medium|high","criteria":[{"key":"accuracy|relevance|structure|application|clarity","label":"role-specific label, e.g. ${profile.accuracyLabel}","score":0-5,"comment":"..."}],"explanation":"why this score","strengths":[],"missing":[],"weakReasoning":["incorrect or weak reasoning, if any"],"improve":"how to improve","strongerAnswer":"...","practice":["follow-up practice"],"uncertainty":"optional"}`,
  });

  if (!ai) return { ...fallback, note: `${fallback.note ?? ""}`.trim() };
  const prefix = ai.verdict && !/assessment:|correct|incorrect|irrelevant|unclear/i.test(ai.explanation.slice(0, 30))
    ? `${VERDICT_LABEL[ai.verdict]} `
    : "";
  return {
    itemId: item.id, question: item.question, answer, method: "ai",
    score: ai.score === null ? null : Math.max(0, Math.min(100, Math.round(ai.score))), confidence: ai.confidence,
    criteria: ai.criteria.map((x) => ({ ...x, score: Math.max(0, Math.min(5, Math.round(x.score * 10) / 10)) })),
    explanation: clip(`${prefix}${ai.explanation}`, 600), strengths: ai.strengths, missing: ai.missing, weakReasoning: ai.weakReasoning,
    improve: clip(ai.improve, 500), strongerAnswer: clip(ai.strongerAnswer, 1500), practice: ai.practice,
    note: ai.uncertainty || (ai.confidence === "low" ? "The reviewer was not fully certain about this assessment." : undefined),
  };
}
