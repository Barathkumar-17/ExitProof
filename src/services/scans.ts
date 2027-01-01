import { randomUUID } from "node:crypto";
import { AppError } from "../core/api";
import { inventorySchema, personRowSchema, scanSchema, scanSummarySchema,
  type InventoryRow, type PersonRow, type Scan, type ScanSummary } from "../core/scan";
import { transaction, type Database, type SqlClient } from "../db/pool";
import { inventory } from "../providers/inventory";
import { sharedPool } from "./index";
import { compareScan } from "./findings";
import { previewRoster } from "./roster";

type Mode = Scan["mode"];
const sample = [{ name: "Sample Successor", github: "successor-gh", clerk: "user-successor", asana: "as-successor" }];
type History = { roster: PersonRow[]; scans: ScanSummary[] };
type Memory = History & { people?: Map<string, PersonRow[]>; reports: Map<string, Scan> };
const memory = globalThis as typeof globalThis & { exitproofScans?: Memory };

export class Scans {
  private readonly fixture: Memory;
  constructor(private db: Database | null, private mode: Mode,
    private read: (mode: Mode, checked: Set<string>) => Promise<InventoryRow[]>, private scope: string = mode,
    fixture?: Memory) {
    this.fixture = fixture ?? { roster: mode === "simulated" ? sample : [], scans: [], reports: new Map() };
  }

  private async history(tx: SqlClient): Promise<History> {
    await tx.query("INSERT INTO scan_rosters(scope,people) VALUES ($1,$2) ON CONFLICT DO NOTHING",
      [this.scope, JSON.stringify(this.mode === "simulated" ? sample : [])]);
    const people = await tx.query("SELECT people FROM scan_rosters WHERE scope=$1 FOR UPDATE", [this.scope]);
    const summaries = await tx.query("SELECT summary FROM access_scans WHERE scope=$1 ORDER BY seq DESC LIMIT 100", [this.scope]);
    return { roster: personRowSchema.array().parse(people.rows[0]?.people),
      scans: summaries.rows.map(r => scanSummarySchema.parse(r.summary)) };
  }

  async list(): Promise<History> {
    if (this.db) return transaction(this.db, tx => this.history(tx));
    return { roster: this.fixture.roster, scans: this.fixture.scans.slice(0, 100) };
  }

  async get(id: string, tx?: SqlClient): Promise<Scan> {
    if (!scanSchema.shape.id.safeParse(id).success) throw new AppError("NOT_FOUND", "Scan not found.");
    if (this.db && !tx) return transaction(this.db, client => this.get(id, client));
    const value = tx ? (await tx.query("SELECT report FROM access_scans WHERE id=$1 AND scope=$2", [id, this.scope])).rows[0]?.report
      : this.fixture.reports.get(id);
    if (!value) throw new AppError("NOT_FOUND", "Scan not found.");
    return scanSchema.parse(value);
  }

  async snapshotRoster(id: string): Promise<PersonRow[]> {
    if (!scanSchema.shape.id.safeParse(id).success) throw new AppError("NOT_FOUND", "Scan not found.");
    const value = this.db ? await transaction(this.db, async tx =>
      (await tx.query("SELECT people FROM access_scans WHERE id=$1 AND scope=$2", [id, this.scope])).rows[0]?.people)
      : this.fixture.people?.get(id);
    if (!value) throw new AppError("NOT_FOUND", "Scan not found.");
    return personRowSchema.array().parse(value);
  }

  async preview(csv: string) { return previewRoster(csv, (await this.list()).roster); }

  async replace(csv: string, digest: string) {
    const save = async (tx?: SqlClient) => {
      const { roster, digest: expected } = previewRoster(csv, (tx ? await this.history(tx) : this.fixture).roster);
      if (expected !== digest) throw new AppError("INVALID_STATE", "The roster changed. Preview again.");
      if (tx) await tx.query("UPDATE scan_rosters SET people=$2, updated_at=now() WHERE scope=$1", [this.scope, JSON.stringify(roster)]);
      else this.fixture.roster = roster;
      return { roster };
    };
    return this.db ? transaction(this.db, save) : save();
  }

  async run(): Promise<Scan> {
    const before = await this.list();
    if (!before.roster.length) throw new AppError("INVALID_STATE", "Import a current roster first.");
    const checked = new Set<string>();
    const rows = inventorySchema.array().parse(await this.read(this.mode, checked));
    const save = async (tx?: SqlClient) => {
      const current = tx ? await this.history(tx) : this.fixture;
      const previousId = current.scans[0]?.id ?? null;
      const previous = previousId ? await this.get(previousId, tx) : null;
      if (previousId !== (before.scans[0]?.id ?? null) || current.scans[0]?.id !== before.scans[0]?.id ||
        JSON.stringify(current.roster) !== JSON.stringify(before.roster)) {
        throw new AppError("INVALID_STATE", "The roster or scan history changed. Run a new scan.");
      }
      const createdAt = new Date().toISOString();
      const scan = scanSchema.parse({ id: randomUUID(), createdAt, previousId, mode: this.mode,
        repositories: [...checked].sort(), ...compareScan(rows, current.roster, previous, createdAt, checked) });
      const summary = scanSummarySchema.parse(scan);
      if (tx) await tx.query("INSERT INTO access_scans(id,scope,summary,report,people) VALUES ($1,$2,$3,$4,$5)",
        [scan.id, this.scope, JSON.stringify(summary), JSON.stringify(scan), JSON.stringify(current.roster)]);
      else {
        this.fixture.scans.unshift(summary);
        this.fixture.reports.set(scan.id, scan);
        (this.fixture.people ??= new Map()).set(scan.id, structuredClone(current.roster));
      }
      return scan;
    };
    return this.db ? transaction(this.db, save) : save();
  }
}

export function scanService() {
  if (process.env.DATA_MODE === "fixture" && process.env.PROVIDER_MODE !== "live") {
    return new Scans(null, "simulated", inventory, "fixture",
      memory.exitproofScans ??= { roster: sample, scans: [], reports: new Map() });
  }
  if (process.env.DATA_MODE !== "database") throw new AppError("INVALID_STATE", "Use database mode for live inventory.");
  const mode = process.env.PROVIDER_MODE === "live" ? "live" : "simulated";
  const scope = mode === "live" ? JSON.stringify([mode, process.env.GITHUB_OWNER, process.env.ASANA_PROJECT_GID]) : mode;
  return new Scans(sharedPool(), mode, inventory, scope);
}
