// Shared by the form and server. Never include input in a validation error.
function invalid(): never {
  throw new Error("Use a single OpenSSH Ed25519 public key.");
}

// Reject multi-line pastes before inspecting the comment. Comments are never retained.
export function publicFields(input: string) {
  if (typeof input !== "string" || input.length > 16384 || /[\r\n\0]|PRIVATE KEY/i.test(input)) invalid();
  const [type, encoded] = input.trim().split(/[ \t]+/, 2);
  if (!type || !encoded || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) invalid();
  let raw: string;
  try { raw = atob(encoded); } catch { return invalid(); }
  const canonical = btoa(raw);
  if (encoded !== canonical && encoded !== canonical.replace(/=+$/, "")) invalid();
  const fields: string[] = [];
  for (let offset = 0; offset < raw.length;) {
    if (offset + 4 > raw.length || fields.length === 6) invalid();
    const length = raw.charCodeAt(offset) * 16777216 + raw.charCodeAt(offset + 1) * 65536
      + raw.charCodeAt(offset + 2) * 256 + raw.charCodeAt(offset + 3);
    offset += 4;
    if (!length || offset + length > raw.length) invalid();
    fields.push(raw.slice(offset, offset + length));
    offset += length;
  }
  if (fields[0] !== type) invalid();
  return { type, fields, canonical: type + " " + canonical };
}

export function parsePublicKey(input: string): string {
  const { type, fields, canonical } = publicFields(input);
  if (type !== "ssh-ed25519" || fields.length !== 2 || fields[1]?.length !== 32) invalid();
  return canonical;
}
