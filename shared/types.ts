// Shared domain types (used by both the browser app and the server).

export type Level = "student" | "entry" | "mid" | "senior";
export type InterviewType = "mixed" | "technical" | "behavioral" | "hr";
export type Difficulty = "easy" | "medium" | "hard";
export type InterviewerId = "ira" | "nick" | "panel";
export type SpeakerId = "ira" | "nick" | "john" | "maya";

export type FamilyId =
  | "software" | "data" | "ml" | "infra" | "embedded" | "qa" | "design"
  | "product" | "sales" | "marketing" | "hr" | "finance" | "operations"
  | "support" | "education" | "general";

export type Category =
  | "Fundamentals" | "Technical knowledge" | "Practical application" | "Problem solving"
  | "Scenario" | "Project" | "System design" | "Behavioral" | "HR" | "Communication"
  | "Leadership" | "Industry" | "Advanced";

export interface BankQuestion {
  id: string;
  question: string;
  category: Category;
  difficulty: Difficulty;
  /** What the interviewer is really testing */
  tests: string;
  /** Points a strong answer covers */
  keyPoints: string[];
  sampleAnswer: string;
  example?: string;
  mistakes: string[];
  followUps: string[];
  related?: string[]; // ids
}

export interface Competency { id: string; label: string; weight: number }

export interface RoleProfile {
  family: FamilyId;
  familyLabel: string;
  matchedBy: "keyword" | "fallback";
  competencies: Competency[];
  /** Plain-language things an interviewer for this role cares about */
  focus: string[];
  /** Role-specific wording for the "accuracy" criterion, e.g. "SQL & statistics accuracy" */
  accuracyLabel: string;
}

export interface InterviewSetup {
  role: string;
  level: Level;
  type: InterviewType;
  durationMin: 10 | 15 | 20 | 30;
  difficulty: Difficulty;
  interviewerId: InterviewerId;
  jobDescription?: string;
  resumeText?: string;
  /** Give brief feedback after each answer (practice mode) */
  coaching: boolean;
}

export interface PlanItem {
  id: string;
  question: string;
  category: Category;
  difficulty: Difficulty;
  tests: string;
  keyPoints: string[];
  followUps: string[];
  source: "bank" | "generated";
}

export interface InterviewPlan {
  role: string;
  profile: RoleProfile;
  targetQuestions: number;
  opening: string;
  items: PlanItem[];
  mode: "ai" | "built-in";
}

export type TurnKind =
  | "opening" | "question" | "followup" | "clarification" | "repeat" | "ack"
  | "answer" | "closing";

export interface TranscriptTurn {
  id: string;
  speaker: "candidate" | SpeakerId;
  text: string;
  kind: TurnKind;
  itemId?: string;
  at: number; // ms since session start
}

export type Intent =
  | "answer" | "repeat" | "clarify" | "example" | "think" | "skip"
  | "dont_know" | "ask_permission" | "correction" | "pause" | "end";

export interface IntentResult { intent: Intent; confidence: number; term?: string }

export interface CriterionScore { key: string; label: string; score: number; comment: string }

export interface AnswerEvaluation {
  itemId: string;
  question: string;
  answer: string;
  /** 0-100, or null when the answer could not be assessed */
  score: number | null;
  confidence: "low" | "medium" | "high";
  method: "ai" | "rubric";
  criteria: CriterionScore[];
  explanation: string;
  strengths: string[];
  missing: string[];
  weakReasoning: string[];
  improve: string;
  strongerAnswer: string;
  practice: string[];
  note?: string;
}

export interface SpeakLine { speaker: SpeakerId; text: string }

export type DecisionAction =
  | "ask_next" | "follow_up" | "clarify" | "repeat" | "give_time" | "allow_question"
  | "encourage" | "wrap_up" | "end";

export interface TurnDecision {
  action: DecisionAction;
  lines: SpeakLine[];
  /** the question now "current" (for repeat/clarify it stays the same) */
  currentItemId: string | null;
  kind: TurnKind;
  mood: "neutral" | "warm" | "thinking" | "serious";
  finished: boolean;
  /** the question that was current before this turn was skipped without an answer */
  skippedItemId?: string;
  /** true when the interviewer is deliberately waiting longer for the candidate (e.g. "take your time") */
  giveTime?: boolean;
}

export interface SessionProgress {
  askedItemIds: string[];
  currentItemId: string | null;
  followUpDepth: number;
  askedFollowUps: string[];
  scores: number[];
  elapsedSec: number;
  clarifyCount: number;
  repeatCount: number;
}

export interface PresentationSample {
  t: number;
  faceVisible: boolean;
  facing: boolean;
  yaw: number; pitch: number; roll: number;
  faceCenterX: number; faceCenterY: number; faceSize: number;
  inFrame: boolean;
}

export interface AudioSummary {
  speakingSeconds: number;
  words: number;
  wpm: number | null;
  fillerCount: number;
  fillerRate: number | null; // fillers per 100 words
  longPauses: number; // pauses > 4s inside an answer
  avgLevelDb: number | null;
  lowVolumeShare: number | null;
}

export interface VisionSummary {
  enabled: boolean;
  samples: number;
  faceVisiblePct: number | null;
  facingPct: number | null;
  inFramePct: number | null;
  avgAbsYaw: number | null;
  avgAbsPitch: number | null;
  avgAbsRoll: number | null;
  movementIndex: number | null; // 0..1 normalised head-position variability
  lostFrameEvents: number;
  sizeTrend: "closer" | "farther" | "steady" | null;
}

export interface PresentationReport {
  vision: VisionSummary;
  audio: AudioSummary;
  observations: { area: string; level: "good" | "ok" | "improve"; text: string; evidence: string }[];
  summary: string;
  disclaimer: string;
}

export interface InterviewReport {
  id: string;
  candidate: string;
  role: string;
  level: Level;
  interviewer: string;
  type: InterviewType;
  date: string; // ISO
  durationSec: number;
  setup: InterviewSetup;
  transcript: TranscriptTurn[];
  evaluations: AnswerEvaluation[];
  overall: number | null;
  readiness: string;
  competencyScores: { label: string; score: number | null }[];
  strengths: string[];
  improvements: string[];
  missedConcepts: string[];
  communication: string[];
  presentation: PresentationReport;
  improvementPlan: { title: string; detail: string }[];
  nextPractice: string[];
  mode: "ai" | "built-in";
  notes: string[];
}
