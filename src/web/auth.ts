import { AppError, type Actor } from "../core/api";

export type AuthEnv = { AUTH_MODE?: string; ADMIN_EMAILS?: string; NODE_ENV?: string };
/** The signed-in user's verified email, "" if they have none, or null if nobody is signed in. */
export type SessionEmail = () => Promise<string | null>;

function adminEmails(env: AuthEnv): string[] {
  return (env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}

async function signedInEmail(env: AuthEnv, admins: string[], session: SessionEmail): Promise<string | null> {
  if (env.AUTH_MODE === "clerk") return session();
  if (env.AUTH_MODE !== "dev") throw new AppError("FORBIDDEN", "Set AUTH_MODE to dev or clerk.");
  if (env.NODE_ENV === "production") throw new AppError("FORBIDDEN", "AUTH_MODE=dev is not allowed in production.");
  return admins[0] ?? "";
}

export async function requireAdmin(env: AuthEnv, session: SessionEmail): Promise<Actor> {
  const admins = adminEmails(env);
  const email = await signedInEmail(env, admins, session);
  if (email === null) throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
  if (!admins.includes(email.toLowerCase())) throw new AppError("FORBIDDEN", "This account is not an ExitProof admin.");
  return { email: email.toLowerCase() };
}
