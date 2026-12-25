/**
 * Interview session state machine (pure, framework-free so it can be unit tested).
 *
 * Safety properties it enforces:
 *  - only one phase at a time (so the interviewer can never speak while we "listen")
 *  - every asynchronous result carries the `epoch` it was started in; once a session
 *    ends or restarts, results from the old epoch are ignored (no zombie sessions)
 *  - each turn carries a `turn` number; late replies for an older turn are dropped
 *    (no duplicate questions / double speech)
 */
export type Phase =
  | "ready" | "checking_devices" | "starting" | "interviewer_speaking" | "candidate_turn"
  | "processing" | "paused" | "ending" | "evaluating" | "completed" | "failed";

export interface MachineState {
  phase: Phase;
  epoch: number;
  turn: number;
  /** where to go back to after a pause */
  resumeTo: Phase | null;
  /** set when the interviewer is delivering the closing words */
  closing: boolean;
  /** candidate asked for time to think: silence timers are relaxed */
  thinking: boolean;
  error: string | null;
}

export type MachineEvent =
  | { type: "OPEN_DEVICE_CHECK" }
  | { type: "DEVICES_DONE" }
  | { type: "START" }
  | { type: "INTERVIEWER_SPEAKS"; epoch: number; closing?: boolean; thinking?: boolean }
  | { type: "SPEECH_DONE"; epoch: number }
  | { type: "BARGE_IN"; epoch: number }
  | { type: "CANDIDATE_DONE"; epoch: number }
  | { type: "TURN_READY"; epoch: number; turn: number }
  | { type: "PAUSE" }
  | { type: "RESUME" }
  | { type: "END" }
  | { type: "ENDED" }
  | { type: "REPORT_READY"; epoch: number }
  | { type: "FAIL"; error: string }
  | { type: "RESET" };

export const initialMachine: MachineState = { phase: "ready", epoch: 0, turn: 0, resumeTo: null, closing: false, thinking: false, error: null };

const LIVE: Phase[] = ["starting", "interviewer_speaking", "candidate_turn", "processing"];
export const isLive = (p: Phase) => LIVE.includes(p);
export const isTerminal = (p: Phase) => p === "completed" || p === "failed";

export function reduce(s: MachineState, e: MachineEvent): MachineState {
  switch (e.type) {
    case "OPEN_DEVICE_CHECK":
      return s.phase === "ready" ? { ...s, phase: "checking_devices" } : s;
    case "DEVICES_DONE":
      return s.phase === "checking_devices" ? { ...s, phase: "ready" } : s;
    case "START":
      if (s.phase !== "ready" && s.phase !== "checking_devices") return s;
      return { ...initialMachine, phase: "starting", epoch: s.epoch + 1 };
    case "INTERVIEWER_SPEAKS":
      if (e.epoch !== s.epoch) return s;
      if (s.phase === "starting" || s.phase === "processing" || s.phase === "candidate_turn") {
        return { ...s, phase: "interviewer_speaking", closing: !!e.closing, thinking: !!e.thinking, turn: s.turn + 1 };
      }
      return s;
    case "SPEECH_DONE":
      if (e.epoch !== s.epoch || s.phase !== "interviewer_speaking") return s;
      return s.closing ? { ...s, phase: "ending" } : { ...s, phase: "candidate_turn" };
    case "BARGE_IN":
      if (e.epoch !== s.epoch || s.phase !== "interviewer_speaking") return s;
      return { ...s, phase: "candidate_turn", closing: false };
    case "CANDIDATE_DONE":
      if (e.epoch !== s.epoch || s.phase !== "candidate_turn") return s;
      return { ...s, phase: "processing", turn: s.turn + 1, thinking: false };
    case "TURN_READY":
      // reply for an older turn, or from a dead session -> ignore
      if (e.epoch !== s.epoch || s.phase !== "processing" || e.turn !== s.turn) return s;
      return s; // the caller follows up with INTERVIEWER_SPEAKS
    case "PAUSE":
      if (!isLive(s.phase)) return s;
      return { ...s, phase: "paused", resumeTo: s.phase === "processing" ? "candidate_turn" : s.phase === "interviewer_speaking" ? "candidate_turn" : s.phase };
    case "RESUME":
      return s.phase === "paused" ? { ...s, phase: s.resumeTo ?? "candidate_turn", resumeTo: null } : s;
    case "END":
      if (isTerminal(s.phase) || s.phase === "evaluating" || s.phase === "ready" || s.phase === "checking_devices") return s;
      // new epoch: every in-flight async result from the old one is now stale
      return { ...s, phase: "ending", epoch: s.epoch + 1, closing: false, thinking: false, resumeTo: null };
    case "ENDED":
      return s.phase === "ending" ? { ...s, phase: "evaluating" } : s;
    case "REPORT_READY":
      return s.phase === "evaluating" && e.epoch === s.epoch ? { ...s, phase: "completed" } : s;
    case "FAIL":
      return { ...s, phase: "failed", error: e.error, epoch: s.epoch + 1 };
    case "RESET":
      return { ...initialMachine, epoch: s.epoch + 1 };
    default:
      return s;
  }
}
