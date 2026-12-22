import { Ajv2020 } from "ajv/dist/2020.js";
import schema from "./release.v1.schema.json" with { type: "json" };
import type { Entry, Release } from "./resolve.ts";

export * from "./resolve.ts";

export type ReleaseValidation = { ok: true; release: Release } | { ok: false; errors: string[] };

const key = (kind: string, id: string) => `${kind}:${id}`;
const checkSchema = new Ajv2020({ allErrors: true }).compile<Release>(schema);

export function validateRelease(value: unknown): ReleaseValidation {
  if (!checkSchema(value)) {
    return { ok: false, errors: (checkSchema.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`) };
  }
  const errors = releaseErrors(value);
  return errors.length > 0 ? { ok: false, errors } : { ok: true, release: value };
}

function releaseErrors(release: Release): string[] {
  const errors: string[] = [];
  const byId = new Map<string, Entry>();
  const aliasOf = new Map<string, Entry>();

  release.entries.forEach((entry, i) => {
    const k = key(entry.kind, entry.id);
    if (byId.has(k)) errors.push(`/entries/${i} duplicates ${k}`);
    else byId.set(k, entry);
  });
  release.entries.forEach((entry, i) => {
    for (const alias of entry.aliases ?? []) {
      const k = key(entry.kind, alias);
      if (byId.has(k) || aliasOf.has(k)) errors.push(`/entries/${i} alias ${k} is already in use`);
      else aliasOf.set(k, entry);
    }
  });

  release.entries.forEach((entry, i) => {
    if (entry.absent && entry.retired) errors.push(`/entries/${i} is both absent and retired`);
    for (const id of entry.retired?.replacedBy ?? []) {
      const target = byId.get(key(entry.kind, id));
      if (!target) errors.push(`/entries/${i} is replaced by missing ${key(entry.kind, id)}`);
      else if (target.retired) errors.push(`/entries/${i} is replaced by retired ${key(entry.kind, id)}`);
      else if (target.absent) errors.push(`/entries/${i} is replaced by absent ${key(entry.kind, id)}`);
    }
    const active = !entry.retired && !entry.absent;
    for (const ref of entry.references ?? []) {
      const k = key(ref.kind, ref.id);
      const target = byId.get(k);
      if (target && target.retired && active) errors.push(`/entries/${i} refers to retired ${k}`);
      else if (target && target.absent && active) errors.push(`/entries/${i} refers to absent ${k}`);
      else if (!target && aliasOf.has(k)) errors.push(`/entries/${i} refers to alias ${k} instead of ${key(ref.kind, aliasOf.get(k)!.id)}`);
      else if (!target) errors.push(`/entries/${i} refers to missing ${k}`);
    }
  });
  return errors;
}

// Releases are oldest first; each must keep every ID and alias its predecessors published.
