import { z } from "zod";
import { providers } from "./contracts";

const clean = z.string().trim().max(160).refine(v => !/[\u0000-\u001f\u007f]/.test(v));
const account = z.string().max(160).regex(/^[A-Za-z0-9_.:-]*$/);
export const personRowSchema = z.strictObject({
  name: clean.refine(v => v.length > 0 && !/^[=+@-]/.test(v)),
  github: z.string().max(100).regex(/^(?:[A-Za-z0-9][A-Za-z0-9_-]*)?$/),
  clerk: account, asana: account,
}).refine(p => p.github || p.clerk || p.asana);
export type PersonRow = z.infer<typeof personRowSchema>;
export const inventorySchema = z.object({
  provider: z.enum(providers),
  kind: z.enum(["member", "invitation", "outside", "key", "account", "project", "gap"]),
  resource: z.string().min(1).max(500), externalId: z.string().min(1).max(500),
  accountId: z.string().trim().min(1).max(200).nullable(), write: z.boolean().nullable(),
  lastUsedAt: z.iso.datetime({ offset: true }).nullable(), evidence: z.string().min(1).max(1000),
});
export type InventoryRow = z.infer<typeof inventorySchema>;
export const findingSchema = inventorySchema.extend({
  status: z.enum(["ghost", "active", "unknown_owner", "not_checked"]),
  score: z.int().min(0).max(100), reason: z.string(),
  change: z.enum(["new", "unchanged", "changed", "unconfirmed"]),
});
export type Finding = z.infer<typeof findingSchema>;
export const scanSchema = z.object({
  id: z.uuid(), createdAt: z.iso.datetime(), mode: z.enum(["simulated", "live"]),
  count: z.int(), gaps: z.int(), previousId: z.uuid().nullable(),
  repositories: z.array(z.string()).optional(),
  findings: z.array(findingSchema), resolved: z.array(findingSchema),
});
export type Scan = z.infer<typeof scanSchema>;
export const scanSummarySchema = scanSchema.omit({ repositories: true, findings: true, resolved: true, previousId: true });
export type ScanSummary = Omit<Scan, "repositories" | "findings" | "resolved" | "previousId">;

export const scanCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("scan") }),
  z.strictObject({ action: z.literal("preview"), csv: z.string().max(500000) }),
  z.strictObject({ action: z.literal("import"), csv: z.string().max(500000), digest: z.string().length(64) }),
]);
