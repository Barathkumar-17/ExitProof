import { z } from "zod";

const choice = z.object({
  name: z.string(), selectedKeyIds: z.array(z.string()),
  outcomes: z.array(z.object({
    itemId: z.string(), prediction: z.enum(["closed", "remaining", "unknown", "transferred"]), reason: z.string(),
  })),
  risks: z.array(z.string()),
});
export const simulationSchema = z.object({
  planHash: z.string(), snapshot: z.string(), choices: z.array(choice).min(1),
  suggestedIds: z.array(z.string()), gaps: z.array(z.string()),
});
export type Simulation = z.infer<typeof simulationSchema>;
export type Choice = z.infer<typeof choice>;
