import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Badge, Bar, Button, Card, EmptyState, Notice, ScoreRing } from "../components/ui";
import { useApp } from "../lib/app-context";
import { storage } from "../lib/storage";
import { buildReportPdf, downloadPdf } from "../lib/pdf";
import { LEVEL_LABELS } from "../../shared/roles";
import { SPEAKERS } from "../../shared/personas";

const lvl = { good: "green", ok: "amber", improve: "red" } as const;
const fmtDur = (s: number) => `${Math.floor(s / 60)} min ${s % 60} sec`;

export default function ReportPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const { setAssist } = useApp();
  const report = useMemo(() => (id ? storage.getReport(id) : null), [id]);
  const [open, setOpen] = useState<number | null>(null);
  const [showT, setShowT] = useState(false);
  useEffect(() => { setAssist({ screen: "report", role: report?.role, level: report?.level }); }, [report, setAssist]);

  if (!report) return <div className="mx-auto max-w-xl p-10"><EmptyState title="Report not found" text="This report isn't saved in this browser. Reports are stored only on the device where the interview was done." action={<Link to="/history"><Button>Go to history</Button></Link>} /></div>;
  const r = report;
  const remove = () => { if (window.confirm("Delete this report from this browser?")) { storage.deleteReport(r.id); nav("/history"); } };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <Link to="/history" className="text-sm text-brand-700 underline">← All interviews</Link>
        <div className="flex gap-2"><Button size="sm" onClick={() => downloadPdf(buildReportPdf(r), `AgentHire-report-${r.role}-${r.date.slice(0, 10)}.pdf`)}>Download PDF</Button><Button size="sm" variant="secondary" onClick={() => window.print()}>Print</Button><Button size="sm" variant="ghost" onClick={remove}>Delete</Button></div>
      </div>

      <Card className="print-card flex flex-wrap items-center gap-6">
        <ScoreRing value={r.overall} label="out of 100" />
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-semibold">Your interview feedback</h1>
          <p className="text-slate-600">{r.candidate} · {r.role} · {LEVEL_LABELS[r.level]}</p>
          <p className="text-sm text-slate-500">{new Date(r.date).toLocaleString()} · {r.interviewer} · {fmtDur(r.durationSec)} · {r.evaluations.length} questions</p>
          <p className="mt-3 text-sm text-slate-800">{r.readiness}</p>
        </div>
      </Card>

      {r.notes.length > 0 && <div className="space-y-2">{r.notes.map((n) => <Notice key={n} tone="info">{n}</Notice>)}</div>}

      {r.competencyScores.length > 0 && (
        <Card className="print-card"><h2 className="mb-3 font-semibold">How you did by area</h2>
          <div className="space-y-3">{r.competencyScores.map((c) => <div key={c.label}><div className="mb-1 flex justify-between text-sm"><span>{c.label}</span><span className="font-medium">{c.score ?? "—"}</span></div><Bar value={c.score} /></div>)}</div>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        <Card className="print-card"><h2 className="mb-2 font-semibold text-brand-800">What went well</h2>{r.strengths.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{r.strengths.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="text-sm text-slate-500">Answer a few more questions to see your strengths here.</p>}</Card>
        <Card className="print-card"><h2 className="mb-2 font-semibold text-amber-700">What to work on</h2>{r.improvements.length ? <ul className="list-disc space-y-1 pl-5 text-sm">{r.improvements.map((s) => <li key={s}>{s}</li>)}</ul> : <p className="text-sm text-slate-500">Nothing major stood out.</p>}</Card>
      </div>

      {r.missedConcepts.length > 0 && <Card className="print-card"><h2 className="mb-2 font-semibold">Concepts to revisit</h2><ul className="list-disc space-y-1 pl-5 text-sm">{r.missedConcepts.map((s) => <li key={s}>{s}</li>)}</ul></Card>}

      <Card className="print-card space-y-3">
        <h2 className="font-semibold">Communication and presentation</h2>
        <p className="text-sm text-slate-700">{r.presentation.summary}</p>
        <ul className="space-y-2">{r.presentation.observations.map((o) => (
          <li key={o.area + o.text} className="rounded-lg border border-slate-200 p-3 text-sm"><div className="mb-1 flex items-center gap-2"><Badge tone={lvl[o.level]}>{o.level === "good" ? "Good" : o.level === "ok" ? "Okay" : "Could improve"}</Badge><span className="font-medium">{o.area}</span></div><p>{o.text}</p><p className="mt-1 text-xs text-slate-500">Measured: {o.evidence}</p></li>
        ))}</ul>
        <p className="text-xs text-slate-500">{r.presentation.disclaimer}</p>
      </Card>

      <section>
        <h2 className="mb-3 font-semibold">Question by question</h2>
        <div className="space-y-3">{r.evaluations.map((e, i) => (
          <Card key={e.itemId} className="print-card">
            <button className="flex w-full items-start justify-between gap-3 text-left" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}>
              <span className="font-medium">{i + 1}. {e.question}</span>
              <Badge tone={e.score === null ? "slate" : e.score >= 75 ? "green" : e.score >= 55 ? "amber" : "red"}>{e.score === null ? "Not scored" : `${e.score}/100`}</Badge>
            </button>
            {(open === i || typeof window !== "undefined" && window.matchMedia?.("print").matches) && (
              <div className="mt-4 space-y-3 border-t border-slate-100 pt-4 text-sm">
                <div><p className="font-medium">Your answer</p><p className="rounded-lg bg-slate-50 p-3 text-slate-700">{e.answer.trim() || "(no answer)"}</p></div>
                <p>{e.explanation} <span className="text-slate-500">({e.method === "ai" ? "AI review" : "built-in estimate"}, confidence {e.confidence})</span></p>
                {e.criteria.length > 0 && <div className="grid gap-2 sm:grid-cols-2">{e.criteria.map((c) => <div key={c.key}><div className="flex justify-between"><span>{c.label}</span><span>{c.score}/5</span></div><Bar value={(c.score / 5) * 100} /><p className="mt-0.5 text-xs text-slate-500">{c.comment}</p></div>)}</div>}
                {e.strengths.length > 0 && <div><p className="font-medium">Strengths</p><ul className="list-disc pl-5">{e.strengths.map((x) => <li key={x}>{x}</li>)}</ul></div>}
                {e.missing.length > 0 && <div><p className="font-medium">Missing points</p><ul className="list-disc pl-5">{e.missing.map((x) => <li key={x}>{x}</li>)}</ul></div>}
                {e.weakReasoning.length > 0 && <div><p className="font-medium">Weak or incorrect reasoning</p><ul className="list-disc pl-5">{e.weakReasoning.map((x) => <li key={x}>{x}</li>)}</ul></div>}
                <p><span className="font-medium">How to improve:</span> {e.improve}</p>
                <div><p className="font-medium">A stronger answer</p><p className="rounded-lg bg-brand-50 p-3">{e.strongerAnswer}</p></div>
                {e.practice.length > 0 && <div><p className="font-medium">Practise next</p><ul className="list-disc pl-5">{e.practice.map((x) => <li key={x}>{x}</li>)}</ul></div>}
                {e.note && <p className="text-xs text-slate-500">{e.note}</p>}
              </div>
            )}
          </Card>
        ))}</div>
      </section>

      <Card className="print-card"><h2 className="mb-3 font-semibold">Your improvement plan</h2>
        <ol className="space-y-3">{r.improvementPlan.map((s, i) => <li key={s.title} className="flex gap-3"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-800 text-xs font-semibold text-white">{i + 1}</span><div><p className="font-medium">{s.title}</p><p className="text-sm text-slate-700">{s.detail}</p></div></li>)}</ol>
        {r.nextPractice.length > 0 && <><h3 className="mb-1 mt-5 text-sm font-semibold">Recommended next practice</h3><ul className="list-disc pl-5 text-sm">{r.nextPractice.map((x) => <li key={x}>{x}</li>)}</ul></>}
        <div className="no-print mt-5 flex flex-wrap gap-2"><Link to="/questions"><Button variant="secondary">Practise questions</Button></Link><Button onClick={() => nav("/prepare")}>Another mock interview</Button></div>
      </Card>

      <div className="no-print"><Button variant="ghost" onClick={() => setShowT((x) => !x)}>{showT ? "Hide" : "Show"} full transcript</Button>
        {showT && <Card className="mt-2 space-y-2 text-sm">{r.transcript.map((t) => <p key={t.id}><span className="font-medium">{t.speaker === "candidate" ? "You" : SPEAKERS[t.speaker as keyof typeof SPEAKERS]?.name ?? t.speaker}:</span> {t.text}</p>)}</Card>}
      </div>
    </div>
  );
}
