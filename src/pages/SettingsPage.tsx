import { useEffect, useState } from "react";
import { Button, Card, Field, inputCls, Notice } from "../components/ui";
import ProfileForm from "../components/ProfileForm";
import { useApp } from "../lib/app-context";
import { storage } from "../lib/storage";
import { api } from "../lib/api";

export default function SettingsPage() {
  const { profile, setProfile, settings, setSettings, setAssist, bump } = useApp();
  const [ai, setAi] = useState<boolean | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { setAssist({ screen: "settings", role: profile?.role }); api.health().then((h) => setAi(h.ai)).catch(() => setAi(null)); }, [setAssist, profile]);

  const exportData = () => {
    const blob = new Blob([JSON.stringify(storage.exportAll(), null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "agenthire-my-data.json"; a.click(); URL.revokeObjectURL(a.href);
  };
  const wipe = () => { if (window.confirm("Delete your profile, interview history, saved questions and settings from this browser? This cannot be undone.")) { storage.deleteAll(); bump(); setMsg("All your data was deleted from this browser."); } };

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <h1 className="text-2xl font-semibold">Settings</h1>
      <Card><h2 className="mb-4 font-semibold">Your profile</h2><ProfileForm initial={profile} onSave={(p) => { setProfile(p); setMsg("Profile saved."); }} /></Card>
      <Card className="space-y-4">
        <h2 className="font-semibold">Interview preferences</h2>
        <Field label="Speaking language for speech recognition" htmlFor="lang" hint="Pick the accent that best matches how you speak.">
          <select id="lang" className={inputCls} value={settings.lang} onChange={(e) => setSettings({ ...settings, lang: e.target.value as any })}><option value="en-US">English (US)</option><option value="en-IN">English (India)</option><option value="en-GB">English (UK)</option></select>
        </Field>
        {([["cameraAnalysis", "Camera and presentation feedback", "Uses your camera during the interview to check framing and head direction. Video never leaves your device and is not saved."], ["captions", "Show captions", "Show what the interviewer says as text."], ["headphones", "I'm wearing headphones", "Lets you interrupt the interviewer by speaking. Leave off if you use speakers, otherwise the microphone may hear the interviewer."]] as const).map(([k, t, d]) => (
          <label key={k} className="flex items-start gap-3 text-sm"><input type="checkbox" className="mt-1 h-4 w-4 accent-emerald-700" checked={settings[k]} onChange={(e) => setSettings({ ...settings, [k]: e.target.checked })} /><span><span className="font-medium">{t}</span><br /><span className="text-slate-600">{d}</span></span></label>
        ))}
      </Card>
      <Card className="space-y-2">
        <h2 className="font-semibold">Feedback quality</h2>
        {ai === null ? <p className="text-sm text-slate-600">Checking…</p> : ai ? <Notice tone="ok">Detailed AI feedback is switched on.</Notice> : <Notice tone="info">Basic built-in feedback is active. It estimates your score from the points your answers cover. Whoever hosts this app can switch on detailed AI feedback (see the README).</Notice>}
      </Card>
      <Card className="space-y-3">
        <h2 className="font-semibold">Your data</h2>
        <p className="text-sm text-slate-600">Everything is stored only in this browser. Camera video and microphone audio are never recorded or stored — only measured while you practise.</p>
        <div className="flex flex-wrap gap-2"><Button variant="secondary" onClick={exportData}>Download my data</Button><Button variant="danger" onClick={wipe}>Delete all my data</Button></div>
        {msg && <Notice tone="ok">{msg}</Notice>}
      </Card>
    </div>
  );
}
