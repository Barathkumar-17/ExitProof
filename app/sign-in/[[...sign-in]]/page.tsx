import { SignIn } from "@clerk/nextjs";
import { redirect } from "next/navigation";

export const metadata = { title: "Sign in" };

export default function SignInPage() {
  if (process.env.AUTH_MODE !== "clerk") redirect("/");
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center gap-8 text-center">
      <div>
        <h1>Sign in</h1>
        <p className="mt-3">Only admins can cut access.</p>
      </div>
      <SignIn />
    </div>
  );
}
