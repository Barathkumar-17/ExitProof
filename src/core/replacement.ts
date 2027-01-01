import { z } from "zod";

export const replacementViewSchema = z.object({
  id: z.uuid(), hash: z.string().length(64), itemId: z.uuid(), label: z.string(),
  fingerprint: z.string(), readOnly: z.boolean(), message: z.string(), canRollback: z.boolean(),
  state: z.enum(["draft", "adding", "confirm", "removing", "rollback", "complete", "rolled_back", "cancelled"]),
});
export type ReplacementView = z.infer<typeof replacementViewSchema>;
export const replacementCommand = z.union([
  z.strictObject({ action: z.literal("prepare"), itemId: z.uuid(), publicKey: z.string().max(2048), readOnly: z.boolean().default(true) }),
  z.strictObject({ action: z.enum(["approve", "check", "confirm", "rollback", "cancel"]), id: z.uuid(), hash: z.string().length(64) }),
]);
export type ReplacementCommand = z.infer<typeof replacementCommand>;
