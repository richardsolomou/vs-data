import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Ajv2020 } from "ajv/dist/2020.js";
import suiteSchema from "./suite.v1.schema.json" with { type: "json" };
import { resolve, type Release } from "../catalogue-identity/resolve.ts";
import type { CatalogueRecord } from "../catalogue-releases/catalogue.ts";
import { lookupPoints } from "../points/lookup.ts";
import type { PointsSnapshot } from "../points/snapshot.ts";
import { validateDefinitions } from "../roster-definitions/definitions.ts";
import { checkRoster } from "../roster-definitions/roster.ts";
import { runConformance, type Implementation, type Suite } from "./suite.ts";

const checkSuite = new Ajv2020({ allErrors: true, allowUnionTypes: true }).compile<Suite>(suiteSchema);

const json = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

/** VS Data's own answers, from an unpacked release or the release input it is built from, which file records alike. */
export function referenceImplementation(dir: string): Implementation & { identity: Release } {
  const records = (category: string) =>
    readdirSync(join(dir, "records", category), { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile())
      .map((file) => json(join(file.parentPath, file.name)) as CatalogueRecord);
  const identity = json(join(dir, "identity.json")) as Release;
  const snapshots = new Map(records("points").map((record) => [record.id, record.data as PointsSnapshot]));
  const snapshot = (id: string) => {
    const found = snapshots.get(id);
    if (!found) throw new Error(`${dir} has no points snapshot ${id}`);
    return found;
  };
  const result = validateDefinitions(identity, records("rosters"));
  if (!result.ok) throw new Error(`${dir}: ${result.errors.slice(0, 5).join("\n")}`);
  const { definitions } = result;
  return {
    identity,
    roster({ roster, points }) {
      const problems = checkRoster(definitions, roster, { points: snapshot(points) });
      return { legal: problems.length === 0, problems };
    },
    points({ snapshot: id, ref }) {
      const found = lookupPoints(snapshot(id), ref);
      return found.ok ? { points: found.points } : { miss: found.reason };
    },
    redirect({ ref }) {
      const found = resolve(identity, ref);
      const entries = found.status === "retired" ? found.replacedBy : found.status === "current" || found.status === "aliased" ? [found.entry] : [];
      return { status: found.status, ids: entries.map(({ id }) => id) };
    },
  };
}

/** Why a line's suite can't ship with the release at `dir`: a malformed suite, or an answer VS Data's own code doesn't give. */
export function suiteErrors(value: unknown, line: string, dir: string): string[] {
  if (!checkSuite(value)) return (checkSuite.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`);
  const reference = referenceImplementation(dir);
  const { edition, update } = reference.identity.rulesVersion;
  const errors: string[] = [];
  if (value.line !== line) errors.push(`/line must be ${line}`);
  if (value.rulesVersion.edition !== edition || value.rulesVersion.update !== update) errors.push(`/rulesVersion must be ${edition} ${update}`);
  const names = value.fixtures.map(({ name }) => name);
  for (const name of new Set(names.filter((name, i) => names.indexOf(name) !== i))) errors.push(`"${name}" names more than one fixture`);
  // Another line's suite names points snapshots this release does not have, so nothing in it can be run.
  if (errors.length > 0) return errors;
  const { failed, skipped } = runConformance(value, reference);
  for (const { kind, name } of skipped) errors.push(`${kind} "${name}" was not run`);
  for (const { kind, name, expected, actual } of failed) errors.push(`${kind} "${name}" expects ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  return errors;
}
