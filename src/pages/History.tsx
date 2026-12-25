import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Badge, Button, Card, EmptyState } from "../components/ui";
import { storage } from "../lib/storage";
import { useApp } from "../lib/app-context";

export default function History() {
  const { setAssist, profile } = useApp();
  const [items, setItems] = useState(() => storage.getHistory());
  useEffect(() => { setAssist({ screen: "history", role: profile?.role }); }, [setAssist, profile]);
  const remove = (id: string) => { if (window.confirm("Delete this interview and its report from this browser?")) { storage.deleteReport(id); setItems(storage.getHistory()); } };
  const scored = items.filter((i) => i.overall !== null).slice(0, 8).reverse();
  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-8">
      <h1 className="text-2xl font-semibold">Your interview history</h1>
      {items.length === 0 ? <EmptyState title="Nothing here yet" text="Complete a mock interview and its report will be saved here." action={<Link to="/prepare"><Button>Start an interview</Button></Link>} /> : (
        <>
          {scored.length >= 2 && (
            <Card><h2 className="mb-3 text-sm font-semibold">Score trend (last {scored.length})</h2>
              <div className="flex h-24 items-end gap-2" role="img" aria-label={`Scores: ${scored.map((s) => s.overall).join(", ")}`}>{scored.map((s) => <div key={s.id} className="flex flex-1 flex-col items-center gap-1"><span className="text-xs text-slate-500">{s.overall}</span><div className="w-full rounded-t bg-brand-600" style={{ height: `${s.overall}%` }} /></div>)}</div>
            </Card>
          )}
          <ul className="space-y-3">{items.map((r) => (
            <li key={r.id}><Card className="flex flex-wrap items-center justify-between gap-3">
              <div><p className="font-medium">{r.role}</p><p className="text-sm text-slate-500">{new Date(r.date).toLocaleString()} · {r.interviewer} · {Math.round(r.durationSec / 60)} min · {r.evaluations.length} questions</p></div>
              <div className="flex items-center gap-2"><Badge tone={r.overall === null ? "slate" : r.overall >= 75 ? "green" : r.overall >= 55 ? "amber" : "red"}>{r.overall === null ? "Not scored" : `${r.overall}/100`}</Badge><Link to={`/report/${r.id}`}><Button size="sm" variant="secondary">View report</Button></Link><Button size="sm" variant="ghost" onClick={() => remove(r.id)} aria-label={`Delete interview report for ${r.role}`}>Delete</Button></div>
            </Card></li>
          ))}</ul>
        </>
      )}
    </div>
  );
}
