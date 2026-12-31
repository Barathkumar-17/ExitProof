import { createHash } from "node:crypto";
import { providers } from "../core/contracts";
import { AppError } from "../core/api";
import { personRowSchema, type PersonRow } from "../core/scan";

function invalid(reason: string): never { throw new AppError("INVALID_INPUT", reason); }

// Quoted cells permit commas and escaped quotes. Newlines inside a field are invalid.
function cells(line: string, number: number) {
  const fields: string[] = [];
  const cell = /(?:"((?:[^"]|"")*)"|([^",]*)),/y;
  const text = line + ",";
  while (cell.lastIndex < text.length) {
    const match = cell.exec(text);
    if (!match) invalid(`Check CSV quoting on line ${number}.`);
    fields.push((match[1] ?? match[2] ?? "").replaceAll('""', '"').trim());
  }
  return fields;
}

export function previewRoster(csv: string, current: PersonRow[]) {
  if (csv.length > 500000) invalid("CSV must be at most 500,000 characters.");
  const lines = csv.replace(/^\uFEFF/, "").trimEnd().split(/\r?\n/);
  const header = cells(lines.shift() ?? "", 1);
  if (header.length !== 4 || header.join(",").toLowerCase() !== "name,github,clerk,asana") {
    invalid("Use the header name,github,clerk,asana.");
  }
  if (!lines.length || lines.length > 5000) invalid("Include between 1 and 5,000 people.");
  const seen = new Set<string>();
  const roster = lines.map((line, i) => {
    const row = cells(line, i + 2);
    const [name, github, clerk, asana] = row;
    const parsed = personRowSchema.safeParse({ name, github, clerk, asana });
    if (row.length !== 4 || !parsed.success) invalid(`Line ${i + 2} needs four fields, a name and at least one valid account ID.`);
    for (const provider of providers) {
      const id = parsed.data[provider];
      if (!id) continue;
      const key = provider + ":" + (provider === "github" ? id.toLowerCase() : id);
      if (seen.has(key)) invalid(`Duplicate ${provider} account on line ${i + 2}.`);
      seen.add(key);
    }
    return parsed.data;
  });
  return { roster, digest: createHash("sha256").update(JSON.stringify([current, roster])).digest("hex") };
}
