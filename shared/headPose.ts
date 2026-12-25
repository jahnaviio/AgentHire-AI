/**
 * Head orientation estimated geometrically from the standard 68-point face landmarks.
 *
 * What this measures: the direction the HEAD is pointing (turned left/right, up/down, tilted).
 * What it does NOT measure: eye gaze, emotion, honesty or "confidence". Values are approximate
 * (a few degrees of error is normal), so they are always interpreted relative to a short
 * calibration where the candidate looks at the screen.
 */
export interface Pt { x: number; y: number }

export interface RawPose {
  /** degrees; + = head turned to the candidate's left (as seen in an un-mirrored frame) */
  yaw: number;
  pitch: number;
  roll: number;
  /** inter-ocular distance in pixels (a face-size proxy) */
  eyeDistance: number;
}

const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
const avg = (pts: Pt[]): Pt => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });
const deg = (r: number) => (r * 180) / Math.PI;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function poseFromLandmarks(p: Pt[]): RawPose | null {
  if (!p || p.length < 68) return null;
  const rightEye = avg(p.slice(36, 42)); // candidate's right eye (left in image)
  const leftEye = avg(p.slice(42, 48));
  const eyeMid = mid(rightEye, leftEye);
  const eyeDistance = dist(rightEye, leftEye);
  if (eyeDistance < 1) return null;

  // roll: tilt of the line between the eyes
  const roll = deg(Math.atan2(leftEye.y - rightEye.y, leftEye.x - rightEye.x));

  // express nose/mouth relative to the eyes in a roll-corrected frame
  const rad = (-roll * Math.PI) / 180;
  const rot = (pt: Pt): Pt => {
    const dx = pt.x - eyeMid.x, dy = pt.y - eyeMid.y;
    return { x: dx * Math.cos(rad) - dy * Math.sin(rad), y: dx * Math.sin(rad) + dy * Math.cos(rad) };
  };
  const nose = rot(p[30]);
  const mouth = rot(avg([p[62], p[66]]));
  const chin = rot(p[8]);

  // yaw: how far the nose tip is shifted sideways, in units of eye distance
  const yawRatio = nose.x / eyeDistance;
  const yaw = clamp(deg(Math.asin(clamp(yawRatio / 0.9, -1, 1))), -80, 80);

  // pitch: vertical position of nose tip between eye line and mouth (person-specific -> calibrate)
  const span = Math.max(1, mouth.y);
  const noseFrac = nose.y / span;
  const chinFrac = chin.y / eyeDistance;
  // combine two cues; the constants only scale to degrees, calibration removes the offset
  const pitch = (noseFrac - 0.62) * 90 + (chinFrac - 2.4) * 12;

  return { yaw, pitch, roll, eyeDistance };
}

export interface Baseline { yaw: number; pitch: number }

export const median = (xs: number[]): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** The baseline is the candidate's own "looking at the screen" pose. */
export function makeBaseline(poses: RawPose[]): Baseline {
  return { yaw: median(poses.map((x) => x.yaw)), pitch: median(poses.map((x) => x.pitch)) };
}

export function relativePose(raw: RawPose, base: Baseline) {
  return { yaw: raw.yaw - base.yaw, pitch: raw.pitch - base.pitch, roll: raw.roll };
}

export const FACING_LIMITS = { yaw: 22, pitch: 20 } as const;

export function isFacingCamera(rel: { yaw: number; pitch: number }): boolean {
  return Math.abs(rel.yaw) <= FACING_LIMITS.yaw && Math.abs(rel.pitch) <= FACING_LIMITS.pitch;
}

export interface FrameCheck {
  /** face is fully inside the frame with a small margin */
  inFrame: boolean;
  /** face height as a fraction of frame height */
  sizeFrac: number;
  centerX: number; // 0..1
  centerY: number; // 0..1
  issue: "ok" | "too_close" | "too_far" | "off_centre" | "cut_off";
}

export function checkFraming(box: { x: number; y: number; width: number; height: number }, frameW: number, frameH: number): FrameCheck {
  const sizeFrac = box.height / frameH;
  const centerX = (box.x + box.width / 2) / frameW;
  const centerY = (box.y + box.height / 2) / frameH;
  const margin = 0.02;
  const cut = box.x < frameW * margin || box.y < frameH * margin || box.x + box.width > frameW * (1 - margin) || box.y + box.height > frameH * (1 - margin);
  let issue: FrameCheck["issue"] = "ok";
  if (cut) issue = "cut_off";
  else if (sizeFrac > 0.62) issue = "too_close";
  else if (sizeFrac < 0.16) issue = "too_far";
  else if (Math.abs(centerX - 0.5) > 0.22 || centerY < 0.28 || centerY > 0.65) issue = "off_centre";
  return { inFrame: issue === "ok", sizeFrac, centerX, centerY, issue };
}

export const FRAME_HINTS: Record<FrameCheck["issue"], string> = {
  ok: "You're well framed.",
  too_close: "Move back a little — your face fills too much of the frame.",
  too_far: "Move a bit closer so your face is clearly visible.",
  off_centre: "Centre yourself in the frame, with your eyes about a third from the top.",
  cut_off: "Part of your face is cut off. Adjust the camera or your seat.",
};
