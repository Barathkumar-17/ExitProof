// Every file has one owner; a personal branch may change only that owner's files.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const owners = JSON.parse(readFileSync("OWNERS.json", "utf8"));
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).split("\n").filter(Boolean);
const ownerOf = (file) => {
  const hits = Object.entries(owners).flatMap(([name, paths]) => paths
    .filter((p) => (p.endsWith("/") ? file.startsWith(p) : file === p)).map((p) => ({ name, size: p.length })))
    .sort((a, b) => b.size - a.size);
  if (!hits[0]) throw new Error(`No owner for ${file}. Add it to OWNERS.json.`);
  if (hits[1]?.size === hits[0].size) throw new Error(`Two owners for ${file}.`);
  return hits[0].name;
};
const files = git("ls-files", "--cached", "--others", "--exclude-standard");
files.forEach(ownerOf);
const branch = git("branch", "--show-current")[0] ?? "";
const person = branch.split("/")[0];
if (owners[person]) {
  let base = "main";
  try { git("rev-parse", "--verify", "origin/main"); base = "origin/main"; } catch { /* no remote yet */ }
  const changed = [...new Set([...git("diff", "--no-renames", "--name-only", `${base}...HEAD`), ...git("diff", "--no-renames", "--name-only", "HEAD"), ...git("ls-files", "--others", "--exclude-standard")])];
  const wrong = changed.filter((f) => ownerOf(f) !== person);
  if (wrong.length) {
    console.error(`${branch} changed files owned by someone else:\n${wrong.map((f) => `  ${f} (${ownerOf(f)})`).join("\n")}`);
    process.exit(1);
  }
}
console.log(`Owners OK: ${files.length} files${person ? `, branch ${branch}` : ""}`);
