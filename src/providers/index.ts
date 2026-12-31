// Bowsi replaces this body in P4 to P6. Keep the exported name and type.
import type { AdapterRegistry } from "../core/contracts";
export function createLiveAdapters(): AdapterRegistry {
  throw new Error("Live services are not ready. Set PROVIDER_MODE=simulated.");
}
