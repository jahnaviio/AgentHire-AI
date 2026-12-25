import { z } from "zod";
import type { AnswerEvaluation, DecisionAction, InterviewPlan, InterviewSetup, IntentResult, PlanItem, SessionProgress, SpeakerId, SpeakLine, TranscriptTurn, TurnDecision } from "../../shared/types";
import { getPersona, otherSpeaker, speakerForCategory, SPEAKERS } from "../../shared/personas";
import { askJson, dataBlock, SAFETY_RULES } from "../llm";
import { isDuplicate, lowerFirst, words } from "./util";

/**
 * CONVERSATION AGENT
 * Contract: (plan, transcript, progress, utterance, intent, evaluation?, followUp?) -> TurnDecision + new progress
 * The *policy* (what to do next) is deterministic and loop-proof:
 *   - max follow-ups per question, never repeats a question or follow-up, always progresses
 *   - interruptions (repeat / clarify / think / permission / correction / skip / don't know) never count as answers
 * The model is only used to phrase explanations; every path has a built-in wording.
 */
const RANK = { easy: 0, medium: 1, hard: 2 } as const;
const MAX_REPEATS = 3;

export interface TurnInput {
  setup: InterviewSetup; plan: InterviewPlan; candidateName: string;
  transcript: TranscriptTurn[]; progress: SessionProgress;
  utterance: string | null; intent: IntentResult;
  evaluation?: AnswerEvaluation | null; generatedFollowUp?: string | null;
}
export interface TurnOutput { decision: TurnDecision; progress: SessionProgress }

const line = (speaker: SpeakerId, text: string): SpeakLine => ({ speaker, text });
const pickBy = <T,>(arr: T[], n: number) => arr[Math.abs(n) % arr.length];

function currentItem(inp: TurnInput): PlanItem | undefined { return inp.plan.items.find((i) => i.id === inp.progress.currentItemId); }

function speakerOfItem(inp: TurnInput, itemId: string | null): SpeakerId {
  const persona = getPersona(inp.setup.interviewerId);
  for (let i = inp.transcript.length - 1; i >= 0; i--) {
    const t = inp.transcript[i];
    if (t.speaker !== "candidate" && (!itemId || t.itemId === itemId) && persona.speakers.includes(t.speaker as SpeakerId)) return t.speaker as SpeakerId;
  }
  return persona.lead;
}

const ACKS: Record<string, string[]> = {
  ira: ["Thank you, that's a good answer.", "Good, thank you.", "Thank you — that covers it well."],
  nick: ["That's correct, thank you.", "Good answer.", "Thank you, that's solid."],
  john: ["Thank you, that's a good answer.", "Good, thank you.", "That's correct."],
  maya: ["Thank you, that's a good answer.", "Good, thank you.", "Thanks — well explained."],
};

function classifyEvalOutcome(ev: AnswerEvaluation | null | undefined): "none" | "irrelevant" | "incorrect" | "partial" | "correct" {
  if (!ev || ev.score === null) return "none";
  const text = `${ev.explanation} ${ev.weakReasoning.join(" ")}`;
  if (/assessment:\s*off-topic|completely irrelevant|entirely unrelated|appears off-topic|unrelated to the question/i.test(text)) return "irrelevant";
  if (/assessment:\s*incorrect/i.test(ev.explanation) || ev.score < 40) return "incorrect";
  if (/assessment:\s*partially correct/i.test(ev.explanation) || ev.score < 70) return "partial";
  return "correct";
}

function neutralAckFor(ev: AnswerEvaluation | null | undefined, prevSpeaker: SpeakerId, index: number): string {
  const outcome = classifyEvalOutcome(ev);
  if (outcome === "none") return "I didn't catch enough of an answer to assess that.";
  if (outcome === "irrelevant") return "That still didn't answer the question — it's okay to say if you don't know.";
  if (outcome === "incorrect") return "That's not correct.";
  if (outcome === "partial") return "That's partially correct, though a few key points were missing.";
  return pickBy(ACKS[prevSpeaker] ?? ACKS.ira, index);
}

function coachingRemark(ev: AnswerEvaluation | null | undefined): string {
  const outcome = classifyEvalOutcome(ev);
  if (outcome === "none" || !ev) return "I didn't catch enough of an answer to assess that.";
  if (outcome === "irrelevant") return `That doesn't answer the question I asked. If you aren't sure, just say you don't know. ${ev.improve}`;
  if (outcome === "correct") return `That's correct — that was a solid answer${ev.strengths[0] ? ` (${lowerFirst(ev.strengths[0]).replace(/^covered: /, "you covered ")})` : ""}.`;
  if (outcome === "partial") return `That's a reasonable start, though partially correct. ${ev.improve}`;
  return `That is not correct — there's room to build on that. ${ev.improve}`;
}

function pickNextItem(inp: TurnInput): PlanItem | null {
  const asked = new Set(inp.progress.askedItemIds);
  const remaining = inp.plan.items.filter((i) => !asked.has(i.id));
  if (!remaining.length) return null;
  const recent = inp.progress.scores.slice(-2);
  const avg = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : null;
  const base = RANK[inp.setup.difficulty] + (inp.setup.level === "senior" ? 1 : inp.setup.level === "student" ? -1 : 0);
  const target = Math.max(0, Math.min(2, base + (avg === null ? 0 : avg >= 80 ? 1 : avg < 50 ? -1 : 0)));
  const askedTexts = inp.transcript.filter((t) => t.speaker !== "candidate").map((t) => t.text);
  const ok = remaining.filter((i) => !isDuplicate(i.question, askedTexts));
  const pool = ok.length ? ok : remaining;
  // closest to target difficulty; ties keep plan order (stable sort)
  return [...pool].sort((a, b) => Math.abs(RANK[a.difficulty] - target) - Math.abs(RANK[b.difficulty] - target))[0];
}

function closing(inp: TurnInput): SpeakLine[] {
  const persona = getPersona(inp.setup.interviewerId);
  const first = inp.candidateName.split(" ")[0] || "there";
  if (persona.id === "panel") return [line("maya", `That brings us to the end of our time, ${first}. Thank you for the conversation.`), line("john", "Thanks for your time. We'll put your feedback together now.")];
  if (persona.id === "nick") return [line("nick", `That's all my questions, ${first}. Thanks for your time — I'll put your feedback together now.`)];
  return [line("ira", `That's everything from me, ${first}. Thank you so much for talking with me today. Let me prepare your feedback.`)];
}

function advance(inp: TurnInput, lead: string, progress: SessionProgress, action: DecisionAction, skippedItemId?: string): TurnOutput {
  const persona = getPersona(inp.setup.interviewerId);
  const timeUp = inp.progress.elapsedSec >= inp.setup.durationMin * 60;
  const enough = progress.askedItemIds.length >= inp.plan.targetQuestions;
  const next = timeUp || enough ? null : pickNextItem({ ...inp, progress });
  const prevSpeaker = speakerOfItem(inp, inp.progress.currentItemId);

  if (!next) {
    const lines = [...(lead ? [line(prevSpeaker, lead)] : []), ...closing(inp)];
    return { decision: { action: "wrap_up", lines, currentItemId: null, kind: "closing", mood: "warm", finished: true, skippedItemId }, progress: { ...progress, currentItemId: null } };
  }
  const speaker = speakerForCategory(persona, next.category, progress.askedItemIds.length);
  const ack = lead || neutralAckFor(inp.evaluation, prevSpeaker, progress.askedItemIds.length);
  const lines: SpeakLine[] = [];
  if (speaker !== prevSpeaker) { lines.push(line(prevSpeaker, `${ack} ${SPEAKERS[speaker].name}, over to you.`)); lines.push(line(speaker, next.question)); }
  else lines.push(line(speaker, `${ack} ${next.question}`));
  return {
    decision: { action: "ask_next", lines, currentItemId: next.id, kind: "question", mood: "neutral", finished: false, skippedItemId },
    progress: { ...progress, currentItemId: next.id, askedItemIds: [...progress.askedItemIds, next.id], followUpDepth: 0, clarifyCount: 0, repeatCount: 0 },
  };
}

const ExplainSchema = z.object({ reply: z.string().min(5).max(420) });

async function explain(inp: TurnInput, item: PlanItem, mode: "clarify" | "example" | "hint", term?: string): Promise<string> {
  const ai = await askJson({
    schema: ExplainSchema, timeoutMs: 9000, retries: 0,
    system: `You are a human interviewer for the role "${inp.setup.role}". ${SAFETY_RULES} The candidate interrupted. Reply in spoken style, max 45 words, warm and professional. NEVER give away the answer to the interview question: clarify what is being asked, define a term plainly, or give a small unrelated-but-similar illustration. Return {"reply": string}.`,
    prompt: `Interview question: ${item.question}\nMode: ${mode}${term ? `\nTerm the candidate asked about: ${term}` : ""}\n${dataBlock("candidate_said", inp.utterance ?? "")}`,
  });
  if (ai) return ai.reply;
  // built-in wording: honest, never fabricates a definition
  if (mode === "example") return /Behavioral|HR|Leadership|Communication/.test(item.category)
    ? "Of course. A real situation works best — what was happening, what you personally did, and how it turned out."
    : "Sure. A small practical example from a project, your studies or a situation you've handled would be ideal.";
  if (mode === "hint") return `That's okay. Let me put it another way: I'm interested in ${lowerFirst(item.tests.replace(/\.$/, ""))}. Even a partial answer or how you'd approach it is fine.`;
  return `Of course. Put simply, I'm interested in ${lowerFirst(item.tests.replace(/\.$/, ""))}. Here's the question again: ${item.question}`;
}

export async function decideTurn(inp: TurnInput): Promise<TurnOutput> {
  const persona = getPersona(inp.setup.interviewerId);
  const p = inp.progress;

  // ---- start of interview
  if (inp.utterance === null) {
    const first = pickNextItem({ ...inp, progress: { ...p, askedItemIds: [] } });
    if (!first) return { decision: { action: "wrap_up", lines: closing(inp), currentItemId: null, kind: "closing", mood: "warm", finished: true }, progress: p };
    const lead = persona.lead;
    const qSpeaker = speakerForCategory(persona, first.category, 0);
    const lines: SpeakLine[] = [line(lead, inp.plan.opening)];
    if (persona.id === "panel") lines.push(line(qSpeaker, qSpeaker === "john" ? `Let's start. ${first.question}` : `Shall we begin? ${first.question}`));
    else lines.push(line(qSpeaker, `Let's begin. ${first.question}`));
    return { decision: { action: "ask_next", lines, currentItemId: first.id, kind: "opening", mood: "warm", finished: false }, progress: { ...p, askedItemIds: [first.id], currentItemId: first.id, followUpDepth: 0, clarifyCount: 0, repeatCount: 0 } };
  }

  const item = currentItem(inp);
  const asker = speakerOfItem(inp, p.currentItemId);
  const stay = (action: DecisionAction, lines: SpeakLine[], extra: Partial<TurnDecision> = {}, prog: Partial<SessionProgress> = {}): TurnOutput => ({
    decision: { action, lines, currentItemId: p.currentItemId, kind: "clarification", mood: "neutral", finished: false, ...extra },
    progress: { ...p, ...prog },
  });

  switch (inp.intent.intent) {
    case "end":
      return { decision: { action: "end", lines: closing(inp), currentItemId: null, kind: "closing", mood: "warm", finished: true }, progress: { ...p, currentItemId: null } };

    case "pause":
    case "think":
      return stay("give_time", [line(asker, pickBy(["Of course, take your time.", "Sure, no rush. Let me know when you're ready.", "Absolutely. Take a moment."], p.askedItemIds.length))], { giveTime: true, mood: "warm" });

    case "ask_permission":
      return stay("allow_question", [line(asker, pickBy(["Of course, go ahead.", "Sure, please ask.", "Yes, of course."], p.askedItemIds.length))], { mood: "warm" });

    case "correction":
      return stay("allow_question", [line(asker, "Of course — please go ahead and tell me what you meant.")], { mood: "warm" });

    case "repeat": {
      if (!item) return stay("repeat", [line(asker, "Of course. Could you tell me what part you'd like me to go over?")]);
      if (p.repeatCount >= MAX_REPEATS) return advance(inp, "I think we've covered that one — let's move on.", p, "ask_next", item.id);
      const last = [...inp.transcript].reverse().find((t) => t.speaker !== "candidate" && t.itemId === item.id && (t.kind === "question" || t.kind === "opening" || t.kind === "followup"));
      const text = last?.kind === "followup" ? last.text : item.question;
      return stay("repeat", [line(asker, `Sure. ${text}`)], { kind: "repeat" }, { repeatCount: p.repeatCount + 1 });
    }

    case "clarify":
    case "example": {
      if (!item) return stay("clarify", [line(asker, "Sure, what would you like me to clarify?")]);
      const reply = await explain(inp, item, inp.intent.intent === "example" ? "example" : "clarify", inp.intent.term);
      return stay("clarify", [line(asker, reply)], { mood: "warm" }, { clarifyCount: p.clarifyCount + 1 });
    }

    case "skip": {
      if (!item) return advance(inp, "", p, "ask_next");
      return advance(inp, "No problem, let's move on.", p, "ask_next", item.id);
    }

    case "dont_know": {
      if (!item) return advance(inp, "", p, "ask_next");
      if (p.clarifyCount === 0) {
        const hint = await explain(inp, item, "hint");
        return stay("encourage", [line(asker, hint)], { mood: "warm" }, { clarifyCount: p.clarifyCount + 1 });
      }
      return advance(inp, "That's completely fine — honesty is good. Let's move on.", p, "ask_next", item.id);
    }
  }

  // ---- an actual answer
  if (!item) return advance(inp, "", p, "ask_next");
  const answer = inp.utterance;
  if (words(answer) < 6 && p.clarifyCount === 0 && p.followUpDepth === 0) {
    return stay("encourage", [line(asker, pickBy(["Could you tell me a little more about that?", "Could you expand on that a bit?"], p.askedItemIds.length))], { kind: "followup", mood: "warm" }, { clarifyCount: p.clarifyCount + 1 });
  }

  const ev = inp.evaluation ?? null;
  const outcome = classifyEvalOutcome(ev);

  // If the candidate gave an off-topic/unrelated response, ask them to answer the actual
  // question (or say they don't know) once before moving on.
  if (outcome === "irrelevant" && p.clarifyCount === 0) {
    return stay(
      "encourage",
      [line(asker, "That doesn't answer the question I asked. Could you try answering this question, or just tell me if you don't know and we can move on?")],
      { kind: "clarification", mood: "serious" },
      { clarifyCount: p.clarifyCount + 1 },
    );
  }

  const progress: SessionProgress = { ...p, scores: ev?.score != null && p.followUpDepth === 0 ? [...p.scores, ev.score] : p.scores };
  const maxDepth = inp.setup.level === "student" || inp.setup.difficulty === "easy" ? 1 : 2;
  const timeLeft = inp.progress.elapsedSec < inp.setup.durationMin * 60 * 0.85;
  const wantsFollowUp = ev !== null && ev.score !== null && outcome !== "irrelevant"
    ? ev.score < 70 || (ev.score >= 85 && inp.setup.difficulty !== "easy")
    : words(answer) >= 25 && outcome !== "irrelevant";

  if (p.followUpDepth < maxDepth && timeLeft && wantsFollowUp) {
    const priorTexts = [...p.askedFollowUps, item.question, ...inp.transcript.filter((t) => t.speaker !== "candidate").map((t) => t.text)];
    const bankNext = item.followUps.find((f) => !isDuplicate(f, priorTexts));
    const fu = inp.generatedFollowUp && !isDuplicate(inp.generatedFollowUp, priorTexts) ? inp.generatedFollowUp : bankNext;
    if (fu) {
      const asker2 = persona.speakers.length > 1 && p.askedItemIds.length % 2 === 1 ? otherSpeaker(persona, asker) : asker;
      const lead = inp.setup.coaching
        ? coachingRemark(ev)
        : outcome === "none"
          ? "I didn't catch enough of an answer to assess that."
          : outcome === "incorrect"
            ? "That's not correct."
            : outcome === "partial"
              ? "That's partially correct, though a few key points were missing."
              : pickBy(["Good answer.", "Thank you.", "Okay, let's go a bit deeper."], p.askedFollowUps.length);
      const lines = asker2 !== asker ? [line(asker, `${lead} ${SPEAKERS[asker2].name}, did you want to follow up?`.trim()), line(asker2, fu)] : [line(asker, `${lead} ${fu}`.trim())];
      return { decision: { action: "follow_up", lines, currentItemId: item.id, kind: "followup", mood: "thinking", finished: false }, progress: { ...progress, followUpDepth: p.followUpDepth + 1, askedFollowUps: [...p.askedFollowUps, fu], clarifyCount: 0, repeatCount: 0 } };
    }
  }

  const lead = inp.setup.coaching ? coachingRemark(ev) : "";
  return advance(inp, lead, progress, "ask_next");
}
