import { AppError } from "../../../src/core/api";
import { commandSchema } from "../../../src/core/connector";
import { connectorService } from "../../../src/services/connectors";
import { adminRoute } from "../../../src/web/admin-route";

export const GET = (request: Request) => adminRoute(request, () => connectorService().list());
export const POST = (request: Request) => adminRoute(request, async actor => {
  const input = commandSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) throw new AppError("INVALID_INPUT", "Name one service to draft, or the exact connector version to approve or scan.");
  const command = input.data, service = connectorService();
  switch (command.action) {
    case "draft": return service.draft(command.service);
    case "approve": return service.approve(command, actor);
    case "scan": return service.scan(command);
  }
});
