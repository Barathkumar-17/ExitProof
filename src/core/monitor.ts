import { z } from "zod";

export const scheduleSchema = z.strictObject({
  caseId: z.uuid(), paused: z.boolean(), minutes: z.int().min(15).max(43200),
});
export const monitorViewSchema = z.object({
  enabled: z.boolean(), used: z.int(), budget: z.int(),
  items: z.array(scheduleSchema.extend({
    leaver: z.string(), last: z.iso.datetime().nullable(), next: z.iso.datetime().nullable(),
    /** Items whose latest saved result is not closed, watched or not. */
    gaps: z.int().nonnegative(),
    alerts: z.array(z.object({
      itemId: z.uuid(), label: z.string(), status: z.enum(["returned","unknown"]), time: z.iso.datetime(),
    })),
  })),
});
export type MonitorView = z.infer<typeof monitorViewSchema>;
