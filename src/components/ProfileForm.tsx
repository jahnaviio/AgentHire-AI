import { useState } from "react";
import { LEVEL_LABELS, SUGGESTED_ROLES } from "../../shared/roles";
import type { Level } from "../../shared/types";
import { Button, Field, inputCls } from "./ui";
import type { Profile } from "../lib/storage";

export default function ProfileForm({ initial, onSave, cta = "Save" }: { initial?: Profile | null; onSave: (p: Profile) => void; cta?: string }) {
  const [name, setName] = useState(initial?.name ?? "");
  const [role, setRole] = useState(initial?.role ?? "");
  const [level, setLevel] = useState<Level>(initial?.level ?? "entry");
  const ok = name.trim().length >= 1 && role.trim().length >= 2;
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (ok) onSave({ name: name.trim(), role: role.trim(), level }); }} className="space-y-4">
      <Field label="Your name" htmlFor="pf-name"><input id="pf-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" placeholder="e.g. Asha" /></Field>
      <Field label="Role you're preparing for" htmlFor="pf-role" hint="Pick a suggestion or type any job title.">
        <input id="pf-role" list="roles" className={inputCls} value={role} onChange={(e) => setRole(e.target.value)} maxLength={80} placeholder="e.g. Data Analyst" />
        <datalist id="roles">{SUGGESTED_ROLES.map((r) => <option key={r} value={r} />)}</datalist>
      </Field>
      <Field label="Experience level" htmlFor="pf-level">
        <select id="pf-level" className={inputCls} value={level} onChange={(e) => setLevel(e.target.value as Level)}>{Object.entries(LEVEL_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </Field>
      <Button type="submit" disabled={!ok}>{cta}</Button>
    </form>
  );
}
