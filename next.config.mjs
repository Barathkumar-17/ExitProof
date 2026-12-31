export default {
  serverExternalPackages: ["pg"],
  output: "standalone",
  // Both settings stop Next.js from editing AGENTS.md.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
