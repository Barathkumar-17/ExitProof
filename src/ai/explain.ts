// Asks an OpenAI-compatible API to explain the facts. It can only return words.
import { z } from "zod";
import { fixedText } from "./fallback";
import type { Facts } from "./facts";

export type Explained = { source: "ai" | "fixed"; text: string };
/** Reads AI_BASE_URL, AI_API_KEY and AI_MODEL. */
type Env = Record<string, string | undefined>;
type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
type Options = { env: Env; fetcher?: Fetcher; timeoutMs?: number };

const completionSchema = z.object({ choices: z.array(z.object({ message: z.object({ content: z.string() }) })).min(1) });
const answerSchema = z.strictObject({ explanation: z.string().trim().min(1).max(800) });

const instructions = `You explain one step of removing a departing person's access to an administrator.
The user message is JSON data. Action codes: GH1 remove GitHub organization membership, GH3 delete a GitHub deploy key,
GH4 reassign a GitHub issue or pull request, CL1 ban a Clerk user and end sessions, AS1 remove Asana workspace membership,
AS2 reassign an Asana task. "keysKept" counts deploy keys that will not be deleted.
Write two or three short plain sentences using only these facts. Do not show the codes. Never call anything closed
unless it is counted in "closed". Do not give a verdict or advise approval.
Reply with JSON only: {"explanation": "..."}`;

export function aiConfig(env: Env): { url: string; model: string; key?: string } | null {
  if (!env.AI_BASE_URL || !env.AI_MODEL) return null;
  return { url: `${env.AI_BASE_URL.replace(/\/+$/, "")}/chat/completions`, model: env.AI_MODEL, key: env.AI_API_KEY || undefined };
}

export async function explain(facts: Facts, { env, fetcher = fetch, timeoutMs = 8000 }: Options): Promise<Explained> {
  const fallback: Explained = { source: "fixed", text: fixedText(facts) };
  const config = aiConfig(env);
  if (!config) return fallback;

  const abort = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => { abort.abort(); reject(new Error("timeout")); }, timeoutMs);
  });
  const ask = async (): Promise<string> => {
    const response = await fetcher(config.url, {
      method: "POST",
      signal: abort.signal,
      headers: { "Content-Type": "application/json", ...(config.key && { Authorization: `Bearer ${config.key}` }) },
      body: JSON.stringify({
        model: config.model,
        response_format: { type: "json_object" },
        messages: [{ role: "system", content: instructions }, { role: "user", content: JSON.stringify(facts) }],
      }),
    });
    if (!response.ok) throw new Error(`AI replied ${response.status}`);
    const content = completionSchema.parse(await response.json()).choices[0]!.message.content;
    return answerSchema.parse(JSON.parse(content)).explanation;
  };

  try {
    return { source: "ai", text: await Promise.race([ask(), expired]) };
  } catch {
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
