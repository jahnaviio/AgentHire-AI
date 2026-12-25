// @vitest-environment jsdom
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useInterviewSession, type Deps, type MediaHandle } from "../src/lib/useInterviewSession";
import { planInterview } from "../server/agents/planner";
import { runReport, runTurn, __clearCaches } from "../server/agents/orchestrator";
import { __setLlmOverride } from "../server/llm";
import { storage, liveSession } from "../src/lib/storage";
import type { InterviewReport, InterviewSetup, SpeakLine } from "../shared/types";

const setup: InterviewSetup = { role: "Data Analyst", level: "entry", type: "mixed", durationMin: 10, difficulty: "medium", interviewerId: "ira", coaching: false };
const settings = { lang: "en-US", cameraAnalysis: false, captions: true, headphones: false } as const;
const ANSWER = "I would start by clarifying the requirement, then use data to find the cause. For example in a project I looked at the numbers by segment because that shows where the problem is, and then I explained the result to my team so that we could decide what to do next.";

/** Fake devices that behave like the browser ones: speech takes a moment and can be cancelled. */
function makeHarness(opts: { speakMs?: number; turnDelayMs?: number; failTurns?: number } = {}) {
  const spoken: SpeakLine[] = []; let pending: ((r: "done" | "cancelled") => void) | null = null; let speakCalls = 0;
  const voice = {
    supported: true, notes: [] as string[], onLine: undefined as ((l: SpeakLine) => void) | undefined,
    init: vi.fn(async () => ({})),
    speak: vi.fn((lines: SpeakLine[]) => new Promise<"done" | "cancelled">((resolve) => {
      speakCalls++; pending?.("cancelled"); pending = resolve;
      lines.forEach((l) => { spoken.push(l); voice.onLine?.(l); });
      setTimeout(() => { if (pending === resolve) { pending = null; resolve("done"); } }, opts.speakMs ?? 5);
    })),
    cancel: vi.fn(() => { pending?.("cancelled"); pending = null; }),
  };
  let handlers: any = null; const listener = { start: vi.fn(), stop: vi.fn() };
  let failures = opts.failTurns ?? 0; const turnSpy = vi.fn();
  const deps: Deps = {
    api: {
      plan: async (s, n) => ({ plan: await planInterview(s, n) }),
      turn: async (b, signal) => {
        turnSpy(b.utterance);
        if (opts.turnDelayMs) await new Promise((r) => setTimeout(r, opts.turnDelayMs));
        if (signal?.aborted) throw new Error("aborted");
        if (failures > 0) { failures--; throw new Error("network down"); }
        return runTurn(b);
      },
      report: async (b: any) => ({ report: await runReport(b) }),
    },
    createVoice: () => voice as any,
    createListener: (h) => { handlers = h; return listener as any; },
    micSupported: () => true,
  };
  const stopAll = vi.fn();
  const media: MediaHandle = { stream: null, getVideo: () => null, vision: null, stopAll };
  return { deps, voice, listener, media, spoken, turnSpy, stopAll, say: (t: string) => handlers.onFinal(t), get speakCalls() { return speakCalls; } };
}

function mount(h: ReturnType<typeof makeHarness>, s: InterviewSetup = setup) {
  const onReport = vi.fn<(r: InterviewReport) => void>();
  const hook = renderHook(() => useInterviewSession({ setup: s, candidateName: "Asha Rao", settings: { ...settings }, media: h.media, deps: h.deps, onReport }));
  return { ...hook, onReport };
}
const phase = (r: any) => r.result.current.phase;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); __clearCaches(); __setLlmOverride(null); });
afterEach(() => { vi.useRealTimers(); });

describe("live interview session (real agents, fake devices)", () => {
  it("runs a complete interview: speaks, listens, evaluates, and produces + saves a report", async () => {
    const h = makeHarness(); const r = mount(h);
    await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    expect(h.spoken[0].speaker).toBe("ira"); expect(h.listener.start).toHaveBeenCalled();
    let guard = 0;
    while (phase(r) !== "evaluating" && phase(r) !== "completed" && guard++ < 30) {
      await waitFor(() => expect(["candidate_turn", "evaluating", "completed"]).toContain(phase(r)), { timeout: 3000 });
      if (phase(r) !== "candidate_turn") break;
      act(() => { h.say(ANSWER); });
      await act(async () => { r.result.current.doneSpeaking(); });
    }
    await waitFor(() => expect(r.onReport).toHaveBeenCalled(), { timeout: 5000 });
    const report = r.onReport.mock.calls[0][0];
    expect(report.evaluations.length).toBeGreaterThanOrEqual(3); expect(report.overall).not.toBeNull(); expect(report.candidate).toBe("Asha Rao");
    expect(storage.getReport(report.id)?.role).toBe("Data Analyst"); expect(liveSession.load()).toBeNull();
    expect(phase(r)).toBe("completed");
    // devices released
    expect(h.stopAll).toHaveBeenCalled(); expect(h.listener.stop).toHaveBeenCalled();
    // no question asked twice
    const qs = report.transcript.filter((t) => t.kind === "question").map((t) => t.itemId); expect(new Set(qs).size).toBe(qs.length);
    // the final turn is the interviewer's goodbye
    expect(report.transcript.at(-1)!.kind).toBe("closing");
  });

  it("barge-in: interrupting stops speech immediately and starts listening, without advancing the interview", async () => {
    const h = makeHarness({ speakMs: 400 }); const r = mount(h);
    await act(async () => { void r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("interviewer_speaking"));
    const cancelsBefore = h.voice.cancel.mock.calls.length;
    act(() => { r.result.current.bargeIn(); });
    expect(h.voice.cancel.mock.calls.length).toBeGreaterThan(cancelsBefore);
    expect(phase(r)).toBe("candidate_turn"); expect(h.listener.start).toHaveBeenCalled();
    await new Promise((x) => setTimeout(x, 500)); // the cancelled speech must not "finish" and double-advance
    expect(phase(r)).toBe("candidate_turn");
  });

  it("a spoken request to repeat re-asks the same question and is not treated as an answer", async () => {
    const h = makeHarness(); const r = mount(h);
    await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    const firstQ = r.result.current.transcript.filter((t) => t.kind === "question").at(-1)!;
    act(() => { h.say("Sorry, could you repeat the question please?"); });
    await act(async () => { r.result.current.doneSpeaking(); });
    await waitFor(() => expect(r.result.current.transcript.some((t) => t.kind === "repeat")).toBe(true));
    const t = r.result.current.transcript;
    expect(t.filter((x) => x.kind === "answer")).toHaveLength(0);
    expect(t.filter((x) => x.kind === "repeat").at(-1)!.text).toContain(firstQ.text.split(". ").pop()!.slice(0, 20));
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
  });

  it("clarification and 'excuse me' keep the same question open", async () => {
    const h = makeHarness(); const r = mount(h);
    await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    const asked = () => r.result.current.transcript.filter((t) => t.kind === "question").length;
    for (const u of ["Excuse me, can I ask something?", "What do you mean by that?"]) {
      act(() => { h.say(u); }); await act(async () => { r.result.current.doneSpeaking(); });
      await waitFor(() => expect(phase(r)).toBe("candidate_turn"), { timeout: 3000 });
    }
    expect(asked()).toBe(1); expect(r.result.current.transcript.some((t) => t.kind === "clarification")).toBe(true);
  });

  it("End Interview during the candidate's turn: stops everything immediately, nothing continues afterwards", async () => {
    const h = makeHarness(); const r = mount(h);
    await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    act(() => { h.say(ANSWER); });
    h.turnSpy.mockClear(); const speaksBefore = h.speakCalls;
    act(() => { r.result.current.endNow(); });
    expect(h.voice.cancel).toHaveBeenCalled(); expect(h.listener.stop).toHaveBeenCalled(); expect(h.stopAll).toHaveBeenCalled();
    await waitFor(() => expect(r.onReport).toHaveBeenCalled(), { timeout: 5000 });
    expect(h.speakCalls).toBe(speaksBefore); expect(h.turnSpy).not.toHaveBeenCalled();
    expect(phase(r)).toBe("completed");
    // timers must not revive the session
    await new Promise((x) => setTimeout(x, 300)); expect(h.speakCalls).toBe(speaksBefore); expect(h.listener.start.mock.calls.length).toBe(1);
  });

  it("End Interview while the server is still thinking: the late reply is discarded (no zombie speech)", async () => {
    const h = makeHarness({ turnDelayMs: 150 }); const r = mount(h);
    await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    act(() => { h.say(ANSWER); }); await act(async () => { r.result.current.doneSpeaking(); });
    expect(phase(r)).toBe("processing"); const speaksBefore = h.speakCalls;
    act(() => { r.result.current.endNow(); });
    await waitFor(() => expect(r.onReport).toHaveBeenCalled(), { timeout: 5000 });
    await new Promise((x) => setTimeout(x, 400));
    expect(h.speakCalls).toBe(speaksBefore);
  });

  it("pause stops speech and listening; resume re-asks the question and continues", async () => {
    const h = makeHarness(); const r = mount(h);
    await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    act(() => { r.result.current.pause(); });
    expect(phase(r)).toBe("paused"); expect(h.listener.stop).toHaveBeenCalled();
    await act(async () => { await r.result.current.resume(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    expect(h.spoken.at(-1)!.text).toMatch(/Welcome back/);
  });

  it("recovers from a server failure with an apology instead of hanging", async () => {
    const h = makeHarness({ failTurns: 0 }); const r = mount(h);
    await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    (h.deps.api as any).turn = async () => { throw new Error("down"); };
    act(() => { h.say(ANSWER); }); await act(async () => { r.result.current.doneSpeaking(); });
    await waitFor(() => expect(h.spoken.at(-1)!.text).toMatch(/technical hiccup/), { timeout: 3000 });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
  });

  it("start failure shows a clear error and a failed state (no endless loading)", async () => {
    const h = makeHarness(); (h.deps.api as any).plan = async () => { throw new Error("nope"); };
    const r = mount(h); await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("failed")); expect(r.result.current.error).toBeTruthy(); expect(h.stopAll).toHaveBeenCalled();
  });

  it("typed answers work when the microphone is unavailable", async () => {
    const h = makeHarness(); h.deps.micSupported = () => false; const r = mount(h);
    await act(async () => { await r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("candidate_turn"));
    expect(r.result.current.micIssue).toMatch(/type your answers/);
    await act(async () => { r.result.current.submitText(ANSWER); });
    await waitFor(() => expect(r.result.current.transcript.some((t) => t.kind === "answer")).toBe(true), { timeout: 3000 });
  });

  it("silence: nudges once, then moves on instead of waiting forever", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const h = makeHarness(); const r = mount(h);
    await act(async () => { void r.result.current.begin(); await vi.advanceTimersByTimeAsync(50); });
    expect(phase(r)).toBe("candidate_turn");
    const questionsBefore = r.result.current.transcript.filter((t) => t.kind === "question").length;
    await act(async () => { await vi.advanceTimersByTimeAsync(16000); });
    expect(h.spoken.at(-1)!.text).toMatch(/Take your time/);
    await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
    const t = r.result.current.transcript;
    expect(t.some((x) => x.text === "(no response)")).toBe(true);
    expect(t.filter((x) => x.kind === "question").length).toBe(questionsBefore + 1);
    act(() => { r.result.current.endNow(); }); await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  });

  it("'take a moment to think' relaxes the silence timer", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const h = makeHarness(); const r = mount(h);
    await act(async () => { void r.result.current.begin(); await vi.advanceTimersByTimeAsync(50); });
    act(() => { h.say("Can I take a moment to think?"); });
    await act(async () => { await vi.advanceTimersByTimeAsync(1500); }); // endpoint for control phrases
    await act(async () => { await vi.advanceTimersByTimeAsync(200); });
    expect(h.spoken.some((l) => /take your time|no rush|Take a moment/i.test(l.text))).toBe(true);
    const spokenBefore = h.spoken.length;
    await act(async () => { await vi.advanceTimersByTimeAsync(40000); }); // far beyond the normal 15s nudge
    expect(h.spoken.length).toBe(spokenBefore); expect(phase(r)).toBe("candidate_turn");
    act(() => { r.result.current.endNow(); }); await act(async () => { await vi.advanceTimersByTimeAsync(100); });
  });

  it("unmounting mid-interview releases devices and cancels speech", async () => {
    const h = makeHarness({ speakMs: 300 }); const r = mount(h);
    await act(async () => { void r.result.current.begin(); });
    await waitFor(() => expect(phase(r)).toBe("interviewer_speaking"));
    r.unmount();
    expect(h.voice.cancel).toHaveBeenCalled(); expect(h.stopAll).toHaveBeenCalled(); expect(h.listener.stop).toHaveBeenCalled();
    expect(liveSession.load()).not.toBeNull(); // a refresh can offer to resume
  });

  it("panel interviews use both voices and never overlap them", async () => {
    const h = makeHarness(); const r = mount(h, { ...setup, interviewerId: "panel", durationMin: 15 });
    await act(async () => { await r.result.current.begin(); });
    for (let i = 0; i < 6 && !["evaluating", "completed"].includes(phase(r)); i++) {
      await waitFor(() => expect(["candidate_turn", "evaluating", "completed"]).toContain(phase(r)), { timeout: 3000 });
      if (phase(r) !== "candidate_turn") break;
      act(() => { h.say(ANSWER); }); await act(async () => { r.result.current.doneSpeaking(); });
    }
    expect(new Set(h.spoken.map((l) => l.speaker))).toEqual(new Set(["john", "maya"]));
    expect(h.voice.speak.mock.calls.length).toBeGreaterThan(2);
    act(() => { r.result.current.endNow(); }); await waitFor(() => expect(r.onReport).toHaveBeenCalled(), { timeout: 5000 });
  });
});
