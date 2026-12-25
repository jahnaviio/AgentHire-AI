// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import type { AddressInfo } from "net";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../server/app";
import { AppProvider } from "../src/lib/app-context";
import Landing from "../src/pages/Landing";
import Home from "../src/pages/Home";
import Questions from "../src/pages/Questions";
import Prepare from "../src/pages/Prepare";
import History from "../src/pages/History";
import ReportPage from "../src/pages/ReportPage";
import SettingsPage from "../src/pages/SettingsPage";
import HelpAssistant from "../src/components/HelpAssistant";
import { Route, Routes } from "react-router-dom";
import { storage } from "../src/lib/storage";
import { planInterview } from "../server/agents/planner";
import { runReport } from "../server/agents/orchestrator";
import type { InterviewSetup, TranscriptTurn } from "../shared/types";

let server: import("http").Server; const realFetch = globalThis.fetch;
beforeAll(() => { server = createApp().listen(0); const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`; globalThis.fetch = ((u: any, i?: any) => realFetch(typeof u === "string" && u.startsWith("/") ? base + u : u, i)) as any; });
afterAll(() => { server.close(); globalThis.fetch = realFetch; });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(cleanup);

const renderAt = (ui: React.ReactNode, path = "/") => render(<AppProvider><MemoryRouter initialEntries={[path]}>{ui}<HelpAssistant /></MemoryRouter></AppProvider>);

describe("landing and onboarding", () => {
  it("landing page explains the product in plain language (no internal jargon)", () => {
    renderAt(<Landing />); expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Practise interviews/i);
    const text = document.body.textContent ?? ""; for (const bad of [/\bLLM\b/, /multi-agent/i, /\bRAG\b/, /orchestrat/i, /prompt config/i]) expect(text).not.toMatch(bad);
  });
  it("first visit asks for a profile, then shows the dashboard for that role", async () => {
    const user = userEvent.setup(); renderAt(<Home />);
    await user.type(screen.getByLabelText("Your name"), "Asha"); await user.type(screen.getByLabelText(/Role you're preparing/), "Sales Executive");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText(/Hi Asha/)).toBeInTheDocument(); expect(screen.getByText("Sales & business development")).toBeInTheDocument();
    expect(storage.getProfile()?.role).toBe("Sales Executive");
  });
});

describe("question bank", () => {
  beforeEach(() => { storage.setProfile({ name: "Asha", role: "Data Analyst", level: "entry" }); });
  it("shows role questions and filters by search, category and difficulty", async () => {
    const user = userEvent.setup(); renderAt(<Questions />);
    expect(await screen.findByText(/top 3 customers by total spend/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search"), "a/b test");
    expect(screen.getByText(/What is an A\/B test/)).toBeInTheDocument(); expect(screen.queryByText(/top 3 customers/)).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText("Search")); await user.selectOptions(screen.getByLabelText("Difficulty"), "hard");
    expect(screen.getByText(/What is an A\/B test/)).toBeInTheDocument(); expect(screen.queryByText(/mean, median and mode/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Search"), "zzzzzz"); expect(screen.getByText("No questions match")).toBeInTheDocument();
  });
  it("switching to a custom role changes the questions to that role's", async () => {
    const user = userEvent.setup(); renderAt(<Questions />);
    await user.clear(screen.getByLabelText("Role")); await user.type(screen.getByLabelText("Role"), "Recruiter");
    expect(await screen.findByText(/hiring process for a role/i)).toBeInTheDocument(); expect(screen.queryByText(/top 3 customers/)).not.toBeInTheDocument();
  });
  it("expands a question with all teaching fields, saves it and marks it practised", async () => {
    const user = userEvent.setup(); renderAt(<Questions />);
    await user.click(await screen.findByText(/mean, median and mode/));
    for (const h of ["What the interviewer is testing", "A strong answer covers", "Sample answer", "Common mistakes", "Likely follow-ups"]) expect(screen.getByText(h)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save question" })); await user.click(screen.getByRole("button", { name: "Mark as practised" }));
    expect(storage.getSaved()).toContain("da-2"); expect(storage.getDone()).toContain("da-2");
    expect(screen.getByRole("button", { name: "Unsave" })).toBeInTheDocument();
  });
  it("practice answers get a real evaluation from the server", async () => {
    const user = userEvent.setup(); renderAt(<Questions />);
    await user.click(await screen.findByText(/mean, median and mode/)); await user.click(screen.getByRole("button", { name: "Practise this answer" }));
    await user.type(screen.getByLabelText(/Write your answer/), "The mean is the average, the median is the middle value and the mode is the most frequent. The mean is sensitive to outliers and skew, so for salaries I use the median. I look at the distribution first.");
    await user.click(screen.getByRole("button", { name: "Check my answer" }));
    expect(await screen.findByText(/Score: \d+\/100/, undefined, { timeout: 5000 })).toBeInTheDocument(); expect(screen.getByText("Built-in estimate")).toBeInTheDocument();
  });
  it("generating new questions without AI explains the limitation clearly", async () => {
    const user = userEvent.setup(); renderAt(<Questions />);
    await user.click(screen.getByRole("button", { name: "Generate new practice set" }));
    expect(await screen.findByText(/needs AI feedback to be switched on/i)).toBeInTheDocument();
  });
  it("the help assistant knows which question is open", async () => {
    const user = userEvent.setup(); renderAt(<Questions />);
    await user.click(await screen.findByText(/top 3 customers by total spend/i));
    await user.click(screen.getByRole("button", { name: "Open help" })); expect(screen.getByText(/Helping with this question/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Common mistakes" }));
    const panel = screen.getByLabelText("Help assistant");
    await waitFor(() => expect(within(panel).getByText(/Common mistakes to avoid/)).toBeInTheDocument(), { timeout: 5000 });
    expect(within(panel).getByText(/LIMIT 3 for the whole table/)).toBeInTheDocument();
  });
});

describe("interview setup", () => {
  it("lets the user pick any custom role and an interviewer, and blocks empty roles", async () => {
    storage.setProfile({ name: "Asha", role: "Teacher", level: "entry" });
    const user = userEvent.setup(); renderAt(<Routes><Route path="/prepare" element={<Prepare />} /><Route path="/interview" element={<div>LOBBY</div>} /></Routes>, "/prepare");
    const role = screen.getByLabelText("Role"); await user.clear(role);
    expect(screen.getByRole("button", { name: "Continue to device check" })).toBeDisabled();
    await user.type(role, "Wildlife Photography Mentor");
    await user.click(screen.getByRole("button", { name: /John & Maya/ })); expect(screen.getByRole("button", { name: /John & Maya/ })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Continue to device check" })); expect(screen.getByText("LOBBY")).toBeInTheDocument();
  });
  it("rejects an oversized resume file with a friendly message", async () => {
    storage.setProfile({ name: "Asha", role: "Teacher", level: "entry" });
    renderAt(<Prepare />, "/prepare"); const input = screen.getByLabelText("Upload resume text file") as HTMLInputElement;
    const big = new File(["x".repeat(400_000)], "cv.txt", { type: "text/plain" });
    await userEvent.setup({ applyAccept: false }).upload(input, big);
    expect(await screen.findByRole("alert")).toHaveTextContent(/too large/i);
    const pdf = new File(["%PDF"], "cv.pdf", { type: "application/pdf" }); await userEvent.setup({ applyAccept: false }).upload(input, pdf);
    expect(await screen.findByRole("alert")).toHaveTextContent(/\.txt or \.md/);
  });
});

describe("reports and history", () => {
  async function seedReport() {
    const setup: InterviewSetup = { role: "Sales Executive", level: "entry", type: "mixed", durationMin: 10, difficulty: "medium", interviewerId: "nick", coaching: false };
    const plan = await planInterview(setup, "Asha Rao"); const it0 = plan.items[0];
    const transcript: TranscriptTurn[] = [{ id: "1", speaker: "nick", text: it0.question, kind: "question", itemId: it0.id, at: 0 }, { id: "2", speaker: "candidate", kind: "answer", itemId: it0.id, at: 5, text: "I would research the company, ask open questions about their goals, listen carefully and agree a clear next step, for example a short follow-up demo." }];
    const report = await runReport({ setup, candidateName: "Asha Rao", plan, transcript, durationSec: 200, reportId: "r-test", presentation: { visionEnabled: true, samples: Array.from({ length: 30 }, (_, i) => ({ t: i, faceVisible: true, facing: true, yaw: 2, pitch: 1, roll: 1, faceCenterX: 0.5, faceCenterY: 0.45, faceSize: 0.3, inFrame: true })), audio: { answerTexts: [], speakingSeconds: 0, fillerCount: 0, longPauses: 0, levelsDb: [] } } });
    storage.saveReport(report); return report;
  }
  it("history lists reports, links to them and deletes on confirm", async () => {
    await seedReport(); const user = userEvent.setup(); vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt(<History />); expect(screen.getByText("Sales Executive")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Delete interview report/ })); expect(screen.getByText("Nothing here yet")).toBeInTheDocument(); expect(storage.getHistory()).toHaveLength(0);
  });
  it("report page shows score, evidence-backed presentation feedback with a disclaimer, and per-question detail", async () => {
    await seedReport(); const user = userEvent.setup();
    renderAt(<Routes><Route path="/report/:id" element={<ReportPage />} /></Routes>, "/report/r-test");
    expect(screen.getByText("Your interview feedback")).toBeInTheDocument(); expect(screen.getByRole("img", { name: /Score \d+ out of 100/ })).toBeInTheDocument();
    expect(screen.getByText(/Head direction/)).toBeInTheDocument(); expect(screen.getByText(/Measured: Head facing the camera in 100% of frames/)).toBeInTheDocument();
    expect(screen.getByText(/not a measure of how confident/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^1\./ })); expect(screen.getByText("A stronger answer")).toBeInTheDocument(); expect(screen.getByText("Your answer")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download PDF" })).toBeInTheDocument();
  });
  it("missing report shows a helpful empty state", () => { renderAt(<Routes><Route path="/report/:id" element={<ReportPage />} /></Routes>, "/report/nope"); expect(screen.getByText("Report not found")).toBeInTheDocument(); });
  it("settings: change a preference, export, and delete all data", async () => {
    storage.setProfile({ name: "Asha", role: "Teacher", level: "entry" }); await seedReport(); const user = userEvent.setup(); vi.spyOn(window, "confirm").mockReturnValue(true);
    renderAt(<SettingsPage />); await user.click(screen.getByLabelText(/Show captions/)); expect(storage.getSettings().captions).toBe(false);
    expect(await screen.findByText(/Basic built-in feedback is active/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete all my data" })); expect(storage.getHistory()).toHaveLength(0); expect(storage.getProfile()).toBeNull();
  });
});

describe("help assistant during a live interview", () => {
  it("refuses to give interview answers but explains how things work", async () => {
    const { InterviewAssistProbe } = await import("./probe");
    const user = userEvent.setup(); renderAt(<InterviewAssistProbe />);
    await user.click(screen.getByRole("button", { name: "Open help" }));
    await user.type(screen.getByLabelText("Your question"), "give me the answer to this question"); await user.click(screen.getByRole("button", { name: "Send" }));
    expect(await screen.findByText(/can't help with the answer to the current question/, undefined, { timeout: 5000 })).toBeInTheDocument();
    expect(within(screen.getByLabelText("Help assistant")).getByText("Interview in progress")).toBeInTheDocument();
  });
});
