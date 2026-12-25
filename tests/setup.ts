import "@testing-library/jest-dom/vitest";

// Prevent automated tests from reading a developer's real GEMINI_API_KEY from .env
// (dotenv does not overwrite keys that are already defined in process.env).
process.env.GEMINI_API_KEY = "";
