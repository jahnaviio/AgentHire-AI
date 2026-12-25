import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InterviewPlan, InterviewReport, InterviewSetup, PresentationSample, SessionProgress, SpeakLine, TranscriptTurn, TurnDecision } from "../../shared/types";
import { initialMachine, reduce, type MachineEvent, type MachineState } from "../../shared/sessionMachine";
import { classifyUtterance, countFillers, looksIncomplete, wordCount } from "../../shared/intents";
import { getPersona } from "../../shared/personas";
import { api as realApi, ApiError } from "./api";
import { VoiceOutput } from "./speech";
import { Listener, recognitionSupported, type RecError } from "./recognition";
import { LevelMeter } from "./audio";
import { VisionAnalyzer, type VisionFrame } from "./vision";
import { liveSession, storage, type Settings } from "./storage";

/** Everything the session needs from the outside world; replaceable in tests. */
export interface Deps {
  api: Pick<typeof realApi, "plan" | "turn" | "report">;
  createVoice: () => Pick<VoiceOutput, "init" | "speak" | "cancel" | "notes" | "supported" | "onLine">;
  createListener: (h: ConstructorParameters<typeof Listener>[0], lang: string) => Pick<Listener, "start" | "stop">;
  micSupported: () => boolean;
}
export const realDeps: Deps = {
  api: realApi,
  createVoice: () => new VoiceOutput(),
  createListener: (h, lang) => new Listener(h, lang),
  micSupported: recognitionSupported,
};

export interface MediaHandle {
  stream: MediaStream | null;
  getVideo: () => HTMLVideoElement | null;
  vision: VisionAnalyzer | null; // already loaded + calibrated, or null when camera analysis is off
  stopAll: () => void;
}

const uid = () => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`);
const SILENCE = { control: 1300, answer: 2400, incomplete: 4200 };
const NO_RESPONSE_MS = 15000, NO_RESPONSE_THINKING_MS = 75000, SECOND_NO_RESPONSE_MS = 22000, LONG_PAUSE_MS = 4000;
const emptyProgress = (): SessionProgress => ({ askedItemIds: [], currentItemId: null, followUpDepth: 0, askedFollowUps: [], scores: [], elapsedSec: 0, clarifyCount: 0, repeatCount: 0 });

const FILLER_ONLY_RE = /^[\s.,!?;:\-–—]*(?:(?:um+|uh+|erm+|er+|hmm+|hm+|mm+|ah+|eh+|oh+)[\s.,!?;:\-–—]*)+$/i;
const normEcho = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
function isLikelyEcho(candidate: string, spokenTexts: string[]): boolean {
  const c = normEcho(candidate);
  const cw = c ? c.split(" ") : [];
  if (cw.length < 3) return false;
  for (const s of spokenTexts) {
    const n = normEcho(s);
    if (!n) continue;
    if (n.includes(c)) return true;
    const nw = new Set(n.split(" "));
    const overlap = cw.filter((w) => nw.has(w)).length / cw.length;
    if (cw.length >= 4 && overlap >= 0.8) return true;
  }
  return false;
}

export function useInterviewSession(args: { setup: InterviewSetup; candidateName: string; settings: Settings; media: MediaHandle; deps?: Deps; onReport: (r: InterviewReport) => void }) {
  const { setup, candidateName, settings, media, onReport } = args;
  const deps = args.deps ?? realDeps;
  const persona = useMemo(() => getPersona(setup.interviewerId), [setup.interviewerId]);

  // ---- state machine (ref mirrors state so async callbacks always see the latest)
  const mRef = useRef<MachineState>(initialMachine);
  const [m, setM] = useState<MachineState>(initialMachine);
  const dispatch = useCallback((e: MachineEvent) => { const next = reduce(mRef.current, e); mRef.current = next; setM(next); return next; }, []);

  // ---- visible state
  const [transcript, setTranscript] = useState<TranscriptTurn[]>([]);
  const [speaking, setSpeaking] = useState<SpeakLine | null>(null);
  const [interim, setInterim] = useState("");
  const [buffer, setBuffer] = useState("");
  const [micIssue, setMicIssue] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const [progressView, setProgressView] = useState({ asked: 0, target: 0 });
  const [reportError, setReportError] = useState<string | null>(null);
  const [listening, setListening] = useState(false);

  // ---- mutable session data
  const transcriptRef = useRef<TranscriptTurn[]>([]);
  const planRef = useRef<InterviewPlan | null>(null);
  const progressRef = useRef<SessionProgress>(emptyProgress());
  const startedAtRef = useRef(0);
  const pausedMsRef = useRef(0);
  const pauseStartRef = useRef<number | null>(null);
  const bufferRef = useRef(""); const interimRef = useRef("");
  const endpointTimer = useRef<any>(null); const noRespTimer = useRef<any>(null);
  const promptedRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const voiceRef = useRef<ReturnType<Deps["createVoice"]> | null>(null);
  const listenerRef = useRef<ReturnType<Deps["createListener"]> | null>(null);
  const meterRef = useRef<LevelMeter | null>(null); const meterTimer = useRef<any>(null);
  const samplesRef = useRef<PresentationSample[]>([]);
  const audioRef = useRef({ answerTexts: [] as string[], speakingSeconds: 0, fillerCount: 0, longPauses: 0, levelsDb: [] as number[] });
  const turnVoice = useRef({ spokeThisTurn: false, lastVoiceAt: 0, pauseCounted: false });
  const noiseFloor = useRef(-65);
  const finalizing = useRef<number>(-1);
  const lastQuestionRef = useRef<SpeakLine | null>(null);
  const lastSpokenTextsRef = useRef<string[]>([]);
  const lastSpeechEndedAtRef = useRef(0);
  const reportPayload = useRef<any>(null);

  const elapsedSec = () => Math.max(0, Math.round((Date.now() - startedAtRef.current - pausedMsRef.current - (pauseStartRef.current ? Date.now() - pauseStartRef.current : 0)) / 1000));

  // ---- helpers
  const addTurn = useCallback((t: Omit<TranscriptTurn, "id" | "at">) => {
    const turn: TranscriptTurn = { ...t, id: uid(), at: elapsedSec() };
    transcriptRef.current = [...transcriptRef.current, turn]; setTranscript(transcriptRef.current);
    return turn;
  }, []);

  const clearTimers = () => { clearTimeout(endpointTimer.current); clearTimeout(noRespTimer.current); endpointTimer.current = null; noRespTimer.current = null; };

  const persistSnapshot = () => {
    if (!planRef.current) return;
    liveSession.save({ setup, candidateName, plan: planRef.current, transcript: transcriptRef.current, progress: progressRef.current, startedAt: startedAtRef.current, elapsedSec: elapsedSec(), samples: samplesRef.current.slice(-6000), audio: audioRef.current });
  };

  const stopListening = () => { listenerRef.current?.stop(); setListening(false); clearTimers(); };

  // ---- microphone level / speaking time / long pauses (audio is measured, never recorded)
  const startMeter = () => {
    if (!media.stream || meterRef.current) return;
    const meter = new LevelMeter(); if (!meter.attach(media.stream)) return;
    meterRef.current = meter;
    // learn the room's noise floor from the first second
    const warm: number[] = [];
    meterTimer.current = setInterval(() => {
      const db = meter.read();
      if (warm.length < 10) { warm.push(db); noiseFloor.current = Math.max(-70, [...warm].sort((a, b) => a - b)[Math.floor(warm.length / 2)] + 2); return; }
      if (mRef.current.phase !== "candidate_turn") return;
      const voiced = db > noiseFloor.current + 9;
      const now = Date.now();
      if (voiced) {
        audioRef.current.speakingSeconds += 0.1; audioRef.current.levelsDb.push(Math.round(db));
        turnVoice.current.spokeThisTurn = true; turnVoice.current.lastVoiceAt = now; turnVoice.current.pauseCounted = false;
      } else if (turnVoice.current.spokeThisTurn && !turnVoice.current.pauseCounted && !mRef.current.thinking && now - turnVoice.current.lastVoiceAt > LONG_PAUSE_MS) {
        audioRef.current.longPauses++; turnVoice.current.pauseCounted = true;
      }
    }, 100);
  };

  // ---- cleanup of everything that could keep running after the session
  const cleanupDevices = useCallback(() => {
    clearTimers();
    abortRef.current?.abort(); abortRef.current = null;
    voiceRef.current?.cancel();
    listenerRef.current?.stop(); setListening(false);
    clearInterval(meterTimer.current); meterTimer.current = null; meterRef.current?.close(); meterRef.current = null;
    media.vision?.stop();
    media.stopAll();
    setSpeaking(null); setInterim(""); setBuffer("");
  }, [media]);

  // ---- speak a decision and move the machine forward
  const deliver = useCallback(async (d: TurnDecision, epoch: number) => {
    if (mRef.current.epoch !== epoch) return;
    d.lines.forEach((l, i) => {
      const last = i === d.lines.length - 1;
      const kind = last ? (d.kind === "opening" ? "question" : d.kind) : i === 0 && d.kind === "opening" ? "opening" : "ack";
      addTurn({ speaker: l.speaker, text: l.text, kind, itemId: last ? d.currentItemId ?? undefined : undefined });
    });
    if (d.action === "ask_next" || d.action === "follow_up") { promptedRef.current = 0; lastQuestionRef.current = d.lines[d.lines.length - 1]; }
    persistSnapshot();
    const prog = progressRef.current;
    setProgressView({ asked: prog.askedItemIds.length, target: planRef.current?.targetQuestions ?? 0 });

    const st = dispatch({ type: "INTERVIEWER_SPEAKS", epoch, closing: d.finished, thinking: !!d.giveTime });
    if (st.phase !== "interviewer_speaking") return;
    if (settings.headphones) startListeningRaw(); // allows talking over the interviewer (headphones avoid echo)
    lastSpokenTextsRef.current = d.lines.map((l) => l.text);
    const r = await voiceRef.current!.speak(d.lines);
    if (mRef.current.epoch !== epoch) return;
    if (r === "cancelled") return; // barge-in / pause / end handle the transition themselves
    lastSpeechEndedAtRef.current = Date.now();
    setSpeaking(null);
    const next = dispatch({ type: "SPEECH_DONE", epoch });
    if (next.phase === "candidate_turn") beginCandidateTurn();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- candidate turn: listen, detect end of speech, handle silence
  function startListeningRaw() {
    if (!listenerRef.current) return;
    if (!deps.micSupported()) { setMicIssue("Speech recognition isn't supported in this browser, so please type your answers below. Chrome or Edge work best."); return; }
    listenerRef.current.start(); setListening(true);
  }

  function armNoResponse(ms?: number) {
    clearTimeout(noRespTimer.current);
    const thinking = mRef.current.thinking;
    noRespTimer.current = setTimeout(async () => {
      if (mRef.current.phase !== "candidate_turn" || bufferRef.current || interimRef.current) return;
      const epoch = mRef.current.epoch;
      promptedRef.current++;
      if (promptedRef.current === 1) {
        // gentle nudge, once per question
        const sp = lastQuestionRef.current?.speaker ?? persona.lead;
        stopListening(); setSpeaking(null);
        const line: SpeakLine = { speaker: sp, text: "Take your time. Would you like me to repeat the question, or shall we move on?" };
        addTurn({ speaker: sp, text: line.text, kind: "ack" });
        const st = dispatch({ type: "INTERVIEWER_SPEAKS", epoch });
        if (st.phase !== "interviewer_speaking") return;
        const r = await voiceRef.current!.speak([line]);
        if (r !== "done" || mRef.current.epoch !== epoch) return;
        lastSpokenTextsRef.current = [line.text];
        lastSpeechEndedAtRef.current = Date.now();
        setSpeaking(null);
        if (dispatch({ type: "SPEECH_DONE", epoch }).phase === "candidate_turn") { startListeningRaw(); armNoResponse(SECOND_NO_RESPONSE_MS); resetTurnVoice(); }
      } else {
        // still nothing: record as unanswered and move on (never wait forever)
        addTurn({ speaker: "candidate", text: "(no response)", kind: "ack", itemId: progressRef.current.currentItemId ?? undefined });
        stopListening();
        dispatch({ type: "CANDIDATE_DONE", epoch });
        await processUtterance("Let's move to the next question.", { record: false });
      }
    }, ms ?? (thinking ? NO_RESPONSE_THINKING_MS : NO_RESPONSE_MS));
  }

  function resetTurnVoice() { turnVoice.current = { spokeThisTurn: false, lastVoiceAt: Date.now(), pauseCounted: false }; }

  function beginCandidateTurn() {
    bufferRef.current = ""; interimRef.current = ""; setBuffer(""); setInterim("");
    resetTurnVoice();
    startListeningRaw();
    armNoResponse();
  }

  function scheduleEndpoint() {
    clearTimeout(endpointTimer.current);
    const text = bufferRef.current.trim(); if (!text) return;
    const cls = classifyUtterance(text);
    const delay = cls.intent !== "answer" ? SILENCE.control : looksIncomplete(text) ? SILENCE.incomplete : SILENCE.answer;
    endpointTimer.current = setTimeout(() => { void commit(); }, delay);
  }

  const onInterim = (t: string) => {
    if (t && !settings.headphones && Date.now() - lastSpeechEndedAtRef.current < 400) return;
    if (t && !settings.headphones && Date.now() - lastSpeechEndedAtRef.current < 3000 && isLikelyEcho(t, lastSpokenTextsRef.current)) return;
    interimRef.current = t; setInterim(t);
    if (t) { clearTimeout(endpointTimer.current); clearTimeout(noRespTimer.current); turnVoice.current.spokeThisTurn = true; turnVoice.current.lastVoiceAt = Date.now(); turnVoice.current.pauseCounted = false; }
  };
  const onFinal = (t: string) => {
    const ph = mRef.current.phase;
    if (ph === "interviewer_speaking" && settings.headphones && wordCount(t) >= 2) { bargeIn(); }
    else if (mRef.current.phase !== "candidate_turn") return;
    if (FILLER_ONLY_RE.test(t)) return;
    if (!settings.headphones && Date.now() - lastSpeechEndedAtRef.current < 3000 && isLikelyEcho(t, lastSpokenTextsRef.current)) return;
    bufferRef.current = `${bufferRef.current} ${t}`.trim(); setBuffer(bufferRef.current);
    interimRef.current = ""; setInterim("");
    scheduleEndpoint();
  };
  const onRecError = (e: RecError) => {
    if (e === "not-allowed") setMicIssue("Microphone access was blocked. Allow it in your browser's address bar, or type your answers below.");
    else if (e === "audio-capture") setMicIssue("No microphone was found. You can type your answers below.");
    else if (e === "unsupported") setMicIssue("Speech recognition isn't supported in this browser, so please type your answers below. Chrome or Edge work best.");
    else if (e === "network") setMicIssue("Speech recognition lost its connection. If this continues, type your answers below.");
  };

  async function commit(manualText?: string) {
    const st = mRef.current;
    if (st.phase !== "candidate_turn") return;
    const text = (manualText ?? `${bufferRef.current} ${interimRef.current}`).trim();
    if (!text || (!manualText && FILLER_ONLY_RE.test(text))) return;
    stopListening();
    bufferRef.current = ""; interimRef.current = ""; setBuffer(""); setInterim("");
    dispatch({ type: "CANDIDATE_DONE", epoch: st.epoch });
    await processUtterance(text, { record: true });
  }

  async function processUtterance(text: string, o: { record: boolean }) {
    const epoch = mRef.current.epoch; const turnNo = mRef.current.turn;
    const cls = classifyUtterance(text);
    if (o.record) { const kind = cls.intent === "answer" ? "answer" : "ack"; if (kind === "answer") { audioRef.current.answerTexts.push(text); audioRef.current.fillerCount += countFillers(text); } }
    if (cls.intent === "pause") { addTurn({ speaker: "candidate", text, kind: "ack", itemId: progressRef.current.currentItemId ?? undefined }); pause(); return; }
    if (cls.intent === "end") { addTurn({ speaker: "candidate", text, kind: "ack", itemId: progressRef.current.currentItemId ?? undefined }); endNow(); return; }

    const ctrl = new AbortController(); abortRef.current = ctrl;
    const body = { turnId: uid(), setup, candidateName, plan: planRef.current!, transcript: transcriptRef.current, progress: { ...progressRef.current, elapsedSec: elapsedSec() }, utterance: text };
    let result;
    try {
      try { result = await deps.api.turn(body, ctrl.signal); }
      catch { if (ctrl.signal.aborted) return; result = await deps.api.turn(body, ctrl.signal); } // same turnId: safe to retry
    } catch {
      if (ctrl.signal.aborted || mRef.current.epoch !== epoch) return;
      // recover: apologise, keep the session alive and let the candidate try again
      const sp = lastQuestionRef.current?.speaker ?? persona.lead;
      await deliverLocal({ speaker: sp, text: "Sorry, I had a technical hiccup. Could you say that again?" }, epoch);
      return;
    }
    // stale reply (session ended / paused / newer turn) -> drop it
    if (mRef.current.epoch !== epoch || mRef.current.phase !== "processing" || mRef.current.turn !== turnNo) return;
    if (o.record) addTurn({ speaker: "candidate", text, kind: cls.intent === "answer" ? "answer" : "ack", itemId: progressRef.current.currentItemId ?? undefined });
    progressRef.current = result.progress;
    dispatch({ type: "TURN_READY", epoch, turn: turnNo });
    await deliver(result.decision, epoch);
  }

  async function deliverLocal(line: SpeakLine, epoch: number) {
    addTurn({ speaker: line.speaker, text: line.text, kind: "ack" });
    const st = dispatch({ type: "INTERVIEWER_SPEAKS", epoch });
    if (st.phase !== "interviewer_speaking") return;
    lastSpokenTextsRef.current = [line.text];
    const r = await voiceRef.current!.speak([line]);
    if (r !== "done" || mRef.current.epoch !== epoch) return;
    lastSpeechEndedAtRef.current = Date.now();
    setSpeaking(null);
    if (dispatch({ type: "SPEECH_DONE", epoch }).phase === "candidate_turn") beginCandidateTurn();
  }

  // ---- public actions
  const bargeIn = useCallback(() => {
    const st = mRef.current; if (st.phase !== "interviewer_speaking") return;
    voiceRef.current?.cancel(); setSpeaking(null);
    const next = dispatch({ type: "BARGE_IN", epoch: st.epoch });
    if (next.phase === "candidate_turn") { if (!listenerRef.current) return; beginCandidateTurn(); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const submitText = useCallback((t: string) => { void commit(t); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const doneSpeaking = useCallback(() => { void commit(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const pause = useCallback(() => {
    const st = mRef.current; if (!["starting", "interviewer_speaking", "candidate_turn", "processing"].includes(st.phase)) return;
    voiceRef.current?.cancel(); stopListening(); abortRef.current?.abort(); setSpeaking(null);
    pauseStartRef.current = Date.now();
    dispatch({ type: "PAUSE" });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const resume = useCallback(async () => {
    if (mRef.current.phase !== "paused") return;
    if (pauseStartRef.current) { pausedMsRef.current += Date.now() - pauseStartRef.current; pauseStartRef.current = null; }
    const epoch = mRef.current.epoch;
    dispatch({ type: "RESUME" });
    if (transcriptRef.current[transcriptRef.current.length - 1]?.kind === "closing") { endNow(); return; } // paused during the goodbye
    const q = lastQuestionRef.current ?? { speaker: persona.lead, text: "Shall we continue?" };
    // a turn that was in flight was cancelled by the pause, so re-ask the current question
    await deliverLocal({ speaker: q.speaker, text: `Welcome back. ${lastQuestionRef.current ? q.text : "Shall we continue?"}` }, epoch);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const endNow = useCallback(() => {
    const st = mRef.current;
    if (!["starting", "interviewer_speaking", "candidate_turn", "processing", "paused"].includes(st.phase)) return;
    cleanupDevices();
    if (pauseStartRef.current) { pausedMsRef.current += Date.now() - pauseStartRef.current; pauseStartRef.current = null; }
    dispatch({ type: "END" });
  }, [cleanupDevices]); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- start / resume-after-refresh
  const prepareDevices = async () => {
    const voice = deps.createVoice(); voiceRef.current = voice;
    voice.onLine = (l: SpeakLine) => setSpeaking(l);
    await voice.init(persona.speakers);
    setNotes([...voice.notes]);
    listenerRef.current = deps.createListener({ onInterim, onFinal, onError: onRecError, onActive: setListening }, settings.lang);
    startMeter();
    if (media.vision && media.getVideo()) {
      media.vision.start(media.getVideo()!, (f: VisionFrame) => {
        const ph = mRef.current.phase;
        if (f.sample && ["interviewer_speaking", "candidate_turn", "processing"].includes(ph)) { samplesRef.current.push(f.sample); if (samplesRef.current.length > 6000) samplesRef.current.shift(); }
      }, Date.now());
    }
  };

  const begin = useCallback(async () => {
    if (mRef.current.phase !== "ready" && mRef.current.phase !== "checking_devices") return;
    setError(null);
    const st = dispatch({ type: "START" }); const epoch = st.epoch;
    startedAtRef.current = Date.now(); pausedMsRef.current = 0;
    transcriptRef.current = []; setTranscript([]); samplesRef.current = [];
    audioRef.current = { answerTexts: [], speakingSeconds: 0, fillerCount: 0, longPauses: 0, levelsDb: [] };
    progressRef.current = emptyProgress();
    try {
      await prepareDevices();
      const { plan } = await deps.api.plan(setup, candidateName);
      if (mRef.current.epoch !== epoch) return;
      planRef.current = plan; setProgressView({ asked: 0, target: plan.targetQuestions });
      const ctrl = new AbortController(); abortRef.current = ctrl;
      const res = await deps.api.turn({ turnId: uid(), setup, candidateName, plan, transcript: [], progress: progressRef.current, utterance: null }, ctrl.signal);
      if (mRef.current.epoch !== epoch) return;
      progressRef.current = res.progress;
      await deliver(res.decision, epoch);
    } catch (e: any) {
      if (mRef.current.epoch !== epoch) return;
      cleanupDevices();
      setError(e instanceof ApiError ? e.message : "We couldn't start the interview. Please try again.");
      dispatch({ type: "FAIL", error: "start" });
    }
  }, [setup, candidateName]); // eslint-disable-line react-hooks/exhaustive-deps

  const resumeSnapshot = useCallback(async () => {
    const snap = liveSession.load(); if (!snap || (mRef.current.phase !== "ready" && mRef.current.phase !== "checking_devices")) return;
    const st = dispatch({ type: "START" }); const epoch = st.epoch;
    planRef.current = snap.plan; progressRef.current = snap.progress; transcriptRef.current = snap.transcript; setTranscript(snap.transcript);
    startedAtRef.current = Date.now() - snap.elapsedSec * 1000; pausedMsRef.current = 0;
    samplesRef.current = snap.samples as PresentationSample[]; audioRef.current = snap.audio as typeof audioRef.current;
    setProgressView({ asked: snap.progress.askedItemIds.length, target: snap.plan.targetQuestions });
    const lastQ = [...snap.transcript].reverse().find((t) => t.speaker !== "candidate" && ["question", "followup"].includes(t.kind));
    lastQuestionRef.current = lastQ ? { speaker: lastQ.speaker as SpeakLine["speaker"], text: lastQ.text } : null;
    try {
      await prepareDevices();
      await deliverLocal({ speaker: (lastQ?.speaker as SpeakLine["speaker"]) ?? persona.lead, text: lastQ ? `Welcome back. Let's continue. ${lastQ.text}` : "Welcome back. Shall we continue?" }, epoch);
    } catch { dispatch({ type: "FAIL", error: "resume" }); setError("We couldn't resume that interview."); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---- finishing: runs once per ended session
  const finalize = useCallback(async () => {
    const epoch = mRef.current.epoch;
    if (finalizing.current === epoch) return; finalizing.current = epoch;
    cleanupDevices();
    dispatch({ type: "ENDED" });
    const a = audioRef.current;
    reportPayload.current = {
      setup, candidateName, plan: planRef.current, transcript: transcriptRef.current, durationSec: elapsedSec(), reportId: `r-${startedAtRef.current.toString(36)}`,
      presentation: { visionEnabled: Boolean(media.vision), samples: samplesRef.current.slice(-6000), audio: { answerTexts: a.answerTexts, speakingSeconds: a.speakingSeconds, fillerCount: a.fillerCount, longPauses: a.longPauses, levelsDb: a.levelsDb.slice(-20000) } },
    };
    await sendReport(epoch);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function sendReport(epoch: number) {
    setReportError(null);
    if (!reportPayload.current?.plan) { liveSession.clear(); dispatch({ type: "FAIL", error: "no-session" }); setError("The interview ended before it began, so there's no report."); return; }
    try {
      let res; for (let i = 0; ; i++) { try { res = await deps.api.report(reportPayload.current); break; } catch (e) { if (i >= 1) throw e; } }
      storage.saveReport(res.report); liveSession.clear();
      dispatch({ type: "REPORT_READY", epoch }); onReport(res.report);
    } catch (e: any) { setReportError(e instanceof ApiError ? e.message : "We couldn't build your report."); }
  }
  const retryReport = useCallback(() => { void sendReport(mRef.current.epoch); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (m.phase === "ending") void finalize(); }, [m.phase, finalize]);

  // elapsed clock (display only)
  useEffect(() => { const t = setInterval(() => { if (startedAtRef.current && ["interviewer_speaking", "candidate_turn", "processing", "starting"].includes(mRef.current.phase)) setElapsed(elapsedSec()); }, 1000); return () => clearInterval(t); }, []);

  // keyboard: Space interrupts the interviewer (unless typing)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.code === "Space" && mRef.current.phase === "interviewer_speaking" && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)) { e.preventDefault(); bargeIn(); } };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  }, [bargeIn]);

  // leaving the page / unmounting must never leave audio, mic or camera running
  useEffect(() => {
    const onHide = () => { persistSnapshot(); };
    window.addEventListener("pagehide", onHide);
    return () => { window.removeEventListener("pagehide", onHide); if (!["completed", "evaluating", "ending"].includes(mRef.current.phase)) persistSnapshot(); cleanupDevices(); mRef.current = { ...mRef.current, epoch: mRef.current.epoch + 1 }; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    phase: m.phase, thinking: m.thinking, epoch: m.epoch, transcript, speaking, interim, buffer, listening, micIssue, error, notes, elapsed,
    progress: progressView, reportError, voiceSupported: voiceRef.current?.supported ?? true,
    begin, resumeSnapshot, bargeIn, submitText, doneSpeaking, pause, resume, endNow, retryReport,
  };
}
