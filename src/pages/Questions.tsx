import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { classifyRole, SUGGESTED_ROLES } from "../../shared/roles";
import { categoriesIn, filterQuestions, questionsForFamily } from "../../shared/questionBank";
import type { AnswerEvaluation, BankQuestion, Category, Difficulty } from "../../shared/types";
import { Badge, Button, Card, EmptyState, Field, inputCls, Notice, Spinner } from "../components/ui";
import { useApp } from "../lib/app-context";
import { api, ApiError } from "../lib/api";
import { storage } from "../lib/storage";
import { buildQuestionsPdf, downloadPdf } from "../lib/pdf";

const tone = { easy: "green", medium: "amber", hard: "red" } as const;

function Practice({ q, role, level }: { q: BankQuestion; role: string; level: string }) {
  const [text, setText] = useState(""); const [busy, setBusy] = useState(false); const [ev, setEv] = useState<AnswerEvaluation | null>(null); const [err, setErr] = useState("");
  const check = async () => {
    setBusy(true); setErr(""); setEv(null);
    try {
      const { evaluation } = await api.practice({ role, level, answer: text, item: { id: q.id, question: q.question, category: q.category, difficulty: q.difficulty, tests: q.tests, keyPoints: q.keyPoints, followUps: q.followUps, source: q.id.startsWith("gen-") ? "generated" : "bank" } });
      setEv(evaluation);
    } catch (e) { setErr(e instanceof ApiError ? e.message : "Couldn't check your answer."); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
      <label htmlFor={`pa-${q.id}`} className="text-sm font-medium">Write your answer, then check it</label>
      <textarea id={`pa-${q.id}`} value={text} onChange={(e) => setText(e.target.value)} className={`${inputCls} h-28`} placeholder="Answer as you would in an interview" maxLength={4000} />
      <Button size="sm" onClick={check} disabled={busy || text.trim().length < 5}>{busy ? "Checking…" : "Check my answer"}</Button>
      {busy && <Spinner label="Reviewing your answer" />}
      {err && <Notice tone="error">{err}</Notice>}
      {ev && (
        <div className="space-y-2 rounded-lg bg-white p-3 text-sm" aria-live="polite">
          <p className="font-semibold">{ev.score === null ? "Not scored — your answer was too short to assess." : `Score: ${ev.score}/100`} {ev.score !== null && <Badge tone={ev.method === "ai" ? "green" : "slate"}>{ev.method === "ai" ? "AI review" : "Built-in estimate"}</Badge>}</p>
          <p>{ev.explanation}</p>
          {ev.strengths.length > 0 && <div><p className="font-medium">Good</p><ul className="list-disc pl-5">{ev.strengths.map((s) => <li key={s}>{s}</li>)}</ul></div>}
          {ev.missing.length > 0 && <div><p className="font-medium">Add or improve</p><ul className="list-disc pl-5">{ev.missing.map((s) => <li key={s}>{s}</li>)}</ul></div>}
          <p><span className="font-medium">Tip:</span> {ev.improve}</p>
          {ev.note && <p className="text-xs text-slate-500">{ev.note}</p>}
        </div>
      )}
    </div>
  );
}

function QuestionCard({ q, open, onToggle, role, level, onChange }: { q: BankQuestion; open: boolean; onToggle: () => void; role: string; level: string; onChange: () => void }) {
  const saved = storage.getSaved().includes(q.id), done = storage.getDone().includes(q.id);
  const [practice, setPractice] = useState(false);
  return (
    <Card className="print-card space-y-3">
      <button onClick={onToggle} aria-expanded={open} className="flex w-full items-start justify-between gap-3 text-left">
        <span className="font-medium">{q.question}</span>
        <span className="no-print mt-0.5 shrink-0 text-slate-400" aria-hidden>{open ? "▲" : "▼"}</span>
      </button>
      <div className="flex flex-wrap items-center gap-2"><Badge>{q.category}</Badge><Badge tone={tone[q.difficulty]}>{q.difficulty}</Badge>{done && <Badge tone="green">Practised</Badge>}{saved && <Badge tone="blue">Saved</Badge>}</div>
      {open && (
        <div className="space-y-4 border-t border-slate-100 pt-4 text-sm">
          <section><h3 className="font-semibold">What the interviewer is testing</h3><p className="text-slate-700">{q.tests}</p></section>
          <section><h3 className="font-semibold">A strong answer covers</h3><ul className="list-disc pl-5 text-slate-700">{q.keyPoints.map((k) => <li key={k}>{k}</li>)}</ul></section>
          <section><h3 className="font-semibold">Sample answer</h3><p className="rounded-lg bg-brand-50 p-3 text-slate-800">{q.sampleAnswer}</p>{q.example && <p className="mt-2 text-slate-700"><span className="font-medium">Example:</span> {q.example}</p>}</section>
          <section><h3 className="font-semibold">Common mistakes</h3><ul className="list-disc pl-5 text-slate-700">{q.mistakes.map((k) => <li key={k}>{k}</li>)}</ul></section>
          <section><h3 className="font-semibold">Likely follow-ups</h3><ul className="list-disc pl-5 text-slate-700">{q.followUps.map((k) => <li key={k}>{k}</li>)}</ul></section>
          <div className="no-print flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={() => { storage.toggleSaved(q.id); onChange(); }}>{saved ? "Unsave" : "Save question"}</Button>
            <Button size="sm" variant="secondary" onClick={() => { storage.toggleDone(q.id); onChange(); }}>{done ? "Mark as not done" : "Mark as practised"}</Button>
            <Button size="sm" onClick={() => setPractice((p) => !p)}>{practice ? "Hide practice" : "Practise this answer"}</Button>
          </div>
          {practice && <div className="no-print"><Practice q={q} role={role} level={level} /></div>}
        </div>
      )}
    </Card>
  );
}

export default function Questions() {
  const { profile, setAssist } = useApp();
  const [role, setRole] = useState(profile?.role ?? "Software Engineer");
  const [search, setSearch] = useState(""); const [cat, setCat] = useState<Category | "all">("all"); const [diff, setDiff] = useState<Difficulty | "all">("all");
  const [savedOnly, setSavedOnly] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [extra, setExtra] = useState<BankQuestion[]>(() => storage.getCustomQuestions().filter((q) => q.role === role));
  const [genBusy, setGenBusy] = useState(false); const [genMsg, setGenMsg] = useState<{ tone: "info" | "error" | "ok"; text: string } | null>(null);
  const level = profile?.level ?? "entry";

  const fam = useMemo(() => classifyRole(role), [role]);
  useEffect(() => { setExtra(storage.getCustomQuestions().filter((q) => q.role === role)); setCat("all"); setOpenId(null); }, [role]);
  const all = useMemo(() => [...extra, ...questionsForFamily(fam.family)], [fam, extra]);
  const cats = useMemo(() => categoriesIn(all), [all]);
  const saved = storage.getSaved();
  const list = useMemo(() => filterQuestions(all, { search, category: cat, difficulty: diff }).filter((q) => !savedOnly || saved.includes(q.id)), [all, search, cat, diff, savedOnly, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const opened = all.find((q) => q.id === openId);

  useEffect(() => {
    setAssist({ screen: "questions", role, level, question: opened ? { id: opened.id, question: opened.question, category: opened.category, difficulty: opened.difficulty, tests: opened.tests, keyPoints: opened.keyPoints, sampleAnswer: opened.sampleAnswer, example: opened.example, mistakes: opened.mistakes, followUps: opened.followUps } : undefined });
  }, [opened, role, level, setAssist]);

  const generate = async () => {
    setGenBusy(true); setGenMsg(null);
    try {
      const { questions } = await api.generateQuestions({ role, level, difficulty: diff === "all" ? "medium" : diff, count: 6, avoid: all.map((q) => q.question) });
      storage.addCustomQuestions(questions.map((q) => ({ ...q, role })));
      setExtra((e) => [...questions, ...e]); setGenMsg({ tone: "ok", text: `Added ${questions.length} new questions at the top of the list.` });
    } catch (e) { setGenMsg({ tone: e instanceof ApiError && e.status === 503 ? "info" : "error", text: e instanceof ApiError ? e.message : "Couldn't generate questions." }); } finally { setGenBusy(false); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8">
      <div className="no-print flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-semibold">Interview questions</h1><p className="text-slate-600">For <strong>{role || "your role"}</strong> · {all.length} questions · <span className="text-slate-500">{fam.familyLabel}</span></p></div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => downloadPdf(buildQuestionsPdf(role, list), `AgentHire-${role}-questions.pdf`)} disabled={!list.length}>Download PDF</Button>
          <Button variant="secondary" size="sm" onClick={() => downloadPdf(buildQuestionsPdf(role, list, { withAnswers: false }), `AgentHire-${role}-practice-sheet.pdf`)} disabled={!list.length}>Practice sheet</Button>
          <Button variant="secondary" size="sm" onClick={() => window.print()}>Print</Button>
        </div>
      </div>

      <Card className="no-print grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Role" htmlFor="q-role"><input id="q-role" list="roles3" className={inputCls} value={role} onChange={(e) => setRole(e.target.value)} maxLength={80} /><datalist id="roles3">{SUGGESTED_ROLES.map((r) => <option key={r} value={r} />)}</datalist></Field>
        <Field label="Search" htmlFor="q-search"><input id="q-search" type="search" className={inputCls} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. SQL, conflict" /></Field>
        <Field label="Category" htmlFor="q-cat"><select id="q-cat" className={inputCls} value={cat} onChange={(e) => setCat(e.target.value as any)}><option value="all">All categories</option>{cats.map((c) => <option key={c}>{c}</option>)}</select></Field>
        <Field label="Difficulty" htmlFor="q-diff"><select id="q-diff" className={inputCls} value={diff} onChange={(e) => setDiff(e.target.value as any)}><option value="all">All levels</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={savedOnly} onChange={(e) => setSavedOnly(e.target.checked)} />Show saved questions only ({saved.length})</label>
        <div className="flex items-center justify-end gap-2 sm:col-span-2"><Button size="sm" variant="secondary" onClick={generate} disabled={genBusy}>{genBusy ? "Generating…" : "Generate new practice set"}</Button><Link to="/prepare"><Button size="sm">Start mock interview</Button></Link></div>
      </Card>
      {genMsg && <Notice tone={genMsg.tone}>{genMsg.text}</Notice>}

      <p className="no-print text-sm text-slate-600" aria-live="polite">{list.length} {list.length === 1 ? "question" : "questions"}</p>
      {list.length === 0 ? <EmptyState title="No questions match" text="Try clearing the search or changing the filters." action={<Button variant="secondary" onClick={() => { setSearch(""); setCat("all"); setDiff("all"); setSavedOnly(false); }}>Clear filters</Button>} /> : (
        <div className="space-y-3">{list.map((q) => <QuestionCard key={q.id} q={q} open={openId === q.id} onToggle={() => setOpenId(openId === q.id ? null : q.id)} role={role} level={level} onChange={() => setTick((t) => t + 1)} />)}</div>
      )}
    </div>
  );
}
