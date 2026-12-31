"use server";
// Server side of the explanation box. The AI key never reaches the browser.
import { explain, type Explained } from "../ai/explain";
import { factsSchema } from "../ai/facts";
import { currentAdmin } from "./session";

export async function explainFacts(input: unknown): Promise<Explained> {
  await currentAdmin();
  return explain(factsSchema.parse(input), { env: process.env });
}
