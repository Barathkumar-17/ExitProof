// A public demo is open to strangers who share one database, so it stores only the sample people.
import { AppError, type CreateCase } from "../core/api";

const sample = (role: "Leaver" | "Successor") => ({
  name: `Sample ${role}`, email: `${role.toLowerCase()}@example.com`, githubUsername: `${role.toLowerCase()}-gh`,
});

type Env = Record<string, string | undefined>;

export const isPublicDemo = (env: Env = process.env) => env.AUTH_MODE === "demo";

export function requireSamplePeople({ leaver, successor }: CreateCase, env: Env = process.env): void {
  if (!isPublicDemo(env)) return;
  const matches = (person: CreateCase["leaver"], expected: ReturnType<typeof sample>) =>
    person.name === expected.name && person.email === expected.email && person.githubUsername === expected.githubUsername;
  if (!matches(leaver, sample("Leaver")) || !matches(successor, sample("Successor"))) {
    throw new AppError("INVALID_INPUT", "This public demo only uses the sample people. Choose “Use sample people”.");
  }
}

export function refuseUploads(env: Env = process.env): void {
  if (isPublicDemo(env)) throw new AppError("FORBIDDEN", "The public demo does not accept team lists, so no real names are stored.");
}
