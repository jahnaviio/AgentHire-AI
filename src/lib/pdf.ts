import { jsPDF } from "jspdf";
import type { BankQuestion, InterviewReport } from "../../shared/types";
import { LEVEL_LABELS } from "../../shared/roles";

/** The built-in PDF fonts only support Latin characters; map common typography and replace the rest. */
// eslint-disable-next-line no-control-regex
const NON_LATIN = /[^\x09\x0A\x0D\x20-\x7E\u00A0-\u00FF]/g;
export function ascii(s: string): string {
  return (s ?? "")
    .replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/[\u2013\u2014]/g, "-").replace(/\u2026/g, "...")
    .replace(/[\u2022\u25CF]/g, "-").replace(/\u00B0/g, " deg").replace(/\u2265/g, ">=").replace(/\u2264/g, "<=").replace(/\u2192/g, "->").replace(/\u00D7/g, "x")
    .replace(NON_LATIN, "?");
}

const GREEN: [number, number, number] = [6, 95, 70];
const MINT: [number, number, number] = [236, 253, 245];

class Writer {
  doc = new jsPDF({ unit: "pt", format: "a4", compress: false });
  y = 56; readonly m = 48; readonly w = 595.28 - 96; readonly bottom = 800;
  constructor(private footer: string) {}
  private ensure(h: number) { if (this.y + h > this.bottom) { this.doc.addPage(); this.y = 56; } }
  title(t: string, sub?: string) {
    this.doc.setFillColor(...GREEN); this.doc.rect(0, 0, 595.28, 78, "F");
    this.doc.setTextColor(255); this.doc.setFont("helvetica", "bold"); this.doc.setFontSize(20); this.doc.text(ascii(t), this.m, 40);
    if (sub) { this.doc.setFont("helvetica", "normal"); this.doc.setFontSize(10); this.doc.text(ascii(sub), this.m, 60); }
    this.doc.setTextColor(30); this.y = 104;
  }
  h(t: string) { this.ensure(40); this.y += 8; this.doc.setFont("helvetica", "bold"); this.doc.setFontSize(13); this.doc.setTextColor(...GREEN); this.doc.text(ascii(t), this.m, this.y); this.doc.setDrawColor(...GREEN); this.doc.line(this.m, this.y + 4, this.m + this.w, this.y + 4); this.doc.setTextColor(30); this.y += 22; }
  h2(t: string) { this.ensure(26); this.doc.setFont("helvetica", "bold"); this.doc.setFontSize(11); this.doc.setTextColor(30); const ls = this.doc.splitTextToSize(ascii(t), this.w); this.ensure(ls.length * 14 + 6); this.doc.text(ls, this.m, this.y); this.y += ls.length * 14 + 2; }
  p(t: string, o: { size?: number; bold?: boolean; color?: [number, number, number]; indent?: number } = {}) {
    this.doc.setFont("helvetica", o.bold ? "bold" : "normal"); this.doc.setFontSize(o.size ?? 10); this.doc.setTextColor(...(o.color ?? [40, 40, 40]));
    const ls = this.doc.splitTextToSize(ascii(t), this.w - (o.indent ?? 0)); const lh = (o.size ?? 10) * 1.45;
    for (const l of ls) { this.ensure(lh); this.doc.text(l, this.m + (o.indent ?? 0), this.y); this.y += lh; }
    this.y += 3;
  }
  bullets(items: string[], o: { size?: number } = {}) { for (const it of items) { const ls = this.doc.splitTextToSize(ascii(it), this.w - 14); const lh = (o.size ?? 10) * 1.45; this.doc.setFont("helvetica", "normal"); this.doc.setFontSize(o.size ?? 10); this.doc.setTextColor(40); ls.forEach((l: string, i: number) => { this.ensure(lh); if (i === 0) this.doc.text("-", this.m + 2, this.y); this.doc.text(l, this.m + 14, this.y); this.y += lh; }); } this.y += 3; }
  box(t: string) { const ls = this.doc.splitTextToSize(ascii(t), this.w - 20); const h = ls.length * 14 + 14; this.ensure(h + 6); this.doc.setFillColor(...MINT); this.doc.roundedRect(this.m, this.y - 10, this.w, h, 4, 4, "F"); this.doc.setFont("helvetica", "normal"); this.doc.setFontSize(10); this.doc.setTextColor(30); this.doc.text(ls, this.m + 10, this.y + 4); this.y += h + 6; }
  gap(n = 6) { this.y += n; }
  finish() {
    const n = this.doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) { this.doc.setPage(i); this.doc.setFontSize(8); this.doc.setTextColor(130); this.doc.setFont("helvetica", "normal"); this.doc.text(ascii(this.footer), this.m, 826); this.doc.text(`Page ${i} of ${n}`, 595.28 - this.m - 50, 826); }
    return this.doc;
  }
}

export function buildQuestionsPdf(role: string, questions: BankQuestion[], opts: { withAnswers?: boolean } = {}): jsPDF {
  const w = new Writer("AgentHire - interview question practice sheet");
  w.title(`Interview questions: ${role}`, `${questions.length} questions - ${opts.withAnswers === false ? "practice sheet" : "with key points and sample answers"}`);
  questions.forEach((q, i) => {
    w.h2(`${i + 1}. ${q.question}`);
    w.p(`${q.category}  |  ${q.difficulty}`, { size: 9, color: [90, 90, 90] });
    if (opts.withAnswers !== false) {
      w.p(`What the interviewer is testing: ${q.tests}`, { size: 9.5 });
      w.p("A strong answer covers:", { bold: true, size: 9.5 }); w.bullets(q.keyPoints, { size: 9.5 });
      w.p("Sample answer:", { bold: true, size: 9.5 }); w.p(q.sampleAnswer, { size: 9.5, indent: 8 });
      if (q.example) { w.p("Example:", { bold: true, size: 9.5 }); w.p(q.example, { size: 9.5, indent: 8 }); }
      w.p("Common mistakes:", { bold: true, size: 9.5 }); w.bullets(q.mistakes, { size: 9.5 });
      w.p("Likely follow-ups:", { bold: true, size: 9.5 }); w.bullets(q.followUps, { size: 9.5 });
    } else w.gap(40);
    w.gap(8);
  });
  return w.finish();
}

const fmtDur = (s: number) => `${Math.floor(s / 60)} min ${s % 60} sec`;

export function buildReportPdf(r: InterviewReport): jsPDF {
  const w = new Writer(`AgentHire interview report - ${r.candidate} - ${new Date(r.date).toLocaleDateString()}`);
  w.title("Interview report", `${r.candidate}  |  ${r.role}  |  ${new Date(r.date).toLocaleString()}`);
  w.p(`Interviewer: ${r.interviewer}   |   Level: ${LEVEL_LABELS[r.level] ?? r.level}   |   Duration: ${fmtDur(r.durationSec)}   |   Questions: ${r.evaluations.length}`, { size: 9.5, color: [90, 90, 90] });
  w.h("Overall");
  w.box(r.overall === null ? "Overall score: not available (not enough answers to assess)." : `Overall practice score: ${r.overall} / 100`);
  w.p(r.readiness);
  if (r.competencyScores.length) { w.h("Score by area"); w.bullets(r.competencyScores.map((c) => `${c.label}: ${c.score ?? "-"} / 100`)); }
  if (r.strengths.length) { w.h("Strong areas"); w.bullets(r.strengths); }
  if (r.improvements.length) { w.h("Areas to improve"); w.bullets(r.improvements); }
  if (r.missedConcepts.length) { w.h("Concepts to revisit"); w.bullets(r.missedConcepts); }
  w.h("Communication & presentation");
  w.p(r.presentation.summary);
  w.bullets(r.presentation.observations.map((o) => `${o.area}: ${o.text} [${o.evidence}]`));
  w.p(r.presentation.disclaimer, { size: 8.5, color: [110, 110, 110] });
  w.h("Question by question");
  r.evaluations.forEach((e, i) => {
    w.h2(`Q${i + 1}. ${e.question}`);
    w.p(e.score === null ? "Score: not scored" : `Score: ${e.score} / 100  (${e.method === "ai" ? "AI review" : "built-in estimate"}, confidence: ${e.confidence})`, { bold: true, size: 9.5 });
    w.p(`Your answer: ${e.answer.trim() || "(no answer)"}`, { size: 9.5, indent: 8 });
    w.p(e.explanation, { size: 9.5 });
    if (e.strengths.length) { w.p("Strengths:", { bold: true, size: 9.5 }); w.bullets(e.strengths, { size: 9.5 }); }
    if (e.missing.length) { w.p("Missing points:", { bold: true, size: 9.5 }); w.bullets(e.missing, { size: 9.5 }); }
    if (e.weakReasoning.length) { w.p("Weak or incorrect reasoning:", { bold: true, size: 9.5 }); w.bullets(e.weakReasoning, { size: 9.5 }); }
    w.p(`How to improve: ${e.improve}`, { size: 9.5 });
    w.p("A stronger answer:", { bold: true, size: 9.5 }); w.p(e.strongerAnswer, { size: 9.5, indent: 8 });
    if (e.note) w.p(e.note, { size: 8.5, color: [110, 110, 110] });
    w.gap(6);
  });
  w.h("Your improvement plan");
  r.improvementPlan.forEach((s) => { w.p(s.title, { bold: true }); w.p(s.detail, { indent: 8 }); });
  if (r.nextPractice.length) { w.h("Recommended next practice"); w.bullets(r.nextPractice); }
  if (r.notes.length) { w.h("Notes"); w.bullets(r.notes, { size: 9 }); }
  return w.finish();
}

export function downloadPdf(doc: jsPDF, filename: string) { doc.save(filename.replace(/[^\w.-]+/g, "_")); }
