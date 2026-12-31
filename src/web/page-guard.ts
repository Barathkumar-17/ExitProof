// Every page calls this itself: layouts do not run again on client navigation.
import { redirect } from "next/navigation";
import { AppError, type Actor } from "../core/api";
import { currentAdmin } from "./session";

export async function pageAdmin(): Promise<{ actor: Actor } | { denied: string }> {
  try {
    return { actor: await currentAdmin() };
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    if (error.code === "UNAUTHENTICATED") redirect("/sign-in");
    return { denied: error.message };
  }
}
