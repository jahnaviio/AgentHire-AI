import type { IntentResult } from "./types";

const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9?' ]/g, " ").replace(/\s+/g, " ").trim();
const wc = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

const has = (t: string, res: RegExp[]) => res.some((r) => r.test(t));

const END = [/\b(end|stop|finish|terminate|quit) (the |this |my )?(interview|session|call)\b/, /\bi (want|would like|wish) to (end|stop|quit|leave)\b/, /\blet'?s (end|stop|finish) (here|this|the interview)\b/];
const PAUSE = [/\bpause (the |this )?(interview|session|call)?\b/, /\bcan we (take a )?(pause|break)\b/, /\bi need a (short )?break\b/];
const REPEAT = [/\b(can|could|would) you (please )?(repeat|say) (that|the question|it|this)( again)?\b/, /\brepeat (that|the question|it|please)\b/, /\bsay (that|it) again\b/, /\b(come|say) again\b/, /\bi (didn'?t|did not|couldn'?t) (catch|hear|get) (that|the question|it)\b/, /^(pardon|sorry|what)\??$/, /\bonce more\b/];
const THINK = [/\b(take|need|have) (a|some) (moment|minute|second|sec|bit|time) (to think|for a moment)?\b/, /\blet me think\b/, /\bgive me (a|one) (moment|minute|second|sec)\b/, /\b(one|a) moment (please)?\b/, /\bhold on( a (second|moment|minute))?\b/, /\bi need to think\b/, /\bcan i think (about it|for a)\b/];
const SKIP = [/\b(next|another) question\b/, /\b(move|go) (on|ahead|to the next)\b/, /\bcan we move (on|to)\b/, /\bskip (this|that|it|the question)\b/, /\blet'?s (move on|skip)\b/];
const DONT_KNOW = [/^(i )?(really )?(don'?t|do not) (know|remember|recall)( (this|that|the answer))?( sorry)?$/, /\bi('m| am) not sure( about this| about that)?$/, /\bi have no (idea|clue)\b/, /\bno idea\b/, /^i('m| am) (not familiar|unfamiliar)\b/, /\bi haven'?t (worked|studied|used) (on|with) (this|that)\b/];
const PERMISSION = [/\bexcuse me\b/, /\bcan i (ask|say|add|interrupt)\b/, /\bmay i (ask|say|add|interrupt)\b/, /\bi have a (doubt|question)\b/, /\bsorry to interrupt\b/, /\bone (quick )?question\b/, /\bcan i clarify\b/];
const CORRECTION = [/\bi (think|believe|feel) i (answered|gave|said) (a |the )?(different|wrong|another)/, /\bi (think )?i misunderstood\b/, /\bsorry,? i meant\b/, /\blet me (clarify|correct|rephrase|restate)\b/, /\bwhat i (meant|wanted to say) (was|is)\b/, /\bi answered the wrong\b/];
const EXAMPLE = [/\b(give|show) me (a |an )?(small |quick |simple )?example\b/, /\bcan you (give|share) (me )?(a |an )?(small |quick |simple )?example\b/, /\bfor instance\?$/, /\bwhat kind of example\b/];
const CLARIFY = [/\bwhat do you mean( by)?\b/, /\b(could|can|would) you (please )?(clarify|explain|elaborate|rephrase|simplify)\b/, /\bi don'?t (understand|get) (the |this |that )?(question|what you)\b/, /\bwhat does .{1,40} mean\b/, /\bwhat is (a |an |the )?[a-z0-9 -]{2,30}\?$/, /\b(not sure|unsure|unclear) (what|about what) you (mean|are asking)\b/, /\bcould you (break|put) (it|that) (down|differently)\b/, /\bin simpler (words|terms|english)\b/, /\bdo you mean\b/];

function extractTerm(raw: string): string | undefined {
  const t = raw.toLowerCase();
  const m = t.match(/what do you mean by ["']?([a-z0-9 +#./-]{2,40}?)["']?(\?|$| in | when )/) || t.match(/what (?:does|is|are) (?:a |an |the )?["']?([a-z0-9 +#./-]{2,40}?)["']?(?: mean)?\??$/) || t.match(/explain ["']?([a-z0-9 +#./-]{2,40}?)["']?\??$/);
  return m?.[1]?.trim();
}

/**
 * Rule-based intent detection. It is conservative: long, content-rich utterances are
 * always treated as answers even if they contain a phrase like "what is".
 */
export function classifyUtterance(raw: string): IntentResult {
  const t = clean(raw);
  const n = wc(t);
  if (n === 0) return { intent: "answer", confidence: 0.1 };
  const short = n <= 14;

  if (short && has(t, END)) return { intent: "end", confidence: 0.9 };
  if (short && has(t, PAUSE)) return { intent: "pause", confidence: 0.85 };
  if (short && has(t, REPEAT)) return { intent: "repeat", confidence: 0.9 };
  if (short && has(t, THINK)) return { intent: "think", confidence: 0.9 };
  if (short && has(t, SKIP)) return { intent: "skip", confidence: 0.85 };
  if (n <= 12 && has(t, DONT_KNOW)) return { intent: "dont_know", confidence: 0.85 };
  if (n <= 25 && has(t, CORRECTION)) return { intent: "correction", confidence: 0.8 };
  if (n <= 10 && has(t, PERMISSION)) return { intent: "ask_permission", confidence: 0.85 };
  if (n <= 18 && has(t, EXAMPLE)) return { intent: "example", confidence: 0.8 };
  if (n <= 22 && has(t, CLARIFY)) return { intent: "clarify", confidence: 0.8, term: extractTerm(raw) };
  // a long utterance that *starts* with a permission/clarify opener is still mostly a doubt
  if (n <= 30 && /^(excuse me|sorry|i have a (doubt|question)|can i ask)/.test(t) && /\?$|\b(what|how|why|could|can)\b/.test(t)) {
    return { intent: "clarify", confidence: 0.6, term: extractTerm(raw) };
  }
  return { intent: "answer", confidence: n >= 8 ? 0.8 : 0.5 };
}

const TRAILING_OPEN = /\b(and|but|so|because|then|or|also|like|um|uh|umm|well|basically|actually|which|that|when|if|as|the|a|an|to|of|in|for|with)$/;

/** True when the transcript looks like the speaker has stopped mid-thought. */
export function looksIncomplete(text: string): boolean {
  const t = clean(text);
  if (!t) return true;
  return TRAILING_OPEN.test(t) || /,\s*$/.test(text.trim());
}

const FILLERS = ["um", "uh", "umm", "uhh", "erm", "er", "basically", "actually", "literally", "you know", "i mean"];

/** Count possible filler words/phrases. This is an estimate: words such as "actually" can be legitimate. */
export function countFillers(text: string): number {
  const t = ` ${clean(text)} `;
  let count = 0;
  for (const f of FILLERS) {
    const re = new RegExp(`(?<= )${f}(?= )`, "g");
    const m = t.match(re);
    if (m) count += m.length;
  }
  return count;
}

export const wordCount = wc;
