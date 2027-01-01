"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createCaseSchema } from "../../core/api";
import { Stage, type StageRow } from "./scene/stage";
import { client } from "./use-case";

const people = [["leaver", "Who is leaving", "is leaving."], ["successor", "Who takes over their work", "takes over."]] as const;
const fields = [
  { name: "name", label: "Full name", hint: "", type: "text", empty: "Enter their name.", wrong: "Use 100 characters or fewer." },
  { name: "email", label: "Work email", type: "email", hint: "To find Clerk and Asana",
    empty: "Enter their work email.", wrong: "Enter an email like name@company.com." },
  { name: "githubUsername", label: "GitHub username", type: "text", hint: "To find GitHub",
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

type Props = { simulated?: boolean; githubUsername?: string; /** People copied from an earlier exit. */ initial?: Entered; /** What a scan found about the person leaving. */ source?: ReactNode; /** Shown under the button. */ note?: ReactNode };

/** What goes wrong without ExitProof: the account is cut, and the old key opens the door again. */
function useStory() {
  const [beat, setBeat] = useState(0);
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setBeat(3); return; }
    if (beat > 2) return;
    const timer = setTimeout(() => setBeat(beat + 1), [1100, 1150, 900][beat]);
    return () => clearTimeout(timer);
  }, [beat]);
  const rows: StageRow[] = [
    { id: "account", name: "Their account", note: beat < 2 ? "Deleting it" : "Deleted", pose: beat === 1 ? "cutting" : beat ? "cut" : "open", work: false, count: 1 },
    { id: "key", name: "An old key", note: beat < 3 ? "Nobody noticed" : "Still opens the door", pose: beat < 3 ? "open" : "still_open", work: false, count: 1 },
  ];
  return { rows, door: [0, 0.1, 0.84, 0.3][beat]! };
}

export function NewCaseForm({ simulated = false, githubUsername, initial, source, note }: Props) {
  const story = useStory();
  const [names, setNames] = useState({ leaver: initial?.leaver.name ?? "", successor: initial?.successor.name ?? "" });
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  /** What is wrong with the form as a whole. */
  const [summary, setSummary] = useState<string | null>(null);
  /** The request failed although the form was fine. */
  const [failure, setFailure] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const submitButton = useRef<HTMLButtonElement>(null), formElement = useRef<HTMLFormElement>(null);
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
    setNames({ leaver: samples["leaver.name"]!, successor: samples["successor.name"]! });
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

  const input = (role: "leaver" | "successor", field: (typeof fields)[number]) => {
    const id = `${role}.${field.name}`, error = errors[id];
    return {
      name: id, type: field.type, autoComplete: "off", autoCapitalize: field.name === "name" ? "words" : "none", required: true, spellCheck: false, readOnly: busy,
      defaultValue: initial?.[role][field.name] ?? (id === "leaver.githubUsername" ? githubUsername : undefined), "aria-invalid": error ? true : undefined,
      "aria-describedby": [error && `${id}-error`, field.hint && `${id}-hint`].filter(Boolean).join(" ") || undefined,
      onChange: (event: { target: HTMLInputElement }) => {
        edited(role, field.name);
        if (field.name === "name") setNames({ ...names, [role]: event.target.value });
      },
    } as const;
  };
  const [full, ...others] = fields;
  return (
    <>
      <Stage
        headline={busy ? "Looking for ways in" : "Who’s leaving?"} subline={busy ? "Reading GitHub, Clerk and Asana. Nothing changes." : "Find every way back in. Cut it. Prove it’s gone."}
        rows={busy ? [] : story.rows} label="Why deleting an account is not enough" leaver={names.leaver} successor={null} door={busy ? 0 : story.door}
        intro steady={false} searching={busy} busy={busy}
        alert={<>
          {source}
          {(summary ?? failure) && <p role="alert" className="problem font-bold !text-[17px] text-open">{summary ?? failure}</p>}
        </>}
        footer={<>
          <button ref={submitButton} type="submit" form="new-exit" className="pill" aria-disabled={busy}>{busy ? "Looking" : "Find their access"}</button>
          {simulated && !busy && <button type="button" className="pill soft" onClick={() => formElement.current && fillSamples(formElement.current)}>Use sample people</button>}
        </>}
        note={note}
      >
        <form id="new-exit" ref={formElement} onSubmit={submit} method="post" noValidate className={`people ${busy ? "invisible" : ""}`}>
          {people.map(([role, title, rest]) => (
            <fieldset key={role} className="person">
              <legend className="sr-only">{title}</legend>
              <div className="sentence"><label><span className="sr-only">{full.label}</span><input {...input(role, full)} placeholder="Full name" /></label> <span>{rest}</span></div>
              <div className="fields">
                {others.map((field) => (
                  <label key={field.name}>{field.label}
                    {/* A field needs a visible edge on any background. */}
                    <input {...input(role, field)} className="border border-muted aria-invalid:border-3 aria-invalid:border-open" />
                    <span id={`${role}.${field.name}-hint`} className="text-sm text-muted">{field.hint}</span>
                  </label>
                ))}
              </div>
              {fields.map(({ name }) => errors[`${role}.${name}`] && <p key={name} id={`${role}.${name}-error`} className="wrong">{errors[`${role}.${name}`]}</p>)}
            </fieldset>
          ))}
        </form>
      </Stage>
      <p role="status" className="sr-only">{notice}</p>
    </>
  );
}
