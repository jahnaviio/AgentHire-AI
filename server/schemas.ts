import { z } from "zod";

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g;
const text = (max: number) => z.string().max(max).transform((s) => s.replace(CONTROL, "").trim());

export const SetupSchema = z.object({
  role: text(80).pipe(z.string().min(2)),
  level: z.enum(["student", "entry", "mid", "senior"]),
  type: z.enum(["mixed", "technical", "behavioral", "hr"]),
  durationMin: z.union([z.literal(10), z.literal(15), z.literal(20), z.literal(30)]),
  difficulty: z.enum(["easy", "medium", "hard"]),
  interviewerId: z.enum(["ira", "nick", "panel"]),
  jobDescription: text(8000).optional(),
  resumeText: text(12000).optional(),
  coaching: z.boolean().default(false),
});

export const PlanItemSchema = z.object({
  id: text(40), question: text(600),
  category: z.string().max(40) as unknown as z.ZodType<import("../shared/types").Category>,
  difficulty: z.enum(["easy", "medium", "hard"]),
  tests: text(400), keyPoints: z.array(text(300)).max(8), followUps: z.array(text(300)).max(5),
  source: z.enum(["bank", "generated"]),
});

export const RoleProfileSchema = z.object({
  family: z.string().max(40),
  familyLabel: text(120),
  matchedBy: z.enum(["keyword", "fallback"]),
  competencies: z.array(z.object({ id: text(40), label: text(120), weight: z.number().min(0).max(100) })).min(1).max(12),
  focus: z.array(text(120)).max(12),
  accuracyLabel: text(120),
});

export const PlanSchema = z.object({
  role: text(80),
  profile: RoleProfileSchema,
  targetQuestions: z.number().int().min(1).max(20),
  opening: text(600),
  items: z.array(PlanItemSchema).min(1).max(30),
  mode: z.enum(["ai", "built-in"]),
});

export const TurnSchema = z.object({
  id: text(40), speaker: z.string().max(20), text: text(4000),
  kind: z.string().max(20), itemId: text(40).optional(), at: z.number(),
});

export const ProgressSchema = z.object({
  askedItemIds: z.array(text(40)).max(40),
  currentItemId: text(40).nullable(),
  followUpDepth: z.number().int().min(0).max(6),
  askedFollowUps: z.array(text(400)).max(40),
  scores: z.array(z.number()).max(40),
  elapsedSec: z.number().min(0).max(7200),
  clarifyCount: z.number().int().min(0).max(20),
  repeatCount: z.number().int().min(0).max(20),
});

export const PlanRequest = z.object({ setup: SetupSchema, candidateName: text(60).default("Candidate") });

export const TurnRequest = z.object({
  turnId: text(60).pipe(z.string().min(6)),
  setup: SetupSchema,
  candidateName: text(60).default("Candidate"),
  plan: PlanSchema,
  transcript: z.array(TurnSchema).max(300),
  progress: ProgressSchema,
  /** null => start of interview */
  utterance: text(4000).nullable(),
});

const SampleSchema = z.object({
  t: z.number(), faceVisible: z.boolean(), facing: z.boolean(),
  yaw: z.number(), pitch: z.number(), roll: z.number(),
  faceCenterX: z.number(), faceCenterY: z.number(), faceSize: z.number(), inFrame: z.boolean(),
});

export const PresentationInput = z.object({
  visionEnabled: z.boolean(),
  samples: z.array(SampleSchema).max(6000),
  audio: z.object({
    answerTexts: z.array(text(4000)).max(100),
    speakingSeconds: z.number().min(0).max(7200),
    fillerCount: z.number().min(0).max(5000),
    longPauses: z.number().min(0).max(500),
    levelsDb: z.array(z.number()).max(20000),
  }),
});

export const ReportRequest = z.object({
  setup: SetupSchema,
  candidateName: text(60).default("Candidate"),
  plan: PlanSchema,
  transcript: z.array(TurnSchema).max(400),
  durationSec: z.number().min(0).max(14400),
  presentation: PresentationInput,
  reportId: text(60).optional(),
});

export const AssistRequest = z.object({
  message: text(2000).pipe(z.string().min(1)),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: text(4000) })).max(20).default([]),
  context: z.object({
    screen: z.string().max(40),
    role: text(80).optional(),
    level: z.string().max(20).optional(),
    depth: z.enum(["beginner", "intermediate", "advanced"]).optional(),
    question: z.object({
      id: text(40), question: text(600), category: z.string().max(40), difficulty: z.string().max(10),
      tests: text(400).optional(), keyPoints: z.array(text(300)).max(8).optional(),
      sampleAnswer: text(2500).optional(), example: text(800).optional(), mistakes: z.array(text(300)).max(6).optional(), followUps: z.array(text(300)).max(6).optional(),
    }).optional(),
    interview: z.object({
      active: z.boolean(), interviewer: z.string().max(30).optional(), currentQuestion: text(600).optional(), allowHints: z.boolean().default(false),
    }).optional(),
  }),
});

export const GenerateQuestionsRequest = z.object({
  role: text(80).pipe(z.string().min(2)),
  level: z.enum(["student", "entry", "mid", "senior"]).default("entry"),
  difficulty: z.enum(["easy", "medium", "hard"]).default("medium"),
  interviewType: z.enum(["mixed", "technical", "behavioral", "hr"]).default("mixed"),
  count: z.number().int().min(3).max(12).default(6),
  focus: text(200).optional(),
  avoid: z.array(text(300)).max(40).default([]),
});

export const PracticeRequest = z.object({
  role: text(80).pipe(z.string().min(2)),
  level: z.enum(["student", "entry", "mid", "senior"]).default("entry"),
  item: PlanItemSchema,
  answer: text(4000).pipe(z.string().min(1)),
});
