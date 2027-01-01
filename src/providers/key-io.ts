import { z } from "zod";
import { parsePublicKey, publicFields } from "../core/public-key";
import { createProduckMcpTransport, createRouterClient, type RouterClient } from "../router";
import { githubPages } from "./github-pages";
import { validateProduckMcpUrl } from "./index";

export type KeyIO = {
  list(): Promise<{ id: string; key: string; title: string; readOnly: boolean }[]>;
  add(key: string, title: string, readOnly: boolean): Promise<string | null>;
  remove(id: string): Promise<void>;
  close(): Promise<void>;
};

// Existing keys may use an older algorithm. They can be listed but never submitted as replacements.
function listedKey(input: string) {
  const { type, fields, canonical } = publicFields(input);
  if (type === "ssh-ed25519") return parsePublicKey(input);
  if (type === "ssh-rsa" && fields.length === 3) return canonical;
  if (type === "ssh-dss" && fields.length === 5) return canonical;
  if (type === "sk-ssh-ed25519@openssh.com" && fields.length === 3 && fields[1]?.length === 32) return canonical;
  for (const [curve, size] of [["nistp256", 65], ["nistp384", 97], ["nistp521", 133]] as const) {
    if (fields[1] !== curve || fields[2]?.length !== size || fields[2].charCodeAt(0) !== 4) continue;
    if (type === "ecdsa-sha2-" + curve && fields.length === 3) return canonical;
    if (curve === "nistp256" && type === "sk-ecdsa-sha2-nistp256@openssh.com" && fields.length === 4) return canonical;
  }
  throw new Error("Unsupported deploy key entry.");
}

const idSchema = z.string().regex(/^[1-9]\d*$/);
const entry = z.object({
  id: z.union([z.int().positive(), idSchema]).transform(String),
  key: z.string().transform(listedKey),
  title: z.string(), read_only: z.boolean(),
  error: z.null().optional(), truncated: z.literal(false).optional(), body_truncated: z.literal(false).optional(),
}).transform(({ id, key, title, read_only }) => ({ id, key, title, readOnly: read_only }));

function createdKey(data: unknown) {
  const parsed = z.looseObject({
    error: z.null().optional(), truncated: z.literal(false).optional(), body_truncated: z.literal(false).optional(),
  }).parse(data);
  const variants = ["id", "deploy_key", "data"].filter(name => name in parsed);
  if (variants.length !== 1) throw new Error("Ambiguous deploy key response.");
  return entry.parse("id" in parsed ? parsed : parsed[variants[0]!]);
}

/** One request per write. Only the approved workflow decides when to retry or verify. */
export function createKeyIO(router: RouterClient, owner: string, repo: string, pageSize = 100): KeyIO {
  const pathParams = { owner, repo };
  z.int().min(1).max(100).parse(pageSize);
  return {
    async list() {
      try {
        return await githubPages(router, { route: "github.key.list", pathParams }, pageSize, entry, k => k.id);
      } catch {
        throw new Error("Deploy key list could not be verified.");
      }
    },
    async add(input, title, readOnly = true) {
      const key = parsePublicKey(input);
      if (!title.trim() || title.length > 255 || /[\r\n\0]/.test(title) || typeof readOnly !== "boolean") {
        throw new Error("Invalid deploy key settings.");
      }
      try {
        const response = await router.call({
          route: "github.key.add", pathParams, body: { title, key, read_only: readOnly },
        });
        if (response.status !== 201 || response.timedOut || response.truncated) return null;
        const created = createdKey(response.data);
        return created.key === key && created.title === title && created.readOnly === readOnly ? created.id : null;
      } catch { return null; }
    },
    async remove(id) {
      if (!idSchema.safeParse(id).success) throw new Error("Invalid deploy key ID.");
      try {
        const result = await router.call({ route: "github.key.delete", pathParams: { ...pathParams, key_id: id } });
        if (result.status === 204 && !result.timedOut && !result.truncated) return;
      } catch { /* A failed response may still have applied. */ }
      throw new Error("Deploy key removal needs a fresh read.");
    },
    async close() {},
  };
}

export function liveKeyIO(owner: string, repo: string): KeyIO {
  if (process.env.PROVIDER_MODE !== "live" || !owner || !repo ||
    owner !== process.env.GITHUB_OWNER?.trim() || repo !== process.env.GITHUB_REPO?.trim()) {
    throw new Error("Deploy key repository does not match the configured live scope.");
  }
  const apiKey = process.env.PRODUCK_API_KEY?.trim();
  if (!apiKey) throw new Error("Live deploy key connection unavailable.");
  const url = process.env.PRODUCK_MCP_URL?.trim();
  const transport = createProduckMcpTransport({ apiKey, ...(url ? { url: validateProduckMcpUrl(url) } : {}) });
  const router = createRouterClient(transport, { secrets: [apiKey] });
  return { ...createKeyIO(router, owner, repo), close: () => transport.close() };
}
