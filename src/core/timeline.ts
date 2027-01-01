// What really happened to a case, read from saved events. Read-only, so it is not part of CaseService.
import { z } from "zod";
import { verdicts } from "./api";

const at = z.iso.datetime();
export const momentSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("found"), at }),
  z.object({ kind: z.literal("approved"), at }),
  /** A write was sent and its answer is not saved yet. */
  z.object({ kind: z.literal("started"), at, stepId: z.string() }),
  /** The worker stopped after a write, so the next worker reads before it does anything. */
  z.object({ kind: z.literal("recovering"), at, stepId: z.string() }),
  z.object({ kind: z.literal("moved"), at, stepId: z.string(), to: z.enum(["retry_wait", "needs_check", "paused", "done", "failed"]), reason: z.string().nullable(),
    /** True when this attempt sent a write. False means a read alone settled it. */
    wrote: z.boolean() }),
  z.object({ kind: z.literal("checking"), at }),
  z.object({ kind: z.literal("checked"), at, results: z.array(z.object({ itemId: z.string(), verdict: z.enum(verdicts) })) }),
]);
export const timelineSchema = z.array(momentSchema);
export type Moment = z.infer<typeof momentSchema>;
