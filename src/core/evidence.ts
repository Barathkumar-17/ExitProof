import { createHash, createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";

const hex = z.string().regex(/^[0-9a-f]{64}$/);
const event = z.strictObject({
  seq: z.int().positive(), id: z.uuid(), time: z.iso.datetime(), type: z.string().min(1),
  digest: hex, previous: hex, hash: hex,
});
const report = z.object({ caseId: z.uuid(), events: z.array(event).min(1) }).catchall(z.json());
const signed = z.strictObject({
  format: z.literal("exitproof.evidence.v1"), algorithm: z.literal("Ed25519"),
  keyId: hex, eventCount: z.int().positive(), finalHash: hex, payload: report,
  signature: z.string().length(88).base64(),
});

function sha256(data: string | Buffer) {
  return createHash("sha256").update(data).digest("hex");
}

// Sort all object keys, including integer-like strings. Never sort arrays.
type JsonValue = z.infer<ReturnType<typeof z.json>>;
function canonical(value: JsonValue): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(k => JSON.stringify(k) + ":" + canonical(value[k]!)).join(",") + "}";
  }
  return JSON.stringify(value);
}

function validate(value: unknown) {
  const parsed = report.safeParse(value);
  if (!parsed.success || !isDeepStrictEqual(parsed.data, value)) {
    throw new Error("Invalid evidence report");
  }
  return parsed.data;
}

function chain({ caseId, events }: z.infer<typeof report>) {
  let previous = "0".repeat(64);
  const ids = new Set<string>();
  for (const [i, item] of events.entries()) {
    const { seq, id, time, type, digest } = item;
    const hash = sha256(JSON.stringify([caseId, seq, id, time, type, digest, previous]));
    if (seq !== i + 1 || ids.has(id) || item.previous !== previous || item.hash !== hash) {
      throw new Error("Broken event chain");
    }
    ids.add(id);
    previous = hash;
  }
  return { eventCount: events.length, finalHash: previous };
}

export function checkChain(payload: unknown) {
  return chain(validate(payload));
}

function keyId(key: KeyObject) {
  if (key.asymmetricKeyType !== "ed25519") throw new Error("Expected Ed25519");
  return sha256(key.export({ type: "spki", format: "der" }));
}

export function seal(value: unknown, key?: string) {
  const payload = validate(value);
  const base = { format: "exitproof.evidence.v1" as const, ...chain(payload), payload };
  if (!key) return { ...base, algorithm: "unsigned" as const, keyId: null, signature: null };
  const privateKey = createPrivateKey(key);
  const body = { ...base, algorithm: "Ed25519" as const, keyId: keyId(createPublicKey(privateKey)) };
  return { ...body, signature: sign(null, Buffer.from(canonical(body)), privateKey).toString("base64") };
}

export function verifyEvidence(pkg: unknown, trustedPem: string) {
  const parsed = signed.safeParse(pkg);
  if (!parsed.success || !isDeepStrictEqual(parsed.data, pkg)) {
    throw new Error("Unsigned or invalid evidence");
  }
  const { signature, ...body } = parsed.data;
  const { eventCount, finalHash } = chain(body.payload);
  if (eventCount !== body.eventCount || finalHash !== body.finalHash) throw new Error("Event summary mismatch");
  if (!trustedPem.trimStart().startsWith("-----BEGIN PUBLIC KEY-----")) throw new Error("Expected public PEM");
  const key = createPublicKey(trustedPem);
  const bytes = Buffer.from(signature, "base64");
  if (keyId(key) !== body.keyId || bytes.toString("base64") !== signature ||
      !verify(null, Buffer.from(canonical(body)), key, bytes)) {
    throw new Error("Evidence signature mismatch");
  }
  return body;
}
