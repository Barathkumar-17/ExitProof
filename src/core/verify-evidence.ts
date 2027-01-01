import { readFileSync } from "node:fs";
import { verifyEvidence } from "./evidence";

const [file, publicKey] = process.argv.slice(2);
if (!file || !publicKey || process.argv.length !== 4) {
  console.error("Usage: npm run evidence:verify -- evidence.json trusted-public.pem");
  process.exitCode = 2;
} else {
  try {
    const result = verifyEvidence(JSON.parse(readFileSync(file, "utf8")), readFileSync(publicKey, "utf8"));
    console.log("Verified Ed25519 signature and event chain.", result.eventCount, "events.", result.finalHash);
  } catch {
    console.error("Verification failed. Check the signed package and independently trusted Ed25519 public key.");
    process.exitCode = 1;
  }
}
