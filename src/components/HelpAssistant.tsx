import { useEffect, useRef, useState } from "react";
import { useApp } from "../lib/app-context";
import { api, ApiError } from "../lib/api";
import { Button } from "./ui";

interface Msg { role: "user" | "assistant"; text: string; mode?: "ai" | "built-in"; error?: boolean; retryText?: string }

export default function HelpAssistant() {
  const { assist } = useApp();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [depth, setDepth] = useState<"beginner" | "intermediate" | "advanced">("intermediate");
  const end = useRef<HTMLDivElement>(null);
  const live = assist.interview?.active;

  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [msgs, open, busy]);

  const chips = live
    ? ["How does the interview work?", "How do I pause?", "My microphone isn't working"]
    : assist.question
      ? ["Explain this question", "Explain in simpler English", "Give me an example", "Common mistakes"]
      : ["Explain neural networks", "SQL joins with examples", "RAG vs fine-tuning", "How should I prepare?"];

  async function send(message: string) {
    const m = message.trim(); if (!m || busy) return;
    // Exclude error notices from history so failed requests never pollute follow-up context.
    const history = msgs
      .filter((x) => !x.error)
      .slice(-16)
      .map(({ role, text: t }) => ({ role, text: t }));
    setMsgs((x) => [...x, { role: "user", text: m }]); setText(""); setBusy(true);
    try {
      const { reply, mode } = await api.assist({
        message: m,
        history,
        context: { ...assist, ...(live ? {} : { depth }) },
      });
      setMsgs((x) => [...x, { role: "assistant", text: reply, mode }]);
    } catch (e) {
      const msg = e instanceof ApiError ? e.message : "Sorry, I couldn't answer that just now.";
      setMsgs((x) => [...x, { role: "assistant", text: msg, error: true, retryText: m }]);
    } finally { setBusy(false); }
  }

  return (
    <div className="no-print fixed bottom-4 right-4 z-50 flex flex-col items-end gap-3">
      {open && (
        <section aria-label="Help assistant" className="flex h-[min(34rem,75vh)] w-[min(26rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
          <header className="flex items-center justify-between bg-brand-800 px-4 py-3 text-white">
            <div className="min-w-0">
              <p className="text-sm font-semibold">{live ? "Interview help" : "AI Tutor & Help"}</p>
              <p className="truncate text-xs text-brand-100">{live ? "Interview in progress" : assist.question ? "Helping with this question" : assist.role ? `Preparing for ${assist.role} · ask any topic` : "Ask any technical or study question"}</p>
            </div>
            <div className="flex items-center gap-1">
              {msgs.length > 0 && (
                <button type="button" onClick={() => setMsgs([])} aria-label="Clear chat" className="rounded-md px-2 py-1 text-xs text-brand-100 hover:bg-white/10">Clear</button>
              )}
              <button onClick={() => setOpen(false)} aria-label="Close help" className="rounded-md p-1 hover:bg-white/10">✕</button>
            </div>
          </header>
          {!live && (
            <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-xs text-slate-600">
              <label htmlFor="assist-depth" className="font-medium">Explanation level</label>
              <select id="assist-depth" value={depth} onChange={(e) => setDepth(e.target.value as any)} className="rounded-md border border-slate-200 bg-white px-2 py-0.5 text-xs">
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>
            </div>
          )}
          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-sm" aria-live="polite">
            {msgs.length === 0 && <p className="text-slate-600">{live ? "I can explain how the interview works. For the questions themselves, ask your interviewer — just like a real interview." : assist.question ? `Ask me about “${assist.question.question.slice(0, 80)}${assist.question.question.length > 80 ? "…" : ""}” — or ask any technical or study question.` : "Hi! Ask me about any topic — Python, SQL, ML, LLMs, RAG, DSA, system design, or interview prep. Follow-up questions keep context."}</p>}
            {msgs.map((m, i) => (
              <div key={i} className={m.role === "user" ? "ml-8 whitespace-pre-wrap break-words rounded-xl bg-brand-50 px-3 py-2 text-brand-900" : m.error ? "mr-4 space-y-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-800" : "mr-4 whitespace-pre-wrap break-words rounded-xl bg-slate-100 px-3 py-2"}>
                <p>{m.text}</p>
                {m.role === "assistant" && m.mode && (
                  <p className="mt-1 text-[10px] uppercase tracking-wide text-slate-400">{m.mode === "ai" ? "AI tutor" : "Built-in helper"}</p>
                )}
                {m.error && m.retryText && (
                  <button type="button" onClick={() => void send(m.retryText!)} disabled={busy} className="text-xs font-medium underline hover:text-red-900">Try again</button>
                )}
              </div>
            ))}
            {busy && <div className="mr-6 rounded-xl bg-slate-100 px-3 py-2 text-slate-500">Thinking…</div>}
            <div ref={end} />
          </div>
          <div className="space-y-2 border-t border-slate-200 p-3">
            <div className="flex flex-wrap gap-1.5">{chips.map((c) => <button key={c} type="button" onClick={() => send(c)} className="rounded-full border border-slate-300 px-2.5 py-1 text-xs hover:bg-slate-50">{c}</button>)}</div>
            <form onSubmit={(e) => { e.preventDefault(); void send(text); }} className="flex gap-2">
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Type your question" aria-label="Your question" maxLength={2000} className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-200" />
              <Button size="sm" disabled={!text.trim() || busy} type="submit">Send</Button>
            </form>
          </div>
        </section>
      )}
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? "Close help" : "Open help"} className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-800 text-xl text-white shadow-lg transition hover:bg-brand-900">
        {open ? "✕" : "?"}
      </button>
    </div>
  );
}
