import { SPEAKERS } from "./personas";
import type { SpeakerId } from "./types";

export interface VoiceInfo { name: string; lang: string; voiceURI: string }

export interface ResolvedVoice {
  speaker: SpeakerId;
  voiceURI: string | null;
  voiceName: string | null;
  /** true when a voice of the right gender was found */
  matched: boolean;
  pitch: number;
  rate: number;
  /** human-readable explanation when matched is false */
  note?: string;
}

const FEMALE = ["female", "zira", "aria", "jenny", "hazel", "susan", "heera", "neerja", "samantha", "karen", "victoria", "moira", "tessa", "fiona", "libby", "sonia", "natasha", "emma", "michelle", "joanna", "kendra", "ivy", "salli", "amy", "allison", "ava", "serena", "kate", "veena", "lekha", "catherine", "linda", "zoe", "siri female"];
const MALE = ["male", "david", "mark", "guy", "ryan", "ravi", "prabhat", "daniel", "alex", "fred", "tom", "oliver", "rishi", "aaron", "arthur", "george", "james", "eric", "christopher", "brian", "joey", "matthew", "justin", "liam", "thomas", "richard", "siri male"];

export function guessGender(name: string): "female" | "male" | "unknown" {
  const n = name.toLowerCase();
  // "female" contains "male" so test it first
  if (/\bfemale\b/.test(n) || FEMALE.some((f) => f !== "female" && new RegExp(`\\b${f}\\b`).test(n))) return "female";
  if (/\bmale\b/.test(n) || MALE.some((m) => m !== "male" && new RegExp(`\\b${m}\\b`).test(n))) return "male";
  return "unknown";
}

const LOCALE_PREF = ["en-in", "en-us", "en-gb", "en-au", "en"];
const localeRank = (lang: string) => {
  const l = lang.toLowerCase().replace("_", "-");
  const i = LOCALE_PREF.findIndex((p) => l === p || l.startsWith(`${p}-`));
  return i === -1 ? 99 : i;
};
const quality = (v: VoiceInfo) => (/natural|neural|online|premium|enhanced/i.test(v.name) ? 0 : 1);

/**
 * Assign one fixed voice to each speaker. The result must be computed ONCE per session and
 * reused for every utterance, so a speaker never changes voice mid-interview.
 * Two speakers of the same gender never share a voice when an alternative exists.
 */
export function resolveVoices(all: VoiceInfo[], speakers: SpeakerId[]): Record<string, ResolvedVoice> {
  const english = all.filter((v) => /^en([-_]|$)/i.test(v.lang));
  const rank = (a: VoiceInfo, b: VoiceInfo) => localeRank(a.lang) - localeRank(b.lang) || quality(a) - quality(b) || a.name.localeCompare(b.name);
  const pools = {
    female: english.filter((v) => guessGender(v.name) === "female").sort(rank),
    male: english.filter((v) => guessGender(v.name) === "male").sort(rank),
    unknown: english.filter((v) => guessGender(v.name) === "unknown").sort(rank),
  };
  const used = new Set<string>();
  const out: Record<string, ResolvedVoice> = {};

  for (const id of speakers) {
    const sp = SPEAKERS[id];
    const pool = pools[sp.gender].filter((v) => !used.has(v.voiceURI));
    const pick = pool[0] ?? pools[sp.gender][0];
    if (pick) {
      used.add(pick.voiceURI);
      out[id] = { speaker: id, voiceURI: pick.voiceURI, voiceName: pick.name, matched: true, pitch: sp.pitch, rate: sp.rate };
      continue;
    }
    // No voice of the required gender is installed: use an alternative, adjust pitch, and say so.
    const alt = pools.unknown.find((v) => !used.has(v.voiceURI)) ?? english.find((v) => !used.has(v.voiceURI)) ?? english[0] ?? null;
    if (alt) used.add(alt.voiceURI);
    out[id] = {
      speaker: id, voiceURI: alt?.voiceURI ?? null, voiceName: alt?.name ?? null, matched: false,
      pitch: sp.gender === "male" ? 0.8 : 1.2, rate: sp.rate,
      note: alt
        ? `No ${sp.gender} English voice is installed on this device, so ${sp.name} uses "${alt.name}" with an adjusted pitch. Installing an extra system voice will improve this.`
        : `No English voice is available on this device, so ${sp.name}'s questions will be shown as text only.`,
    };
  }
  return out;
}
