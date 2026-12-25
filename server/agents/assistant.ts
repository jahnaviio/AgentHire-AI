import { aiEnabled, askText, SAFETY_RULES, type ChatMessage, type LlmFailureReason } from "../llm";
import { classifyRole, LEVEL_LABELS } from "../../shared/roles";
import { clip } from "./util";

/**
 * GENERAL-PURPOSE AI TUTOR & CONTEXTUAL HELP ASSISTANT
 * Contract: (message, conversation history, page context) -> reply + mode
 * - Powered by Gemini in plain multi-turn text mode (no brittle JSON wrapping).
 * - Answers ANY technical, programming, CS, AI/ML, data science, cloud, or general
 *   educational question — never restricted to the predefined bank or selected role.
 * - Uses the selected role and open question as helpful framing context when relevant,
 *   without refusing off-role topics.
 * - During a LIVE interview (with hints off), strictly refuses to give answers or hints
 *   for the active interview question before any model call.
 * - When Gemini is configured but fails, returns an honest error status instead of
 *   silently pretending a canned fallback answered the question.
 * - Stateless on the server: conversation history is supplied per request by the client,
 *   so different users' sessions are never mixed.
 */
export interface AssistContext {
  screen: string; role?: string; level?: string;
  depth?: "beginner" | "intermediate" | "advanced";
  question?: { id: string; question: string; category: string; difficulty: string; tests?: string; keyPoints?: string[]; sampleAnswer?: string; example?: string; mistakes?: string[]; followUps?: string[] };
  interview?: { active: boolean; interviewer?: string; currentQuestion?: string; allowHints: boolean };
}
export interface AssistInput { message: string; history: { role: "user" | "assistant"; text: string }[]; context: AssistContext }
export type AssistResult =
  | { reply: string; mode: "ai" | "built-in" }
  | { reply: string; mode: "error"; error: LlmFailureReason };

const ASKS_FOR_ANSWER = /\b(answer|solution|what should i (say|tell)|how (do|should) i answer|tell me what to say|what'?s the (right|correct) (answer|response)|help me answer|give me (the )?answer|hint)\b/i;

export const isAnswerSeeking = (m: string) => ASKS_FOR_ANSWER.test(m);

const bullets = (xs: string[] = []) => xs.map((x) => `• ${x}`).join("\n");

function builtIn(inp: AssistInput): string {
  const { message: m, context: c } = inp;
  const t = m.toLowerCase();
  const q = c.question;

  if (c.interview?.active && !c.interview.allowHints) {
    if (isAnswerSeeking(m)) return "I can't help with the answer to the current question while the interview is running — that wouldn't be fair practice. Try your best, and if something is unclear you can just ask the interviewer to repeat or explain it, as you would in a real interview. You'll get detailed feedback and better sample answers in your report afterwards.";
    if (/(how|what).*(work|end|pause|microphone|mic|camera|voice|interrupt)/.test(t)) return "During the interview: speak naturally and pause when you're done. You can say \"could you repeat that?\", \"could you explain what you mean?\" or \"can I take a moment to think?\" at any time. Use the Pause or End buttons whenever you need to, and use the text box if your microphone isn't working.";
    return "I can help with how the interview works — microphone, camera, pausing, or ending the session. For anything about the question itself, ask the interviewer directly, just like in a real interview.";
  }

  if (q && /(simple|easier|easy english|plain|simpler|example|mistake|wrong|avoid|follow|related|next question|what else|sample|model answer|full answer|how (do|should) i answer|this question|explain|mean|understand)/.test(t)) {
    if (/(simple|easier|easy english|plain|simpler)/.test(t)) return `In simple words: the interviewer is checking ${q.tests ? q.tests.replace(/\.$/, "").toLowerCase() : "that you understand this topic"}.\n\nA good answer covers:\n${bullets(q.keyPoints?.slice(0, 4))}\n\nTry saying each point in one short sentence, then join them with “because” and “for example”.`;
    if (/(example)/.test(t)) return q.example ? `Here's an example:\n${q.example}\n\nNow try using an example from your own experience.` : "A good example is small and real: name a situation, say what you did, and what happened. Try one from your studies, a project or your work.";
    if (/(mistake|wrong|avoid)/.test(t)) return q.mistakes?.length ? `Common mistakes to avoid:\n${bullets(q.mistakes)}` : "Avoid vague answers with no example, and don't memorise a script — explain in your own words.";
    if (/(follow|related|next question|what else)/.test(t)) return q.followUps?.length ? `An interviewer might follow up with:\n${bullets(q.followUps)}` : "Be ready to explain why you chose your approach and give one concrete example.";
    if (/(sample|model answer|full answer|how (do|should) i answer)/.test(t) && q.sampleAnswer) return `A sample answer:\n${q.sampleAnswer}\n\nPut it into your own words and add your own experience.`;
    if (/(explain|mean|understand|what is|why|this question)/.test(t)) return `About “${q.question}”\n\nWhat's being tested: ${q.tests ?? "your understanding of the topic"}\n\nA strong answer covers:\n${bullets(q.keyPoints)}\n\nWould you like a simpler explanation, an example, or common mistakes?`;
  }

  if (/(how|what).*(mock interview|interview work|pause|microphone|mic|camera|voice|interrupt|pdf|history|saved|delete)/.test(t)) {
    return "You can browse role-specific questions on the Questions page, practise answers, export PDFs, and run a voice or typed mock interview from Mock interview. Your profile, saved questions, and reports stay in your browser and can be downloaded or deleted in Settings.";
  }

  if (c.role && /(prepare|prep|start|tips|focus)/.test(t)) {
    const p = classifyRole(c.role);
    return `For a ${c.role} interview, interviewers usually focus on: ${p.focus.join(", ")}.\n\nA good plan: browse the question bank for your role, practise 3–5 questions aloud each day, then run a mock interview and read the report.`;
  }

  if (q) {
    return "I can explain the open question, give a simpler version, show an example, list common mistakes, or suggest follow-up questions.\n\nFor open-ended technical and general tutoring questions, Gemini AI needs to be enabled (set GEMINI_API_KEY in the server .env file).";
  }

  return "I'm currently running in built-in mode because GEMINI_API_KEY is not configured on the server, so I can't answer open-ended technical or general tutoring questions right now.\n\nYou can still:\n• Open any question in the question bank and ask me to explain it, simplify it, show an example, or list common mistakes\n• Ask how the mock interview, voice, camera, PDF export, or privacy controls work\n• Add a free-tier GEMINI_API_KEY to the server .env file to enable full general-purpose AI tutoring.";
}

export function buildAssistantSystemPrompt(c: AssistContext): string {
  const roleProfile = c.role ? classifyRole(c.role) : null;
  const levelLabel = c.level ? (LEVEL_LABELS[c.level] ?? c.level) : null;
  const depthGuide = c.depth === "beginner"
    ? "The user prefers beginner-friendly explanations: use plain language, intuitive analogies, and simple examples."
    : c.depth === "advanced"
      ? "The user prefers advanced depth: cover internals, trade-offs, edge cases, complexity, and real-world nuances."
      : "Match explanation depth to the user's question (beginner, intermediate, or advanced). If they ask for simple words, explain for a beginner; if they ask for depth, go deep.";

  const lines = [
    "You are AgentHire AI Tutor, a knowledgeable, patient, general-purpose technical and educational assistant.",
    SAFETY_RULES,
    "Capabilities & behavior:",
    "- Answer ANY question clearly and accurately: programming languages (Python, Java, C, C++, JavaScript, TypeScript, etc.), SQL, DBMS, DSA, OOP, operating systems, networking, statistics, mathematics, machine learning, deep learning, NLP, computer vision, neural networks, regression, clustering, classification, MLOps, generative AI, LLMs, RAG, vector databases, APIs, cloud, DevOps, system design, completely new or unlisted technical topics, and general educational questions.",
    "- Understand natural language, short or incomplete questions, typos, follow-up questions, comparisons, definitions, conceptual explanations, and troubleshooting requests.",
    "- Use the conversation history to resolve follow-ups like 'why?', 'give an example', 'compare that with X', or 'explain it more simply'.",
    "- Include practical examples and clean, concise code snippets when helpful. Format code in fenced code blocks with the language name.",
    "- Give clear, structured answers tailored to the question's complexity. Keep definitions crisp; give fuller detail for comparisons, code walkthroughs, or deep-dive requests.",
    `- ${depthGuide}`,
    "- Do NOT invent facts or pretend certainty when unsure. If a question is ambiguous, answer the most likely intent and briefly offer a clarification.",
  ];

  if (c.role && roleProfile) {
    lines.push(
      `Role awareness (PRIORITY, NOT A RESTRICTION): The user is currently preparing for "${c.role}" (${roleProfile.familyLabel}; typical focus: ${roleProfile.focus.join(", ")}).${levelLabel ? ` Experience level: ${levelLabel}.` : ""}`,
      "When relevant, connect examples or interview tips to this role — HOWEVER, NEVER refuse, deflect, or restrict answers to this role. For example, a Data Analyst may ask about neural networks, and an AI Engineer may ask about SQL or HR — answer the question directly and completely.",
    );
  }

  lines.push(`Current screen: ${c.screen}`);

  if (c.question) {
    lines.push(
      `Optional page context — the user currently has this interview question open (only refer to it when their message is about this question, 'this', or interview prep):`,
      `Question: ${c.question.question}`,
      `Category: ${c.question.category}; Difficulty: ${c.question.difficulty}`,
      c.question.tests ? `What it tests: ${c.question.tests}` : "",
      c.question.keyPoints?.length ? `Key points: ${c.question.keyPoints.join(" | ")}` : "",
    );
  }

  if (c.interview?.active) {
    lines.push(
      c.interview.allowHints
        ? `A live mock interview is in progress with ${c.interview.interviewer ?? "the interviewer"}. Practice hints are enabled.${c.interview.currentQuestion ? ` Current question: ${c.interview.currentQuestion}` : ""}`
        : `A live mock interview is in progress with ${c.interview.interviewer ?? "the interviewer"}. Do NOT give answers, hints, or key points for the current interview question. You may only explain how the interview app works.`,
    );
  }

  return lines.filter(Boolean).join("\n");
}

export async function assist(inp: AssistInput): Promise<AssistResult> {
  const c = inp.context;
  // hard integrity rule, applied before any model is consulted
  if (c.interview?.active && !c.interview.allowHints && isAnswerSeeking(inp.message)) {
    return { reply: builtIn(inp), mode: "built-in" };
  }

  // Without a configured API key, honestly serve the built-in helper
  if (!aiEnabled()) {
    return { reply: builtIn(inp), mode: "built-in" };
  }

  const history: ChatMessage[] = inp.history.slice(-18).map((h) => ({
    role: h.role === "assistant" ? "model" : "user",
    text: h.text,
  }));

  const res = await askText({
    system: buildAssistantSystemPrompt(c),
    history,
    message: inp.message,
    temperature: 0.6,
    maxOutputTokens: 2048,
    timeoutMs: 25000,
    retries: 0,
  });

  if (!res.ok) {
    return { reply: res.message, mode: "error", error: res.reason };
  }

  return { reply: clip(res.text, 8000), mode: "ai" };
}
