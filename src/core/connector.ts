import { z } from "zod";

export const serviceSchema = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const field = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,63}$/)
  .refine(s => !Object.hasOwn(Object.prototype,s) && !/^(prototype|error|errors)$/i.test(s));
const routeId = z.string().max(220).regex(/^[a-z][a-z0-9-]*:get:(?:\/[A-Za-z0-9_-]+)+$/);
export const routeSchema = z.strictObject({
  service: serviceSchema, routeId, method: z.literal("GET"),
  path: z.string().max(160).regex(/^(?:\/[A-Za-z0-9_-]+)+$/),
  fields: z.array(field).min(1).max(128), permission: z.string().min(1).max(120),
}).refine(r => r.routeId === r.service + ":get:" + r.path);
export type Route = z.infer<typeof routeSchema>;
const mapping = z.strictObject({ routeId, list: field, id: field, next: field });
export const draftSchema = z.strictObject({
  accounts: mapping, access: mapping.extend({ account: field }),
  pagination: z.literal("page"), absence: z.literal("complete_only"),
});
export type Draft = z.infer<typeof draftSchema>;
export const identifier = z.union([z.string().regex(/^[a-zA-Z0-9_-]{1,100}$/), z.int().nonnegative().transform(String)]);
export const connectorSchema = z.strictObject({
  id: z.uuid(), hash: z.string().regex(/^[a-f0-9]{64}$/), service: serviceSchema, simulated: z.boolean(),
  approved: z.boolean(), routes: z.array(routeSchema).length(2), draft: draftSchema,
  tests: z.array(z.object({name:z.string(),passed:z.boolean()})).min(1), gaps: z.array(z.string()),
  result: z.object({
    time: z.iso.datetime(), complete: z.boolean(), accounts: z.array(identifier),
    access: z.array(z.object({id:identifier,account:identifier})), gaps: z.array(z.string()),
  }).nullable(),
});
export type Connector = z.infer<typeof connectorSchema>;
export const commandSchema = z.union([
  z.strictObject({action:z.literal("draft"), service:serviceSchema}),
  z.strictObject({action:z.enum(["approve","scan"]),id:z.uuid(),hash:connectorSchema.shape.hash}),
]);
