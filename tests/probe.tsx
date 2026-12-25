import { useEffect } from "react";
import { useApp } from "../src/lib/app-context";
export function InterviewAssistProbe() {
  const { setAssist } = useApp();
  useEffect(() => { setAssist({ screen: "interview", role: "Data Analyst", interview: { active: true, interviewer: "Nick", allowHints: false } }); }, [setAssist]);
  return <div>probe</div>;
}
