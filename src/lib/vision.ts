import { checkFraming, isFacingCamera, makeBaseline, poseFromLandmarks, relativePose, type Baseline, type FrameCheck, type RawPose } from "../../shared/headPose";
import type { PresentationSample } from "../../shared/types";

/**
 * Real face analysis running locally in the browser (TinyFaceDetector + 68-point landmarks,
 * models are shipped with the app in /models). Nothing is uploaded and no video is stored.
 * It measures head direction, tilt, framing and movement — not emotions or "confidence".
 */
export interface VisionFrame { visible: boolean; sample: PresentationSample | null; framing: FrameCheck | null }

export class VisionAnalyzer {
  private faceapi: any = null;
  private timer: any = null;
  private busy = false;
  private stopped = true;
  baseline: Baseline = { yaw: 0, pitch: 0 };
  ready = false;

  async load(): Promise<void> {
    if (this.ready) return;
    const faceapi: any = await import("@vladmandic/face-api");
    try { await faceapi.tf.setBackend("webgl"); } catch { await faceapi.tf.setBackend("cpu"); }
    await faceapi.tf.ready();
    await Promise.all([faceapi.nets.tinyFaceDetector.loadFromUri("/models"), faceapi.nets.faceLandmark68TinyNet.loadFromUri("/models")]);
    this.faceapi = faceapi; this.ready = true;
  }

  async analyse(video: HTMLVideoElement, t: number): Promise<VisionFrame> {
    if (!this.ready || video.readyState < 2 || !video.videoWidth) return { visible: false, sample: null, framing: null };
    const fa = this.faceapi;
    const det = await fa.detectSingleFace(video, new fa.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })).withFaceLandmarks(true);
    if (!det) return { visible: false, sample: { t, faceVisible: false, facing: false, yaw: 0, pitch: 0, roll: 0, faceCenterX: 0, faceCenterY: 0, faceSize: 0, inFrame: false }, framing: null };
    const W = video.videoWidth, H = video.videoHeight, b = det.detection.box;
    const framing = checkFraming({ x: b.x, y: b.y, width: b.width, height: b.height }, W, H);
    const raw = poseFromLandmarks(det.landmarks.positions.map((p: any) => ({ x: p.x, y: p.y })));
    if (!raw) return { visible: false, sample: null, framing };
    const rel = relativePose(raw, this.baseline);
    return {
      visible: true, framing,
      sample: { t, faceVisible: true, facing: isFacingCamera(rel), yaw: Math.round(rel.yaw), pitch: Math.round(rel.pitch), roll: Math.round(rel.roll), faceCenterX: framing.centerX, faceCenterY: framing.centerY, faceSize: framing.sizeFrac, inFrame: framing.inFrame },
    };
  }

  /** Ask the candidate to look at the screen for a moment; their pose then defines "facing the screen". */
  async calibrate(video: HTMLVideoElement, ms = 2500): Promise<boolean> {
    if (!this.ready || !this.faceapi || video.readyState < 2 || !video.videoWidth) return false;
    const poses: RawPose[] = []; const end = Date.now() + ms;
    const fa = this.faceapi;
    const wasStopped = this.stopped;
    this.stopped = false;
    while (Date.now() < end && !this.stopped) {
      try {
        const det = await fa.detectSingleFace(video, new fa.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 })).withFaceLandmarks(true);
        const raw = det && poseFromLandmarks(det.landmarks.positions.map((p: any) => ({ x: p.x, y: p.y })));
        if (raw) poses.push(raw);
      } catch { /* skip frame */ }
      await new Promise((r) => setTimeout(r, 150));
    }
    this.stopped = wasStopped;
    if (poses.length < 5) return false;
    this.baseline = makeBaseline(poses);
    return true;
  }

  start(video: HTMLVideoElement, onFrame: (f: VisionFrame) => void, startedAt: number, everyMs = 500) {
    this.stop(); this.stopped = false;
    this.timer = setInterval(async () => {
      if (this.busy || this.stopped) return;
      this.busy = true;
      try { const f = await this.analyse(video, (Date.now() - startedAt) / 1000); if (!this.stopped) onFrame(f); } catch { /* skip frame */ } finally { this.busy = false; }
    }, everyMs);
  }

  stop() { this.stopped = true; clearInterval(this.timer); this.timer = null; }
}
