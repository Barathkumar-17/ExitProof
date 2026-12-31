import { SignOutButton } from "@clerk/nextjs";
import { primaryButton } from "./styles";

export function AccessDenied({ reason }: { reason: string }) {
  const canSignOut = process.env.AUTH_MODE === "clerk";
  return (
    <div className="max-w-xl">
      <h1>You cannot open this page</h1>
      <p className="mt-3">{reason}</p>
      <p className="mt-2 text-muted">{canSignOut
        ? "Sign out, then sign in with an admin account. If you need access, ask the person who set up ExitProof to add you."
        : "Ask the person who set up ExitProof to check the sign-in settings."}</p>
      {canSignOut && (
        <SignOutButton>
          <button type="button" className={`${primaryButton} mt-6`}>Sign out</button>
        </SignOutButton>
      )}
    </div>
  );
}
