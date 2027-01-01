import { SignOutButton } from "@clerk/nextjs";
import { StatePage } from "./scene/state-page";

export function AccessDenied({ reason }: { reason: string }) {
  const canSignOut = process.env.AUTH_MODE === "clerk";
  return (
    <StatePage headline="This door is shut to you" door={1} text={<>{reason} {canSignOut
      ? "Sign in with an admin account, or ask the person who set up ExitProof to add you."
      : "Ask the person who set up ExitProof to check the sign-in settings."}</>}>
      {canSignOut && <SignOutButton><button type="button" className="pill">Sign out</button></SignOutButton>}
    </StatePage>
  );
}
