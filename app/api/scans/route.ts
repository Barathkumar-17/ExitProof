import { scanCommand } from "../../../src/core/scan";
import { AppError } from "../../../src/core/api";
import { scanService } from "../../../src/services/scans";
import { adminRoute } from "../../../src/web/admin-route";

export const GET = (request: Request) => adminRoute(request, () => scanService().list());
export const POST = (request: Request) => adminRoute(request, async () => {
  const result = scanCommand.safeParse(await request.json().catch(() => null));
  if (!result.success) throw new AppError("INVALID_INPUT", "Check the scan request and CSV size.");
  const command = result.data;
  const service = scanService();
  switch (command.action) {
    case "preview": return service.preview(command.csv);
    case "import": return service.replace(command.csv, command.digest);
    case "scan": return service.run();
  }
});
