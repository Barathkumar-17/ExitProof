import { z } from "zod";
import {
  ProviderReadError,
  type ConnectionCheck,
  type DiscoveredItem,
  type DiscoveryInput,
  type IdentityMatch,
  type Observation,
  type Person,
  type ProviderAdapter,
  type Target,
  type WriteOutcome,
} from "../core/contracts";
import { mapReadFailureToProviderError, mapReadOutcome, mapWriteOutcome, type RouterClient } from "../router";

const MAX_PAGES = 50;
const SESSION_PAGE_SIZE = 100;

const emailAddressSchema = z.object({
  email_address: z.string().min(1),
});
const clerkUserSchema = z.object({
  id: z.string().min(1),
  banned: z.boolean(),
  email_addresses: z.array(emailAddressSchema).optional(),
  primary_email_address_id: z.string().nullable().optional(),
});
const clerkSessionSchema = z.object({
  id: z.string().min(1),
  status: z.string().optional(),
});

function parseList<T>(raw: unknown, itemSchema: z.ZodType<T>): T[] | null {
  if (Array.isArray(raw)) {
    const parsed = z.array(itemSchema).safeParse(raw);
    return parsed.success ? parsed.data : null;
  }
  if (raw && typeof raw === "object" && "data" in raw) {
    const parsed = z.array(itemSchema).safeParse((raw as { data: unknown }).data);
    return parsed.success ? parsed.data : null;
  }
  return null;
}

function hasExactEmail(user: z.infer<typeof clerkUserSchema>, targetEmail: string): string | null {
  const normalized = targetEmail.trim().toLowerCase();
  for (const entry of user.email_addresses ?? []) {
    if (entry.email_address.trim().toLowerCase() === normalized) {
      return entry.email_address;
    }
  }
  return null;
}

/**
 * Adapter for the separate TARGET Clerk instance connected in Produck
 * (never the Clerk instance used for ExitProof admin sign-in).
 */
export function createClerkAdapter(router: RouterClient): ProviderAdapter {
  return {
    provider: "clerk",

    async checkConnection(): Promise<ConnectionCheck> {
      const res = await router.call({ route: "clerk.user.list", query: { limit: 1 } });
      if (res.status < 200 || res.status >= 300) {
        throw mapReadFailureToProviderError("clerk", res);
      }
      if (res.truncated) throw new ProviderReadError("clerk", "unavailable");
      const list = parseList(res.data, clerkUserSchema);
      if (!list) throw new ProviderReadError("clerk", "unavailable");
      return {
        connectedUserId: "instance",
        connectedLabel: "Clerk target instance",
        isAdmin: true,
      };
    },

    async findPerson(person: Person): Promise<IdentityMatch[]> {
      const email = person.email.trim();
      if (!email) return [];
      const res = await router.call({
        route: "clerk.user.list",
        query: { email_address: email, limit: 10 },
      });
      if (res.status < 200 || res.status >= 300) {
        throw mapReadFailureToProviderError("clerk", res);
      }
      if (res.truncated) throw new ProviderReadError("clerk", "unavailable");
      const users = parseList(res.data, clerkUserSchema);
      if (!users) throw new ProviderReadError("clerk", "unavailable");
      const matches: IdentityMatch[] = [];
      const seen = new Set<string>();
      for (const user of users) {
        if (seen.has(user.id)) continue;
        const matchedEmail = hasExactEmail(user, email);
        if (matchedEmail) {
          seen.add(user.id);
          matches.push({
            providerUserId: user.id,
            label: matchedEmail,
            confidence: "exact",
            method: "email",
          });
        }
      }
      return matches;
    },

    async discover(input: DiscoveryInput): Promise<DiscoveredItem[]> {
      const res = await router.call({
        route: "clerk.user.get",
        pathParams: { user_id: input.leaverId },
      });
      if (res.status === 404) {
        return [];
      }
      if (res.status < 200 || res.status >= 300) {
        throw mapReadFailureToProviderError("clerk", res);
      }
      if (res.truncated) throw new ProviderReadError("clerk", "unavailable");
      const parsed = clerkUserSchema.safeParse(res.data);
      if (!parsed.success) throw new ProviderReadError("clerk", "unavailable");
      const label = parsed.data.email_addresses?.[0]?.email_address ?? parsed.data.id;
      return [
        {
          kind: "account",
          externalId: parsed.data.id,
          label: `Clerk account (${label})`,
          ownership: "leaver",
          originalOwner: parsed.data.id,
          lastUsedAt: null,
          warnings: [],
          blocker: null,
          target: { actionId: "CL1", params: { userId: parsed.data.id } },
        },
      ];
    },

    async observe(target: Target): Promise<Observation> {
      if (target.actionId !== "CL1") {
        return { kind: "inconclusive", reason: `unsupported_action_${target.actionId}` };
      }
      try {
        const userRes = await router.call({
          route: "clerk.user.get",
          pathParams: { user_id: target.params.userId },
        });
        if (userRes.status < 200 || userRes.status >= 300) {
          return mapReadOutcome(userRes);
        }
        if (userRes.truncated) return { kind: "inconclusive", reason: "response_truncated" };
        const user = clerkUserSchema.safeParse(userRes.data);
        if (!user.success) return { kind: "inconclusive", reason: "invalid_user_response" };

        let activeCount = 0;
        let complete = false;
        for (let page = 0; page < MAX_PAGES; page++) {
          const sessRes = await router.call({
            route: "clerk.session.list",
            query: { user_id: target.params.userId, status: "active", limit: SESSION_PAGE_SIZE, offset: page * SESSION_PAGE_SIZE },
          });
          if (sessRes.status < 200 || sessRes.status >= 300) {
            return mapReadOutcome(sessRes);
          }
          if (sessRes.truncated) return { kind: "inconclusive", reason: "response_truncated" };
          const sessions = parseList(sessRes.data, clerkSessionSchema);
          if (!sessions) return { kind: "inconclusive", reason: "invalid_sessions_response" };
          activeCount += sessions.filter((s) => !s.status || s.status === "active").length;
          if (sessions.length < SESSION_PAGE_SIZE) {
            complete = true;
            break;
          }
        }
        if (!complete) return { kind: "inconclusive", reason: "pagination_limit_reached" };

        if (user.data.banned && activeCount === 0) {
          return { kind: "at_target", evidence: "User is banned and has 0 active sessions." };
        }
        return {
          kind: "not_at_target",
          evidence: `User banned=${user.data.banned}, active sessions=${activeCount}.`,
        };
      } catch {
        return { kind: "inconclusive", reason: "router_error" };
      }
    },

    async apply(target: Target): Promise<WriteOutcome> {
      if (target.actionId !== "CL1") return { kind: "rejected" };
      try {
        const res = await router.call({
          route: "clerk.user.ban",
          pathParams: { user_id: target.params.userId },
        });
        return mapWriteOutcome(res);
      } catch {
        return { kind: "uncertain" };
      }
    },
  };
}
