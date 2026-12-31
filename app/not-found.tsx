import Link from "next/link";
import { primaryButton } from "../src/web/ui/styles";

export default function NotFound() {
  return (
    <div className="max-w-xl">
      <h1>Page not found</h1>
      <p className="mt-3 text-muted">The link may be mistyped, or the offboarding it points to may not exist. You can find every offboarding in the list.</p>
      <Link href="/" className={`${primaryButton} mt-6`}>Go to Offboardings</Link>
    </div>
  );
}
