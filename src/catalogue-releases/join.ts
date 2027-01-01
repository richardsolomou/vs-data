import type { Entry, Ref, Release, RulesVersion } from "../catalogue-identity/resolve.ts";
import type { AttachmentData, BaseSize, InvulnerableSave, TransportProfileData, UnitProfileData, WeaponProfileData } from "../datasheet-profiles/profiles.ts";
import type { LocalisationFile } from "../localisation/validate.ts";
import type { MissionPack } from "../mission-packs/pack.ts";
import type { PointsSnapshot } from "../points/snapshot.ts";
import type { DataOf, DetachmentData, ModelData, UnitData } from "../roster-definitions/format.ts";
import type { FactsEnhancementData } from "../roster-definitions/roster.ts";
import type { AbilityData } from "../rule-summaries/summaries.ts";
import type { CatalogueRecord, Manifest } from "./catalogue.ts";

/** Gives the parsed JSON of one of the release's files by its path in the release, as `manifest.json`. */
export type ReadRecord = (path: string) => unknown;

/** A release's manifest and identity, and how the joins read its records. */
export type OpenRelease = {
  manifest: Manifest;
  identity: Release;
  /** The records of some categories, or only those of one kind, in the manifest's order. */
  records<T extends object = Record<string, unknown>>(categories: readonly string[], kind?: string): (Omit<CatalogueRecord, "data"> & { data: T })[];
  /** The name of an ID's entry of that kind, as an entry of another kind may share the ID; the ID itself where it has none. */
  nameOf(kind: string, id: string): string;
  /** The parsed JSON of one of the release's files. */
  read: ReadRecord;
};

const key = ({ kind, id }: Ref) => `${kind}:${id}`;
const refsOf = (entry: Entry, kind: string) => (entry.references ?? []).filter((ref) => ref.kind === kind).map(({ id }) => id);

/**
 * Opens a release for the joins below. It trusts the release to be a verified one of this package's data MAJOR, whose
 * roster definitions are format version 2, and checks none of that.
 */
export function openRelease(read: ReadRecord): OpenRelease {
  const manifest = read("manifest.json") as Manifest;
  const identity = read(manifest.identity.path) as Release;
  const names = new Map(identity.entries.map((entry) => [key(entry), entry.name]));
  return {
    manifest,
    identity,
    records: <T extends object>(categories: readonly string[], kind?: string) =>
      manifest.categories
        .filter(({ name }) => categories.includes(name))
        .flatMap(({ records }) => records)
        .filter((record) => kind === undefined || record.kind === kind)
        .map(({ path }) => read(path) as Omit<CatalogueRecord, "data"> & { data: T }),
    nameOf: (kind, id) => names.get(key({ kind, id })) ?? id,
    read,
  };
}

/** Each kind's record data, with the rules the identity and the rule summaries say it has. */
export type JoinedDataOf = Omit<DataOf, "enhancement" | "unit" | "detachment"> & {
  /** From its rule facts, or from its roster definition where it has none. */
  enhancement: DataOf["enhancement"] | FactsEnhancementData;
  /** `abilities` are its datasheet's own unit abilities, and `armyRules` the army rules the datasheet prints. */
  unit: UnitData & { abilities?: string[]; armyRules?: string[] };
  /** `rules` are its detachment rules. */
  detachment: DetachmentData & { rules?: string[] };
  "unit-profile": UnitProfileData;
  "weapon-profile": WeaponProfileData;
  attachment: AttachmentData;
  "transport-profile": TransportProfileData;
};
export type JoinedKind = keyof JoinedDataOf;
/** What building a roster and drawing a datasheet read from one release. */
export type Construction = {
  release: string;
  rulesVersion: RulesVersion;
  /** Every roster definition, enhancement and datasheet profile, named, by kind and ID. */
  definitions: { [K in JoinedKind]?: Record<string, { name: string; data: JoinedDataOf[K] }> };
  /** The units the rules version does not have, absent or retired, in ID order: no roster may hold them. */
  unavailable: string[];
  /** The one unit each retired unit is replaced by, where it names exactly one. */
  replacements: Record<string, string>;
  points: PointsSnapshot[];
};

const addSorted = (held: readonly string[] | undefined, id: string) => [...new Set([...(held ?? []), id])].toSorted();

/**
 * The release's roster definitions, profiles and points, with the links its records leave to the identity: the rules
 * each piece of wargear, unit, detachment and faction has, and each enhancement by its rule facts.
 */
export function joinConstruction(release: OpenRelease): Construction {
  const { manifest, identity, nameOf } = release;
  const records = release.records(["rosters", "points", "profiles"]);
  const definitions: Construction["definitions"] = {};
  const byKind = definitions as Record<string, Record<string, { name: string; data: object }>>;
  for (const { kind, id, data } of records) if (kind !== "points-snapshot") (byKind[kind] ??= {})[id] = { name: nameOf(kind, id), data };

  const abilities = new Map(release.records<Partial<AbilityData>>(["rules-reference"], "ability").map(({ id, data }) => [id, data]));
  for (const [id, { detachment, facts }] of abilities) {
    const enhancement = facts?.fields?.enhancement as FactsEnhancementData | undefined;
    if (!enhancement || !detachment) continue;
    const roster = definitions.enhancement?.[id]?.data;
    const automatic = roster?.automatic === true;
    const requiredWargearIds = roster?.eligibility.requiredWargearOnBearer && roster.eligibility.requiredWargear;
    // Keep the facts' eligibility groups and use the roster definition's wargear IDs for a bearer-scoped requirement.
    const eligibility = requiredWargearIds ? { ...enhancement.eligibility, requiredWargearOnBearer: true as const, requiredWargearIds } : enhancement.eligibility;
    (definitions.enhancement ??= {})[id] = { name: nameOf("ability", id), data: { ...enhancement, eligibility, ...(automatic ? { automatic } : {}), detachment: detachment.id } };
  }

  for (const entry of identity.entries) {
    if (entry.kind !== "ability" || entry.absent || entry.retired) continue;
    const { ruleType, provisional, wargear: stated } = abilities.get(entry.id) ?? {};
    // A piece of wargear gives the rules its record names and every ability that names it: on the ability's record where
    // the release states it there, else by the identity entry's references.
    for (const id of stated?.map((ref) => ref.id) ?? refsOf(entry, "wargear")) {
      const wargear = definitions.wargear?.[id];
      if (wargear) wargear.data = { ...wargear.data, rules: addSorted(wargear.data.rules, entry.id) };
    }
    // A unit's own abilities and the army rules its datasheet prints are those whose entries reference it. A provisional
    // unit ability, copied without an official source, may be a choice the release does not state yet, so it counts only
    // on a Crucible datasheet, whose abilities only the Crucible book prints, and only where it names no wargear.
    const crucibleOnly = ruleType === "unit-ability" && provisional === true;
    if (crucibleOnly && (stated?.length || refsOf(entry, "wargear").length)) continue;
    const field = ruleType === "unit-ability" ? "abilities" : ruleType === "army-rule" ? "armyRules" : undefined;
    if (!field) continue;
    for (const id of refsOf(entry, "unit")) {
      const unit = definitions.unit?.[id];
      if (unit && (!crucibleOnly || unit.data.crucible)) unit.data = { ...unit.data, [field]: addSorted(unit.data[field], entry.id) };
    }
  }
  for (const [id, { ruleType, detachment: of }] of abilities) {
    const detachment = ruleType === "detachment-rule" && of ? definitions.detachment?.[of.id] : undefined;
    if (detachment) detachment.data = { ...detachment.data, rules: addSorted(detachment.data.rules, id) };
    // An army rule names its faction only by its ID, which is filed under the faction's.
    const faction = ruleType === "army-rule" ? definitions.faction?.[id.slice(0, id.indexOf("."))] : undefined;
    if (faction) faction.data = { ...faction.data, armyRules: addSorted(faction.data.armyRules, id) };
  }

  const units = identity.entries.filter(({ kind }) => kind === "unit");
  return {
    release: manifest.release,
    rulesVersion: manifest.rulesVersion,
    definitions,
    unavailable: units.filter((entry) => entry.absent || entry.retired).map(({ id }) => id).toSorted(),
    replacements: Object.fromEntries(units.flatMap(({ id, retired }) => (retired?.replacedBy.length === 1 ? [[id, retired.replacedBy[0]!]] : []))),
    points: records.filter(({ kind }) => kind === "points-snapshot").map(({ data }) => data as unknown as PointsSnapshot),
  };
}

/** A name with how many of it. */
export type NamedCount = [name: string, count: number];
type Capacity = NonNullable<TransportProfileData["capacity"]>;
/** One unit as its datasheet prints it, models and wargear by name. Its options are the construction's `roster-option` definitions. */
export type JoinedUnit = {
  sizes: number[];
  models: { name: string; min: number; max: number; wargear: NamedCount[] }[];
  /** How many of each model it starts with, where that is not its smallest size. */
  defaultModels?: NamedCount[];
  /** Each stat line's base, for the `models` it names or every model; `null` where no official source prints one. */
  bases?: { models?: string[]; size: BaseSize | null }[];
  /**
   * Each save its profiles print, with the ID of the `profile` it is on, the `model` that profile is named for unless it has
   * the unit's own ID, and the ID of the `condition` limiting it, among the joined `conditions`.
   */
  invulnerableSaves?: ({ profile: string; model?: string; condition?: string } & Omit<InvulnerableSave, "summary">)[];
  transport?: Partial<Capacity> & { firingDeck?: number };
};
export type JoinedUnits = {
  /** Every unit a roster definition or profile describes, by ID. */
  units: Record<string, JoinedUnit>;
  /** What limits a conditional save: a summary under its profile's ID, with `#` and the save's place where the profile prints several. */
  conditions: { kind: "unit-profile"; id: string; summary: string; source: CatalogueRecord["source"] }[];
  /** The `shared.*` abilities published once for several units, by the ID of each of those units. */
  sharedAbilities: Record<string, string[]>;
};

/** Every unit's datasheet data from its roster definitions and its unit and transport profiles. */
export function joinUnits(release: OpenRelease): JoinedUnits {
  const model = (id: string) => release.nameOf("model", id);
  const wargear = (id: string) => release.nameOf("wargear", id);
  const counted = (counts: Record<string, number>, name: (id: string) => string) => Object.entries(counts).map(([id, count]): NamedCount => [name(id), count]);
  const units: JoinedUnits["units"] = {};
  const unitOf = (id: string) => (units[id] ??= { sizes: [], models: [] });
  for (const { id, data } of release.records<UnitData>(["rosters"], "unit")) {
    const unit = unitOf(id);
    unit.sizes = data.sizes ?? [];
    if (data.defaultModels) unit.defaultModels = counted(data.defaultModels, model);
  }
  for (const { id, data } of release.records<ModelData>(["rosters"], "model")) {
    unitOf(data.unit).models.push({ name: model(id), min: data.min, max: data.max, wargear: counted(data.wargear ?? {}, wargear) });
  }
  const conditions: JoinedUnits["conditions"] = [];
  for (const { id, source, data } of release.records<UnitProfileData>(["profiles"], "unit-profile")) {
    const unit = unitOf(data.unit);
    // A base left out for another reason than having no official source is unknown, not unprinted, so it is not listed.
    if (data.baseSize !== undefined || data.gaps?.some((gap) => gap.field === "baseSize" && gap.reason === "no-source")) {
      (unit.bases ??= []).push({ ...(data.models ? { models: data.models.map(model) } : {}), size: data.baseSize === undefined ? null : namedBase(data.baseSize, model, wargear) });
    }
    const saves = data.invulnerableSave === undefined ? [] : [data.invulnerableSave].flat();
    for (const [at, { summary, ...save }] of saves.entries()) {
      const condition = saves.length > 1 ? `${id}#${at}` : id;
      (unit.invulnerableSaves ??= []).push({
        profile: id,
        ...(id !== data.unit ? { model: release.nameOf("unit-profile", id) } : {}),
        roll: save.roll,
        ...(save.against ? { against: save.against } : {}),
        ...(save.conditional ? { conditional: true } : {}),
        ...(summary ? { condition } : {}),
      });
      if (summary) conditions.push({ kind: "unit-profile", id: condition, summary, source });
    }
  }
  for (const { data } of release.records<TransportProfileData>(["profiles"], "transport-profile")) {
    const { capacity, firingDeck } = data;
    if (!capacity && firingDeck === undefined) continue;
    const whenEquipped = capacity?.whenEquipped?.map((entry) => ({ ...entry, ...(entry.wargear && { wargear: wargear(entry.wargear) }), ...(entry.model && { model: model(entry.model) }) }) as typeof entry);
    const modelSpace = capacity?.modelSpace?.map((entry) => ({ ...entry, models: entry.models.map(model) }));
    unitOf(data.unit).transport = { ...capacity, ...(whenEquipped ? { whenEquipped } : {}), ...(modelSpace ? { modelSpace } : {}), ...(firingDeck !== undefined ? { firingDeck } : {}) };
  }
  const sharedAbilities: JoinedUnits["sharedAbilities"] = {};
  for (const entry of release.identity.entries) {
    if (entry.kind !== "ability" || !entry.id.startsWith("shared.") || entry.absent || entry.retired) continue;
    for (const unit of refsOf(entry, "unit")) (sharedAbilities[unit] ??= []).push(entry.id);
  }
  return { units, conditions, sharedAbilities };
}

/** A base with the models and wargear it names by their names, whatever its form, as a later release may add one. */
function namedBase<T>(size: T, model: (id: string) => string, wargear: (id: string) => string): T {
  if (Array.isArray(size)) return size.map((part) => namedBase(part, model, wargear)) as T;
  if (!size || typeof size !== "object") return size;
  const name = (field: string) => (field === "models" ? model : field === "wargear" ? wargear : undefined);
  return Object.fromEntries(
    Object.entries(size).map(([field, value]) => {
      const named = name(field);
      return [field, named && Array.isArray(value) ? value.map(named) : namedBase(value, model, wargear)];
    }),
  ) as T;
}

/** Each entity's spellings, its English name first. */
export type Names = {
  /** `factions`, `enhancements` and `dispositions` list only those a language spells otherwise. */
  factions: string[][];
  enhancements: string[][];
  /** The force dispositions of the release's mission packs. */
  dispositions: string[][];
  /** Every detachment, by ID. */
  detachments: Record<string, string[]>;
  /** Every unit, by ID, with those of its models and wargear a language spells otherwise. */
  units: Record<string, { name: string[]; pieces: string[][] }>;
  /** Every ability's English name, by ID. */
  abilities: Record<string, string>;
};

/**
 * Every spelling the release's localisation gives its current factions, detachments, enhancements, units, and the models
 * and wargear of each unit. `keep` leaves out a spelling an app can't read a list by.
 */
export function joinNames(release: OpenRelease, { keep = () => true }: { keep?: (spelling: string) => boolean } = {}): Names {
  const spellings = new Map<string, string[]>();
  for (const { path } of release.manifest.localisation ?? []) {
    for (const entry of (release.read(path) as LocalisationFile).entries) {
      const names = [entry.display, ...(entry.aliases ?? []).map(({ name }) => name)].filter((name) => name !== undefined && keep(name)) as string[];
      spellings.set(key(entry), [...(spellings.get(key(entry)) ?? []), ...names]);
    }
  }
  const named = (entry: Ref & { name: string }) => [...new Set([entry.name, ...(spellings.get(key(entry)) ?? [])])];
  const spelled = (entries: readonly (Ref & { name: string })[]) => entries.map(named).filter((names) => names.length > 1);
  const current = release.identity.entries.filter((entry) => !entry.retired && !entry.absent);
  const ofKind = (kind: string) => current.filter((entry) => entry.kind === kind);

  // A unit's pieces are its models and the wargear they carry or its options offer. A piece belongs to each unit it
  // references and to the unit its ID is filed under.
  const byKey = new Map(current.map((entry) => [key(entry), entry]));
  const pieces = new Map(ofKind("unit").map(({ id }) => [id, new Set<Entry>()]));
  for (const entry of current) {
    if (entry.kind !== "model" && entry.kind !== "roster-option" && entry.kind !== "wargear") continue;
    for (const unit of [...refsOf(entry, "unit"), entry.id.slice(0, entry.id.lastIndexOf("."))]) {
      const held = pieces.get(unit);
      if (!held) continue;
      if (entry.kind !== "roster-option") held.add(entry);
      for (const id of refsOf(entry, "wargear")) {
        const wargear = byKey.get(key({ kind: "wargear", id }));
        if (wargear) held.add(wargear);
      }
    }
  }
  // An enhancement's spellings are its rule's, the ability with its ID.
  const enhancements = new Set(ofKind("enhancement").map(({ id }) => id));
  const dispositions = release.records<MissionPack>(["mission-packs"], "mission-pack").flatMap(({ data }) => data.dispositions);
  return {
    factions: spelled(ofKind("faction")),
    detachments: Object.fromEntries(ofKind("detachment").map((entry) => [entry.id, named(entry)])),
    enhancements: spelled(ofKind("ability").filter(({ id }) => enhancements.has(id))),
    dispositions: spelled(dispositions.map(({ id, name }) => ({ kind: "disposition", id, name }))),
    units: Object.fromEntries(ofKind("unit").map((entry) => [entry.id, { name: named(entry), pieces: spelled([...pieces.get(entry.id)!]) }])),
    abilities: Object.fromEntries(ofKind("ability").map(({ id, name }) => [id, name])),
  };
}

/** Where a retired entry's names lead: its `kind:id` key, its ID and each of its aliases. */
export type Redirects = {
  /** The key of the one entry each name now reads as. */
  redirects: Record<string, string>;
  /**
   * For a name retired into several entries, the key of the one each unit reads it as, by the unit's ID: the only one of
   * them that references the unit. A unit two of them reference reads it as neither.
   */
  unitRedirects: Record<string, Record<string, string>>;
};

/**
 * Where the names of the release's retired entries lead. A key or alias an active entry holds never redirects, and a name
 * two retired entries share follows the first. An ID is unique only within its kind, so a retired entry's bare ID
 * redirects even where an active entry of another kind has it: look a name up by its key where you know its kind. `keep`
 * limits the active entries to those an app holds: a name leads to no other, and one only another entry holds is free to
 * redirect.
 */
export function joinRedirects(release: OpenRelease, { keep = () => true }: { keep?: (entry: Entry) => boolean } = {}): Redirects {
  const current = new Map(release.identity.entries.filter((entry) => !entry.retired).map((entry) => [key(entry), entry]));
  const kept = new Set([...current].flatMap(([k, entry]) => (keep(entry) ? [k] : [])));
  const active = new Set([...kept].flatMap((k) => [k, ...(current.get(k)!.aliases ?? [])]));
  const redirects: Redirects["redirects"] = {};
  const unitRedirects: Redirects["unitRedirects"] = {};
  for (const entry of release.identity.entries) {
    if (!entry.retired) continue;
    const successors = entry.retired.replacedBy.map((id) => key({ kind: entry.kind, id }));
    const names = [key(entry), entry.id, ...(entry.aliases ?? [])].filter((name) => !active.has(name) && !Object.hasOwn(redirects, name) && !Object.hasOwn(unitRedirects, name));
    if (successors.length === 1) {
      if (kept.has(successors[0]!)) for (const name of names) redirects[name] = successors[0]!;
      continue;
    }
    // A successor that isn't kept still makes the units it references shared, so they never read as another one.
    const byUnit = new Map<string, Set<string>>();
    for (const successor of successors) for (const unit of refsOf(current.get(successor)!, "unit")) byUnit.set(unit, (byUnit.get(unit) ?? new Set()).add(successor));
    const single = [...byUnit].flatMap(([unit, [successor, ...others]]) => (!others.length && kept.has(successor!) ? [[unit, successor!] as const] : []));
    if (single.length) for (const name of names) unitRedirects[name] = Object.fromEntries(single);
  }
  return { redirects, unitRedirects };
}
