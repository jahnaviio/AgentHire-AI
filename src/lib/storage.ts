import type { InterviewReport, InterviewSetup, InterviewPlan, TranscriptTurn, SessionProgress } from "../../shared/types";

/**
 * All personal data lives in THIS browser only (no accounts, nothing uploaded for storage).
 * Everything is wrapped in try/catch because storage can be blocked or full.
 */
const P = "agenthire:v1:";
const read = <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(P + k); return v ? (JSON.parse(v) as T) : d; } catch { return d; } };
const write = (k: string, v: unknown): boolean => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };

export interface Profile { name: string; role: string; level: InterviewSetup["level"] }
export interface Settings { lang: "en-US" | "en-IN" | "en-GB"; cameraAnalysis: boolean; captions: boolean; headphones: boolean }

export const DEFAULT_SETTINGS: Settings = { lang: "en-US", cameraAnalysis: true, captions: true, headphones: false };

export const storage = {
  getProfile: () => read<Profile | null>("profile", null),
  setProfile: (p: Profile) => write("profile", p),
  getSettings: (): Settings => ({ ...DEFAULT_SETTINGS, ...read<Partial<Settings>>("settings", {}) }),
  setSettings: (s: Settings) => write("settings", s),

  getHistory: () => read<InterviewReport[]>("history", []).sort((a, b) => b.date.localeCompare(a.date)),
  getReport: (id: string) => storage.getHistory().find((r) => r.id === id) ?? null,
  saveReport: (r: InterviewReport) => {
    let list = [r, ...read<InterviewReport[]>("history", []).filter((x) => x.id !== r.id)].slice(0, 40);
    while (!write("history", list) && list.length > 1) list = list.slice(0, -1); // quota: drop oldest
    return list.some((x) => x.id === r.id);
  },
  deleteReport: (id: string) => write("history", read<InterviewReport[]>("history", []).filter((r) => r.id !== id)),

  getSaved: () => read<string[]>("saved", []),
  toggleSaved: (id: string) => { const s = new Set(storage.getSaved()); s.has(id) ? s.delete(id) : s.add(id); write("saved", [...s]); return s.has(id); },
  getDone: () => read<string[]>("done", []),
  toggleDone: (id: string) => { const s = new Set(storage.getDone()); s.has(id) ? s.delete(id) : s.add(id); write("done", [...s]); return s.has(id); },
  /** AI-generated questions the user chose to keep, so saved/practice lists survive a reload */
  getCustomQuestions: () => read<any[]>("custom-questions", []),
  addCustomQuestions: (qs: any[]) => write("custom-questions", [...qs, ...read<any[]>("custom-questions", [])].slice(0, 120)),

  deleteAll: () => { try { Object.keys(localStorage).filter((k) => k.startsWith(P)).forEach((k) => localStorage.removeItem(k)); sessionStorage.removeItem(P + "live"); return true; } catch { return false; } },
  exportAll: () => ({ profile: storage.getProfile(), settings: storage.getSettings(), history: storage.getHistory(), saved: storage.getSaved(), done: storage.getDone(), customQuestions: storage.getCustomQuestions() }),
};

/** Snapshot of a running interview so that a browser refresh doesn't lose the session. */
export interface LiveSnapshot { setup: InterviewSetup; candidateName: string; plan: InterviewPlan; transcript: TranscriptTurn[]; progress: SessionProgress; startedAt: number; elapsedSec: number; samples: unknown[]; audio: unknown }
export const liveSession = {
  save: (s: LiveSnapshot) => { try { sessionStorage.setItem(P + "live", JSON.stringify(s)); } catch { /* ignore */ } },
  load: (): LiveSnapshot | null => { try { const v = sessionStorage.getItem(P + "live"); return v ? JSON.parse(v) : null; } catch { return null; } },
  clear: () => { try { sessionStorage.removeItem(P + "live"); } catch { /* ignore */ } },
};
