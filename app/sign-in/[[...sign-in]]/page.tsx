import { SignIn } from "@clerk/nextjs";
import { redirect } from "next/navigation";

export default function SignInPage() {
  if (process.env.AUTH_MODE !== "clerk") redirect("/");
  return <div className="flex justify-center"><SignIn /></div>;
}
