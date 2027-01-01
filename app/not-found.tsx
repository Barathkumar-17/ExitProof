import Link from "next/link";
import { StatePage } from "../src/web/ui/scene/state-page";

export default function NotFound() {
  return (
    <StatePage headline="Nobody here" text="The link may be wrong, or that exit doesn’t exist.">
      <Link href="/cases" className="pill">See all exits</Link>
    </StatePage>
  );
}
