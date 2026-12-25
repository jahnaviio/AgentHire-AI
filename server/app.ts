import express, { type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import path from "path";
import fs from "fs";
import { ZodError } from "zod";
import { config } from "./config";
import { aiEnabled } from "./llm";
import { AssistRequest, GenerateQuestionsRequest, PlanRequest, PracticeRequest, ReportRequest, TurnRequest } from "./schemas";
import { evaluateAnswer } from "./agents/evaluator";
import { planInterview } from "./agents/planner";
import { runReport, runTurn } from "./agents/orchestrator";
import { assist } from "./agents/assistant";
import { generateQuestions } from "./agents/questions";
import { classifyRole } from "../shared/roles";
import type { InterviewPlan, InterviewSetup } from "../shared/types";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use(helmet({
    // CSP only in production: the Vite dev server needs inline scripts for hot reload.
    contentSecurityPolicy: config.isProd ? {
      directives: {
        defaultSrc: ["'self'"], scriptSrc: ["'self'"], styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"], mediaSrc: ["'self'", "blob:"], connectSrc: ["'self'"],
        workerSrc: ["'self'", "blob:"], fontSrc: ["'self'", "data:"], objectSrc: ["'none'"], frameAncestors: ["'none'"],
        // plain-http local runs must keep working; HTTPS is enforced by the hosting platform
        upgradeInsecureRequests: null,
      },
    } : false,
  }));
  app.use((_req, res, next) => { res.setHeader("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()"); next(); });

  if (config.corsOrigins.length) {
    app.use((req, res, next) => {
      const origin = req.headers.origin;
      if (origin && config.corsOrigins.includes(origin)) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Vary", "Origin");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type");
        res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
      }
      if (req.method === "OPTIONS") return res.sendStatus(204);
      next();
    });
  }

  app.use(express.json({ limit: "3mb" }));
  app.use("/api", rateLimit({ windowMs: 60_000, limit: config.rateLimitPerMin, standardHeaders: true, legacyHeaders: false }));

  const wrap = (fn: (req: Request, res: Response) => Promise<unknown>) => (req: Request, res: Response, next: NextFunction) => { fn(req, res).catch(next); };

  app.get("/api/health", (_req, res) => res.json({ ok: true, ai: aiEnabled() }));

  app.post("/api/plan", wrap(async (req, res) => {
    const { setup, candidateName } = PlanRequest.parse(req.body);
    res.json({ plan: await planInterview(setup as InterviewSetup, candidateName) });
  }));

  app.post("/api/turn", wrap(async (req, res) => {
    const body = TurnRequest.parse(req.body);
    res.json(await runTurn({ ...body, setup: body.setup as InterviewSetup, plan: body.plan as unknown as InterviewPlan, transcript: body.transcript as any, progress: body.progress }));
  }));

  app.post("/api/report", wrap(async (req, res) => {
    const body = ReportRequest.parse(req.body);
    const report = await runReport({
      setup: body.setup as InterviewSetup, candidateName: body.candidateName, plan: body.plan as unknown as InterviewPlan,
      transcript: body.transcript as any, durationSec: body.durationSec, reportId: body.reportId,
      presentation: { visionEnabled: body.presentation.visionEnabled, samples: body.presentation.samples, audio: body.presentation.audio },
    });
    res.json({ report });
  }));

  app.post("/api/assist", wrap(async (req, res) => {
    const body = AssistRequest.parse(req.body);
    const result = await assist(body as any);
    if (result.mode === "error") {
      const status =
        result.error === "timeout" ? 504
          : result.error === "rate_limited" ? 429
            : result.error === "not_configured" || result.error === "auth_error" ? 503
              : 502;
      return res.status(status).json({ error: result.error, message: result.reply, mode: "error" });
    }
    res.json(result);
  }));

  app.post("/api/questions/generate", wrap(async (req, res) => {
    const body = GenerateQuestionsRequest.parse(req.body);
    if (!aiEnabled()) return res.status(503).json({ error: "ai_unavailable", message: "Generating new questions needs AI feedback to be switched on. The built-in question bank is still available." });
    const profile = classifyRole(body.role);
    const questions = await generateQuestions({ ...body, profile });
    if (!questions) return res.status(502).json({ error: "generation_failed", message: "We couldn't generate questions right now. Please try again." });
    res.json({ questions });
  }));

  app.post("/api/practice/evaluate", wrap(async (req, res) => {
    const body = PracticeRequest.parse(req.body);
    const setup = { role: body.role, level: body.level, type: "mixed", durationMin: 10, difficulty: "medium", interviewerId: "ira", coaching: true } as InterviewSetup;
    res.json({ evaluation: await evaluateAnswer({ item: body.item as any, answer: body.answer, profile: classifyRole(body.role), setup }) });
  }));

  app.use("/api", (_req, res) => res.status(404).json({ error: "not_found" }));

  // central error handling: never leak internals
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof ZodError) return res.status(400).json({ error: "invalid_request", message: "Some details were missing or invalid.", issues: err.issues.slice(0, 5).map((i) => `${i.path.join(".")}: ${i.message}`) });
    if ((err as any)?.type === "entity.parse.failed") return res.status(400).json({ error: "invalid_json", message: "The request could not be read." });
    if ((err as any)?.type === "entity.too.large") return res.status(413).json({ error: "too_large", message: "That request was too large." });
    console.error("[server] unhandled", err);
    res.status(500).json({ error: "server_error", message: "Something went wrong on our side. Please try again." });
  });

  return app;
}

export function mountStatic(app: express.Express) {
  const dist = path.join(process.cwd(), "dist", "client");
  if (!fs.existsSync(dist)) return false;
  app.use(express.static(dist, { maxAge: "1h", index: false }));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, "index.html")));
  return true;
}
