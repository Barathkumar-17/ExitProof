"use client";
import { useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { createCaseSchema } from "../../core/api";
import { panel, primaryButton } from "./styles";
import { client } from "./use-case";

const people = [["leaver", "Person leaving"], ["successor", "Successor"]] as const;
const fields = [["name", "Name", "text", "off"], ["email", "Email", "email", "off"], ["githubUsername", "GitHub username", "text", "off"]] as const;

export function NewCaseForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The same input keeps its key, so trying again cannot create a second case. */
  const sent = useRef<{ body: string; key: string } | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const person = (role: string) => Object.fromEntries(fields.map(([name]) => [name, String(data.get(`${role}.${name}`) ?? "")]));
    const parsed = createCaseSchema.safeParse({ leaver: person("leaver"), successor: person("successor") });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const [role, field] = issue?.path ?? [];
      const where = [people.find(([r]) => r === role)?.[1], fields.find(([f]) => f === field)?.[1]].filter(Boolean).join(", ");
      setError(where ? `${where}: check this field.` : (issue?.message ?? "Check the form."));
      return;
    }
    const body = JSON.stringify(parsed.data);
    if (sent.current?.body !== body) sent.current = { body, key: crypto.randomUUID() };
    setBusy(true);
    setError(null);
    try {
      const created = await client.create(parsed.data, sent.current.key);
      // If reading fails, the case page offers to read again.
      await client.discover(created.id).catch(() => undefined);
      router.push(`/cases/${encodeURIComponent(created.id)}`);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Something went wrong. Try again.");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className="mt-6 max-w-3xl space-y-6">
      {error && <p role="alert" className="rounded-md bg-open-soft px-4 py-3 text-open">{error}</p>}
      <div className="grid gap-6 sm:grid-cols-2">
        {people.map(([role, title]) => (
          <fieldset key={role} className={`${panel} space-y-4 p-4`}>
            <legend className="px-1 font-semibold">{title}</legend>
            {fields.map(([name, label, type, autoComplete]) => (
              <label key={name} className="block text-sm font-medium">
                {label}
                <input name={`${role}.${name}`} type={type} autoComplete={autoComplete} required spellCheck={false}
                  className="mt-1 block w-full rounded-md border border-muted/50 bg-surface px-3 py-2 text-base font-normal" />
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <button type="submit" className={primaryButton} aria-disabled={busy}>{busy ? "Creating case" : "Create case"}</button>
    </form>
  );
}
