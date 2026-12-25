import React, { createContext, useCallback, useContext, useMemo, useState } from "react";
import { storage, type Profile, type Settings } from "./storage";

export interface AssistCtx {
  screen: string; role?: string; level?: string;
  question?: { id: string; question: string; category: string; difficulty: string; tests?: string; keyPoints?: string[]; sampleAnswer?: string; example?: string; mistakes?: string[]; followUps?: string[] };
  interview?: { active: boolean; interviewer?: string; currentQuestion?: string; allowHints: boolean };
}

interface Ctx {
  profile: Profile | null; setProfile: (p: Profile) => void;
  settings: Settings; setSettings: (s: Settings) => void;
  assist: AssistCtx; setAssist: (c: AssistCtx) => void;
  refreshKey: number; bump: () => void;
}

const C = createContext<Ctx | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [profile, setP] = useState<Profile | null>(() => storage.getProfile());
  const [settings, setS] = useState<Settings>(() => storage.getSettings());
  const [assist, setAssistState] = useState<AssistCtx>({ screen: "home" });
  const [refreshKey, setKey] = useState(0);
  const setProfile = useCallback((p: Profile) => { storage.setProfile(p); setP(p); }, []);
  const setSettings = useCallback((s: Settings) => { storage.setSettings(s); setS(s); }, []);
  const setAssist = useCallback((c: AssistCtx) => setAssistState(c), []);
  const bump = useCallback(() => { setP(storage.getProfile()); setS(storage.getSettings()); setKey((k) => k + 1); }, []);
  const v = useMemo(() => ({ profile, setProfile, settings, setSettings, assist, setAssist, refreshKey, bump }), [profile, setProfile, settings, setSettings, assist, setAssist, refreshKey, bump]);
  return <C.Provider value={v}>{children}</C.Provider>;
}

export function useApp() {
  const c = useContext(C);
  if (!c) throw new Error("useApp must be used inside AppProvider");
  return c;
}
