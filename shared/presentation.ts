import type { AudioSummary, PresentationReport, PresentationSample, VisionSummary } from "./types";

export const PRESENTATION_DISCLAIMER =
  "These are approximate presentation indicators built from things the camera and microphone can actually observe (head direction, framing, pace, pauses, filler words). They are not a measure of how confident, honest or nervous you really are, and they cannot read emotion. Use them as practical prompts, not as a verdict.";

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : null);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const std = (xs: number[]) => {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  return Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
};

export const emptyVision = (enabled: boolean): VisionSummary => ({
  enabled, samples: 0, faceVisiblePct: null, facingPct: null, inFramePct: null,
  avgAbsYaw: null, avgAbsPitch: null, avgAbsRoll: null, movementIndex: null, lostFrameEvents: 0, sizeTrend: null,
});

export function summarizeVision(samples: PresentationSample[], enabled = true): VisionSummary {
  if (!enabled || samples.length === 0) return emptyVision(enabled);
  const visible = samples.filter((s) => s.faceVisible);
  const faceVisiblePct = pct(visible.length, samples.length);
  const facingPct = pct(visible.filter((s) => s.facing).length, samples.length);
  const inFramePct = pct(visible.filter((s) => s.inFrame).length, samples.length);

  // movement: variability of face position, measured in face-widths so it is camera independent
  let movementIndex: number | null = null;
  if (visible.length >= 8) {
    const size = mean(visible.map((s) => s.faceSize)) || 1;
    movementIndex = Math.round(((std(visible.map((s) => s.faceCenterX)) + std(visible.map((s) => s.faceCenterY))) / size) * 100) / 100;
  }

  // "lost frame" = face missing for 2+ consecutive samples after having been seen
  let lost = 0, run = 0, seen = false;
  for (const s of samples) {
    if (s.faceVisible) { if (run >= 2 && seen) lost++; run = 0; seen = true; } else run++;
  }

  let sizeTrend: VisionSummary["sizeTrend"] = null;
  if (visible.length >= 12) {
    const third = Math.floor(visible.length / 3);
    const a = mean(visible.slice(0, third).map((s) => s.faceSize));
    const b = mean(visible.slice(-third).map((s) => s.faceSize));
    sizeTrend = b > a * 1.15 ? "closer" : b < a * 0.87 ? "farther" : "steady";
  }

  return {
    enabled, samples: samples.length, faceVisiblePct, facingPct, inFramePct,
    avgAbsYaw: Math.round(mean(visible.map((s) => Math.abs(s.yaw)))),
    avgAbsPitch: Math.round(mean(visible.map((s) => Math.abs(s.pitch)))),
    avgAbsRoll: Math.round(mean(visible.map((s) => Math.abs(s.roll)))),
    movementIndex, lostFrameEvents: lost, sizeTrend,
  };
}

export function summarizeAudio(input: { answerTexts: string[]; speakingSeconds: number; fillerCount: number; longPauses: number; levelsDb: number[] }): AudioSummary {
  const words = input.answerTexts.reduce((n, t) => n + (t.trim() ? t.trim().split(/\s+/).length : 0), 0);
  const wpm = input.speakingSeconds >= 20 && words >= 40 ? Math.round(words / (input.speakingSeconds / 60)) : null;
  const lows = input.levelsDb.filter((d) => d < -52).length;
  return {
    speakingSeconds: Math.round(input.speakingSeconds),
    words,
    wpm,
    fillerCount: input.fillerCount,
    fillerRate: words >= 40 ? Math.round((input.fillerCount / words) * 1000) / 10 : null,
    longPauses: input.longPauses,
    avgLevelDb: input.levelsDb.length ? Math.round(mean(input.levelsDb)) : null,
    lowVolumeShare: input.levelsDb.length >= 30 ? Math.round((lows / input.levelsDb.length) * 100) : null,
  };
}

type Obs = PresentationReport["observations"][number];
const obs = (area: string, level: Obs["level"], text: string, evidence: string): Obs => ({ area, level, text, evidence });

export function buildPresentationReport(vision: VisionSummary, audio: AudioSummary): PresentationReport {
  const o: Obs[] = [];

  if (!vision.enabled) {
    o.push(obs("Camera", "ok", "Camera feedback was switched off for this session, so no on-camera feedback is given.", "Camera analysis disabled by you"));
  } else if (vision.samples < 10) {
    o.push(obs("Camera", "ok", "There wasn't enough camera data to comment on your presentation.", `${vision.samples} frames analysed`));
  } else {
    const fv = vision.faceVisiblePct ?? 0;
    o.push(fv >= 90
      ? obs("Visibility", "good", "Your face stayed clearly visible throughout.", `Face visible in ${fv}% of frames`)
      : fv >= 70
        ? obs("Visibility", "ok", "Your face was sometimes out of view. Check your camera angle and lighting.", `Face visible in ${fv}% of frames`)
        : obs("Visibility", "improve", "Your face was missing from the camera for a large part of the interview. Position the camera so your face is always in view.", `Face visible in ${fv}% of frames`));

    if (vision.lostFrameEvents > 0) {
      o.push(obs("Staying in frame", vision.lostFrameEvents >= 3 ? "improve" : "ok", `You moved out of frame ${vision.lostFrameEvents} time${vision.lostFrameEvents > 1 ? "s" : ""}. Try to stay seated and centred.`, `${vision.lostFrameEvents} out-of-frame events`));
    }

    const fp = vision.facingPct ?? 0;
    o.push(fp >= 70
      ? obs("Head direction", "good", "Your head was mostly oriented toward the screen throughout the session.", `Head facing the camera in ${fp}% of frames (this measures head direction, not eye gaze)`)
      : fp >= 45
        ? obs("Head direction", "ok", "You often turned your head away from the screen. Looking toward the camera while you speak helps keep your framing consistent.", `Head facing the camera in ${fp}% of frames`)
        : obs("Head direction", "improve", "Your head was turned away from the screen for much of the time. If you read notes or use a second screen, try facing the camera when speaking.", `Head facing the camera in ${fp}% of frames`));

    if (vision.avgAbsRoll !== null && vision.avgAbsRoll > 10) {
      o.push(obs("Head tilt", "ok", "Your head was often tilted to one side. Raising or levelling the camera can help.", `Average tilt ${vision.avgAbsRoll}°`));
    }

    if (vision.movementIndex !== null) {
      const m = vision.movementIndex;
      o.push(m < 0.18
        ? obs("Steadiness", "good", "You stayed steady on camera.", `Head-position variability ${m}`)
        : m < 0.35
          ? obs("Steadiness", "ok", "You moved a fair amount. Some natural movement is fine; try to keep your head steady while making key points.", `Head-position variability ${m}`)
          : obs("Steadiness", "improve", "There was a lot of movement on camera, which can distract. Sit comfortably and settle your position.", `Head-position variability ${m}`));
    }

    if (vision.sizeTrend === "closer") o.push(obs("Distance", "ok", "You gradually moved closer to the camera during the session. Keeping a steady seating distance helps framing stay consistent.", "Face size grew over the session"));
    if (vision.sizeTrend === "farther") o.push(obs("Distance", "ok", "You gradually moved away from the camera during the session. Keeping a steady seating distance helps framing stay consistent.", "Face size shrank over the session"));
  }

  if (audio.wpm !== null) {
    const w = audio.wpm;
    o.push(w >= 110 && w <= 170
      ? obs("Speaking pace", "good", "Your pace was comfortable and easy to follow.", `${w} words per minute`)
      : w < 110
        ? obs("Speaking pace", w < 90 ? "improve" : "ok", "You spoke fairly slowly. A little more energy and momentum can help, as long as you stay clear.", `${w} words per minute`)
        : obs("Speaking pace", w > 190 ? "improve" : "ok", "You spoke quickly. Slow down slightly and pause between points so the interviewer can follow.", `${w} words per minute`));
  } else {
    o.push(obs("Speaking pace", "ok", "There wasn't enough spoken audio to judge your pace.", `${audio.words} words captured`));
  }

  if (audio.fillerRate !== null) {
    const r = audio.fillerRate;
    o.push(r < 3
      ? obs("Filler words", "good", "You used very few filler words.", `${audio.fillerCount} possible fillers (${r} per 100 words)`)
      : r < 6
        ? obs("Filler words", "ok", "You used some filler words (like “um” or “basically”). A short silent pause is better than a filler.", `${audio.fillerCount} possible fillers (${r} per 100 words)`)
        : obs("Filler words", "improve", "Filler words were frequent. Practise pausing silently to collect your thoughts instead.", `${audio.fillerCount} possible fillers (${r} per 100 words). Words like “like” can be legitimate, so treat this as an estimate.`));
  }

  if (audio.longPauses > 0) {
    o.push(obs("Pauses", audio.longPauses >= 4 ? "improve" : "ok", `There were ${audio.longPauses} long pause${audio.longPauses > 1 ? "s" : ""} in the middle of answers. Short pauses are fine; structuring your answer first (for example point, reason, example) shortens them.`, `${audio.longPauses} pauses longer than 4 seconds`));
  }

  if (audio.lowVolumeShare !== null && audio.lowVolumeShare > 40) {
    o.push(obs("Voice level", "ok", "Your voice was often quiet on the microphone. Move closer to the mic or speak up slightly. This also depends on your device.", `${audio.lowVolumeShare}% of speech was at a very low level`));
  }

  const improve = o.filter((x) => x.level === "improve").length;
  const good = o.filter((x) => x.level === "good").length;
  const summary = improve === 0 && good >= 2
    ? "The signals we could observe suggest steady, clear delivery."
    : improve === 0
      ? "Nothing in the observable signals stood out as a concern."
      : `A few observable habits could make your delivery smoother: ${o.filter((x) => x.level === "improve").map((x) => x.area.toLowerCase()).join(", ")}.`;

  return { vision, audio, observations: o, summary, disclaimer: PRESENTATION_DISCLAIMER };
}
