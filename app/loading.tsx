import { StatePage } from "../src/web/ui/scene/state-page";

/** role="status" comes from the busy state. */
export default function Loading() {
  return <StatePage headline="One moment" busy door={0.5} />;
}
