import dotenv from "dotenv";
dotenv.config();

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export const config = {
  port: num(process.env.PORT, 3000),
  isProd: process.env.NODE_ENV === "production",
  geminiKey: process.env.GEMINI_API_KEY?.trim() || "",
  geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
  /** comma separated list; empty = same-origin only (no CORS headers) */
  corsOrigins: (process.env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean),
  llmTimeoutMs: num(process.env.LLM_TIMEOUT_MS, 15000),
  rateLimitPerMin: num(process.env.RATE_LIMIT_PER_MIN, 120),
};
export const hasAI = () => Boolean(config.geminiKey);
