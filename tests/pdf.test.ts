import { describe, expect, it } from "vitest";
import { ascii, buildQuestionsPdf, buildReportPdf } from "../src/lib/pdf";
import { questionsForFamily } from "../shared/questionBank";
import { planInterview } from "../server/agents/planner";
import { runReport } from "../server/agents/orchestrator";
import type { InterviewSetup, TranscriptTurn } from "../shared/types";

const text = (doc: any) => Buffer.from(doc.output("arraybuffer")).toString("latin1");

describe("PDF export", () => {
  it("sanitises characters the built-in font can't draw", () => { expect(ascii("It’s “great” — 5°… ≥ 3 • ok")).toBe(`It's "great" - 5 deg... >= 3 - ok`); expect(ascii("నమస్తే")).toBe("??????"); });
  it("question PDF contains real content across multiple pages", () => {
    const qs = questionsForFamily("data"); const doc = buildQuestionsPdf("Data Analyst", qs); const raw = text(doc);
    expect(doc.getNumberOfPages()).toBeGreaterThan(2); expect(raw).toContain("Interview questions: Data Analyst"); expect(raw).toContain("window function"); expect(raw).toContain("Sample answer");
    expect(raw.startsWith("%PDF-")).toBe(true);
  });
  it("practice-sheet mode omits answers", () => {
    const raw = text(buildQuestionsPdf("Teacher", questionsForFamily("education").slice(0, 3), { withAnswers: false }));
    expect(raw).toContain("Interview questions: Teacher"); expect(raw).not.toContain("Sample answer");
  });
  it("report PDF includes score, per-question feedback, plan and disclaimer", async () => {
    const setup: InterviewSetup = { role: "Sales Executive", level: "entry", type: "mixed", durationMin: 10, difficulty: "medium", interviewerId: "ira", coaching: false };
    const plan = await planInterview(setup, "Asha"); const item = plan.items[0];
    const transcript: TranscriptTurn[] = [{ id: "1", speaker: "ira", text: item.question, kind: "question", itemId: item.id, at: 0 }, { id: "2", speaker: "candidate", kind: "answer", itemId: item.id, at: 1, text: "I would research the company first, ask open questions about their goals and challenges, listen carefully and then agree a clear next step, for example a follow-up demo." }];
    const report = await runReport({ setup, candidateName: "Asha Rao", plan, transcript, durationSec: 300, presentation: { visionEnabled: false, samples: [], audio: { answerTexts: [], speakingSeconds: 0, fillerCount: 0, longPauses: 0, levelsDb: [] } } });
    const doc = buildReportPdf(report); const raw = text(doc);
    expect(raw).toContain("Interview report"); expect(raw).toContain("Asha Rao"); expect(raw).toContain("Overall practice score"); expect(raw).toContain("A stronger answer"); expect(raw).toContain("not a measure of how confident");
    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(2);
  });
});
