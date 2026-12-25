import type { PresentationReport, PresentationSample } from "../../shared/types";
import { buildPresentationReport, summarizeAudio, summarizeVision } from "../../shared/presentation";

/**
 * PRESENTATION ANALYSIS AGENT
 * Contract: measured camera samples + audio facts -> PresentationReport (observations with evidence).
 * Deterministic on purpose: every statement is tied to a measured number, and nothing is
 * inferred about emotion, honesty or personality.
 */
export function analysePresentation(input: {
  visionEnabled: boolean; samples: PresentationSample[];
  audio: { answerTexts: string[]; speakingSeconds: number; fillerCount: number; longPauses: number; levelsDb: number[] };
}): PresentationReport {
  return buildPresentationReport(summarizeVision(input.samples, input.visionEnabled), summarizeAudio(input.audio));
}
