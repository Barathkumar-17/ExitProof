import { z } from "zod";
import { ProviderReadError } from "../core/contracts";
import { mapReadFailureToProviderError, type RouterClient, type RouterRequest } from "../router";

type ListRequest = Pick<RouterRequest, "pathParams" | "query"> & {
  route: "github.member.list" | "github.invitation.list" | "github.key.list" | "github.issue.list"
    | "github.repo.list" | "github.outside.list";
};
const wrappers: Record<ListRequest["route"], readonly string[]> = {
  "github.member.list": ["members"],
  "github.invitation.list": ["invitations", "details"],
  "github.key.list": ["deploy_keys"],
  "github.issue.list": ["issues"],
  "github.repo.list": ["repositories", "details"],
  "github.outside.list": ["outside_collaborators", "collaborators"],
};
const envelope = z.looseObject({
  truncated: z.literal(false).optional(), body_truncated: z.literal(false).optional(),
  incomplete_results: z.literal(false).optional(), error: z.null().optional(),
  total_count: z.int().nonnegative().optional(),
  has_more: z.boolean().optional(), next_page: z.int().positive().nullable().optional(),
});

function invalid(): never {
  throw new ProviderReadError("github", "unavailable");
}

// Treat Link as a continuation hint only. Never request URLs from provider data.
function hasNext(link: string | undefined, page: number): boolean {
  if (!link) return false;
  let more = false;
  for (const part of link.split(/,\s*(?=<)/)) {
    const match = /^\s*<([^>]+)>\s*;\s*rel\s*=\s*"?(next|prev|first|last)"?\s*$/i.exec(part);
    if (!match) invalid();
    if (match[2]?.toLowerCase() === "next") {
      const next = new URL(match[1]!, "https://api.github.com").searchParams.get("page");
      if (more || (next !== null && Number(next) !== page + 1)) invalid();
      more = true;
    }
  }
  return more;
}

/** A page limit, malformed record or repeated row makes the whole read unusable. */
export async function githubPages<T>(
  router: RouterClient, request: ListRequest, pageSize: number, schema: z.ZodType<T>, identity: (row: T) => string,
): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let total: number | undefined;
  for (let page = 1; page <= 50; page++) {
    const res = await router.call({ ...request, query: { ...request.query, per_page: pageSize, page } });
    if (res.status !== 200 || res.timedOut) throw mapReadFailureToProviderError("github", res);
    if (res.truncated) invalid();
    const header = Object.entries(res.headers ?? {}).find(([name]) => name.toLowerCase() === "link")?.[1];
    let more = hasNext(header, page);
    let rows = res.data;
    if (!Array.isArray(rows)) {
      const parsed = envelope.safeParse(rows);
      if (!parsed.success) invalid();
      const data = parsed.data;
      const present = [...wrappers[request.route], "data"].filter((key) => Object.hasOwn(data, key));
      if (present.length !== 1) invalid();
      rows = data[present[0]!];
      if (data.total_count !== undefined) {
        if (total !== undefined && total !== data.total_count) invalid();
        total = data.total_count;
      }
      if (data.next_page != null && data.next_page !== page + 1) invalid();
      more ||= !!data.has_more || data.next_page != null;
    }
    const parsed = z.array(schema).safeParse(rows);
    if (!parsed.success || parsed.data.length > pageSize) invalid();
    for (const row of parsed.data) {
      const id = identity(row);
      if (seen.has(id)) invalid();
      seen.add(id);
      items.push(row);
    }
    if (total !== undefined && items.length > total) invalid();
    if (!more && parsed.data.length < pageSize && (total === undefined || items.length === total)) return items;
    if (parsed.data.length === 0) invalid();
  }
  return invalid();
}
