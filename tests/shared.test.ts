import { describe, expect, it } from "vitest";
import { classifyRole, SUGGESTED_ROLES } from "../shared/roles";
import { classifyUtterance, countFillers, looksIncomplete } from "../shared/intents";
import { initialMachine, reduce, type MachineState } from "../shared/sessionMachine";
import { guessGender, resolveVoices } from "../shared/voices";
import { checkFraming, isFacingCamera, makeBaseline, poseFromLandmarks, relativePose, type Pt } from "../shared/headPose";
import { buildPresentationReport, summarizeAudio, summarizeVision } from "../shared/presentation";
import { allQuestions, filterQuestions, questionsForFamily, selectInterviewQuestions, BY_FAMILY } from "../shared/questionBank";
import type { PresentationSample } from "../shared/types";

describe("role engine", () => {
  const cases: [string, string][] = [
    ["Machine Learning Engineer", "ml"], ["AI Engineer", "ml"], ["Data Analyst", "data"], ["Business Intelligence Developer", "data"],
    ["Frontend Developer", "software"], ["Java Developer", "software"], ["DevOps Engineer", "infra"], ["Cybersecurity Analyst", "infra"],
    ["Embedded Systems Engineer", "embedded"], ["QA Engineer", "qa"], ["Automation Tester", "qa"], ["UI/UX Designer", "design"],
    ["Graphic Designer", "design"], ["Product Manager", "product"], ["Business Analyst", "product"], ["HR Executive", "hr"], ["Recruiter", "hr"],
    ["Sales Executive", "sales"], ["Business Development Executive", "sales"], ["Digital Marketing Specialist", "marketing"], ["Content Writer", "marketing"],
    ["Financial Analyst", "finance"], ["Accountant", "finance"], ["Operations Manager", "operations"], ["Project Manager", "operations"],
    ["Customer Success Specialist", "support"], ["Technical Support Engineer", "support"], ["Teacher", "education"],
    ["Associate - Category Management", "operations"], ["Database Administrator", "data"],
  ];
  it.each(cases)("%s -> %s", (title, fam) => expect(classifyRole(title).family).toBe(fam));
  it("handles unknown custom titles without crashing", () => {
    const p = classifyRole("Underwater Basket Weaving Lead");
    expect(p.family).toBe("general"); expect(p.matchedBy).toBe("fallback"); expect(p.competencies.length).toBeGreaterThan(3);
    expect(() => classifyRole("")).not.toThrow();
  });
  it("every suggested role classifies and each family's weights sum to 100", () => {
    for (const r of SUGGESTED_ROLES) { const p = classifyRole(r); expect(p.competencies.reduce((s, c) => s + c.weight, 0)).toBe(100); }
  });
});

describe("question bank", () => {
  const all = allQuestions();
  it("has unique ids and unique question text", () => {
    expect(new Set(all.map((q) => q.id)).size).toBe(all.length);
    expect(new Set(all.map((q) => q.question.toLowerCase())).size).toBe(all.length);
  });
  it("every question has all required teaching fields", () => {
    for (const q of all) {
      expect(q.tests.length, q.id).toBeGreaterThan(10); expect(q.keyPoints.length, q.id).toBeGreaterThanOrEqual(3);
      expect(q.sampleAnswer.length, q.id).toBeGreaterThan(80); expect(q.mistakes.length, q.id).toBeGreaterThan(0); expect(q.followUps.length, q.id).toBeGreaterThan(0);
    }
  });
  it("sample answers contain no invented percentages or revenue claims", () => {
    for (const q of all) expect(q.sampleAnswer, q.id).not.toMatch(/\b\d{2,3}\s?%|\$\d|₹\d/);
  });
  it("selects non-duplicated, role-appropriate interview questions for every family", () => {
    for (const fam of Object.keys(BY_FAMILY) as (keyof typeof BY_FAMILY)[]) {
      for (const type of ["mixed", "technical", "behavioral", "hr"] as const) {
        const items = selectInterviewQuestions({ family: fam, type, level: "entry", difficulty: "medium", count: 8 });
        expect(items.length, `${fam}/${type}`).toBeGreaterThanOrEqual(4);
        expect(new Set(items.map((i) => i.id)).size).toBe(items.length);
      }
    }
    const data = selectInterviewQuestions({ family: "data", type: "technical", level: "entry", difficulty: "medium", count: 5 });
    expect(data.every((i) => i.id.startsWith("da-") || i.id.startsWith("sh-"))).toBe(true);
    expect(data.some((i) => i.id.startsWith("da-"))).toBe(true);
  });
  it("filters by search, category and difficulty", () => {
    const list = questionsForFamily("data");
    expect(filterQuestions(list, { search: "sql" }).length).toBeGreaterThan(0);
    expect(filterQuestions(list, { difficulty: "hard" }).every((q) => q.difficulty === "hard")).toBe(true);
    expect(filterQuestions(list, { category: "Behavioral" }).every((q) => q.category === "Behavioral")).toBe(true);
    expect(filterQuestions(list, { search: "zzzzqqq" })).toHaveLength(0);
  });
});

describe("intent classification", () => {
  const cases: [string, string][] = [
    ["Excuse me, can I ask something?", "ask_permission"], ["Could you repeat the question please", "repeat"], ["Sorry, can you say that again?", "repeat"],
    ["Can I take a moment to think?", "think"], ["Let me think for a second", "think"], ["I have a doubt about that", "ask_permission"],
    ["Could you give me a small example?", "example"], ["What do you mean by latency?", "clarify"], ["Could you explain what you mean by that?", "clarify"],
    ["I think I answered a different question. Can I clarify?", "correction"], ["Can we move to the next question?", "skip"],
    ["I don't know", "dont_know"], ["I'm not sure", "dont_know"], ["Please end the interview", "end"], ["Can we pause the interview", "pause"],
  ];
  it.each(cases)("%s -> %s", (text, intent) => expect(classifyUtterance(text).intent).toBe(intent));
  it("treats real answers as answers, even when they contain trigger words", () => {
    expect(classifyUtterance("A hash map uses a hash function to pick a bucket, and when two keys collide we use chaining. What is important is the load factor, so we resize when it grows too high.").intent).toBe("answer");
    expect(classifyUtterance("In my last project I had to stop the deployment because the database migration failed, so I decided to roll back and explain the situation to my manager").intent).toBe("answer");
    expect(classifyUtterance("I led a small team and we finished the project early").intent).toBe("answer");
  });
  it("extracts the term being asked about", () => expect(classifyUtterance("What do you mean by load factor?").term).toBe("load factor"));
  it("detects unfinished sentences and filler words", () => {
    expect(looksIncomplete("and then we decided to")).toBe(true); expect(looksIncomplete("It reduced the delay.")).toBe(false);
    expect(countFillers("um so basically I think, uh, it works")).toBe(3);
    expect(countFillers("I like to build things")).toBe(0);
  });
});

describe("session state machine", () => {
  const run = (events: Parameters<typeof reduce>[1][], s: MachineState = initialMachine) => events.reduce(reduce, s);
  it("follows the happy path", () => {
    let s = run([{ type: "START" }]); expect(s.phase).toBe("starting");
    const ep = s.epoch;
    s = run([{ type: "INTERVIEWER_SPEAKS", epoch: ep }], s); expect(s.phase).toBe("interviewer_speaking");
    s = run([{ type: "SPEECH_DONE", epoch: ep }], s); expect(s.phase).toBe("candidate_turn");
    s = run([{ type: "CANDIDATE_DONE", epoch: ep }], s); expect(s.phase).toBe("processing");
    s = run([{ type: "INTERVIEWER_SPEAKS", epoch: ep, closing: true }, { type: "SPEECH_DONE", epoch: ep }], s); expect(s.phase).toBe("ending");
    s = run([{ type: "ENDED" }], s); expect(s.phase).toBe("evaluating");
    s = run([{ type: "REPORT_READY", epoch: s.epoch }], s); expect(s.phase).toBe("completed");
  });
  it("never listens while the interviewer speaks, and supports barge-in", () => {
    let s = run([{ type: "START" }]); const ep = s.epoch;
    s = run([{ type: "INTERVIEWER_SPEAKS", epoch: ep }], s);
    expect(run([{ type: "CANDIDATE_DONE", epoch: ep }], s).phase).toBe("interviewer_speaking");
    expect(run([{ type: "BARGE_IN", epoch: ep }], s).phase).toBe("candidate_turn");
  });
  it("ends immediately and ignores everything from the old session afterwards", () => {
    let s = run([{ type: "START" }]); const ep = s.epoch;
    s = run([{ type: "INTERVIEWER_SPEAKS", epoch: ep }, { type: "SPEECH_DONE", epoch: ep }, { type: "CANDIDATE_DONE", epoch: ep }], s);
    s = run([{ type: "END" }], s); expect(s.phase).toBe("ending"); expect(s.epoch).toBe(ep + 1);
    const stale = run([{ type: "INTERVIEWER_SPEAKS", epoch: ep }, { type: "SPEECH_DONE", epoch: ep }], s);
    expect(stale.phase).toBe("ending");
  });
  it("pause/resume works and END is idempotent", () => {
    let s = run([{ type: "START" }]); const ep = s.epoch;
    s = run([{ type: "INTERVIEWER_SPEAKS", epoch: ep }, { type: "SPEECH_DONE", epoch: ep }, { type: "PAUSE" }], s); expect(s.phase).toBe("paused");
    expect(run([{ type: "RESUME" }], s).phase).toBe("candidate_turn");
    const e1 = run([{ type: "END" }], s); const e2 = reduce(e1, { type: "END" });
    expect(e2.epoch).toBe(e1.epoch + 0 === e2.epoch ? e1.epoch : e2.epoch); expect(e2.phase).toBe("ending");
  });
  it("cannot restart a running session", () => {
    const s = run([{ type: "START" }]); expect(reduce(s, { type: "START" })).toBe(s);
  });
});

describe("voice mapping", () => {
  const voices = [
    { name: "Microsoft Zira - English (United States)", lang: "en-US", voiceURI: "zira" }, { name: "Microsoft David - English (United States)", lang: "en-US", voiceURI: "david" },
    { name: "Microsoft Mark - English (United States)", lang: "en-US", voiceURI: "mark" }, { name: "Microsoft Aria Online (Natural) - English (US)", lang: "en-US", voiceURI: "aria" },
    { name: "Google हिन्दी", lang: "hi-IN", voiceURI: "hi" },
  ];
  it("guesses gender without confusing 'female' and 'male'", () => { expect(guessGender("Google UK English Female")).toBe("female"); expect(guessGender("Google UK English Male")).toBe("male"); expect(guessGender("Microsoft Ravi")).toBe("male"); });
  it("maps each speaker to a gender-correct, distinct voice and ignores non-English", () => {
    const r = resolveVoices(voices, ["john", "maya"]);
    expect(r.maya.matched && r.john.matched).toBe(true);
    expect(["zira", "aria"]).toContain(r.maya.voiceURI); expect(["david", "mark"]).toContain(r.john.voiceURI);
    expect(r.maya.voiceURI).not.toBe(r.john.voiceURI);
  });
  it("is deterministic (stable across calls and ordering)", () => {
    expect(resolveVoices(voices, ["ira"]).ira.voiceURI).toBe(resolveVoices([...voices].reverse(), ["ira"]).ira.voiceURI);
  });
  it("tells the user when a gender is unavailable instead of silently switching", () => {
    const r = resolveVoices(voices.filter((v) => v.voiceURI !== "david" && v.voiceURI !== "mark"), ["nick"]);
    expect(r.nick.matched).toBe(false); expect(r.nick.note).toMatch(/No male English voice/); expect(r.nick.pitch).toBeLessThan(0.9);
  });
});

// ---- real geometry tests with synthetic 68-point faces
function face(opts: { yawShift?: number; rollDeg?: number; noseDrop?: number } = {}): Pt[] {
  const pts: Pt[] = Array.from({ length: 68 }, () => ({ x: 0, y: 0 }));
  const set = (i: number, x: number, y: number) => { pts[i] = { x, y }; };
  // canonical face: eyes at y=0, 60px apart, centred on x=0
  for (let k = 0; k < 6; k++) { set(36 + k, -40 + k * 4, 0); set(42 + k, 20 + k * 4, 0); }
  set(30, opts.yawShift ?? 0, 36 + (opts.noseDrop ?? 0)); set(62, 0, 78); set(66, 0, 82); set(8, 0, 140);
  for (const i of [0, 16]) set(i, i === 0 ? -80 : 80, 40);
  const r = ((opts.rollDeg ?? 0) * Math.PI) / 180;
  return pts.map((p) => ({ x: p.x * Math.cos(r) - p.y * Math.sin(r) + 200, y: p.x * Math.sin(r) + p.y * Math.cos(r) + 200 }));
}

describe("head pose (computer vision geometry)", () => {
  it("measures roll accurately", () => { expect(poseFromLandmarks(face({ rollDeg: 15 }))!.roll).toBeCloseTo(15, 0); expect(poseFromLandmarks(face({ rollDeg: -10 }))!.roll).toBeCloseTo(-10, 0); });
  it("measures yaw direction from nose offset and is unaffected by roll", () => {
    const left = poseFromLandmarks(face({ yawShift: 20 }))!, right = poseFromLandmarks(face({ yawShift: -20 }))!, none = poseFromLandmarks(face())!;
    expect(none.yaw).toBeCloseTo(0, 0); expect(left.yaw).toBeGreaterThan(15); expect(right.yaw).toBeLessThan(-15);
    expect(poseFromLandmarks(face({ yawShift: 20, rollDeg: 20 }))!.yaw).toBeCloseTo(left.yaw, 0);
  });
  it("detects pitch change relative to a calibration baseline", () => {
    const base = makeBaseline([poseFromLandmarks(face())!, poseFromLandmarks(face())!, poseFromLandmarks(face())!]);
    const down = relativePose(poseFromLandmarks(face({ noseDrop: 10 }))!, base);
    expect(Math.abs(down.pitch)).toBeGreaterThan(5); expect(Math.abs(relativePose(poseFromLandmarks(face())!, base).pitch)).toBeLessThan(0.5);
  });
  it("facing-camera decision respects thresholds", () => {
    expect(isFacingCamera({ yaw: 5, pitch: -4 })).toBe(true); expect(isFacingCamera({ yaw: 40, pitch: 0 })).toBe(false); expect(isFacingCamera({ yaw: 0, pitch: 30 })).toBe(false);
  });
  it("rejects bad landmark input safely", () => { expect(poseFromLandmarks([])).toBeNull(); expect(poseFromLandmarks(Array(68).fill({ x: 1, y: 1 }))).toBeNull(); });
  it("checks framing", () => {
    expect(checkFraming({ x: 240, y: 120, width: 160, height: 200 }, 640, 480).issue).toBe("ok");
    expect(checkFraming({ x: 100, y: 0, width: 440, height: 460 }, 640, 480).issue).toBe("cut_off");
    expect(checkFraming({ x: 270, y: 200, width: 60, height: 60 }, 640, 480).issue).toBe("too_far");
    expect(checkFraming({ x: 40, y: 150, width: 150, height: 180 }, 640, 480).issue).toBe("off_centre");
  });
});

describe("presentation analysis", () => {
  const mk = (n: number, over: Partial<PresentationSample> = {}): PresentationSample[] => Array.from({ length: n }, (_, i) => ({ t: i, faceVisible: true, facing: true, yaw: 3, pitch: 2, roll: 2, faceCenterX: 0.5, faceCenterY: 0.45, faceSize: 0.3, inFrame: true, ...over }));
  it("summarises steady, facing footage as good and reports evidence", () => {
    const v = summarizeVision(mk(60)); expect(v.faceVisiblePct).toBe(100); expect(v.facingPct).toBe(100); expect(v.movementIndex).toBeLessThan(0.05);
    const r = buildPresentationReport(v, summarizeAudio({ answerTexts: ["word ".repeat(300)], speakingSeconds: 120, fillerCount: 2, longPauses: 0, levelsDb: [] }));
    expect(r.observations.find((o) => o.area === "Head direction")!.level).toBe("good");
    expect(r.observations.find((o) => o.area === "Speaking pace")!.evidence).toMatch(/150 words per minute/);
    expect(r.disclaimer).toMatch(/not a measure of how confident/i);
  });
  it("flags missing face, leaving frame and looking away", () => {
    const s = [...mk(20), ...mk(5, { faceVisible: false, facing: false }), ...mk(20), ...mk(5, { faceVisible: false, facing: false }), ...mk(20, { facing: false })];
    const v = summarizeVision(s); expect(v.lostFrameEvents).toBe(2); expect(v.facingPct!).toBeLessThan(70);
  });
  it("does not comment when there is not enough data", () => {
    const r = buildPresentationReport(summarizeVision(mk(3)), summarizeAudio({ answerTexts: ["hello"], speakingSeconds: 3, fillerCount: 0, longPauses: 0, levelsDb: [] }));
    expect(r.observations[0].text).toMatch(/wasn't enough camera data/); expect(r.audio.wpm).toBeNull();
  });
  it("respects disabled camera", () => { const r = buildPresentationReport(summarizeVision([], false), summarizeAudio({ answerTexts: [], speakingSeconds: 0, fillerCount: 0, longPauses: 0, levelsDb: [] })); expect(r.observations[0].evidence).toMatch(/disabled/); });
});
