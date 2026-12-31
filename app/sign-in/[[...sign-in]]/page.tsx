import { SignIn } from "@clerk/nextjs";
import { redirect } from "next/navigation";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  if (process.env.AUTH_MODE !== "clerk") redirect("/");
  return (
    <div className="grid gap-8 lg:grid-cols-2 lg:gap-12">
      <div>
        <h1>Sign in to ExitProof</h1>
        <p className="mt-3 max-w-prose text-muted">Use your admin account. ExitProof removes a leaver’s access and proves what is closed, so only admins can open it.</p>
      </div>
      <div className="flex justify-center lg:justify-end"><SignIn /></div>
    </div>
  );
}
