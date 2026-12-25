/**
 * Thin wrapper around the browser's speech recognition with:
 *  - auto-restart (Chrome ends sessions after silence) but only while we still want to listen
 *  - hard stop on permission / hardware errors (no restart storms)
 *  - clean abort so no late results arrive after stop()
 */
export type RecError = "not-allowed" | "audio-capture" | "network" | "unsupported" | "other";

export interface RecHandlers { onInterim: (t: string) => void; onFinal: (t: string) => void; onError: (e: RecError) => void; onActive?: (active: boolean) => void }

export const recognitionSupported = () => typeof window !== "undefined" && Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);

export class Listener {
  private rec: any = null;
  private wanted = false;
  private restarts = 0;
  private timer: any = null;
  private gen = 0;
  constructor(private h: RecHandlers, public lang = "en-US") {}

  start() {
    if (!recognitionSupported()) { this.h.onError("unsupported"); return; }
    this.wanted = true; this.restarts = 0;
    this.open();
  }

  private open() {
    if (!this.wanted || this.rec) return;
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    const rec = new Ctor();
    const gen = ++this.gen;
    rec.continuous = true; rec.interimResults = true; rec.lang = this.lang; rec.maxAlternatives = 1;
    rec.onstart = () => this.h.onActive?.(true);
    rec.onresult = (ev: any) => {
      if (gen !== this.gen) return;
      let interim = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const r = ev.results[i];
        if (r.isFinal) { const t = String(r[0].transcript).trim(); if (t) this.h.onFinal(t); } else interim += r[0].transcript;
      }
      this.h.onInterim(interim.trim());
    };
    rec.onerror = (ev: any) => {
      if (gen !== this.gen) return;
      const e = String(ev.error);
      if (e === "not-allowed" || e === "service-not-allowed") { this.wanted = false; this.h.onError("not-allowed"); }
      else if (e === "audio-capture") { this.wanted = false; this.h.onError("audio-capture"); }
      else if (e === "network") { this.h.onError("network"); }
      // "no-speech" / "aborted" are normal; onend will restart if still wanted
    };
    rec.onend = () => {
      if (gen !== this.gen) return;
      this.rec = null; this.h.onActive?.(false);
      if (this.wanted && this.restarts < 40) { this.restarts++; this.timer = setTimeout(() => this.open(), 250); }
    };
    this.rec = rec;
    try { rec.start(); } catch { this.rec = null; }
  }

  stop() {
    this.wanted = false; this.gen++; clearTimeout(this.timer);
    const r = this.rec; this.rec = null;
    try { r?.abort(); } catch { /* already stopped */ }
    this.h.onActive?.(false);
  }
}
