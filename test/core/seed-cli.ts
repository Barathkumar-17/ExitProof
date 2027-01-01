import { z } from "zod";
import { runSeed } from "./seed-runner";

const [flag, value] = process.argv.slice(2);
const n = z.coerce.number().int().min(0).max(0xffffffff).parse(value);
const start = performance.now();
if (flag === "--seed") console.log((await runSeed(n)).join("\n"));
else if (flag === "--count" && n > 0 && n <= 10000) {
  for (let seed = 1; seed <= n; seed++) await runSeed(seed);
  console.log(`${n} seeds passed in ${Math.round(performance.now() - start)} ms`);
} else throw new Error("Use --seed N or --count N");
