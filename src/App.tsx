import { lazy, Suspense } from "react";
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from "react-router-dom";
import { AppProvider, useApp } from "./lib/app-context";
import HelpAssistant from "./components/HelpAssistant";
import { Logo, Spinner } from "./components/ui";
import Landing from "./pages/Landing";
import Home from "./pages/Home";
import Prepare from "./pages/Prepare";
import Questions from "./pages/Questions";
import History from "./pages/History";
import SettingsPage from "./pages/SettingsPage";
import ReportPage from "./pages/ReportPage";

const Interview = lazy(() => import("./pages/Interview"));

const nav = [["/home", "Home"], ["/questions", "Questions"], ["/prepare", "Mock interview"], ["/history", "History"], ["/settings", "Settings"]] as const;

function Shell() {
  const { profile } = useApp();
  const loc = useLocation();
  const immersive = loc.pathname.startsWith("/interview");
  return (
    <div className="flex min-h-screen flex-col">
      {!immersive && (
        <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
            <Link to={profile ? "/home" : "/"} aria-label="AgentHire home"><Logo /></Link>
            <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
              {nav.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => `rounded-lg px-3 py-1.5 text-sm font-medium ${isActive ? "bg-brand-50 text-brand-800" : "text-slate-600 hover:bg-slate-100"}`}>{label}</NavLink>)}
            </nav>
            <span className="hidden text-sm text-slate-600 sm:block">{profile?.name}</span>
          </div>
          <nav aria-label="Main (mobile)" className="flex gap-1 overflow-x-auto border-t border-slate-100 px-3 py-1.5 md:hidden">
            {nav.map(([to, label]) => <NavLink key={to} to={to} className={({ isActive }) => `whitespace-nowrap rounded-lg px-3 py-1 text-sm ${isActive ? "bg-brand-50 font-medium text-brand-800" : "text-slate-600"}`}>{label}</NavLink>)}
          </nav>
        </header>
      )}
      <main className="flex-1">
        <Suspense fallback={<div className="p-10"><Spinner label="Loading…" /></div>}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/home" element={<Home />} />
            <Route path="/prepare" element={<Prepare />} />
            <Route path="/questions" element={<Questions />} />
            <Route path="/interview" element={<Interview />} />
            <Route path="/report/:id" element={<ReportPage />} />
            <Route path="/history" element={<History />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="*" element={<div className="mx-auto max-w-md p-16 text-center"><h1 className="text-xl font-semibold">Page not found</h1><Link className="mt-4 inline-block text-brand-700 underline" to="/">Go to the start page</Link></div>} />
          </Routes>
        </Suspense>
      </main>
      {!immersive && <footer className="no-print border-t border-slate-200 py-5 text-center text-xs text-slate-500">AgentHire — your practice data stays in this browser.</footer>}
      <HelpAssistant />
    </div>
  );
}

export default function App() {
  return <AppProvider><BrowserRouter><Shell /></BrowserRouter></AppProvider>;
}
