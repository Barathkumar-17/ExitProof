// The only place that asks Clerk who is signed in.
import type { Actor } from "../core/api";
import { requireAdmin, type SessionEmail } from "./auth";

const clerkEmail: SessionEmail = async () => {
  // Loaded only in clerk mode, so dev mode needs no Clerk keys.
  const { auth, currentUser } = await import("@clerk/nextjs/server");
  const { userId } = await auth();
  if (!userId) return null;
  const email = (await currentUser())?.primaryEmailAddress;
  return email?.verification?.status === "verified" ? email.emailAddress : "";
};

export const currentAdmin = (): Promise<Actor> => requireAdmin(process.env, clerkEmail);
