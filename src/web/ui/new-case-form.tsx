"use client";
import { useRouter } from "next/navigation";
import { Fragment, useRef, useState, type FormEvent } from "react";
import { createCaseSchema } from "../../core/api";
import { panel, primaryButton, secondaryButton } from "./styles";
import { client } from "./use-case";

const people = [["leaver", "Who is leaving?"], ["successor", "Who takes over their work?"]] as const;
const fields = [
  { name: "name", label: "Full name", type: "text", hint: null, empty: "Enter their name.", wrong: "Use 100 characters or fewer." },
  { name: "email", label: "Work email", type: "email", hint: "Finds their Clerk and Asana accounts.",
    empty: "Enter their work email.", wrong: "Enter an email like name@company.com." },
  { name: "githubUsername", label: "GitHub username", type: "text", hint: "Finds their GitHub account.",
    empty: "Enter their GitHub username.", wrong: "Use the GitHub username only, without @ or a link. It has only letters, numbers and hyphens." },
] as const;
const samePerson = {
  email: "This is also the email of the person leaving. Enter someone else’s.",
  githubUsername: "This is also the username of the person leaving. Enter someone else’s.",
} as const;

/** The only people the simulated services know. */
const samples: Record<string, string> = {
  "leaver.name": "Sample Leaver", "leaver.email": "leaver@example.com", "leaver.githubUsername": "leaver-gh",
  "successor.name": "Sample Successor", "successor.email": "successor@example.com", "successor.githubUsername": "successor-gh",
};

type Person = Record<(typeof fields)[number]["name"], string>;
type Entered = Record<(typeof people)[number][0], Person>;
/** One message per wrong input, keyed like "leaver.email". */
type FieldErrors = Record<string, string>;

/** Puts words to what the schema rejected. It never decides what is valid. */
function describe(issues: readonly { path: PropertyKey[] }[], entered: Entered): FieldErrors {
  const errors: FieldErrors = {};
  for (const [role] of people) for (const { name, empty, wrong } of fields) {
    if (issues.some(({ path }) => path[0] === role && path[1] === name)) errors[`${role}.${name}`] = entered[role][name].trim() ? wrong : empty;
  }
  // An issue without a path is about the pair: both groups describe one person.
  if (issues.some(({ path }) => path.length === 0)) for (const name of ["email", "githubUsername"] as const) {
    // Two empty or malformed values are not the same person. They already have their own message.
    if (errors[`successor.${name}`] || errors[`leaver.${name}`]) continue;
    if (entered.leaver[name].trim().toLowerCase() === entered.successor[name].trim().toLowerCase()) errors[`successor.${name}`] = samePerson[name];
  }
  return errors;
}

export function NewCaseForm({ simulated = false, githubUsername, initial }: { simulated?: boolean; githubUsername?: string; initial?: Entered }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  /** What is wrong with the form as a whole. */
  const [summary, setSummary] = useState<string | null>(null);
  /** The request failed although the form was fine. */
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const submitButton = useRef<HTMLButtonElement>(null);
  /** The same input keeps its key, so trying again cannot create a second case. */
  const sent = useRef<{ body: string; key: string } | null>(null);

  function edited(role: string, name: string) {
    const next = { ...errors };
    delete next[`${role}.${name}`];
    // Changing the person leaving can also settle a "same person" message.
    if (Object.values<string>(samePerson).includes(next[`successor.${name}`] ?? "")) delete next[`successor.${name}`];
    setErrors(next);
    if (Object.keys(next).length === 0) setSummary(null);
  }

  function fillSamples(form: HTMLFormElement) {
    for (const [name, value] of Object.entries(samples)) (form.elements.namedItem(name) as HTMLInputElement).value = value;
    setErrors({});
    setSummary(null);
    setNotice("Sample people filled in.");
    submitButton.current?.focus();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const person = (role: string) => Object.fromEntries(fields.map(({ name }) => [name, String(data.get(`${role}.${name}`) ?? "")])) as Person;
    const entered = { leaver: person("leaver"), successor: person("successor") };
    const parsed = createCaseSchema.safeParse(entered);
    setFailure(null);
    if (!parsed.success) {
      const found = describe(parsed.error.issues, entered);
      const [first, ...others] = Object.keys(found);
      const onlySame = Object.values(found).every((text) => Object.values<string>(samePerson).includes(text));
      setErrors(found);
      setSummary(onlySame ? "The person taking over must be a different person from the one leaving."
        : others.length ? "Some details are missing or wrong. Fix the marked fields to continue." : "One detail is missing or wrong. Fix the marked field to continue.");
      if (first) (form.elements.namedItem(first) as HTMLInputElement).focus();
      return;
    }
    const body = JSON.stringify(parsed.data);
    if (sent.current?.body !== body) sent.current = { body, key: crypto.randomUUID() };
    setBusy(true);
    setErrors({});
    setSummary(null);
    setNotice("Looking up their access. This can take a moment.");
    try {
      const created = await client.create(parsed.data, sent.current.key);
      // If reading fails, the case page offers to read again.
      await client.discover(created.id).catch(() => undefined);
      router.push(`/cases/${encodeURIComponent(created.id)}`);
    } catch (reason) {
      setFailure(reason instanceof Error ? reason.message : "Something went wrong. Try again.");
      setNotice("");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} method="post" noValidate className="min-w-0 space-y-6">
      {simulated && (
        <div className="flex flex-col gap-4 rounded-xl bg-info-soft p-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <p><strong className="font-semibold">Just trying it out?</strong> The simulated services only know two sample people.</p>
          <button type="button" className={`${secondaryButton} shrink-0`} onClick={(event) => fillSamples(event.currentTarget.form!)}>Fill in sample people</button>
        </div>
      )}
      {summary && <p role="alert" className="rounded-lg bg-open-soft px-4 py-3 text-open">{summary}</p>}
      <div className={`${panel} grid sm:grid-cols-[1fr_auto_1fr]`}>
        {people.map(([role, title]) => (
          <Fragment key={role}>
            {role === "successor" && <Handover />}
            <fieldset className="min-w-0 px-5 py-7 sm:px-8 sm:py-6">
              <legend className="float-left w-full text-xl font-semibold tracking-tight">{title}</legend>
              <div className="clear-both space-y-5 pt-5">
                {fields.map(({ name, label, type, hint }) => {
                  const id = `${role}.${name}`;
                  const error = errors[id];
                  return (
                    <div key={name}>
                      <label className="block font-medium">
                        {label}
                        <input name={id} type={type} autoComplete="off" autoCapitalize={name === "name" ? "words" : "none"} required spellCheck={false}
                          defaultValue={initial?.[role][name] ?? (id === "leaver.githubUsername" ? githubUsername : undefined)}
                          onChange={() => edited(role, name)} aria-invalid={error ? true : undefined}
                          aria-describedby={[error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(" ") || undefined}
                          className="mt-1.5 block min-h-12 w-full rounded-lg border border-muted bg-surface px-3 py-2 text-base font-normal aria-invalid:border-open aria-invalid:ring-1 aria-invalid:ring-open" />
                      </label>
                      {error && <p id={`${id}-error`} className="mt-1.5 text-sm font-medium text-open">{error}</p>}
                      {hint && <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">{hint}</p>}
                    </div>
                  );
                })}
              </div>
            </fieldset>
          </Fragment>
        ))}
      </div>
      {failure && <p role="alert" className="rounded-lg bg-open-soft px-4 py-3 text-open">{failure}</p>}
      <button ref={submitButton} type="submit" className={`${primaryButton} w-full sm:w-auto`} aria-disabled={busy}>{busy ? "Looking up their access" : "Find their access"}</button>
      <p role="status" className="sr-only">{notice}</p>
    </form>
  );
}

/** Decoration: the work passes from the first person to the second. Sideways on desktop, down on phones. */
function Handover() {
  return (
    <div aria-hidden="true" className="relative border-t border-line sm:border-l sm:border-t-0">
      <span className="absolute left-1/2 top-0 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-line bg-surface text-ink sm:left-0 sm:top-9.5">
        <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 rotate-90 sm:rotate-0"><path d="M3 10h13M11 5l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </span>
    </div>
  );
}
