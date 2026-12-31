import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  AppError, approvePlanSchema, caseViewSchema, createCaseSchema, createPlanSchema, resumeSchema,
  type CaseService, type CreateCase, type WriteOptions,
} from "../core/api";
import type { Provider } from "../core/contracts";
import { transaction, type Database, type SqlClient } from "../db/pool";
import { listCases, readCase, readReport } from "./case-views";
import { approve, savePlan } from "./plan-store";
import * as transitions from "./transitions";

function input<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new AppError("INVALID_INPUT", "Check the supplied fields.");
  return parsed.data;
}

function record(id: string) {
  if (!z.uuid().safeParse(id).success) throw new AppError("NOT_FOUND", "Record not found.");
  return id;
}

export class DatabaseCaseService implements CaseService {
  constructor(private readonly db: Database) {}

  private read<T>(work: (tx: SqlClient) => Promise<T>) {
    return transaction(this.db, async tx => {
      await tx.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY");
      return work(tx);
    });
  }
  list() { return this.read(listCases); }
  get(id: string) { return this.read(tx => readCase(tx, record(id))); }
  report(id: string) { return this.read(tx => readReport(tx, record(id))); }

  private write(type: string, options: WriteOptions, details: object,
    work: (tx: SqlClient, actor: string) => Promise<string>, body?: object) {
    return transaction(this.db, async tx => {
      const actor = input(z.email(), options.actor.email);
      const key = body && input(z.string().trim().min(1), options.idempotencyKey);
      const hash = createHash("sha256").update(JSON.stringify({ type, body })).digest("hex");
      if (key) {
        // Lock even the first request, before there is a response row to lock.
        await tx.query("SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))", [actor, key]);
        const saved = await tx.query("SELECT request_hash,response FROM idempotency_keys WHERE actor=$1 AND key=$2",
          [actor, key]);
        const prior = saved.rows[0];
        if (prior) {
          if (prior.request_hash !== hash) throw new AppError("INVALID_INPUT", "This request key was already used.");
          return caseViewSchema.parse(prior.response);
        }
      }
      const id = await work(tx, actor);
      await tx.query("INSERT INTO events(id,case_id,type,actor,details) VALUES($1,$2,$3,$4,$5)",
        [randomUUID(), id, type, actor, JSON.stringify(details)]);
      const result = await readCase(tx, id);
      if (key) {
        await tx.query("INSERT INTO idempotency_keys(actor,key,request_hash,response) VALUES($1,$2,$3,$4)",
          [actor, key, hash, JSON.stringify(result)]);
      }
      return result;
    });
  }

  async create(data: CreateCase, options: WriteOptions) {
    const body = input(createCaseSchema, data);
    return this.write("case.created", options, {}, async (tx, actor) => {
      const id = randomUUID();
      await tx.query("INSERT INTO cases(id,leaver,successor,created_by) VALUES($1,$2,$3,$4)",
        [id, JSON.stringify(body.leaver), JSON.stringify(body.successor), actor]);
      return id;
    }, body);
  }
  discover(id: string, options: WriteOptions) {
    return this.write("discovery.requested", options, {}, tx => transitions.discover(tx, record(id)));
  }
  confirmIdentity(id: string, options: WriteOptions) {
    return this.write("identity.confirmed", options, { identityId: id },
      (tx, actor) => transitions.confirm(tx, record(id), actor));
  }
  createPlan(id: string, selectedKeyIds: string[], options: WriteOptions) {
    return this.write("plan.created", options, {}, async tx => {
      await savePlan(tx, record(id), input(createPlanSchema, { selectedKeyIds }).selectedKeyIds);
      return id;
    });
  }
  async approvePlan(planId: string, planHash: string, options: WriteOptions) {
    const body = { planId: record(planId), ...input(approvePlanSchema, { planHash }) };
    return this.write("plan.approved", options, body, (tx, actor) => approve(tx, planId, planHash, actor), body);
  }
  resume(id: string, provider: Provider, options: WriteOptions) {
    return this.write("service.resumed", options, { provider },
      tx => transitions.resume(tx, record(id), input(resumeSchema, { provider }).provider));
  }
  skip(id: string, options: WriteOptions) {
    return this.write("step.skipped", options, { stepId: id }, tx => transitions.skip(tx, record(id)));
  }
  verify(id: string, options: WriteOptions) {
    return this.write("verification.requested", options, {}, tx => transitions.verify(tx, record(id)));
  }
}
