// Saves connector drafts, binds an admin's approval to one exact version, and runs approved read-only scans.
import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { draftConnector } from "../ai/connector";
import { AppError, type Actor } from "../core/api";
import { connectorSchema, type Connector, type Draft, type Route } from "../core/connector";
import { transaction, type Database, type SqlClient } from "../db/pool";
import { ATLAS_EXAMPLE, CONNECTOR_INTERPRETER_VERSION, createAtlasExampleReader, runConnectorChecks, runConnectorScan,
  validateProduckMcpUrl, type ConnectorReader } from "../providers";
import { connectorRouter } from "../router";
import { sharedPool } from "./index";

export type ConnectorSource = {
  search(service: string): Promise<Route[]>;
  draft(service: string, routes: Route[]): Promise<Draft>;
  reader: ConnectorReader;
  close(): Promise<void>;
};
type Setup = { db: Database | null; simulated: boolean; open: () => ConnectorSource; memory?: ConnectorRow[]; interpreter?: string };

// `readStarted` orders overlapping scans. It is saved with the version and never sent to the browser.
const recordSchema = connectorSchema.omit({ id: true, simulated: true, approved: true }).extend({ readStarted: z.int().optional() });
const rowSchema = z.object({
  id: z.uuid(), simulated: z.boolean(), record: recordSchema,
  created_at: z.coerce.date(), approved_by: z.string().nullable(), approved_at: z.coerce.date().nullable(),
});
export type ConnectorRow = z.infer<typeof rowSchema>;
type Ref = Pick<Connector, "id" | "hash">;

const limits = (service: string) => [
  "The checks use made-up replies. They do not prove that the right lists and fields were chosen. Check them before you approve.",
  `Only the two lists shown are read. Any other access in ${service} is not covered.`,
];
const sampleLimit = "Simulated. The mapping is a fixed example. No AI model wrote it.";

/** Keys are sorted because Postgres does not keep their order. */
function stable(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stable);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : 1).map(([key, v]) => [key, stable(v)]));
}

/** Everything an approval covers. Routes carry their fields and permissions. */
export function connectorDigest(version: { service: string; simulated: boolean; routes: Route[]; draft: Draft; interpreter: string }): string {
  const { service, simulated, routes, draft, interpreter } = version;
  return createHash("sha256").update(JSON.stringify(stable({ service, mode: simulated ? "simulated" : "live", routes, draft, interpreter }))).digest("hex");
}

/** Without a database, one change at a time for each saved list, as the advisory lock does with one. */
const queues = new WeakMap<ConnectorRow[], Promise<unknown>>();

const changed = (service: string) => new AppError("PLAN_CHANGED", `The ${service} connector changed. Review the latest version, or draft it again.`);

export class Connectors {
  private readonly memory: ConnectorRow[];
  private readonly interpreter: string;
  constructor(private readonly setup: Setup) {
    this.memory = setup.memory ?? [];
    this.interpreter = setup.interpreter ?? CONNECTOR_INTERPRETER_VERSION;
  }

  /** The latest version of each service. Older versions stay saved but cannot be used. */
  async list(): Promise<{ items: Connector[]; simulated: boolean }> {
    const latest = new Map<string, ConnectorRow>();
    for (const row of await this.atomically(tx => this.rows(tx))) {
      if (!latest.has(row.record.service)) latest.set(row.record.service, row);
    }
    return { items: [...latest.values()].map(row => this.view(row)), simulated: this.setup.simulated };
  }

  async draft(service: string): Promise<Connector> {
    return this.withSource(async source => {
      const found = await this.search(source, service);
      if (found.length < 2) throw new AppError("INVALID_STATE", `No two readable lists were found for ${service}.`);
      const draft = await source.draft(service, found);
      const routes = [draft.accounts, draft.access].flatMap(({ routeId }) => found.find(route => route.routeId === routeId) ?? []);
      const { simulated } = this.setup;
      const record = recordSchema.safeParse({
        service, routes, draft, result: null,
        hash: connectorDigest({ service, simulated, routes, draft, interpreter: this.interpreter }),
        tests: await runConnectorChecks(service, routes, draft),
        gaps: [...limits(service), ...(simulated ? [sampleLimit] : [])],
      });
      if (!record.success) throw new AppError("INVALID_STATE", "No valid connector draft was returned. Draft it again.");
      return this.atomically(async tx => {
        await this.lock(service, tx);
        const newest = (await this.rows(tx)).find(row => row.record.service === service);
        // Strictly later than the version it replaces, whatever the clock says.
        const createdAt = new Date(Math.max(Date.now(), (newest?.created_at.getTime() ?? 0) + 1));
        const row: ConnectorRow = { id: randomUUID(), simulated, record: record.data, created_at: createdAt, approved_by: null, approved_at: null };
        if (tx) await tx.query("INSERT INTO scan_connectors(id,simulated,record,created_at) VALUES ($1,$2,$3,$4)",
          [row.id, row.simulated, JSON.stringify(row.record), createdAt.toISOString()]);
        else this.memory.unshift(row);
        return this.view(row);
      });
    });
  }

  async approve(ref: Ref, actor: Actor): Promise<Connector> {
    const { record } = await this.atomically(tx => this.current(ref, tx));
    await this.withSource(source => this.revalidate(record, source));
    return this.atomically(async tx => {
      await this.lock(record.service, tx);
      const row = await this.current(ref, tx);
      // A repeated approval keeps the first person and time.
      return this.view(row.approved_at ? row : await this.save({ ...row, approved_by: actor.email, approved_at: new Date() }, tx));
    });
  }

  async scan(ref: Ref): Promise<Connector> {
    const { record, approved_at } = await this.atomically(tx => this.current(ref, tx));
    if (!approved_at) throw new AppError("INVALID_STATE", "An admin must approve this connector before it can read anything.");
    const { result, readStarted } = await this.withSource(async source => {
      await this.revalidate(record, source);
      const readStarted = Date.now();
      return { readStarted, result: await runConnectorScan(source.reader, record.service, record.routes, record.draft) };
    });
    return this.atomically(async tx => {
      await this.lock(record.service, tx);
      const row = await this.current(ref, tx);
      // A scan that began later has already saved what it saw. Older reads never replace it.
      if ((row.record.readStarted ?? 0) > readStarted) return this.view(row);
      return this.view(await this.save({ ...row, record: { ...row.record, result, readStarted } }, tx));
    });
  }

  /** Runs the checks again and confirms the service still offers the same routes, fields and permissions. */
  private async revalidate(record: ConnectorRow["record"], source: ConnectorSource): Promise<void> {
    const tests = [...record.tests, ...await runConnectorChecks(record.service, record.routes, record.draft)];
    if (tests.some(check => !check.passed)) throw new AppError("INVALID_STATE", "This draft failed its checks, so it cannot be used.");
    const offered = await this.search(source, record.service);
    for (const route of record.routes) {
      if (!isDeepStrictEqual(offered.find(o => o.routeId === route.routeId), route)) throw changed(record.service);
    }
  }

  private async search(source: ConnectorSource, service: string): Promise<Route[]> {
    try { return await source.search(service); }
    catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError("INVALID_STATE", `Could not look up ${service}. Nothing was approved or read. Try again.`);
    }
  }

  /** Finds the named version and refuses it unless it is the latest, unaltered one. */
  private async current({ id, hash }: Ref, tx?: SqlClient): Promise<ConnectorRow> {
    const rows = await this.rows(tx);
    const row = rows.find(r => r.id === id);
    if (!row) throw new AppError("NOT_FOUND", "Connector not found.");
    const latest = rows.find(r => r.record.service === row.record.service);
    if (latest?.id !== id || row.record.hash !== hash || this.digest(row) !== hash) throw changed(row.record.service);
    return row;
  }

  private digest({ simulated, record }: ConnectorRow): string {
    return connectorDigest({ ...record, simulated, interpreter: this.interpreter });
  }

  /** An approval counts only while the saved version still matches its digest. */
  private view(row: ConnectorRow): Connector {
    const { id, simulated } = row, { readStarted: _, ...record } = row.record, intact = this.digest(row) === record.hash;
    return connectorSchema.parse({ ...record, id, simulated, approved: intact && !!row.approved_at,
      tests: intact ? record.tests : [...record.tests, { name: "Matches this version of ExitProof", passed: false }] });
  }

  /** Newest first, and never from the other mode. */
  private async rows(tx?: SqlClient): Promise<ConnectorRow[]> {
    if (!tx) return this.memory.filter(row => row.simulated === this.setup.simulated);
    const { rows } = await tx.query("SELECT * FROM scan_connectors WHERE simulated=$1 ORDER BY created_at DESC, id", [this.setup.simulated]);
    return rowSchema.array().parse(rows);
  }

  private async save(row: ConnectorRow, tx?: SqlClient): Promise<ConnectorRow> {
    if (tx) await tx.query("UPDATE scan_connectors SET record=$2, approved_by=$3, approved_at=$4 WHERE id=$1",
      [row.id, JSON.stringify(row.record), row.approved_by, row.approved_at?.toISOString() ?? null]);
    else this.memory[this.memory.findIndex(r => r.id === row.id)] = row;
    return row;
  }

  private atomically<T>(work: (tx?: SqlClient) => Promise<T>): Promise<T> {
    if (this.setup.db) return transaction(this.setup.db, work);
    const next = (queues.get(this.memory) ?? Promise.resolve()).then(() => work());
    queues.set(this.memory, next.catch(() => undefined));
    return next;
  }

  private async lock(service: string, tx?: SqlClient): Promise<void> {
    await tx?.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`connector:${this.setup.simulated}:${service}`]);
  }

  private async withSource<T>(work: (source: ConnectorSource) => Promise<T>): Promise<T> {
    const source = this.setup.open();
    try { return await work(source); }
    finally { await source.close().catch(() => undefined); }
  }
}

/** The atlas example. It uses no AI model and no network. */
export function simulatedSource(): ConnectorSource {
  return {
    async search(service) {
      if (service !== ATLAS_EXAMPLE.service) throw new AppError("INVALID_INPUT", "Simulated mode has one sample service. Type Atlas.");
      return [...ATLAS_EXAMPLE.routes];
    },
    draft: async () => ATLAS_EXAMPLE.draft,
    reader: createAtlasExampleReader(),
    close: async () => undefined,
  };
}

function liveSource(env: NodeJS.ProcessEnv): ConnectorSource {
  const url = env.PRODUCK_MCP_URL?.trim();
  const router = connectorRouter({ apiKey: env.PRODUCK_API_KEY, ...(url && { url: validateProduckMcpUrl(url) }) });
  return { search: service => router.search(service), draft: (service, routes) => draftConnector(service, routes, { env }), reader: router, close: () => router.close() };
}

const shared = globalThis as typeof globalThis & { exitproofConnectors?: ConnectorRow[] };

export function connectorService(env: NodeJS.ProcessEnv = process.env): Connectors {
  const live = env.PROVIDER_MODE === "live";
  if (env.DATA_MODE === "fixture" && !live) {
    return new Connectors({ db: null, simulated: true, open: simulatedSource, memory: shared.exitproofConnectors ??= [] });
  }
  if (env.DATA_MODE !== "database") throw new AppError("INVALID_STATE", "Use database mode for live connectors.");
  return new Connectors({ db: sharedPool(), simulated: !live, open: live ? () => liveSource(env) : simulatedSource });
}
