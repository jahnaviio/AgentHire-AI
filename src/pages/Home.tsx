import { useEffect, useMemo } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Badge, Button, Card, EmptyState } from "../components/ui";
import ProfileForm from "../components/ProfileForm";
import { useApp } from "../lib/app-context";
import { liveSession, storage } from "../lib/storage";
import { classifyRole } from "../../shared/roles";
import { questionsForFamily } from "../../shared/questionBank";

export default function Home() {
  const { profile, setProfile, setAssist } = useApp();
  const nav = useNavigate();
  useEffect(() => { setAssist({ screen: "home", role: profile?.role, level: profile?.level }); }, [profile, setAssist]);
  const history = useMemo(() => storage.getHistory(), []);
  const live = useMemo(() => liveSession.load(), []);

  if (!profile) {
    return (
      <div className="mx-auto max-w-md px-4 py-14">
        <h1 className="text-2xl font-semibold">Welcome to AgentHire</h1>
        <p className="mb-6 mt-1 text-slate-600">Tell us a little about yourself so we can tailor your practice.</p>
        <Card><ProfileForm onSave={setProfile} cta="Continue" /></Card>
      </div>
    );
  }
  const fam = classifyRole(profile.role);
  const total = questionsForFamily(fam.family).length;
  const done = storage.getDone().length, saved = storage.getSaved().length;
  const last = history[0];

  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold">Hi {profile.name} 👋</h1>
        <p className="text-slate-600">Preparing for <strong>{profile.role}</strong> <Badge tone="green">{fam.familyLabel}</Badge></p>
      </div>

      {live && live.transcript.length > 0 && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-amber-200 bg-amber-50">
          <div><p className="font-medium">You have an unfinished interview</p><p className="text-sm text-slate-700">{live.setup.role} with {live.setup.interviewerId === "panel" ? "John & Maya" : live.setup.interviewerId === "nick" ? "Nick" : "Ira"}.</p></div>
          <Button onClick={() => nav("/interview", { state: { setup: live.setup, resume: true } })}>Continue it</Button>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        <Card className="md:col-span-2">
          <h2 className="font-semibold">Start a mock interview</h2>
          <p className="mt-1 text-sm text-slate-600">A 10–30 minute conversation with an interviewer who listens and asks follow-ups, then a report with feedback.</p>
          <Link to="/prepare"><Button className="mt-4">Prepare my interview</Button></Link>
        </Card>
        <Card>
          <h2 className="font-semibold">Practise questions</h2>
          <p className="mt-1 text-sm text-slate-600">{total} questions for your role with sample answers.</p>
          <Link to="/questions"><Button variant="secondary" className="mt-4">Explore questions</Button></Link>
        </Card>
      </div>

      <div className="grid gap-4 sm:grid-cols-4">
        {[["Interviews done", history.length], ["Questions practised", done], ["Questions saved", saved], ["Latest score", last?.overall ?? "—"]].map(([l, v]) => (
          <Card key={String(l)}><p className="text-xs uppercase tracking-wide text-slate-500">{l}</p><p className="mt-1 text-3xl font-semibold">{v}</p></Card>
        ))}
      </div>

      <section>
        <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold">Recent interviews</h2>{history.length > 0 && <Link to="/history" className="text-sm text-brand-700 underline">See all</Link>}</div>
        {history.length === 0 ? <EmptyState title="No interviews yet" text="Your first mock interview will appear here with its report." action={<Link to="/prepare"><Button>Start your first interview</Button></Link>} /> : (
          <div className="grid gap-3 sm:grid-cols-2">{history.slice(0, 4).map((r) => (
            <Link key={r.id} to={`/report/${r.id}`}><Card className="transition hover:border-brand-500"><div className="flex items-center justify-between"><p className="font-medium">{r.role}</p><Badge tone={r.overall === null ? "slate" : r.overall >= 75 ? "green" : r.overall >= 55 ? "amber" : "red"}>{r.overall ?? "—"}</Badge></div><p className="text-sm text-slate-500">{new Date(r.date).toLocaleDateString()} · {r.interviewer}</p></Card></Link>
          ))}</div>
        )}
      </section>
    </div>
  );
}
