// Reading an identity release, which needs no schema: resolving an ID, a release's history and an upgrade.
// Mirrors release.v1.schema.json, which is the contract consumers rely on.
export type RulesVersion = { edition: string; update: string };
export type Ref = { kind: string; id: string };
export type Source = { title: string; page?: string; url?: string };
export type Entry = {
  kind: string;
  id: string;
  name: string;
  aliases?: string[];
  /** `sources` names the publications that retired the entry, such as the document superseding an FAQ. */
  retired?: { replacedBy: string[]; sources?: Source[] };
  /** The rules version does not have the entity, though sources for it name the entity by the entry's ID or aliases. */
  absent?: true;
  references?: Ref[];
};
export type Release = { formatVersion: 1; rulesVersion: RulesVersion; revision: number; entries: Entry[] };

export type Resolution =
  | { status: "current"; entry: Entry }
  | { status: "aliased"; entry: Entry }
  | { status: "retired"; entry: Entry; replacedBy: Entry[] }
  | { status: "absent"; entry: Entry }
  | { status: "missing" };

const key = (kind: string, id: string) => `${kind}:${id}`;
const versionName = ({ edition, update }: RulesVersion) => `${edition} ${update}`;
const sameVersion = (a: RulesVersion, b: RulesVersion) => a.edition === b.edition && a.update === b.update;

// Releases are oldest first; each must keep every ID and alias its predecessors published.
export function historyErrors(releases: Release[]): string[] {
  const errors: string[] = [];
  releases.forEach((release, i) => {
    const later = releases.slice(i + 1);
    if (later.some((r) => sameVersion(r.rulesVersion, release.rulesVersion) && r.revision === release.revision)) {
      errors.push(`${versionName(release.rulesVersion)} revision ${release.revision} is published more than once`);
    }
    const next = releases[i + 1];
    if (!next) return;
    // Searching every entry of `next` for each ID takes over a minute on a full catalogue, so resolve among the few that hold it.
    const holders = entriesByEachId(next);
    for (const entry of release.entries) {
      for (const id of [entry.id, ...(entry.aliases ?? [])]) {
        const k = key(entry.kind, id);
        const found = resolve({ ...next, entries: holders.get(k) ?? [] }, { kind: entry.kind, id });
        const where = versionName(next.rulesVersion);
        if (found.status === "missing") errors.push(`${where} drops ${k}`);
        else if (entry.retired && found.status !== "retired") errors.push(`${where} reuses retired ${k}`);
        else if (!entry.retired && !entry.absent && found.status === "absent") errors.push(`${where} turns ${k} absent`);
        else if (id !== entry.id && found.status === "current") errors.push(`${where} turns alias ${k} into its own entry`);
      }
    }
  });
  return errors;
}

// Each ID and alias, with the entries that hold it in release order.
function entriesByEachId(release: Release): Map<string, Entry[]> {
  const holders = new Map<string, Entry[]>();
  for (const entry of release.entries) {
    for (const id of [entry.id, ...(entry.aliases ?? [])]) {
      const k = key(entry.kind, id);
      const held = holders.get(k);
      if (held) held.push(entry);
      else holders.set(k, [entry]);
    }
  }
  return holders;
}

export function resolve(release: Release, ref: Ref): Resolution {
  const ofKind = release.entries.filter((e) => e.kind === ref.kind);
  const entry = ofKind.find((e) => e.id === ref.id) ?? ofKind.find((e) => e.aliases?.includes(ref.id));
  if (!entry) return { status: "missing" };
  if (entry.retired) {
    const replacedBy = entry.retired.replacedBy.map((id) => ofKind.find((e) => e.id === id)!);
    return { status: "retired", entry, replacedBy };
  }
  if (entry.absent) return { status: "absent", entry };
  return { status: entry.id === ref.id ? "current" : "aliased", entry };
}

// A saved record can select the exact revision that was available when it was created.
export function lookup(
  releases: Release[],
  ref: Ref,
  rulesVersion: RulesVersion,
  revision?: number,
): Resolution | { status: "unknown-version" | "ambiguous-version" } {
  const matches = releases.filter((r) => sameVersion(r.rulesVersion, rulesVersion) && (revision === undefined || r.revision === revision));
  if (matches.length > 1) return { status: "ambiguous-version" };
  const [release] = matches;
  return release ? resolve(release, ref) : { status: "unknown-version" };
}

export type UpgradeFinding = { ref: Ref; resolution: Exclude<Resolution, { status: "current" }> };

// Lists the references a consumer must act on before moving its mappings to `to`.
export function checkUpgrade(to: Release, refs: Ref[]): UpgradeFinding[] {
  return refs.flatMap((ref) => {
    const resolution = resolve(to, ref);
    return resolution.status === "current" ? [] : [{ ref, resolution }];
  });
}
