import { StatePage } from "../../../src/web/ui/scene/state-page";

/** role="status" comes from the busy state. */
export default function Loading() {
  return <StatePage headline="Opening the case" busy door={0.5} />;
}
