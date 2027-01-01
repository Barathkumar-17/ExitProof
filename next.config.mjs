export default {
  serverExternalPackages: ["pg"],
  output: "standalone",
  // The Docker demo runs the dev server, and its badge would sit on the page.
  devIndicators: false,
  // The Docker demo runs the dev server on 0.0.0.0 and is opened as 127.0.0.1.
  allowedDevOrigins: ["127.0.0.1"],
  // Both settings stop Next.js from adding or editing files in the repository.
  agentRules: false,
  experimental: { agentUpgrade: false },
};
