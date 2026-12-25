import type { InterviewPlan, InterviewSetup, PlanItem } from "../../shared/types";
import { classifyRole } from "../../shared/roles";
import { getPersona } from "../../shared/personas";
import { selectInterviewQuestions } from "../../shared/questionBank";
import { aiEnabled } from "../llm";
import { generateQuestions, toGeneratedPlanItem } from "./questions";
import { isDuplicate } from "./util";

/**
 * INTERVIEW PLANNING AGENT
 * Contract: setup -> InterviewPlan (role profile, number of questions, ordered question list, opening).
 * Uses the built-in bank by default; when AI is available AND the interview needs tailoring
 * (job description, resume, a role the bank doesn't cover well) it adds generated questions.
 */
export const QUESTION_COUNT: Record<number, number> = { 10: 4, 15: 6, 20: 8, 30: 11 };

export function openingFor(setup: InterviewSetup, name: string): string {
  const p = getPersona(setup.interviewerId);
  const first = name.split(" ")[0] || "there";
  if (p.id === "panel") return `Hello ${first}, welcome. I'm John, and this is Maya. We'll chat about the ${setup.role} role — a mix of questions about your background and how you approach the work. Take your time, and feel free to ask if anything is unclear.`;
  if (p.id === "nick") return `Hi ${first}, I'm Nick. Thanks for joining. We'll go through some questions for the ${setup.role} role. Think out loud if it helps, and ask me if anything is unclear.`;
  return `Hi ${first}, I'm Ira. It's lovely to meet you. We'll have a relaxed conversation about the ${setup.role} role and your experience. There are no trick questions, and you can ask me to repeat or clarify anything.`;
}

const DIFF_ORDER = { easy: 0, medium: 1, hard: 2 } as const;

export async function planInterview(setup: InterviewSetup, candidateName: string): Promise<InterviewPlan> {
  const profile = classifyRole(setup.role);
  const target = QUESTION_COUNT[setup.durationMin] ?? 6;
  const bankItems: PlanItem[] = selectInterviewQuestions({ family: profile.family, type: setup.type, level: setup.level, difficulty: setup.difficulty, count: target + 3 }); // spare items for adaptivity & fallback
  let items: PlanItem[] = bankItems;
  let mode: InterviewPlan["mode"] = "built-in";

  if (aiEnabled()) {
    // Generate fresh, role/type/level/difficulty-tailored questions (plus JD/resume when supplied).
    // Curated bank questions remain as backups and deterministic fallback if generation fails.
    const needsFullTailoring = Boolean(setup.jobDescription || setup.resumeText) || profile.matchedBy === "fallback";
    const genCount = needsFullTailoring ? Math.max(4, Math.ceil(target * 0.75)) : Math.max(3, Math.ceil(target * 0.6));
    const generated = await generateQuestions({
      role: setup.role,
      profile,
      level: setup.level,
      difficulty: setup.difficulty,
      interviewType: setup.type,
      count: Math.min(12, genCount),
      jobDescription: setup.jobDescription,
      resumeText: setup.resumeText,
      avoid: bankItems.map((i) => i.question),
    });
    if (generated?.length) {
      mode = "ai";
      const gen = generated.map(toGeneratedPlanItem);
      const genQuestions = gen.map((g) => g.question);
      const keepBank = bankItems.filter((i) => !isDuplicate(i.question, genQuestions));
      const merged: PlanItem[] = [];
      const seenTexts: string[] = [];
      const pushUnique = (item: PlanItem) => {
        if (!isDuplicate(item.question, seenTexts)) {
          seenTexts.push(item.question);
          merged.push(item);
        }
      };
      // Interleave generated questions first so fresh AI questions are guaranteed to be asked
      const g = [...gen], b = [...keepBank];
      while (g.length || b.length) {
        if (g.length) pushUnique(g.shift()!);
        if (b.length) pushUnique(b.shift()!);
      }
      // Keep logical difficulty progression (easy warm-up -> medium -> hard)
      items = merged.slice(0, target + 3).sort((a, bItem) => DIFF_ORDER[a.difficulty] - DIFF_ORDER[bItem.difficulty]);
    }
  }
  return { role: setup.role, profile, targetQuestions: target, opening: openingFor(setup, candidateName), items, mode };
}
