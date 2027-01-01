import { AppError } from "../../../src/core/api";
import { scheduleSchema } from "../../../src/core/monitor";
import { sharedPool } from "../../../src/services";
import { monitoring, schedule } from "../../../src/services/monitoring";
import { adminRoute } from "../../../src/web/admin-route";

export const GET = (req: Request) => adminRoute(req, () => process.env.DATA_MODE === "database"
  ? monitoring(sharedPool()) : Promise.resolve({ enabled: false, budget: 0, used: 0, items: [] }));
export const POST = (req: Request) => adminRoute(req, async actor => {
  if (process.env.DATA_MODE !== "database") throw new AppError("INVALID_STATE", "Monitoring requires database mode.");
  const input = scheduleSchema.safeParse(await req.json().catch(() => null));
  if (!input.success) throw new AppError("INVALID_INPUT", "Choose a schedule from 15 to 43,200 minutes.");
  await schedule(sharedPool(), input.data, actor.email);
  return monitoring(sharedPool());
});
