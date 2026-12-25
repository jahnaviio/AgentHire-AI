import { resolveVoices, type ResolvedVoice } from "../../shared/voices";
import type { SpeakerId, SpeakLine } from "../../shared/types";

/**
 * Interviewer voice output.
 *  - Voices are resolved ONCE per session from an explicit speaker->voice table and never change.
 *  - A single queue: lines never overlap; cancel() stops speech immediately and invalidates the queue.
 *  - Long text is chunked by sentence (Chrome silently cuts long utterances) and guarded by a watchdog
 *    (some browsers never fire `end`).
 */
/**
 * Expand common tech/interview acronyms right before SpeechSynthesisUtterance so voices
 * pronounce them cleanly (e.g. "AI" as "A.I." instead of "I"). Captions & transcripts
 * remain untouched.
 */
const SPEECH_ACRONYMS: [RegExp, string][] = [
  [/\bAI\b/g, "A.I."],
  [/\bMLOps\b/g, "M.L. Ops"],
  [/\bGenAI\b/g, "Gen A.I."],
  [/\bML\b/g, "M.L."],
  [/\bDL\b/g, "D.L."],
  [/\bNLP\b/g, "N.L.P."],
  [/\bLLMs\b/g, "L.L.M.s"],
  [/\bLLM\b/g, "L.L.M."],
  [/\bSQL\b/g, "S.Q.L."],
  [/\bNoSQL\b/g, "No S.Q.L."],
  [/\bDBMS\b/g, "D.B.M.S."],
  [/\bDSA\b/g, "D.S.A."],
  [/\bOOP\b/g, "O.O.P."],
  [/\bAPIs\b/g, "A.P.I.s"],
  [/\bAPI\b/g, "A.P.I."],
  [/\bUI\/UX\b/g, "U.I. and U.X."],
  [/\bUI\b/g, "U.I."],
  [/\bUX\b/g, "U.X."],
  [/\bCI\/CD\b/g, "C.I. C.D."],
  [/\bQA\b/g, "Q.A."],
  [/\bHR\b/g, "H.R."],
  [/\bBI\b/g, "B.I."],
  [/\bKPIs\b/g, "K.P.I.s"],
  [/\bKPI\b/g, "K.P.I."],
  [/\bROI\b/g, "R.O.I."],
  [/\bSEO\b/g, "S.E.O."],
  [/\bSDE\b/g, "S.D.E."],
  [/\bSRE\b/g, "S.R.E."],
  [/\bIAM\b/g, "I.A.M."],
  [/\bDNS\b/g, "D.N.S."],
  [/\bTLS\b/g, "T.L.S."],
  [/\bHTTPS\b/g, "H.T.T.P.S."],
  [/\bHTTP\b/g, "H.T.T.P."],
  [/\bTCP\b/g, "T.C.P."],
  [/\bUDP\b/g, "U.D.P."],
  [/\bCSS\b/g, "C.S.S."],
  [/\bHTML\b/g, "H.T.M.L."],
  [/\bIoT\b|\bIOT\b/g, "I.O.T."],
  [/\bPCB\b/g, "P.C.B."],
  [/\bISR\b/g, "I.S.R."],
  [/\bSPI\b/g, "S.P.I."],
  [/\bI2C\b/g, "I squared C"],
  [/\bCV\b/g, "C.V."],
  [/\bJD\b/g, "job description"],
];

export function prepareForSpeech(text: string): string {
  let out = text;
  for (const [re, rep] of SPEECH_ACRONYMS) out = out.replace(re, rep);
  return out;
}

export class VoiceOutput {
  private epoch = 0;
  private resolved: Record<string, ResolvedVoice> = {};
  private pendingResolve: ((r: "done" | "cancelled") => void) | null = null;
  readonly supported = typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
  notes: string[] = [];
  onLine?: (line: SpeakLine) => void;

  async init(speakers: SpeakerId[]): Promise<Record<string, ResolvedVoice>> {
    if (!this.supported) { this.notes = ["Your browser can't speak aloud, so questions will appear as text."]; return {}; }
    let voices = speechSynthesis.getVoices();
    if (!voices.length) {
      await new Promise<void>((res) => { const t = setTimeout(res, 1500); speechSynthesis.addEventListener("voiceschanged", () => { clearTimeout(t); res(); }, { once: true }); });
      voices = speechSynthesis.getVoices();
    }
    this.resolved = resolveVoices(voices.map((v) => ({ name: v.name, lang: v.lang, voiceURI: v.voiceURI })), speakers);
    this.notes = Object.values(this.resolved).flatMap((r) => (r.note ? [r.note] : []));
    return this.resolved;
  }

  get voices() { return this.resolved; }

  cancel() {
    this.epoch++;
    if (this.supported) speechSynthesis.cancel();
    this.pendingResolve?.("cancelled");
    this.pendingResolve = null;
  }

  async speak(lines: SpeakLine[]): Promise<"done" | "cancelled"> {
    this.cancel();
    const my = this.epoch;
    for (const line of lines) {
      if (my !== this.epoch) return "cancelled";
      this.onLine?.(line);
      const r = await this.speakLine(line, my);
      if (r === "cancelled" || my !== this.epoch) return "cancelled";
      await new Promise((r2) => setTimeout(r2, 220));
    }
    return my === this.epoch ? "done" : "cancelled";
  }

  private speakLine(line: SpeakLine, my: number): Promise<"done" | "cancelled"> {
    const info = this.resolved[line.speaker];
    const chunks = line.text.match(/[^.!?]+[.!?]*\s*/g)?.flatMap((s) => (s.length > 220 ? s.match(/.{1,200}(\s|$)/g) ?? [s] : [s])) ?? [line.text];
    return new Promise((resolve) => {
      this.pendingResolve = resolve;
      // text-only fallback: wait roughly the time it takes to read
      if (!this.supported || !info?.voiceURI) { setTimeout(() => (my === this.epoch ? resolve("done") : resolve("cancelled")), Math.min(9000, 800 + line.text.split(/\s+/).length * 330)); return; }
      const voice = speechSynthesis.getVoices().find((v) => v.voiceURI === info.voiceURI);
      let i = 0;
      const next = () => {
        if (my !== this.epoch) return resolve("cancelled");
        if (i >= chunks.length) return resolve("done");
        const text = chunks[i++].trim();
        if (!text) return next();
        const u = new SpeechSynthesisUtterance(prepareForSpeech(text));
        if (voice) u.voice = voice;
        u.lang = voice?.lang ?? "en-US"; u.pitch = info.pitch; u.rate = info.rate;
        let finished = false;
        const finish = () => { if (finished) return; finished = true; clearTimeout(watchdog); next(); };
        const watchdog = setTimeout(finish, 3000 + text.length * 110);
        u.onend = finish; u.onerror = finish;
        speechSynthesis.speak(u);
      };
      next();
    });
  }
}
