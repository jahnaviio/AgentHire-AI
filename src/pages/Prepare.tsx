import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { LEVEL_LABELS, SUGGESTED_ROLES, classifyRole } from "../../shared/roles";
import { PERSONAS } from "../../shared/personas";
import type { Difficulty, InterviewSetup, InterviewType, InterviewerId, Level } from "../../shared/types";
import { Badge, Button, Card, Field, inputCls, Notice } from "../components/ui";
import { useApp } from "../lib/app-context";

const TYPES: [InterviewType, string, string][] = [["mixed", "Mixed", "Role questions and behavioural questions"], ["technical", "Role-focused", "Mostly questions about the work itself"], ["behavioral", "Behavioural", "Stories about how you work with people"], ["hr", "HR round", "Motivation, strengths and fit"]];
const DIFFS: [Difficulty, string][] = [["easy", "Easier"], ["medium", "Balanced"], ["hard", "Challenging"]];

async function readTextFile(file: File): Promise<string> {
  if (file.size > 300_000) throw new Error("That file is too large. Please use a file under 300 KB, or paste the text.");
  if (!/\.(txt|md|text)$/i.test(file.name) && !file.type.startsWith("text/")) throw new Error("Please upload a .txt or .md file, or paste the text directly.");
  return (await file.text()).slice(0, 12000);
}

export default function Prepare() {
  const { profile, setAssist } = useApp();
  const nav = useNavigate();
  const [role, setRole] = useState(profile?.role ?? "");
  const [level, setLevel] = useState<Level>(profile?.level ?? "entry");
  const [type, setType] = useState<InterviewType>("mixed");
  const [durationMin, setDuration] = useState<10 | 15 | 20 | 30>(15);
  const [difficulty, setDifficulty] = useState<Difficulty>("medium");
  const [interviewerId, setInterviewer] = useState<InterviewerId>("ira");
  const [jd, setJd] = useState(""); const [resume, setResume] = useState("");
  const [coaching, setCoaching] = useState(false);
  const [fileErr, setFileErr] = useState("");
  useEffect(() => { setAssist({ screen: "prepare", role: role || profile?.role, level }); }, [role, level, profile, setAssist]);

  if (!profile) return <div className="mx-auto max-w-md p-12 text-center"><p className="mb-4">Let's set up your profile first.</p><Link to="/home"><Button>Set up profile</Button></Link></div>;
  const fam = role.trim().length >= 2 ? classifyRole(role) : null;
  const ok = role.trim().length >= 2;

  const start = () => {
    const setup: InterviewSetup = { role: role.trim(), level, type, durationMin, difficulty, interviewerId, coaching, ...(jd.trim() ? { jobDescription: jd.trim() } : {}), ...(resume.trim() ? { resumeText: resume.trim() } : {}) };
    nav("/interview", { state: { setup } });
  };

  const choice = (active: boolean) => `rounded-xl border p-3 text-left text-sm transition ${active ? "border-brand-700 bg-brand-50 ring-1 ring-brand-700" : "border-slate-300 bg-white hover:border-slate-400"}`;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div><h1 className="text-2xl font-semibold">Prepare your interview</h1><p className="text-slate-600">A few choices so the questions fit you. Takes under a minute.</p></div>

      <Card className="space-y-5">
        <Field label="Role" htmlFor="role" hint={fam ? `We'll focus on: ${fam.focus.join(", ")}.` : "Any job title works."}>
          <input id="role" list="roles2" className={inputCls} value={role} onChange={(e) => setRole(e.target.value)} maxLength={80} />
          <datalist id="roles2">{SUGGESTED_ROLES.map((r) => <option key={r} value={r} />)}</datalist>
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Experience level" htmlFor="lvl"><select id="lvl" className={inputCls} value={level} onChange={(e) => setLevel(e.target.value as Level)}>{Object.entries(LEVEL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="How long?" htmlFor="dur"><select id="dur" className={inputCls} value={durationMin} onChange={(e) => setDuration(Number(e.target.value) as any)}>{[10, 15, 20, 30].map((d) => <option key={d} value={d}>{d} minutes</option>)}</select></Field>
        </div>
        <fieldset><legend className="mb-2 text-sm font-medium">Type of interview</legend>
          <div className="grid gap-2 sm:grid-cols-2">{TYPES.map(([k, t, d]) => <button type="button" key={k} onClick={() => setType(k)} aria-pressed={type === k} className={choice(type === k)}><span className="font-medium">{t}</span><br /><span className="text-slate-600">{d}</span></button>)}</div>
        </fieldset>
        <fieldset><legend className="mb-2 text-sm font-medium">Difficulty</legend>
          <div className="flex gap-2">{DIFFS.map(([k, t]) => <button type="button" key={k} onClick={() => setDifficulty(k)} aria-pressed={difficulty === k} className={`${choice(difficulty === k)} flex-1 text-center`}>{t}</button>)}</div>
          <p className="mt-1.5 text-xs text-slate-500">The interviewer also adjusts to how you're doing.</p>
        </fieldset>
      </Card>

      <Card>
        <h2 className="mb-3 font-semibold">Choose your interviewer</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          {PERSONAS.map((p) => (
            <button type="button" key={p.id} onClick={() => setInterviewer(p.id)} aria-pressed={interviewerId === p.id} className={`${choice(interviewerId === p.id)} space-y-2`}>
              <div className="flex gap-1">{p.speakers.map((s) => <span key={s} className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-800 text-sm font-semibold text-white">{s[0].toUpperCase()}</span>)}</div>
              <p className="font-semibold">{p.name}</p><p className="text-xs font-medium text-brand-800">{p.title}</p><p className="text-xs text-slate-600">{p.blurb}</p>
              <div className="flex flex-wrap gap-1">{p.style.map((s) => <Badge key={s}>{s}</Badge>)}</div>
            </button>
          ))}
        </div>
      </Card>

      <Card className="space-y-4">
        <div><h2 className="font-semibold">Make it personal <span className="text-sm font-normal text-slate-500">(optional)</span></h2><p className="text-sm text-slate-600">Add a job description or your resume and the interviewer can ask about them directly.</p></div>
        <Field label="Job description" htmlFor="jd"><textarea id="jd" className={`${inputCls} h-24`} value={jd} onChange={(e) => setJd(e.target.value.slice(0, 8000))} placeholder="Paste the job description" /></Field>
        <Field label="Resume or project details" htmlFor="resume" hint="Paste text, or upload a .txt/.md file. Only used to create your questions; it isn't stored on our server.">
          <textarea id="resume" className={`${inputCls} h-24`} value={resume} onChange={(e) => setResume(e.target.value.slice(0, 12000))} placeholder="Paste your resume or describe a project" />
          <input type="file" accept=".txt,.md,text/plain,text/markdown" aria-label="Upload resume text file" className="mt-2 text-sm" onChange={async (e) => { const f = e.target.files?.[0]; if (!f) return; try { setFileErr(""); setResume(await readTextFile(f)); } catch (err: any) { setFileErr(err.message); } e.target.value = ""; }} />
          {fileErr && <p className="mt-1 text-sm text-red-700" role="alert">{fileErr}</p>}
        </Field>
        <p className="text-xs text-slate-500">Tailored questions need AI feedback to be switched on. Without it, you'll get role questions from the built-in bank.</p>
        <label className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-700" checked={coaching} onChange={(e) => setCoaching(e.target.checked)} /><span><span className="font-medium">Coach me after each answer</span><br /><span className="text-slate-600">The interviewer gives a short comment after each answer. Leave off for a realistic interview.</span></span></label>
      </Card>

      {!ok && <Notice tone="info">Enter a role to continue.</Notice>}
      <div className="flex justify-end"><Button size="lg" disabled={!ok} onClick={start}>Continue to device check</Button></div>
    </div>
  );
}
