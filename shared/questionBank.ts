import type { BankQuestion, Category, Difficulty, FamilyId, InterviewType, Level, PlanItem } from "./types";
import { q, SOFTWARE, DATA, ML, INFRA, EMBEDDED, QA } from "./bankTech";
import { DESIGN, PRODUCT, SALES, MARKETING, HR, FINANCE, OPERATIONS, SUPPORT, EDUCATION } from "./bankBiz";

/** Placeholders like [your situation] are deliberate: sample answers never invent achievements. */
export const SHARED: BankQuestion[] = [
  q("sh-1", "Tell me about yourself.", "HR", "easy",
    "Clarity, relevance and how you present your story.",
    ["Brief present: who you are and what you do or study", "Relevant past experience, skills or projects", "Why this role and what you are aiming for", "Concise: about one to two minutes"],
    "I'm [your current role or course], and over the last [time] I've been working on [one or two relevant things]. Before that I [short relevant background]. What I enjoy most is [specific thing], which is why I'm excited about this role — it lets me [what you want to do next].",
    ["Reciting your whole CV", "Personal life with no link to the role", "Going on for more than two or three minutes"],
    ["What would you say is your strongest skill for this role?", "Why are you interested in this position?"]),
  q("sh-2", "Why do you want this role, and why now?", "HR", "easy",
    "Motivation and research.",
    ["Specific reasons tied to the role's work", "Connection to your skills and goals", "Knowledge of the company or domain", "Honest, forward-looking reasons"],
    "I want this role because [specific part of the work] matches [skill or interest of yours]. I've been building that through [specific experience], and I see this as the next step towards [goal]. I also like [specific thing you know about the organisation], and the timing works because [honest reason].",
    ["Generic answers that fit any job", "Only talking about salary or benefits", "Criticising a previous employer"],
    ["What do you know about our company?", "Where do you see yourself in three years?"]),
  q("sh-3", "Tell me about a time you faced a significant challenge and how you handled it.", "Behavioral", "medium",
    "Structured storytelling (situation, task, action, result) and resilience.",
    ["Specific situation with context", "Your task and what was at stake", "Concrete actions you personally took", "Result, ideally with evidence, and what you learned"],
    "In [situation] I was responsible for [task]. The challenge was [obstacle]. I decided to [your action], and I also [second action, e.g. asked for help or reorganised]. As a result, [outcome — only what really happened], and I learned [lesson].",
    ["Speaking in generalities with no real example", "Using 'we' throughout", "No result or lesson"],
    ["What would you do differently?", "What did you learn about yourself?"]),
  q("sh-4", "Describe a disagreement with a teammate or manager. How was it resolved?", "Behavioral", "medium",
    "Collaboration and maturity.",
    ["Neutral description of the disagreement", "Listening to the other view", "Focus on the goal, not the person", "Resolution and relationship afterward"],
    "[Teammate] and I disagreed on [topic] because [reason]. I made sure I understood their reasoning, then explained mine with [evidence]. We agreed to [resolution, e.g. test both or follow the decision-maker], and afterwards we continued working well together.",
    ["Blaming the other person", "Saying you never disagree", "Ending without a resolution"],
    ["What if the other person had not agreed?", "How do you give feedback to a colleague?"]),
  q("sh-5", "Tell me about a time you failed or made a mistake.", "Behavioral", "medium",
    "Accountability and learning.",
    ["A real mistake you own", "Impact and how you responded quickly", "What you changed so it doesn't recur", "No blaming of others"],
    "I once [mistake in a real situation]. I realised [how you noticed] and immediately [action to limit impact] and told [relevant person]. After that I changed [process or habit] so it wouldn't happen again.",
    ["Choosing a fake weakness ('I work too hard')", "Blaming circumstances", "No lesson"],
    ["How did you tell your manager?", "What check do you use now?"]),
  q("sh-6", "Describe a time you had to learn something new quickly.", "Behavioral", "easy",
    "Learning ability and initiative.",
    ["The situation and deadline", "Your learning approach (resources, practice, asking people)", "How you applied it", "Outcome"],
    "When [situation] required me to learn [topic] within [time], I broke it into small parts, used [resources], and practised by [applying it to something real]. I also asked [person] for feedback. By the deadline I could [result], and I still use that approach now.",
    ["Saying 'I learn fast' with no example", "No evidence of applying it"],
    ["How do you stay up to date in your field?", "What are you learning now?"]),
  q("sh-7", "Describe a time you led or took ownership without being asked.", "Leadership", "medium",
    "Initiative and influence.",
    ["Noticing a problem or opportunity", "Taking concrete action and involving others", "How you handled setbacks", "Result and recognition of others' contribution"],
    "I noticed [problem or opportunity] and nobody owned it, so I proposed [idea] to [person] and took responsibility for [specific piece]. I involved [people] and tracked [progress]. The result was [real outcome], and I made sure [others] got credit for their parts.",
    ["Claiming credit for team work", "Describing a title rather than action"],
    ["How did you motivate others?", "What did you learn about leading peers?"]),
  q("sh-8", "How do you handle pressure and tight deadlines?", "HR", "easy",
    "Coping strategies and prioritisation.",
    ["Prioritising and planning", "Communicating early when at risk", "Staying healthy and focused", "A brief real example"],
    "I break the work into priorities, focus on the items with the most impact first, and keep people informed early if a deadline is at risk instead of waiting. In a recent case [short example], which helped me [result]. I also protect time to rest so I can sustain my quality.",
    ["Saying you thrive on pressure without evidence", "Panicking or procrastinating examples"],
    ["Tell me about a time you missed a deadline.", "How do you decide what to drop?"]),
  q("sh-9", "What are your strengths and weaknesses?", "HR", "easy",
    "Self-awareness.",
    ["Strengths relevant to the role with evidence", "A genuine weakness, not a disguised strength", "Steps you are taking to improve", "Honest and brief"],
    "A strength of mine is [skill], for example when [evidence]. A weakness I'm working on is [genuine weakness]; to improve it I [specific actions], and I've already seen [small progress].",
    ["Fake weaknesses", "No evidence for strengths", "A weakness that disqualifies you with no mitigation"],
    ["How do others describe you?", "How did you work on that weakness?"]),
  q("sh-10", "Do you have any questions for us?", "Communication", "easy",
    "Curiosity and preparation.",
    ["Prepared, thoughtful questions", "About the role, team, expectations and growth", "Avoid questions answered on the website", "Avoid starting with pay and leave"],
    "Yes — what would success look like in the first three months? How is the team structured, and who would I work with most? And what are the biggest challenges the team is facing right now?",
    ["Saying 'no questions'", "Only asking about salary and holidays"],
    ["What would you want to learn from us?", "What would make you decline an offer?"]),
  q("sh-11", "How do you explain a complex idea to someone who isn't an expert?", "Communication", "medium",
    "Clarity and audience awareness.",
    ["Start with what the audience cares about", "Use simple words and an analogy", "Break into steps and check understanding", "Avoid jargon"],
    "I begin with why it matters to them, then use plain language and an analogy they know. I break it into small steps, pause to check understanding, and adapt if they look lost. I'd avoid jargon or define it the first time.",
    ["Speaking down to the person", "Using jargon"],
    ["Explain something from your field in thirty seconds.", "What if they still don't understand?"]),
  q("sh-12", "What does a good first 90 days look like for you in this role?", "Leadership", "medium",
    "Planning and realism.",
    ["Learn: people, processes, expectations", "Early contributions that add value", "Build relationships and ask for feedback", "Agree goals with the manager"],
    "In the first month I'd focus on learning — the team, tools and what success looks like — and agree goals with my manager. In the second I'd take on a small piece of real work and ask for feedback. By day ninety I'd aim to own something and have clear next goals.",
    ["Over-promising big changes", "No learning phase"],
    ["Who would you want to meet first?", "How would you ask for feedback?"]),
];

export const BY_FAMILY: Record<FamilyId, BankQuestion[]> = {
  software: SOFTWARE, data: DATA, ml: ML, infra: INFRA, embedded: EMBEDDED, qa: QA,
  design: DESIGN, product: PRODUCT, sales: SALES, marketing: MARKETING, hr: HR, finance: FINANCE,
  operations: OPERATIONS, support: SUPPORT, education: EDUCATION, general: [],
};

export const ROLE_CATEGORIES: Category[] = ["Fundamentals", "Technical knowledge", "Practical application", "Problem solving", "Scenario", "Project", "System design", "Industry", "Advanced"];
export const PEOPLE_CATEGORIES: Category[] = ["Behavioral", "HR", "Communication", "Leadership"];

/** Everything relevant to a role family (role-specific first, then the shared pool). */
export function questionsForFamily(family: FamilyId): BankQuestion[] {
  return [...BY_FAMILY[family], ...SHARED];
}

export function allQuestions(): BankQuestion[] {
  return [...Object.values(BY_FAMILY).flat(), ...SHARED];
}

export function findQuestion(id: string): BankQuestion | undefined {
  return allQuestions().find((x) => x.id === id);
}

export interface QuestionFilter { search?: string; category?: Category | "all"; difficulty?: Difficulty | "all" }

export function filterQuestions(list: BankQuestion[], f: QuestionFilter): BankQuestion[] {
  const s = f.search?.trim().toLowerCase();
  return list.filter((x) => {
    if (f.category && f.category !== "all" && x.category !== f.category) return false;
    if (f.difficulty && f.difficulty !== "all" && x.difficulty !== f.difficulty) return false;
    if (s) {
      const hay = `${x.question} ${x.tests} ${x.category} ${x.keyPoints.join(" ")}`.toLowerCase();
      return s.split(/\s+/).every((w) => hay.includes(w));
    }
    return true;
  });
}

export function categoriesIn(list: BankQuestion[]): Category[] {
  return Array.from(new Set(list.map((x) => x.category)));
}

const DIFF_RANK: Record<Difficulty, number> = { easy: 0, medium: 1, hard: 2 };

export function toPlanItem(x: BankQuestion): PlanItem {
  return { id: x.id, question: x.question, category: x.category, difficulty: x.difficulty, tests: x.tests, keyPoints: x.keyPoints, followUps: x.followUps, source: "bank" };
}

/**
 * Pick questions for an interview from the built-in bank. Deterministic for a given input:
 * type decides the mix of role vs people questions, level/difficulty shapes difficulty.
 */
export function selectInterviewQuestions(opts: { family: FamilyId; type: InterviewType; level: Level; difficulty: Difficulty; count: number }): PlanItem[] {
  const { family, type, level, difficulty, count } = opts;
  const roleQs = BY_FAMILY[family];
  const people = SHARED.filter((x) => PEOPLE_CATEGORIES.includes(x.category) && x.id !== "sh-1" && x.id !== "sh-10");
  const base = Math.max(0, DIFF_RANK[difficulty] + (level === "senior" ? 1 : level === "student" ? -1 : 0));
  const target = Math.min(2, base);
  const sortByFit = (a: BankQuestion, b: BankQuestion) => Math.abs(DIFF_RANK[a.difficulty] - target) - Math.abs(DIFF_RANK[b.difficulty] - target);

  const roleShare = type === "technical" ? 1 : type === "mixed" ? 0.6 : type === "behavioral" ? 0.1 : 0.05;
  const roleCount = family === "general" ? 0 : Math.max(type === "hr" || type === "behavioral" ? 0 : 1, Math.round(count * roleShare));

  const roleChosen = [...roleQs].sort(sortByFit).slice(0, Math.min(roleCount, roleQs.length));
  const peoplePool = type === "technical" ? people.filter((x) => x.category !== "HR") : people;
  const peopleChosen = [...peoplePool].sort(sortByFit).slice(0, Math.max(0, count - roleChosen.length));

  // interleave: role questions and people questions alternate; easier first for warm-up
  const merged: BankQuestion[] = [];
  const r = [...roleChosen].sort((a, b) => DIFF_RANK[a.difficulty] - DIFF_RANK[b.difficulty]);
  const p = [...peopleChosen];
  while (r.length || p.length) {
    if (r.length) merged.push(r.shift()!);
    if (p.length && (merged.length % 2 === 0 || !r.length)) merged.push(p.shift()!);
  }
  const seen = new Set<string>();
  return merged.filter((m) => (seen.has(m.id) ? false : (seen.add(m.id), true))).slice(0, count).map(toPlanItem);
}
