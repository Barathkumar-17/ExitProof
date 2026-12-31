// Restores ONLY the explicitly configured test user, repository, issues, and tasks.
// Never run against real accounts. Requires exact typed confirmation before any write.
//   node --env-file=../exitproof-live.env --import tsx scripts/demo-reset.ts
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { createProduckMcpTransport, createRouterClient, redactSecrets, type RouterClient } from "../src/router";

const githubIssueReadSchema = z.object({
  assignees: z.array(z.object({ login: z.string().min(1) })).optional(),
  assignee: z.object({ login: z.string().min(1) }).nullable().optional(),
});

export const resetTargetSchema = z.object({
  githubOwner: z.string().trim().min(1),
  githubRepo: z.string().trim().min(1),
  githubLeaver: z.string().trim().min(1),
  githubSuccessor: z.string().trim().min(1),
  githubIssueNumbers: z.array(z.string().trim().regex(/^[0-9]+$/)).default([]),
  clerkUserId: z.string().trim().startsWith("user_"),
  asanaTaskGids: z.array(z.string().trim().regex(/^[0-9]+$/)).default([]),
  asanaLeaverGid: z.string().trim().regex(/^[0-9]+$/).optional(),
  allowedGithubOwners: z.array(z.string().trim().min(1)).optional(),
  allowedClerkUserIds: z.array(z.string().trim().min(1)).optional(),
  allowedAsanaTaskGids: z.array(z.string().trim().min(1)).optional(),
});

export type ResetConfig = z.infer<typeof resetTargetSchema>;

export type PlannedResetAction = Readonly<{
  service: "github" | "clerk" | "asana";
  description: string;
  run: () => Promise<void>;
}>;

export type ResetIo = Readonly<{
  log(line: string): void;
  prompt(question: string): Promise<string>;
}>;

export function assertAllowedTarget(config: ResetConfig): void {
  if (config.githubLeaver.toLowerCase() === config.githubSuccessor.toLowerCase()) {
    throw new Error("Refusing reset: leaver and successor GitHub usernames must differ.");
  }
  if (config.allowedGithubOwners && !config.allowedGithubOwners.includes(config.githubOwner)) {
    throw new Error(`Refusing reset: GitHub org "${config.githubOwner}" is not in the allowed test list.`);
  }
  if (config.allowedClerkUserIds && !config.allowedClerkUserIds.includes(config.clerkUserId)) {
    throw new Error(`Refusing reset: Clerk user "${config.clerkUserId}" is not in the allowed test list.`);
  }
  if (config.allowedAsanaTaskGids) {
    for (const taskGid of config.asanaTaskGids) {
      if (!config.allowedAsanaTaskGids.includes(taskGid)) {
        throw new Error(`Refusing reset: Asana task "${taskGid}" is not in the allowed test list.`);
      }
    }
  }
  if (config.asanaTaskGids.length > 0 && !config.asanaLeaverGid) {
    throw new Error("Refusing reset: ASANA_LEAVER_GID is required to restore Asana tasks.");
  }
}

export function buildResetPlan(router: RouterClient, config: ResetConfig): PlannedResetAction[] {
  const uniqueIssues = [...new Set(config.githubIssueNumbers)];
  const uniqueTasks = [...new Set(config.asanaTaskGids)];
  const actions: PlannedResetAction[] = [
    {
      service: "clerk",
      description: `Unban Clerk target test user ${config.clerkUserId}`,
      async run() {
        const res = await router.call({
          route: "clerk.user.unban",
          pathParams: { user_id: config.clerkUserId },
        });
        if (res.status < 200 || res.status >= 300) {
          throw new Error(`Clerk unban failed with status ${res.status}.`);
        }
      },
    },
  ];

  for (const issueNumber of uniqueIssues) {
    actions.push({
      service: "github",
      description: `Reassign ${config.githubOwner}/${config.githubRepo}#${issueNumber} to ${config.githubLeaver}`,
      async run() {
        const addRes = await router.call({
          route: "github.issue.assign",
          pathParams: { owner: config.githubOwner, repo: config.githubRepo, issue_number: issueNumber },
          body: { assignees: [config.githubLeaver] },
        });
        if (addRes.status < 200 || addRes.status >= 300) {
          throw new Error(`GitHub assign on #${issueNumber} failed with status ${addRes.status}.`);
        }
        // Confirm leaver is actually assigned before removing successor.
        const readRes = await router.call({
          route: "github.issue.get",
          pathParams: { owner: config.githubOwner, repo: config.githubRepo, issue_number: issueNumber },
        });
        if (readRes.status < 200 || readRes.status >= 300 || readRes.truncated) {
          throw new Error(`GitHub read-back on #${issueNumber} failed before removing successor.`);
        }
        const parsed = githubIssueReadSchema.safeParse(readRes.data);
        if (!parsed.success) {
          throw new Error(`GitHub read-back on #${issueNumber} returned unexpected data.`);
        }
        const logins = new Set((parsed.data.assignees ?? []).map((a) => a.login.toLowerCase()));
        if (parsed.data.assignee?.login) logins.add(parsed.data.assignee.login.toLowerCase());
        if (!logins.has(config.githubLeaver.toLowerCase())) {
          throw new Error(`GitHub did not apply assignee "${config.githubLeaver}" on #${issueNumber}; successor kept.`);
        }
        const remRes = await router.call({
          route: "github.issue.unassign",
          pathParams: { owner: config.githubOwner, repo: config.githubRepo, issue_number: issueNumber },
          body: { assignees: [config.githubSuccessor] },
        });
        if (remRes.status < 200 || remRes.status >= 300) {
          throw new Error(`GitHub unassign on #${issueNumber} failed with status ${remRes.status}.`);
        }
      },
    });
  }

  if (config.asanaLeaverGid) {
    const leaverGid = config.asanaLeaverGid;
    for (const taskGid of uniqueTasks) {
      actions.push({
        service: "asana",
        description: `Reassign Asana task ${taskGid} to ${leaverGid}`,
        async run() {
          const res = await router.call({
            route: "asana.task.update",
            pathParams: { task_gid: taskGid },
            body: { data: { assignee: leaverGid } },
          });
          if (res.status < 200 || res.status >= 300) {
            throw new Error(`Asana task update on ${taskGid} failed with status ${res.status}.`);
          }
        },
      });
    }
  }

  return actions;
}

export function manualSteps(config: ResetConfig): string[] {
  return [
    `GitHub: Re-invite ${config.githubLeaver} to org "${config.githubOwner}" if removed.`,
    `GitHub: Restore Admin role on "${config.githubOwner}/${config.githubRepo}" (not org Owner).`,
    `GitHub: Have ${config.githubLeaver} add a fresh test deploy key if deleted.`,
    `Asana: Re-invite the test leaver to the test workspace and shared project if removed.`,
  ];
}

export async function runDemoReset(
  router: RouterClient,
  rawConfig: ResetConfig,
  io: ResetIo,
  options: { dryRun?: boolean } = {},
): Promise<{ executed: number; cancelled: boolean; dryRun?: boolean }> {
  const config = resetTargetSchema.parse(rawConfig);
  assertAllowedTarget(config);
  const plan = buildResetPlan(router, config);

  io.log("Planned automated reset actions:");
  for (const [index, step] of plan.entries()) {
    io.log(`  ${index + 1}. [${step.service}] ${step.description}`);
  }
  io.log("\nManual steps required after automated reset:");
  for (const line of manualSteps(config)) {
    io.log(`  - ${line}`);
  }

  if (options.dryRun) {
    io.log("\nDry run complete. No changes were made.");
    return { executed: 0, cancelled: false, dryRun: true };
  }

  const expected = `RESET ${config.githubOwner}/${config.githubRepo}`;
  const answer = (await io.prompt(`\nType "${expected}" to run these writes: `)).trim();
  if (answer !== expected) {
    io.log("Reset cancelled. No changes were made.");
    return { executed: 0, cancelled: true };
  }

  for (const step of plan) {
    await step.run();
    io.log(`DONE  [${step.service}] ${step.description}`);
  }
  return { executed: plan.length, cancelled: false };
}

function splitList(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(",").map((s) => s.trim()).filter(Boolean);
}

async function main(): Promise<void> {
  const apiKey = process.env.PRODUCK_API_KEY?.trim() ?? "";
  if (!apiKey) {
    console.error("Set PRODUCK_API_KEY in ../exitproof-live.env first.");
    process.exit(1);
  }
  const owner = process.env.GITHUB_OWNER?.trim() ?? "";
  const repo = process.env.GITHUB_REPO?.trim() ?? "";
  const clerkUserId = process.env.CLERK_TEST_USER_ID?.trim() ?? "";
  const config: ResetConfig = {
    githubOwner: owner,
    githubRepo: repo,
    githubLeaver: process.env.GITHUB_LEAVER?.trim() ?? "",
    githubSuccessor: process.env.GITHUB_SUCCESSOR?.trim() ?? "",
    githubIssueNumbers: splitList(process.env.GITHUB_TEST_ISSUE_NUMBERS),
    clerkUserId,
    asanaTaskGids: splitList(process.env.ASANA_TEST_TASK_GIDS || process.env.ASANA_TEST_TASK_GID),
    asanaLeaverGid: process.env.ASANA_LEAVER_GID?.trim() || undefined,
    allowedGithubOwners: owner ? [owner] : [],
    allowedClerkUserIds: clerkUserId ? [clerkUserId] : [],
  };
  const dryRun = process.argv.includes("--dry-run");
  const transport = createProduckMcpTransport({ apiKey });
  const router = createRouterClient(transport, { secrets: [apiKey] });
  const rl = createInterface({ input: stdin, output: stdout });
  try {
    await runDemoReset(
      router,
      config,
      {
        log: (line) => console.log(line),
        prompt: (q) => rl.question(q),
      },
      { dryRun },
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(redactSecrets(message, [apiKey]));
    process.exitCode = 1;
  } finally {
    rl.close();
    await transport.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  void main();
}
