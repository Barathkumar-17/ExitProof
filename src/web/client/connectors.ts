// The browser's typed view of /api/connectors. Every command and reply is checked against the shared schema.
import { z } from "zod";
import type { ErrorCode } from "../../core/api";
import { commandSchema, connectorSchema, type Connector } from "../../core/connector";
import { ApiError } from "./api-client";

const listSchema = z.object({ items: z.array(connectorSchema), simulated: z.boolean() });
const failureSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
export type ConnectorList = z.infer<typeof listSchema>;
type Command = z.infer<typeof commandSchema>;
type Fetcher = (path: string, init?: RequestInit) => Promise<Response>;

/** This server has no connector API. */
export class NotConnected extends Error {}

export function connectorClient(fetcher: Fetcher = (path, init) => fetch(path, init), onUnauthenticated = () => window.location.assign("/sign-in")) {
  async function send<T>(schema: z.ZodType<T>, command?: Command): Promise<T> {
    let response: Response;
    try {
      response = await fetcher("/api/connectors", {
        cache: "no-store",
        ...(command && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(commandSchema.parse(command)) }),
      });
    } catch {
      throw new ApiError("INTERNAL", "Could not reach ExitProof. Check your connection and try again.");
    }
    const json: unknown = await response.json().catch(() => undefined);
    if (response.status === 401) {
      onUnauthenticated();
      throw new ApiError("UNAUTHENTICATED", "Sign in to continue.");
    }
    const failure = failureSchema.safeParse(json).data?.error;
    if (failure) throw new ApiError(failure.code as ErrorCode, failure.message);
    if (response.status === 404 || (json === undefined && response.status < 500)) throw new NotConnected();
    if (!response.ok) throw new ApiError("INTERNAL", "Something went wrong. Try again.");
    const parsed = schema.safeParse(json);
    if (!parsed.success) throw new ApiError("INTERNAL", "ExitProof sent a reply this page cannot read. Reload the page.");
    return parsed.data;
  }
  return {
    list: () => send(listSchema),
    draft: (service: string) => send(connectorSchema, { action: "draft", service }),
    /** Names the exact version on screen, so a changed draft is refused. */
    act: (action: "approve" | "scan", { id, hash }: Connector) => send(connectorSchema, { action, id, hash }),
  };
}
