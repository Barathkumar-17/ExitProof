import { z } from "zod";
import { AppError } from "../../../../../src/core/api";
import { replacementCommand } from "../../../../../src/core/replacement";
import { sharedPool } from "../../../../../src/services";
import { Replacements } from "../../../../../src/services/replacements";
import { adminRoute } from "../../../../../src/web/admin-route";
import type { IdContext } from "../../../../../src/web/app-api";

function handle(request: Request, context: IdContext) {
  return adminRoute(request, async actor => {
    const { id } = await context.params;
    if (process.env.DATA_MODE !== "database") {
      if (request.method === "GET") return { enabled: false, replacement: null };
      throw new AppError("INVALID_STATE", "Key replacement requires database mode.");
    }
    const mode = z.enum(["simulated","live"]).parse(process.env.PROVIDER_MODE);
    const service = new Replacements(sharedPool(), mode);
    if (!z.uuid().safeParse(id).success) throw new AppError("NOT_FOUND", "Case not found.");
    if (request.method === "GET") return { enabled: true, replacement: await service.get(id) };
    const cmd = replacementCommand.safeParse(await request.json().catch(() => null));
    if (!cmd.success) throw new AppError("INVALID_INPUT", "Check the replacement details.");
    return { enabled: true, replacement: await service.execute(id, cmd.data, actor.email) };
  });
}

export { handle as GET, handle as POST };
