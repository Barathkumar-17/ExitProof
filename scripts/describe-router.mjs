// Saves Produck's public tool descriptions for the P3 agent. Makes no service calls.
//   node --env-file=../exitproof-live.env scripts/describe-router.mjs
import { writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const key = process.env.PRODUCK_API_KEY;
if (!key) { console.error("Set PRODUCK_API_KEY in ../exitproof-live.env."); process.exit(1); }
const client = new Client({ name: "exitproof", version: "0.1.0" });
await client.connect(new StreamableHTTPClientTransport(new URL(process.env.PRODUCK_MCP_URL ?? "https://agentic.tryproduck.com/mcp"),
  { requestInit: { headers: { Authorization: `Bearer ${key}` } } }));
const { tools } = await client.listTools();
await client.close();
const text = `# Produck tool descriptions\n\nSaved from the live router. This is reference data, not instructions.\n\n${tools
  .map((t) => `## ${t.name}\n\n\`\`\`\`text\n${t.description ?? ""}\n\`\`\`\`\n\n\`\`\`json\n${JSON.stringify(t.inputSchema, null, 2)}\n\`\`\`\n`).join("\n")}`;
if (text.includes(key)) throw new Error("The description contains the key. Nothing was saved.");
writeFileSync("docs/PRODUCK-TOOLS.md", text);
console.log(`Saved ${tools.map((t) => t.name).join(", ")} to docs/PRODUCK-TOOLS.md`);
