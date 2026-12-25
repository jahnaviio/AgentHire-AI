import { createServer as createViteServer } from "vite";
import { config, hasAI } from "./config";
import { createApp, mountStatic } from "./app";

async function main() {
  const app = createApp();
  if (config.isProd) {
    if (!mountStatic(app)) console.warn("dist/client not found — run `npm run build` first.");
  } else {
    const vite = await createViteServer({ server: { middlewareMode: true }, appType: "spa" });
    app.use(vite.middlewares);
  }
  app.listen(config.port, "0.0.0.0", () => {
    console.log(`AgentHire running on http://localhost:${config.port} (${config.isProd ? "production" : "development"})`);
    console.log(hasAI() ? `AI feedback: ON (${config.geminiModel})` : "AI feedback: OFF — using built-in question bank and rubric (set GEMINI_API_KEY to enable).");
  });
}
main().catch((e) => { console.error("Failed to start:", e); process.exit(1); });
