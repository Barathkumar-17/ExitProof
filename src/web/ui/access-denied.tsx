import { SignOutButton } from "@clerk/nextjs";

export function AccessDenied({ reason }: { reason: string }) {
  return (
    <div className="max-w-xl rounded-lg border border-line bg-surface p-6">
      <h1>You cannot open this page</h1>
      <p className="mt-2 text-muted">{reason}</p>
      {process.env.AUTH_MODE === "clerk" && (
        <SignOutButton>
          <button type="button" className="mt-4 rounded border border-line px-4 py-2 font-medium">Sign out</button>
        </SignOutButton>
      )}
    </div>
  );
}
