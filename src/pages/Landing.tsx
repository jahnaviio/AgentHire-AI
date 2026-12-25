import { Link } from "react-router-dom";
import { Button, Card, Logo } from "../components/ui";
import { useApp } from "../lib/app-context";

const steps = [
  ["1", "Tell us the role", "Any job title works — from software engineer to sales executive, teacher or accountant."],
  ["2", "Practise the questions", "Explore role-specific questions with key points, sample answers and common mistakes."],
  ["3", "Have a mock interview", "Talk to a friendly interviewer who listens, asks follow-ups and answers your doubts."],
  ["4", "Get clear feedback", "See what you did well, what was missing, and a plan for what to practise next."],
];
const features = [
  ["Natural conversation", "Interrupt, ask for an example, or say “can I take a moment?” — your interviewer understands and responds."],
  ["Three interviewers", "Ira for friendly HR-style questions, Nick for deeper role questions, or a John & Maya panel."],
  ["Honest feedback", "Scores come from what you actually said, with the reasons shown. Nothing random, nothing invented."],
  ["Presentation tips", "Optional camera and voice feedback on things we can really measure — framing, head direction, pace and pauses."],
];

export default function Landing() {
  const { profile } = useApp();
  return (
    <div>
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5">
        <Logo />
        <Link to="/home"><Button variant="secondary" size="sm">{profile ? "Open my dashboard" : "Get started"}</Button></Link>
      </header>
      <section className="mx-auto max-w-6xl px-4 pb-16 pt-10 text-center">
        <p className="mx-auto mb-4 inline-block rounded-full bg-brand-100 px-3 py-1 text-xs font-medium text-brand-800">Interview practice for any role</p>
        <h1 className="mx-auto max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">Practise interviews that feel <span className="text-brand-700">real</span></h1>
        <p className="mx-auto mt-5 max-w-2xl text-lg text-slate-600">Prepare with questions for your role, then talk it through with a mock interviewer. Get honest, specific feedback you can act on.</p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Link to="/home"><Button size="lg">{profile ? "Continue" : "Start practising"}</Button></Link>
          <Link to="/questions"><Button size="lg" variant="secondary">Browse questions</Button></Link>
        </div>
        <p className="mt-4 text-xs text-slate-500">No account needed. Your practice history stays in this browser.</p>
      </section>
      <section className="border-y border-slate-200 bg-white py-14">
        <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:grid-cols-2 lg:grid-cols-4">
          {steps.map(([n, t, d]) => (
            <div key={n}><div className="mb-3 flex h-9 w-9 items-center justify-center rounded-full bg-brand-800 text-sm font-semibold text-white">{n}</div><h2 className="font-semibold">{t}</h2><p className="mt-1 text-sm text-slate-600">{d}</p></div>
          ))}
        </div>
      </section>
      <section className="mx-auto grid max-w-6xl gap-4 px-4 py-14 sm:grid-cols-2">
        {features.map(([t, d]) => <Card key={t}><h3 className="font-semibold">{t}</h3><p className="mt-1 text-sm text-slate-600">{d}</p></Card>)}
      </section>
      <footer className="border-t border-slate-200 py-6 text-center text-xs text-slate-500">© AgentHire · Camera and microphone are only used during a mock interview, and only with your permission.</footer>
    </div>
  );
}
