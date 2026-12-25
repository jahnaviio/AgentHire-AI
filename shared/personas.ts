import type { InterviewerId, SpeakerId } from "./types";

export interface Speaker {
  id: SpeakerId;
  name: string;
  gender: "female" | "male";
  /** Stable pitch/rate used for every utterance by this speaker */
  pitch: number;
  rate: number;
  initials: string;
  tone: string; // tailwind-free colour token used by the UI
}

/** Explicit, fixed mapping. A speaker's gender never changes between sentences. */
export const SPEAKERS: Record<SpeakerId, Speaker> = {
  ira: { id: "ira", name: "Ira", gender: "female", pitch: 1.0, rate: 0.95, initials: "I", tone: "emerald" },
  nick: { id: "nick", name: "Nick", gender: "male", pitch: 1.0, rate: 0.96, initials: "N", tone: "slate" },
  john: { id: "john", name: "John", gender: "male", pitch: 1.0, rate: 0.96, initials: "J", tone: "sky" },
  maya: { id: "maya", name: "Maya", gender: "female", pitch: 1.0, rate: 0.95, initials: "M", tone: "violet" },
};

export interface Persona {
  id: InterviewerId;
  name: string;
  title: string;
  blurb: string;
  style: string[];
  speakers: SpeakerId[];
  /** speaker who opens the session */
  lead: SpeakerId;
}

export const PERSONAS: Persona[] = [
  {
    id: "ira", name: "Ira", title: "HR & behavioural interviewer", lead: "ira", speakers: ["ira"],
    blurb: "Warm, clear and supportive. Focuses on your experience, motivation and how you work with people — while still asking for specifics.",
    style: ["Behavioural questions", "Gentle follow-ups", "Encouraging tone"],
  },
  {
    id: "nick", name: "Nick", title: "Technical interviewer", lead: "nick", speakers: ["nick"],
    blurb: "Analytical and direct. Digs into how things work, challenges your reasoning and asks for trade-offs.",
    style: ["Role-specific depth", "Probing follow-ups", "Direct feedback"],
  },
  {
    id: "panel", name: "John & Maya", title: "Two-person panel", lead: "john", speakers: ["john", "maya"],
    blurb: "A realistic panel. John asks about the role and technical depth; Maya covers situations, teamwork and follow-ups. They take turns.",
    style: ["Two voices", "Mixed topics", "Natural hand-offs"],
  },
];

export const getPersona = (id: InterviewerId): Persona => PERSONAS.find((p) => p.id === id) ?? PERSONAS[0];

/** Categories that the "role / technical" voice of a panel (or Nick) asks about. */
const ROLE_CATEGORIES = new Set(["Fundamentals", "Technical knowledge", "Practical application", "Problem solving", "System design", "Project", "Industry", "Advanced"]);

export function speakerForCategory(persona: Persona, category: string, askIndex: number): SpeakerId {
  if (persona.speakers.length === 1) return persona.speakers[0];
  // panel: John -> role/technical, Maya -> behavioural/situational; alternate when ambiguous
  if (ROLE_CATEGORIES.has(category)) return "john";
  if (["Behavioral", "HR", "Leadership", "Communication", "Scenario"].includes(category)) return "maya";
  return askIndex % 2 === 0 ? "john" : "maya";
}

export function otherSpeaker(persona: Persona, current: SpeakerId): SpeakerId {
  if (persona.speakers.length === 1) return persona.speakers[0];
  return current === "john" ? "maya" : "john";
}
