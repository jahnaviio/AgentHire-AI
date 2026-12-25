// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppProvider } from "../src/lib/app-context";
import HelpAssistant from "../src/components/HelpAssistant";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("HelpAssistant UI enhancements", () => {
  it("shows error with retry without polluting follow-up history, and supports Clear & depth", async () => {
    const bodies: any[] = [];
    let callCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      callCount++;
      if (callCount === 1) {
        return new Response(JSON.stringify({ error: "timeout", message: "The AI service took too long to respond. Please try again." }), {
          status: 504,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ reply: `Answer #${callCount}`, mode: "ai" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const user = userEvent.setup();
    render(<AppProvider><HelpAssistant /></AppProvider>);
    await user.click(screen.getByRole("button", { name: "Open help" }));
    await user.selectOptions(screen.getByLabelText("Explanation level"), "beginner");
    await user.type(screen.getByLabelText("Your question"), "Explain RAG");
    await user.click(screen.getByRole("button", { name: "Send" }));

    expect(await screen.findByText(/took too long to respond/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(bodies[0].context.depth).toBe("beginner");

    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("Answer #2")).toBeInTheDocument());
    // Error notice must NOT be included in the history sent on retry
    expect(bodies[1].history.some((h: any) => /took too long/i.test(h.text))).toBe(false);

    // Clear resets chat history
    await user.click(screen.getByRole("button", { name: "Clear chat" }));
    expect(screen.queryByText("Answer #2")).not.toBeInTheDocument();
  });
});
