import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import type { InterviewSetup } from "../../shared/types";
import { getPersona, SPEAKERS } from "../../shared/personas";
import { FRAME_HINTS, type FrameCheck } from "../../shared/headPose";
import { Badge, Button, Card, Notice, Spinner } from "../components/ui";
import { useApp } from "../lib/app-context";
import { liveSession } from "../lib/storage";
import { useInterviewSession, type MediaHandle } from "../lib/useInterviewSession";
import { VisionAnalyzer } from "../lib/vision";
import { LevelMeter } from "../lib/audio";
import { VoiceOutput } from "../lib/speech";
import { recognitionSupported } from "../lib/recognition";

const fmt = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

type DeviceState = "idle" | "asking" | "ok" | "audio-only" | "none";

export default function Interview() {
  const loc = useLocation();
  const nav = useNavigate();
  const { profile, settings, setSettings, setAssist } = useApp();
  const st = loc.state as { setup?: InterviewSetup; resume?: boolean } | null;
  const snapshot = useMemo(() => liveSession.load(), []);
  const setup = st?.setup ?? snapshot?.setup;
  if (!setup) return <Navigate to="/prepare" replace />;
  return <InterviewInner setup={setup} candidateName={profile?.name ?? "Candidate"} wantsResume={Boolean(st?.resume && snapshot)} nav={nav} settings={settings} setSettings={setSettings} setAssist={setAssist} />;
}

function InterviewInner({ setup, candidateName, wantsResume, nav, settings, setSettings, setAssist }: { setup: InterviewSetup; candidateName: string; wantsResume: boolean; nav: ReturnType<typeof useNavigate>; settings: ReturnType<typeof useApp>["settings"]; setSettings: ReturnType<typeof useApp>["setSettings"]; setAssist: ReturnType<typeof useApp>["setAssist"] }) {
  const persona = getPersona(setup.interviewerId);
  const videoRef = useRef<HTMLVideoElement | null>(null); // visible preview element (changes between lobby and live views)
  const analysisVideo = useRef<HTMLVideoElement | null>(null); // persistent, off-screen element used for face analysis
  const streamRef = useRef<MediaStream | null>(null);
  const visionRef = useRef<VisionAnalyzer | null>(null);
  const testVoiceRef = useRef<VoiceOutput | null>(null);
  const [device, setDevice] = useState<DeviceState>("idle");
  const [deviceMsg, setDeviceMsg] = useState("");
  const [camOn, setCamOn] = useState(settings.cameraAnalysis);
  const [visionState, setVisionState] = useState<"off" | "loading" | "ready" | "error">("off");
  const [calibrated, setCalibrated] = useState<null | boolean>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [framing, setFraming] = useState<FrameCheck | null>(null);
  const [micLevel, setMicLevel] = useState(-100);
  const [voiceInfo, setVoiceInfo] = useState<{ name: string; voice: string | null; note?: string }[] | null>(null);
  const [testing, setTesting] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [showTranscript, setShowTranscript] = useState(false);
  const [typed, setTyped] = useState("");

  // A stable object the session hook can read from; fields are filled in once devices are granted.
  const media = useRef<MediaHandle>({
    stream: null, getVideo: () => analysisVideo.current, vision: null,
    stopAll: () => {
      streamRef.current?.getTracks().forEach((t) => t.stop()); streamRef.current = null; media.stream = null;
      if (analysisVideo.current) { analysisVideo.current.pause(); analysisVideo.current.srcObject = null; analysisVideo.current = null; }
    },
  }).current;

  const s = useInterviewSession({
    setup, candidateName, settings, media,
    onReport: (r) => nav(`/report/${r.id}`, { replace: true }),
  });
  const live = ["starting", "interviewer_speaking", "candidate_turn", "processing", "paused"].includes(s.phase);

  useEffect(() => { setAssist({ screen: "interview", role: setup.role, interview: { active: live, interviewer: persona.name, allowHints: false } }); }, [live, setup.role, persona.name, setAssist]);

  // attach the camera preview whenever the video element or stream changes
  const attachVideo = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el && streamRef.current && el.srcObject !== streamRef.current) { el.srcObject = streamRef.current; void el.play().catch(() => undefined); }
  }, []);

  // ---- device access
  const requestDevices = async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setDevice("none"); setDeviceMsg("This browser can't access a camera or microphone. You can still practise by typing your answers."); return; }
    setDevice("asking"); setDeviceMsg("");
    const audio = { echoCancellation: true, noiseSuppression: true };
    try {
      let stream: MediaStream; let mode: DeviceState = "ok";
      try { stream = await navigator.mediaDevices.getUserMedia({ audio, video: camOn ? { width: 640, height: 480, facingMode: "user" } : false }); }
      catch (e: any) {
        if (!camOn) throw e;
        stream = await navigator.mediaDevices.getUserMedia({ audio }); mode = "audio-only";
        setDeviceMsg("We couldn't use your camera, so camera feedback is off. Your microphone is working.");
      }
      streamRef.current = stream; media.stream = stream;
      setDevice(mode);
      if (stream.getVideoTracks().length) {
        const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = stream; analysisVideo.current = v; await v.play().catch(() => undefined);
        await startVision();
      }
    } catch (e: any) {
      setDevice("none");
      setDeviceMsg(e?.name === "NotAllowedError" ? "Permission was blocked. Allow microphone access in your browser's address bar and try again — or continue by typing your answers." : e?.name === "NotFoundError" ? "No microphone was found. You can continue by typing your answers." : "We couldn't access your microphone. You can continue by typing your answers.");
    }
  };

  const startVision = async () => {
    setVisionState("loading");
    try {
      const v = new VisionAnalyzer(); await v.load();
      visionRef.current = v; setVisionState("ready");
    } catch { setVisionState("error"); setDeviceMsg((m) => m || "Camera feedback couldn't start on this device, so it's switched off. The interview itself works normally."); }
  };

  // live framing hint + mic meter while in the lobby
  useEffect(() => {
    if (s.phase !== "ready" || device === "idle" || device === "none") return;
    let stop = false;
    const meter = new LevelMeter(); const hasMic = streamRef.current ? meter.attach(streamRef.current) : false;
    const mt = setInterval(() => { if (hasMic) setMicLevel(meter.read()); }, 120);
    const vt = setInterval(async () => {
      const v = visionRef.current, el = analysisVideo.current;
      if (!v || !el || stop || calibrating) return;
      try { const f = await v.analyse(el, 0); if (!stop) setFraming(f.framing ?? null); } catch { /* ignore frame */ }
    }, 700);
    return () => { stop = true; clearInterval(mt); clearInterval(vt); meter.close(); };
  }, [device, s.phase, calibrating, visionState]);

  // release camera/mic/vision/voice-test cleanly if the user leaves the interview screen
  useEffect(() => () => {
    testVoiceRef.current?.cancel();
    testVoiceRef.current = null;
    visionRef.current?.stop();
    media.stopAll();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const calibrate = async () => {
    const v = visionRef.current, el = analysisVideo.current; if (!v || !el) return;
    setCalibrating(true); setCalibrated(null);
    const ok = await v.calibrate(el); setCalibrating(false); setCalibrated(ok);
  };

  const testVoices = async () => {
    testVoiceRef.current?.cancel();
    setTesting(true);
    const vo = new VoiceOutput(); testVoiceRef.current = vo;
    const res = await vo.init(persona.speakers);
    setVoiceInfo(persona.speakers.map((id) => ({ name: SPEAKERS[id].name, voice: res[id]?.voiceName ?? null, note: res[id]?.note })));
    if (!vo.supported) { setTesting(false); return; }
    await vo.speak(persona.speakers.map((id) => ({ speaker: id, text: `Hello, I'm ${SPEAKERS[id].name}. I'll be your interviewer today.` })));
    if (testVoiceRef.current === vo) testVoiceRef.current = null;
    setTesting(false);
  };

  const startInterview = async () => {
    testVoiceRef.current?.cancel(); testVoiceRef.current = null;
    media.vision = camOn && visionRef.current && streamRef.current?.getVideoTracks().length ? visionRef.current : null;
    if (!media.vision) { visionRef.current?.stop(); streamRef.current?.getVideoTracks().forEach((t) => t.stop()); }
    if (settings.cameraAnalysis !== camOn) setSettings({ ...settings, cameraAnalysis: camOn });
    if (wantsResume) await s.resumeSnapshot(); else await s.begin();
  };

  const busyPhase = s.phase === "starting";
  const hasVideo = Boolean(streamRef.current?.getVideoTracks().length);

  // ============ finishing states
  if (s.phase === "ending" || s.phase === "evaluating") {
    return (
      <Center>
        {s.reportError ? (
          <><h1 className="text-xl font-semibold">We couldn't build your report yet</h1><p className="mt-2 text-slate-300">{s.reportError} Your interview is safe — try again.</p><Button className="mt-5" onClick={s.retryReport}>Try again</Button></>
        ) : (
          <><div className="mx-auto mb-4 flex justify-center"><Spinner /></div><h1 className="text-xl font-semibold">Preparing your report</h1><p className="mt-2 text-slate-300">Reviewing each answer and putting your feedback together…</p></>
        )}
      </Center>
    );
  }
  if (s.phase === "failed") {
    return (
      <Center>
        <h1 className="text-xl font-semibold">We couldn't {s.error?.includes("report") ? "finish" : "start"} the interview</h1>
        <p className="mt-2 text-slate-300">{s.error ?? "Something went wrong."}</p>
        <div className="mt-5 flex justify-center gap-3"><Button onClick={() => nav("/prepare")}>Back to setup</Button><Button variant="secondary" onClick={() => nav("/home")}>Go home</Button></div>
      </Center>
    );
  }

  // ============ lobby (before the interview starts)
  if (s.phase === "ready" || s.phase === "checking_devices" || busyPhase) {
    const lvl = Math.max(0, Math.min(100, (micLevel + 80) * 2));
    return (
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-8">
        <div><h1 className="text-2xl font-semibold">Quick check before we start</h1><p className="text-slate-600">{setup.role} · {setup.durationMin} min · with {persona.name}</p></div>
        {wantsResume && <Notice tone="info">You'll continue your earlier interview from where you stopped.</Notice>}
        {s.error && <Notice tone="error">{s.error}</Notice>}

        <Card className="space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div><h2 className="font-semibold">Camera and microphone</h2><p className="text-sm text-slate-600">Used only during the interview. Nothing is recorded or uploaded.</p></div>
            {device === "ok" || device === "audio-only" ? <Badge tone="green">Ready</Badge> : <Badge>Not set up</Badge>}
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-emerald-700" checked={camOn} disabled={device === "ok"} onChange={(e) => setCamOn(e.target.checked)} />Give me camera feedback (framing and head direction)</label>
          {device === "idle" || device === "asking" || device === "none" ? (
            <Button onClick={requestDevices} disabled={device === "asking"}>{device === "asking" ? "Waiting for permission…" : device === "none" ? "Try again" : camOn ? "Allow camera and microphone" : "Allow microphone"}</Button>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                {hasVideo ? <video ref={attachVideo} muted playsInline className="aspect-[4/3] w-full -scale-x-100 rounded-xl bg-slate-900 object-cover" aria-label="Your camera preview" /> : <div className="flex aspect-[4/3] items-center justify-center rounded-xl bg-slate-100 text-sm text-slate-500">Camera off</div>}
                {hasVideo && (visionState === "loading" ? <Spinner label="Loading camera feedback…" /> : visionState === "ready" ? <p className={`text-sm ${framing?.inFrame ? "text-brand-700" : "text-amber-700"}`}>{framing ? FRAME_HINTS[framing.issue] : "Looking for your face…"}</p> : visionState === "error" ? <p className="text-sm text-amber-700">Camera feedback unavailable on this device.</p> : null)}
              </div>
              <div className="space-y-3">
                <div><p className="mb-1 text-sm font-medium">Microphone</p><div className="h-2 rounded-full bg-slate-100" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(lvl)} aria-label="Microphone level"><div className="h-2 rounded-full bg-brand-600 transition-all" style={{ width: `${lvl}%` }} /></div><p className="mt-1 text-xs text-slate-500">Say a sentence — the bar should move.</p></div>
                {visionState === "ready" && <div><Button size="sm" variant="secondary" onClick={calibrate} disabled={calibrating}>{calibrating ? "Look at the screen…" : calibrated ? "Calibrate again" : "Calibrate (look at the screen)"}</Button>{calibrated === true && <p className="mt-1 text-xs text-brand-700">Done — we'll measure head direction relative to this.</p>}{calibrated === false && <p className="mt-1 text-xs text-amber-700">We couldn't see your face clearly. Check the lighting and try again.</p>}</div>}
              </div>
            </div>
          )}
          {deviceMsg && <Notice tone={device === "none" ? "warn" : "info"}>{deviceMsg}</Notice>}
          {!recognitionSupported() && <Notice tone="warn">Speech recognition isn't supported in this browser. You can still practise by typing your answers; Chrome or Edge give the best voice experience.</Notice>}
        </Card>

        <Card className="space-y-3">
          <div className="flex items-center justify-between"><div><h2 className="font-semibold">Interviewer voice</h2><p className="text-sm text-slate-600">Hear {persona.name} before you begin.</p></div><Button variant="secondary" size="sm" onClick={testVoices} disabled={testing}>{testing ? "Playing…" : "Play voice test"}</Button></div>
          {voiceInfo && <ul className="space-y-1 text-sm">{voiceInfo.map((v) => <li key={v.name}><strong>{v.name}</strong>: {v.voice ?? "no voice available — captions only"}{v.note && <p className="text-amber-700">{v.note}</p>}</li>)}</ul>}
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-700" checked={settings.headphones} onChange={(e) => setSettings({ ...settings, headphones: e.target.checked })} /><span>I'm wearing headphones <span className="text-slate-500">— lets you interrupt the interviewer just by speaking.</span></span></label>
        </Card>

        <Card className="bg-brand-50"><h2 className="font-semibold">Good to know</h2><ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700"><li>Speak naturally, and pause when you've finished. You can also press “I'm done”.</li><li>You can say “could you repeat that?”, “what do you mean by…?” or “can I take a moment?” at any time.</li><li>To interrupt the interviewer, press <kbd className="rounded border bg-white px-1">Space</kbd> or the Interrupt button.</li></ul></Card>

        <div className="flex items-center justify-between"><Button variant="ghost" onClick={() => nav("/prepare")}>Back</Button><Button size="lg" onClick={startInterview} disabled={busyPhase || device === "asking"}>{busyPhase ? "Starting…" : wantsResume ? "Continue interview" : "Start interview"}</Button></div>
        {device !== "ok" && device !== "audio-only" && <p className="text-right text-xs text-slate-500">You can start without devices and type your answers.</p>}
      </div>
    );
  }

  // ============ live interview
  const speakerOf = s.speaking?.speaker;
  const statusText = s.phase === "paused" ? "Paused" : s.phase === "processing" ? "Thinking…" : s.phase === "interviewer_speaking" ? `${SPEAKERS[speakerOf ?? persona.lead].name} is speaking` : s.thinking ? "Take your time" : s.listening ? "Your turn — I'm listening" : "Your turn — type or speak your answer";
  const said = `${s.buffer} ${s.interim}`.trim();
  const lastInterviewer = [...s.transcript].reverse().find((t) => t.speaker !== "candidate");
  const captionLine = s.speaking?.text ?? (s.phase === "interviewer_speaking" || s.phase === "candidate_turn" ? lastInterviewer?.text : undefined);
  const submit = () => { const t = typed.trim(); if (t) { setTyped(""); s.submitText(t); } };

  return (
    <div className="flex min-h-screen flex-col bg-slate-900 text-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-3"><span className="font-semibold">{setup.role}</span><span className="text-sm text-slate-400">with {persona.name}</span></div>
        <div className="flex items-center gap-3 text-sm text-slate-300"><span>Question {Math.max(1, Math.min(s.progress.asked, s.progress.target || s.progress.asked))} of {s.progress.target || "…"}</span><span className="tabular-nums" aria-label="Elapsed time">{fmt(s.elapsed)}</span></div>
      </header>

      <div className="mx-auto grid w-full max-w-6xl flex-1 gap-4 p-4 lg:grid-cols-[1fr_20rem]">
        <section className="flex flex-col gap-4">
          <div className="flex flex-1 flex-col items-center justify-center gap-5 rounded-2xl bg-slate-800 p-6 text-center">
            <div className="flex gap-6">
              {persona.speakers.map((id) => {
                const active = s.phase === "interviewer_speaking" && (speakerOf ? speakerOf === id : id === persona.lead);
                return (
                  <div key={id} className="flex flex-col items-center gap-2">
                    <div className={`relative flex h-24 w-24 items-center justify-center rounded-full bg-brand-800 text-3xl font-semibold ${active ? "speaking-ring" : ""}`} aria-label={`${SPEAKERS[id].name}${active ? " (speaking)" : ""}`}>{SPEAKERS[id].initials}</div>
                    <span className="text-sm text-slate-300">{SPEAKERS[id].name}</span>
                  </div>
                );
              })}
            </div>
            <p role="status" aria-live="polite" className="rounded-full bg-white/10 px-4 py-1.5 text-sm">{statusText}</p>
            {settings.captions && captionLine && <p className="max-w-2xl text-lg leading-relaxed text-slate-100" aria-live="off">{captionLine}</p>}
            {s.notes.length > 0 && s.phase !== "paused" && <p className="max-w-xl text-xs text-amber-300">{s.notes[0]}</p>}
          </div>

          <div className="rounded-2xl bg-slate-800 p-4">
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">You</p>
            <p className="min-h-[3rem] text-slate-100" aria-live="polite">{said || <span className="text-slate-500">{s.phase === "candidate_turn" ? "Your words will appear here…" : ""}</span>}</p>
            {s.micIssue && <p className="mt-2 text-sm text-amber-300" role="alert">{s.micIssue}</p>}
            <form onSubmit={(e) => { e.preventDefault(); submit(); }} className="mt-3 flex gap-2">
              <input value={typed} onChange={(e) => setTyped(e.target.value)} disabled={s.phase !== "candidate_turn"} placeholder="Prefer typing? Write your answer here" aria-label="Type your answer" className="min-w-0 flex-1 rounded-lg border border-white/20 bg-slate-900 px-3 py-2 text-sm placeholder:text-slate-500 disabled:opacity-50" />
              <Button type="submit" size="sm" variant="secondary" disabled={s.phase !== "candidate_turn" || !typed.trim()}>Send</Button>
            </form>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {s.phase === "interviewer_speaking" && <Button variant="secondary" onClick={s.bargeIn}>Interrupt (Space)</Button>}
            {s.phase === "candidate_turn" && <Button onClick={s.doneSpeaking} disabled={!said}>I'm done answering</Button>}
            {s.phase === "paused" ? <Button onClick={() => void s.resume()}>Resume</Button> : <Button variant="secondary" onClick={s.pause} disabled={s.phase === "starting"}>Pause</Button>}
            <Button variant="ghost" className="text-slate-300 hover:bg-white/10" onClick={() => setShowTranscript((x) => !x)}>{showTranscript ? "Hide" : "Show"} transcript</Button>
            <div className="ml-auto">{confirmEnd ? (
              <span className="flex items-center gap-2 text-sm">End and get your report? <Button size="sm" variant="danger" onClick={() => { setConfirmEnd(false); s.endNow(); }}>Yes, end</Button><Button size="sm" variant="ghost" className="text-slate-300 hover:bg-white/10" onClick={() => setConfirmEnd(false)}>Keep going</Button></span>
            ) : <Button variant="danger" onClick={() => setConfirmEnd(true)}>End interview</Button>}</div>
          </div>
        </section>

        <aside className="flex flex-col gap-4">
          {hasVideo && media.vision ? <video ref={attachVideo} muted playsInline className="aspect-[4/3] w-full -scale-x-100 rounded-2xl bg-black object-cover" aria-label="Your camera" /> : <div className="flex aspect-[4/3] items-center justify-center rounded-2xl bg-slate-800 text-sm text-slate-400">{hasVideo ? "" : "Camera feedback off"}</div>}
          <div className={`flex-1 overflow-y-auto rounded-2xl bg-slate-800 p-4 text-sm ${showTranscript ? "" : "hidden lg:block"}`} style={{ maxHeight: "24rem" }}>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Transcript</p>
            {s.transcript.length === 0 ? <p className="text-slate-500">The conversation will appear here.</p> : s.transcript.map((t) => (
              <p key={t.id} className={`mb-2 ${t.speaker === "candidate" ? "text-brand-200" : "text-slate-200"}`}><span className="font-medium">{t.speaker === "candidate" ? "You" : SPEAKERS[t.speaker as keyof typeof SPEAKERS].name}:</span> {t.text}</p>
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-screen items-center justify-center bg-slate-900 p-6 text-center text-white"><div className="max-w-md">{children}</div></div>;
}
