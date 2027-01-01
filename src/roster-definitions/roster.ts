import type { Ref, Resolution } from "../catalogue-identity/resolve.ts";
import { normalizeName } from "../localisation/normalize.ts";
import { lookupPoints, type Miss } from "../points/lookup.ts";
import type { PointsSnapshot } from "../points/snapshot.ts";
import {
  armyHolds,
  armyRequirements,
  modelBounds,
  optionRequirements,
  type Bounds,
  type DataOf,
  type Definition,
  type DefinitionKind,
  type Definitions,
  type EnhancementData,
  type OptionData,
  type Per,
  type UnitData,
  type When,
} from "./format.ts";

/**
 * A saved list in catalogue IDs: model counts by model ID, wargear counts by option ID, the warlord's model ID, and the
 * allegiance taken. A unit given by `size` alone, without `models`, is one whose models and wargear the list does not
 * read: only its size is checked, any of its models may hold the warlord or bear an enhancement, and its keywords are
 * read without the wargear it carries.
 */
export type RosterUnit = {
  unit: string;
  size?: number;
  models?: Record<string, number>;
  options?: Record<string, Record<string, number>>;
  enhancement?: string;
  warlord?: string;
  allegiance?: string;
};
/**
 * A roster names one to three detachments, as `detachment`, `detachments`, or both, which it holds together.
 * `grantingDetachments` are those of them that shape its units, where fewer: the conditional keywords, unit limits and
 * keyword rules that name a detachment read only these. A stale list may name a detachment its faction no longer
 * offers, which the checker reports and which then shapes nothing. All of its detachments where absent.
 */
export type Roster = { faction: string; detachment?: string; detachments?: string[]; grantingDetachments?: string[]; battleSize?: string; units: RosterUnit[] };
/**
 * `points` prices the roster and checks its points, detachment points and allied points against its battle size.
 * `unitPoints` gives each unit's points by its position, as an app prices them: the allied points limits read these in
 * place of `points`, and the roster's own points are checked only with `points`.
 *
 * `keywords` lets an app give the keywords the rules a unit holds give or take away, which the definitions do not state:
 * it gets the unit's keywords as the definitions state them, its conditional keywords applied, with `scope` `unit`, and
 * those with a fielded model's own keywords added with `scope` `fielded`, and returns them changed. The unit limits,
 * allies, warlord and enhancement checks read the `fielded` keywords. A unit taking an enhancement is also asked as
 * mustered, without it, for the warlord and enhancement checks, so no keyword its own enhancement gives admits it.
 */
export type CheckOptions = {
  points?: PointsSnapshot;
  unitPoints?: readonly number[];
  keywords?: (unit: RosterUnit, keywords: string[], scope: "unit" | "fielded") => string[];
};

/**
 * Who may take an enhancement as its rule facts say (`docs/rule-facts.md`): a bearer matching one of `anyOf`, by its
 * `keywords` and `factionKeywords` or as the unit it references, carrying every one of `requiredWargear`, by name.
 * The construction join can carry a bearer-scoped requirement from the roster definition, using wargear IDs.
 */
export type FactsEligibility = {
  basis?: "app-eligibility-rows" | "rule-text";
  anyOf: { keywords?: string[]; factionKeywords?: string[]; unit?: { id: string } }[];
  excludedKeywords?: string[];
  requiredWargear?: string[];
  epicHeroes?: true;
  nonCharacters?: true;
  notWarlord?: true;
} & (
  | { requiredWargearOnBearer?: undefined; requiredWargearIds?: undefined }
  | { requiredWargearOnBearer: true; requiredWargearIds: string[] }
);
/**
 * An enhancement whose eligibility a reader takes from its rule facts, its `enhancement` block with the detachment and
 * `automatic` of its definition. The join also carries any bearer-scoped wargear from the definition.
 * `type` tells it from a definition's own eligibility.
 */
export type FactsEnhancementData = Omit<EnhancementData, "upgrade" | "eligibility"> & { type: "model" | "unit" | "upgrade"; points?: number; eligibility: FactsEligibility };
type CheckedDataOf = { [K in DefinitionKind]: K extends "enhancement" ? EnhancementData | FactsEnhancementData : DataOf[K] };
export type CheckedDefinition<K extends DefinitionKind = DefinitionKind> = { id: string; name: string; data: CheckedDataOf[K] };
/**
 * The definitions `checkRoster` reads, which `Definitions` and an app's own index of a release both give. `status` says
 * what the release's identity says of an ID that has no definition; `current`, its answer where absent, means the
 * definition alone is missing.
 */
export type RosterDefinitions = {
  get<K extends DefinitionKind>(kind: K, id: string): CheckedDefinition<K> | undefined;
  all<K extends DefinitionKind>(kind: K): CheckedDefinition<K>[];
  modelsOf(unit: string): Definition<"model">[];
  optionsOf(unit: string): Definition<"roster-option">[];
  status?(kind: string, id: string): Resolution["status"];
};

export type ProblemCode =
  | "not-current"
  | "missing-definition"
  | "detachment-faction"
  | "unit-faction"
  | "unit-model"
  | "model-count"
  | "model-group-count"
  | "unit-size"
  | "unit-composition"
  | "unit-option"
  | "option-choice"
  | "option-count"
  | "option-quantity"
  | "option-uniform"
  | "option-cap"
  | "option-unavailable"
  | "option-group-count"
  | "enhancement-detachment"
  | "enhancement-keywords"
  | "enhancement-repeated"
  | "enhancement-exclusive"
  | "roster-limit"
  | "crucible-limit"
  | "unit-limit"
  | "warlord-repeated"
  | "warlord-ineligible"
  | "warlord-required"
  | "enhancement-limit"
  | "unit-excluded"
  | "detachment-excluded"
  | "ally-detachment"
  | "ally-points"
  | "ally-limit"
  | "ally-enhancement"
  | "detachment-group"
  | "roster-points"
  | "unit-points"
  | "detachment-points"
  | "detachment-count"
  | "detachment-repeated"
  | "allegiance-missing"
  | "allegiance-choice"
  | "allegiance-requires"
  | "allegiance-limit";
/** `unit` is the position in the roster, absent for the roster as a whole. */
export type Problem = { code: ProblemCode; unit?: number; message: string };

/** The roster's detachments: its `detachment` with its `detachments`, keeping any `detachments` repeats for the checker. */
export function rosterDetachments(roster: Roster): string[] {
  const listed = roster.detachments ?? [];
  return roster.detachment === undefined || listed.includes(roster.detachment) ? listed : [roster.detachment, ...listed];
}

/** The detachments that shape the roster's units: those of its `grantingDetachments` it lists, else all of them. */
export function grantingDetachments(roster: Roster): string[] {
  const listed = rosterDetachments(roster);
  return roster.grantingDetachments?.filter((id) => listed.includes(id)) ?? listed;
}

/** Every catalogue reference a roster holds, for `checkUpgrade` before reading it under another release. */
export function rosterRefs(roster: Roster): Ref[] {
  return [
    { kind: "faction", id: roster.faction },
    ...rosterDetachments(roster).map((id) => ({ kind: "detachment", id })),
    ...(roster.battleSize ? [{ kind: "battle-size", id: roster.battleSize }] : []),
    ...roster.units.flatMap((u) => [
      { kind: "unit", id: u.unit },
      ...Object.keys(u.models ?? {}).map((id) => ({ kind: "model", id })),
      ...Object.entries(u.options ?? {}).flatMap(([id, counts]) => [{ kind: "roster-option", id }, ...Object.keys(counts).map((w) => ({ kind: "wargear", id: w }))]),
      ...(u.enhancement ? [{ kind: "enhancement", id: u.enhancement }] : []),
      ...(u.warlord ? [{ kind: "model", id: u.warlord }] : []),
      ...(u.allegiance ? [{ kind: "allegiance", id: u.allegiance }] : []),
    ]),
  ];
}

/** How many times a bound scaled by `per` applies in a unit of `total` models, `carriers` of which can take the option. */
const blocks = (per: Per | undefined, total: number, carriers: number) =>
  carriers === 0 ? 0 : per === "carrier" ? carriers : per ? Math.floor(total / per.models) : 1;

/** How many wargear selections an option takes in a unit of `total` models, `carriers` of which can take it. */
export function optionBounds(option: Definition<"roster-option">, total: number, carriers: number): Bounds {
  const { choose, per, bySize } = option.data;
  const sized = bySize?.find(({ size }) => size === total);
  if (sized && carriers > 0) return { min: sized.min, max: sized.max };
  const n = blocks(per, total, carriers);
  return { min: choose.min * n, max: choose.max * n };
}

/**
 * Whether the army a unit is taken in, a roster's `faction`, opens an option its army requirements gate: `true` where
 * every one holds or it has none, `false` where one closes it, and `undefined` where they name armies and `army` is
 * unknown. An undecided option keeps what it takes and is held to no minimum.
 */
export function armyOpens(option: OptionData, army: string | undefined): boolean | undefined {
  const gates = armyRequirements(option);
  if (!gates.length) return true;
  if (!army) return undefined;
  return gates.every((requirement) => armyHolds(requirement, army));
}

/**
 * Whether a condition holds for the roster: its faction, one of the detachments that shape its units, a unit naming
 * that warlord model, and, for one unit's condition, the `allegiance` that unit took and the wargear it carries, by count.
 */
export function holds(when: When | undefined, roster: Roster, allegiance?: string, carried?: ReadonlyMap<string, number>): boolean {
  if (!when) return true;
  return (
    (when.allegiance === undefined || when.allegiance === allegiance) &&
    (when.wargear === undefined || (carried?.get(when.wargear) ?? 0) > 0) &&
    (when.faction === undefined || when.faction === roster.faction) &&
    (when.detachment === undefined || grantingDetachments(roster).includes(when.detachment)) &&
    (when.warlord === undefined || roster.units.some((u) => u.warlord === when.warlord))
  );
}

/**
 * A unit's keywords in this roster: its own, less those a conditional keyword whose condition holds replaces, and every
 * such conditional keyword, given the allegiance it took and the wargear it carries.
 */
export function unitKeywords(unit: UnitData, roster: Roster, allegiance?: string, carried?: ReadonlyMap<string, number>): string[] {
  const held = (unit.conditionalKeywords ?? []).filter((c) => holds(c.when, roster, allegiance, carried));
  const replaced = new Set(held.flatMap((c) => c.replaces ?? []));
  return [...new Set([...unit.keywords.filter((k) => !replaced.has(k)), ...held.flatMap((c) => c.keywords)])];
}

/**
 * How many units of Crucible datasheets (`crucible: true`) a roster holds together, whichever datasheets they are. It
 * bounds them across datasheets, beside each datasheet's own copy limit, and no keyword or per-unit limit can state it.
 */
export const CRUCIBLE_UNITS_PER_ROSTER = 3;

const holdsAll = (keywords: readonly string[], wanted: readonly string[]) => wanted.every((k) => keywords.includes(k));
const upper = (keywords: readonly string[]) => keywords.map((k) => k.toUpperCase());
/** Whether the unit is given by its size alone, with its models and wargear unread. */
const sizeOnly = (picked: RosterUnit) => picked.size !== undefined && !picked.models;

/** The unit's model counts, a model the roster leaves out at its `min`. */
export function modelCounts(definitions: Pick<RosterDefinitions, "modelsOf">, picked: RosterUnit): Map<string, number> {
  return new Map(definitions.modelsOf(picked.unit).map((m) => [m.id, picked.models && Object.hasOwn(picked.models, m.id) ? picked.models[m.id]! : m.data.min]));
}

/** Reports an ID with no definition, by what the release's identity says of it, and says whether it has one. */
function isCurrent(definitions: RosterDefinitions, kind: DefinitionKind, id: string, report: (code: ProblemCode, message: string) => void): boolean {
  if (definitions.get(kind, id)) return true;
  const status = definitions.status?.(kind, id) ?? "current";
  if (status === "current") report("missing-definition", `${kind}:${id} has no definition`);
  else report("not-current", `${kind}:${id} is ${status}`);
  return false;
}

type Bearer = {
  anyOf: { keywords: string[]; unit?: string }[];
  excludedKeywords: string[];
  epicHeroes: boolean;
  nonCharacters: boolean;
  notWarlord: boolean;
  requiredWargearOnBearer?: true;
  /** Whether a unit carrying these counts of each wargear carries what the enhancement requires. */
  carries: (carried: ReadonlyMap<string, number>) => boolean;
};

/**
 * Who may bear an enhancement, from its definition's eligibility or its rule facts': a definition names required
 * wargear by ID, one of which the unit carries, and rule facts by name, every one of which it carries.
 */
function bearerOf(definitions: RosterDefinitions, data: EnhancementData | FactsEnhancementData): Bearer {
  const flags = { excludedKeywords: data.eligibility.excludedKeywords ?? [], epicHeroes: data.eligibility.epicHeroes === true, nonCharacters: data.eligibility.nonCharacters === true, notWarlord: data.eligibility.notWarlord === true };
  const carriesAny = (carried: ReadonlyMap<string, number>, ids: readonly string[]) => ids.some((id) => (carried.get(id) ?? 0) > 0);
  if ("type" in data) {
    const { anyOf, requiredWargear = [], requiredWargearOnBearer, requiredWargearIds } = data.eligibility;
    return {
      ...flags,
      requiredWargearOnBearer,
      anyOf: anyOf.map((entry) => ({ keywords: [...(entry.keywords ?? []), ...(entry.factionKeywords ?? [])], ...(entry.unit ? { unit: entry.unit.id } : {}) })),
      carries: (carried) => {
        if (requiredWargearOnBearer) return carriesAny(carried, requiredWargearIds);
        const names = new Set([...carried].filter(([, n]) => n > 0).map(([id]) => (definitions.get("wargear", id)?.name ?? id).toLowerCase()));
        return requiredWargear.every((name) => names.has(name.toLowerCase()));
      },
    };
  }
  const { anyOf, requiredWargear, requiredWargearOnBearer } = data.eligibility;
  return {
    ...flags,
    requiredWargearOnBearer,
    anyOf: anyOf.map((entry) => ({ keywords: entry.keywords ?? [], ...(entry.unit ? { unit: entry.unit } : {}) })),
    carries: (carried) => !requiredWargear || carriesAny(carried, requiredWargear),
  };
}

/** Whether a model with these keywords, its unit's and its own, matches the bearer's groups, in any letter case. */
function matchesBearer(bearer: Bearer, unit: string, keywords: readonly string[]): boolean {
  const held = new Set(upper(keywords));
  if (bearer.excludedKeywords.some((k) => held.has(k.toUpperCase()))) return false;
  return bearer.anyOf.some((entry) => (!entry.unit || entry.unit === unit) && entry.keywords.every((k) => held.has(k.toUpperCase())));
}

/** Whether a model with these keywords may take the enhancement as a choice: a CHARACTER unless `nonCharacters`, never an EPIC HERO unless `epicHeroes`. */
function takesAsChoice(bearer: Bearer, keywords: readonly string[]): boolean {
  const held = new Set(upper(keywords));
  return (bearer.nonCharacters || held.has("CHARACTER")) && (bearer.epicHeroes || !held.has("EPIC HERO"));
}

/**
 * Every reason the roster is not legal under these definitions, in roster order. With a points snapshot, it also
 * checks the roster's points and detachment points against its battle size. A unit costs its size, its enhancement and
 * each priced item it carries (its models' and its own wargear and a taken bundle's contents, less what its selections
 * replace, never below zero, the copies an option adds at that option row's price); a bundle costs only its contents,
 * and an item the snapshot does not price costs nothing.
 */
export function checkRoster(definitions: RosterDefinitions, roster: Roster, options: CheckOptions = {}): Problem[] {
  const problems: Problem[] = [];
  const current = (kind: DefinitionKind, id: string, unit?: number) =>
    isCurrent(definitions, kind, id, (code, message) => problems.push({ code, ...(unit === undefined ? {} : { unit }), message }));
  const rosterProblem = (code: ProblemCode, message: string) => problems.push({ code, message });
  const battleSize = roster.battleSize && current("battle-size", roster.battleSize) ? roster.battleSize : undefined;
  const size = battleSize ? definitions.get("battle-size", battleSize)!.data : undefined;
  const faction = current("faction", roster.faction) ? definitions.get("faction", roster.faction)!.data : undefined;
  const own = new Set([roster.faction, ...(faction?.parent ? [faction.parent] : [])]);
  const detachmentIds = rosterDetachments(roster);
  const granting = grantingDetachments(roster);
  const without = faction?.withoutDetachments;
  if (without ? detachmentIds.length > 0 : detachmentIds.length === 0 || detachmentIds.length > 3) {
    rosterProblem("detachment-count", `a ${roster.faction} roster has ${without ? "no detachments" : "one to three detachments"}, has ${detachmentIds.length}`);
  }
  for (const [i, id] of detachmentIds.entries()) if (detachmentIds.indexOf(id) < i) rosterProblem("detachment-repeated", `detachment:${id} is listed more than once`);
  const detachments = [...new Set(detachmentIds)].filter((id) => current("detachment", id)).map((id) => definitions.get("detachment", id)!);
  const groups = new Map<string, string>();
  for (const detachment of detachments) {
    if (faction && !own.has(detachment.data.faction)) rosterProblem("detachment-faction", `detachment:${detachment.id} is not a ${roster.faction} detachment`);
    else if (faction?.excludedDetachments?.includes(detachment.id)) rosterProblem("detachment-excluded", `detachment:${detachment.id} is excluded from ${roster.faction} rosters`);
    const { group } = detachment.data;
    if (group === undefined) continue;
    if (groups.has(group)) rosterProblem("detachment-group", `${detachment.name} shares ${group} with detachment:${groups.get(group)}`);
    else groups.set(group, detachment.id);
  }
  const excluded = new Set([...(faction?.excludedUnits ?? []), ...detachments.flatMap((d) => d.data.excludedUnits ?? [])]);
  const granted = new Set([...detachments.flatMap((d) => d.data.warlords ?? []), ...(without?.warlords ?? [])]);
  // The warlord must be one of each list: each of the roster's detachments' and a faction's without detachments.
  const requiredWarlords = [
    ...detachments.flatMap((d) => (d.data.requiredWarlords ? [{ name: d.name, models: d.data.requiredWarlords }] : [])),
    ...(without ? [{ name: definitions.get("faction", roster.faction)?.name ?? roster.faction, models: without.warlords }] : []),
  ];
  const allies = faction?.allies ?? [];
  // A unit belongs to the first entry that offers it under one of the roster's detachments, and only that entry counts it.
  const entryOf = (unit: string) => allies.findIndex((a) => a.units.includes(unit) && (!a.detachments || a.detachments.some((d) => detachmentIds.includes(d))));
  const members = allies.map(() => [] as number[]);
  const keywordsAt: string[][] = [];
  const costs: number[] = [];
  const price = (ref: Parameters<typeof lookupPoints>[1]) => {
    const found = options.points && lookupPoints(options.points, ref);
    return found && found.ok ? found.points : 0;
  };

  const copies = new Map<string, number>();
  let crucibleUnits = 0;
  const enhancementCopies = new Map<string, number>();
  let enhancementCount = 0;
  // The automatic enhancements of the roster's detachments, and those some unit of the roster has.
  const automatic = definitions.all("enhancement").filter((e) => e.data.automatic && detachmentIds.includes(e.data.detachment));
  const given = new Set<string>();
  const unitLimits = (faction?.unitLimits ?? []).map((limit) => {
    const row = limit.detachments?.find((d) => granting.includes(d.detachment)) ?? limit;
    const alternatives = limit.anyOf ?? [limit.keywords];
    const named = alternatives.map((alternative) => alternative.join(" ")).join(" or ");
    // With `exclusive`, the alternatives every unit counted so far fits; empty once two units fit none in common.
    return { alternatives, named, exclusive: limit.exclusive === true, min: row.min, max: row.max, count: 0, fits: null as number[] | null };
  });
  const changed = (picked: RosterUnit, keywords: string[], scope: "unit" | "fielded") => (options.keywords ? options.keywords(picked, keywords, scope) : keywords);
  // The unit's keywords in this roster, before its models' own: read without its wargear where it is given by its size alone.
  const keywordsOf = (picked: RosterUnit, unit: Definition<"unit">) =>
    changed(picked, unitKeywords(unit.data, roster, picked.allegiance, sizeOnly(picked) ? undefined : carried(definitions, picked)), "unit");
  // Each model that could bear the role or the enhancement, with its unit's keywords and its own, before the unit takes
  // its enhancement: every model of a unit given by its size alone, else every fielded one, else the unit's keywords alone.
  const musteredModels = (picked: RosterUnit, unit: Definition<"unit">) => {
    const mustered = { ...picked, enhancement: undefined };
    const keywords = keywordsOf(mustered, unit);
    const counts = modelCounts(definitions, picked);
    const models = definitions.modelsOf(unit.id).filter((m) => sizeOnly(picked) || (counts.get(m.id) ?? 0) > 0);
    return models.length
      ? models.map(({ id, data }) => ({ id, keywords: changed(mustered, [...keywords, ...(data.keywords ?? [])], "fielded") }))
      : [{ id: undefined, keywords }];
  };
  const warlords = roster.units.filter((u) => u.warlord !== undefined).length;
  // A model that must be the warlord (`warlord: "required"`), fielded, is it unless another such model already is.
  const mustLead = (picked: RosterUnit) => {
    const counts = modelCounts(definitions, picked);
    return definitions.modelsOf(picked.unit).filter((m) => m.data.warlord === "required" && (counts.get(m.id) ?? 0) > 0);
  };
  const holder = roster.units.find((u) => u.warlord !== undefined);
  // Beside another warlord, each unit fielding a model that must be the warlord is told so. A warlord that must be it
  // leads where its unit fields it, as a unit given by its size alone does.
  const leads = holder !== undefined && definitions.get("model", holder.warlord!)?.data.warlord === "required" && (sizeOnly(holder) || mustLead(holder).some((m) => m.id === holder.warlord));
  const toldToLead = holder !== undefined && !leads;
  roster.units.forEach((picked, i) => {
    const add = (code: ProblemCode, message: string) => problems.push({ code, unit: i, message });
    if (!current("unit", picked.unit, i)) return;
    const unit = definitions.get("unit", picked.unit)!;
    const models = definitions.modelsOf(unit.id);
    const counts = modelCounts(definitions, picked);
    const keywords = keywordsOf(picked, unit);
    // A unit has its fielded models' keywords: what the unit limits and allies count it by.
    const fieldedKeywords = models.flatMap((m) => ((counts.get(m.id) ?? 0) > 0 ? (m.data.keywords ?? []) : []));
    const counted = changed(picked, [...new Set([...keywords, ...fieldedKeywords])], "fielded");
    keywordsAt[i] = counted;
    const entry = entryOf(unit.id);
    const offered = allies.filter((a) => a.units.includes(unit.id));
    if (entry >= 0) members[entry]!.push(i);
    else if (offered.length > 0) {
      add("ally-detachment", `${unit.name} needs one of ${offered.flatMap((a) => a.detachments ?? []).map((d) => `detachment:${d}`).join(", ")}`);
    } else if (!own.has(unit.data.faction)) add("unit-faction", `${unit.name} is not a ${roster.faction} unit`);
    if (excluded.has(unit.id)) add("unit-excluded", `${unit.name} is excluded from this roster`);
    copies.set(unit.id, (copies.get(unit.id) ?? 0) + 1);
    const limit = unit.data.limits?.find((l) => l.battleSize === battleSize && holds(l.when, roster))?.perRoster ?? unit.data.perRoster ?? size?.duplicates;
    if (copies.get(unit.id) === (limit ?? Infinity) + 1) add("roster-limit", `${unit.name} is limited to ${limit} per roster`);
    if (unit.data.crucible && ++crucibleUnits === CRUCIBLE_UNITS_PER_ROSTER + 1) {
      add("crucible-limit", `a roster holds at most ${CRUCIBLE_UNITS_PER_ROSTER} Crucible units across all datasheets`);
    }
    for (const shared of unitLimits) {
      const matched = shared.alternatives.flatMap((alternative, at) => (holdsAll(counted, alternative) ? [at] : []));
      if (!matched.length) continue;
      shared.count++;
      if (shared.count === (shared.max ?? Infinity) + 1) add("unit-limit", `a roster holds at most ${shared.max} ${shared.named} units`);
      if (!shared.exclusive) continue;
      const fitted = shared.fits === null || shared.fits.length > 0;
      shared.fits = shared.fits === null ? matched : shared.fits.filter((at) => matched.includes(at));
      if (fitted && !shared.fits.length) add("unit-limit", shared.alternatives.length === 2 ? `a roster holds ${shared.named} units, not both` : `a roster holds units of only one of ${shared.named}`);
    }

    for (const id of Object.keys(picked.models ?? {})) {
      if (current("model", id, i) && !models.some((m) => m.id === id)) add("unit-model", `model:${id} is not part of ${unit.name}`);
    }
    if (picked.warlord !== undefined) {
      const warlord = picked.warlord;
      const inUnit = models.some((m) => m.id === warlord);
      if (current("model", warlord, i) && !inUnit) add("unit-model", `model:${warlord} is not part of ${unit.name}`);
      if (warlords > 1) add("warlord-repeated", "a roster has one warlord");
      const fielded = sizeOnly(picked) || (counts.get(warlord) ?? 0) > 0;
      // Whether the model is a CHARACTER when the warlord is chosen, before enhancements and upgrades.
      const mustered = { ...picked, enhancement: undefined };
      const character = changed(mustered, [...keywordsOf(mustered, unit), ...(definitions.get("model", warlord)?.data.keywords ?? [])], "fielded").some((k) => k.toUpperCase() === "CHARACTER");
      const barred = models.find((m) => m.id === warlord)?.data.warlord === false;
      if (inUnit && !fielded) add("warlord-ineligible", `model:${warlord} is not fielded in ${unit.name}`);
      else if (inUnit && !granted.has(warlord) && (barred || !character || offered.length > 0 || !own.has(unit.data.faction))) add("warlord-ineligible", `${unit.name} cannot hold the warlord`);
      for (const required of requiredWarlords) {
        if (inUnit && !required.models.includes(warlord)) add("warlord-required", `${required.name} needs one of ${required.models.map((m) => `model:${m}`).join(", ")} as warlord`);
      }
    }
    if (toldToLead) for (const model of mustLead(picked)) add("warlord-required", `model:${model.id} must be the warlord`);
    if (!sizeOnly(picked)) unitProblems(definitions, picked, unit, add, (kind, id) => current(kind, id, i), roster.faction);
    else if (!unit.data.sizes.includes(picked.size!)) add("unit-size", `${unit.name} fields ${unit.data.sizes.join(" or ")} models, has ${picked.size}`);

    const held = carried(definitions, picked);
    const offers = (unit.data.allegiances ?? []).filter((offer) => !offer.detachment || detachmentIds.includes(offer.detachment));
    if (picked.allegiance === undefined) {
      if (offers.some((offer) => offer.required)) add("allegiance-missing", `${unit.name} needs an allegiance`);
    } else if (current("allegiance", picked.allegiance, i)) {
      const allegiance = picked.allegiance;
      const offer = offers.find((o) => o.choices.includes(allegiance));
      const needed = offer?.requires?.[allegiance];
      if (!offer) add("allegiance-choice", `${unit.name} cannot take allegiance:${allegiance}`);
      // A unit given by its size alone has no wargear read, so what its allegiance needs it to carry is not checked.
      else if (needed && !sizeOnly(picked) && !((held.get(needed) ?? 0) > 0)) add("allegiance-requires", `allegiance:${allegiance} needs ${unit.name} to carry wargear:${needed}`);
    }

    if (picked.enhancement && current("enhancement", picked.enhancement, i)) {
      const enhancement = definitions.get("enhancement", picked.enhancement)!;
      if (!detachmentIds.includes(enhancement.data.detachment)) add("enhancement-detachment", `${enhancement.name} belongs to another detachment`);
      for (const keeper of detachments) {
        const kept = keeper.data.exclusiveEnhancements?.keywords;
        if (kept && keeper.id !== enhancement.data.detachment && holdsAll(keywords, kept)) add("enhancement-exclusive", `${unit.name} takes only ${keeper.name} enhancements`);
      }
      if (entry >= 0 && !allies[entry]!.enhancements) add("ally-enhancement", `${unit.name} cannot take enhancements`);
      const bearer = bearerOf(definitions, enhancement.data);
      // An automatic enhancement is had, never taken, so the rules for who may take one as a choice do not apply to it.
      const automaticallyHad = enhancement.data.automatic === true;
      // A model of the unit bears it: one whose keywords, the unit's and its own, it allows, in any letter case.
      const bears = musteredModels(picked, unit).some(({ id, keywords }) => {
        if ((!automaticallyHad && !takesAsChoice(bearer, keywords)) || !matchesBearer(bearer, unit.id, keywords)) return false;
        // A unit given by size alone has no declared equipment to check.
        if (sizeOnly(picked)) return true;
        if (!bearer.requiredWargearOnBearer) return bearer.carries(held);
        return id !== undefined && bearer.carries(carried(definitions, picked, id));
      });
      if ((!automaticallyHad && unit.data.enhancements === false) || !bears) add("enhancement-keywords", `${unit.name} cannot take ${enhancement.name}`);
      if (!automaticallyHad && bearer.notWarlord && picked.warlord !== undefined) add("enhancement-keywords", `${enhancement.name} cannot be taken by the warlord`);
      const copy = (enhancementCopies.get(enhancement.id) ?? 0) + 1;
      enhancementCopies.set(enhancement.id, copy);
      const most = enhancement.data.perRoster ?? 1;
      if (copy > most) add("enhancement-repeated", `${enhancement.name} is taken at most ${most === 1 ? "once" : `${most} times`}`);
      // Only an enhancement's first copy counts towards the battle size's limit, and none of one outside it.
      if (copy === 1 && !enhancement.data.outsideLimit && ++enhancementCount === (size?.enhancements ?? Infinity) + 1) add("enhancement-limit", `a roster takes at most ${size!.enhancements} enhancements`);
    }

    for (const e of automatic) {
      const bearer = bearerOf(definitions, e.data);
      if (musteredModels(picked, unit).some(({ id, keywords }) => matchesBearer(bearer, unit.id, keywords) &&
        (!bearer.requiredWargearOnBearer || sizeOnly(picked) || (id !== undefined && bearer.carries(carried(definitions, picked, id)))))) given.add(e.id);
    }

    if (options.unitPoints) {
      costs[i] = options.unitPoints[i] ?? 0;
      return;
    }
    // An automatic enhancement's points are in the unit's cost for its detachment.
    const named = picked.enhancement ? definitions.get("enhancement", picked.enhancement) : undefined;
    const enhancement = named?.data.automatic ? undefined : named;
    const enhancementFaction = enhancement ? (definitions.get("detachment", enhancement.data.detachment)?.data.faction ?? "") : "";
    // A unit given by its size alone costs that size, with no mix of models and no wargear read.
    const total = sizeOnly(picked) ? picked.size! : [...counts.values()].reduce((sum, n) => sum + n, 0);
    const mix = sizeOnly(picked) ? {} : { mix: Object.fromEntries(counts) };
    // A size with more than one row, told apart by mix, composition or circumstance, needs what a unit given by its size
    // alone doesn't name: the check refuses it rather than let the roster's total pass without it.
    const unitRef = { kind: "unit", faction: unit.data.faction, unit: unit.id, models: total, copy: copies.get(unit.id)!, ...mix } as const;
    const looked = options.points && lookupPoints(options.points, unitRef);
    if (sizeOnly(picked) && looked && !looked.ok && looked.reason === "ambiguous-size")
      add("unit-points", `${unit.name} has more than one price at ${total} models, and a unit given by its size alone doesn't name which`);
    costs[i] =
      (enhancement ? price({ kind: "enhancement", faction: enhancementFaction, detachment: enhancement.data.detachment, enhancement: enhancement.id }) : 0) +
      price(unitRef) +
      [...(sizeOnly(picked) ? [] : held)]
        .filter(([item]) => !definitions.get("wargear", item)?.data.includes)
        .reduce((sum, [item, n]) => {
          // The copies an option row adds cost that row's price, and the rest the item's price outside any row.
          const ref = { kind: "wargear", faction: unit.data.faction, unit: unit.id, item } as const;
          let rest = Math.max(n, 0);
          let cost = 0;
          for (const option of definitions.optionsOf(unit.id)) {
            const added = Math.min(addedBy(definitions, picked, option.id).get(item) ?? 0, rest);
            cost += added * price({ ...ref, option: option.id });
            rest -= added;
          }
          return sum + cost + rest * price(ref);
        }, 0);
  });
  // An automatic enhancement some unit has and the roster does not name counts towards the limit as a taken one would.
  for (const e of automatic) {
    if (!given.has(e.id) || enhancementCopies.has(e.id) || e.data.outsideLimit) continue;
    if (++enhancementCount === (size?.enhancements ?? Infinity) + 1) rosterProblem("enhancement-limit", `a roster takes at most ${size!.enhancements} enhancements`);
  }
  for (const shared of unitLimits) {
    if (shared.count < (shared.min ?? 0)) rosterProblem("unit-limit", `a roster holds at least ${shared.min} ${shared.named} units, has ${shared.count}`);
  }
  const priced = options.points !== undefined || options.unitPoints !== undefined;
  allies.forEach((ally, a) => {
    const units = members[a]!;
    const allyPoints = units.reduce((sum, i) => sum + costs[i]!, 0);
    // The allies are named by the factions of the units the roster takes under the entry.
    const factions = [...new Set(units.map((i) => definitions.get("unit", roster.units[i]!.unit)!.data.faction))];
    const allied = factions.map((id) => definitions.get("faction", id)?.name ?? id).join(" and ");
    for (const row of ally.points ?? []) {
      if (priced && row.battleSize === battleSize && allyPoints > row.max) rosterProblem("ally-points", `allied ${allied} units cost at most ${row.max} points, cost ${allyPoints}`);
    }
    for (const limit of ally.limits ?? []) {
      if (limit.battleSize !== battleSize) continue;
      const under = units.filter((i) => holdsAll(keywordsAt[i]!, limit.keywords));
      const freed = new Set<number>();
      for (const free of limit.free ?? []) {
        const backing = keywordsAt.filter((k) => k && holdsAll(k, free.per)).length;
        for (const i of under.filter((i) => !freed.has(i) && holdsAll(keywordsAt[i]!, free.keywords)).slice(0, backing)) freed.add(i);
      }
      const counted = under.length - freed.size;
      if (counted > limit.max) rosterProblem("ally-limit", `a roster holds at most ${limit.max} allied ${limit.keywords.join(" ")} units, has ${counted}`);
    }
    if (ally.oneLimit) {
      const sets = (ally.limits ?? []).filter((l) => l.battleSize === battleSize).map((l) => l.keywords);
      const under = units.filter((i) => sets.some((set) => holdsAll(keywordsAt[i]!, set)));
      if (sets.length > 0 && !sets.some((set) => under.every((i) => holdsAll(keywordsAt[i]!, set)))) rosterProblem("ally-limit", "allied units fall under one of their limits only");
    }
  });
  for (const detachment of detachments) {
    for (const { allegiances, min, max } of detachment.data.allegianceLimits ?? []) {
      const count = roster.units.filter((u) => u.allegiance !== undefined && allegiances.includes(u.allegiance)).length;
      if (count < (min ?? 0) || count > (max ?? Infinity)) {
        rosterProblem("allegiance-limit", `${detachment.name} needs ${min ?? 0}-${max ?? "any"} units with ${allegiances.map((a) => `allegiance:${a}`).join(", ")}, has ${count}`);
      }
    }
  }
  if (warlords === 0) {
    for (const required of requiredWarlords) rosterProblem("warlord-required", `${required.name} needs one of ${required.models.map((m) => `model:${m}`).join(", ")} as warlord`);
  }
  if (!holder) {
    const required = [...new Set(roster.units.flatMap((picked) => (definitions.get("unit", picked.unit) ? mustLead(picked).map((m) => m.id) : [])))];
    if (required.length) rosterProblem("warlord-required", `a model that must be the warlord needs one of ${required.map((m) => `model:${m}`).join(", ")} as warlord`);
  }
  if (options.points && size) {
    const total = costs.reduce((sum, n) => sum + n, 0);
    if (total > size.points) rosterProblem("roster-points", `a roster costs at most ${size.points} points, costs ${total}`);
    const dp = detachments.reduce((sum, d) => sum + price({ kind: "detachment", faction: d.data.faction, detachment: d.id }), 0);
    if (size.detachmentPoints !== undefined && dp > size.detachmentPoints) rosterProblem("detachment-points", `detachments cost at most ${size.detachmentPoints} detachment points, cost ${dp}`);
  }
  return problems;
}

/**
 * Every reason one unit's models and wargear alone are not legal, in a roster of `army` (its `faction`) where that is
 * known: an option the army closes takes nothing, and one it leaves undecided keeps what it takes and is held to no
 * minimum (`armyOpens`). `checkRoster` reports these for each unit it does not read by its size alone.
 */
export function checkUnit(definitions: RosterDefinitions, picked: RosterUnit, army?: string): Problem[] {
  const problems: Problem[] = [];
  const add = (code: ProblemCode, message: string) => problems.push({ code, message });
  const current = (kind: DefinitionKind, id: string) => isCurrent(definitions, kind, id, add);
  if (current("unit", picked.unit)) unitProblems(definitions, picked, definitions.get("unit", picked.unit)!, add, current, army);
  return problems;
}

function unitProblems(
  definitions: RosterDefinitions,
  picked: RosterUnit,
  unit: Definition<"unit">,
  add: (code: ProblemCode, message: string) => void,
  current: (kind: DefinitionKind, id: string) => boolean,
  army: string | undefined,
) {
  const models = definitions.modelsOf(unit.id);
  const counts = modelCounts(definitions, picked);
  const total = [...counts.values()].reduce((sum, n) => sum + n, 0);
  for (const model of models) {
    const count = counts.get(model.id)!;
    const { min, max } = modelBounds(model.data, total);
    if (!Number.isSafeInteger(count) || count < min || count > max) {
      add("model-count", `${model.name} needs ${min}-${max} models, has ${count}`);
    }
  }
  for (const group of unit.data.modelGroups ?? []) {
    const count = group.models.reduce((sum, id) => sum + (counts.get(id) ?? 0), 0);
    const { min, max } = modelBounds(group, total);
    if (count < min || count > max) {
      const names = group.models.map((id) => definitions.get("model", id)?.name ?? id);
      add("model-group-count", `${names.join(", ")} together need ${min}-${max} models, have ${count}`);
    }
  }
  if (!unit.data.sizes.includes(total)) add("unit-size", `${unit.name} fields ${unit.data.sizes.join(" or ")} models, has ${total}`);
  const fits = (composition: Record<string, Bounds>) =>
    models.every((m) => counts.get(m.id)! >= (composition[m.id]?.min ?? 0) && counts.get(m.id)! <= (composition[m.id]?.max ?? 0));
  if (unit.data.compositions && !unit.data.compositions.some(fits)) add("unit-composition", `${unit.name} fields its models in none of its compositions`);

  const options = definitions.optionsOf(unit.id);
  for (const [id, chosen] of Object.entries(picked.options ?? {})) {
    if (!current("roster-option", id)) continue;
    const option = options.find((o) => o.id === id);
    if (!option) {
      add("unit-option", `roster-option:${id} is not offered to ${unit.name}`);
      continue;
    }
    const selections = Object.entries(chosen);
    if (selections.some(([, n]) => !Number.isSafeInteger(n) || n < 0)) add("option-quantity", `${option.name} needs non-negative whole counts`);
    for (const [wargear] of selections.filter(([, n]) => n > 0)) {
      if (current("wargear", wargear) && !option.data.choices.includes(wargear)) add("option-choice", `${option.name} does not offer wargear:${wargear}`);
    }
  }
  const takenOf = (optionId: string, only?: string[]) =>
    Object.entries(picked.options?.[optionId] ?? {})
      .filter(([w, n]) => n > 0 && (!only || only.includes(w)))
      .reduce((sum, [, n]) => sum + n, 0);
  for (const option of options) {
    const carriers = option.data.carrier ? (counts.get(option.data.carrier) ?? 0) : total;
    const opens = armyOpens(option.data, army);
    const bounds = optionBounds(option, total, carriers);
    // An option the army closes or leaves undecided has no minimum, and one it closes takes nothing.
    const { min, max } = opens === true ? bounds : { min: 0, max: bounds.max };
    const taken = takenOf(option.id);
    if (opens === false && taken > 0) add("option-unavailable", `${option.name} is not offered in ${definitions.get("faction", army!)?.name ?? army} armies`);
    const substitutes = option.data.substitutes ?? [];
    const substituted = takenOf(option.id, substitutes);
    const kinds = Object.entries(picked.options?.[option.id] ?? {}).filter(([w, n]) => n > 0 && !substitutes.includes(w)).length;
    if (taken < min || taken > max) add("option-count", `${option.name} takes ${min}-${max}, has ${taken}`);
    else if (option.data.uniform && (kinds > 1 || (taken > substituted && taken !== max))) {
      add("option-uniform", `${option.name} is taken ${max} times with one choice besides its substitutes, or not at all`);
    }
    for (const cap of option.data.caps ?? []) {
      const sized = cap.bySize?.find(({ size }) => size === total);
      const most = sized && carriers > 0 ? sized.max : cap.max * blocks(cap.per, total, carriers);
      const capped = takenOf(option.id, cap.choices);
      if (capped > most) add("option-cap", `${option.name} takes at most ${most} of ${cap.choices.map((w) => `wargear:${w}`).join(", ")}, has ${capped}`);
    }
    for (const requirement of optionRequirements(option.data)) {
      if (taken > 0 && takenOf(requirement.option, requirement.choices) === 0) {
        add("option-unavailable", `${option.name} needs one of ${requirement.choices.map((w) => `wargear:${w}`).join(", ")} from roster-option:${requirement.option}`);
      }
    }
  }
  // Uniform options of several carriers take one choice together, leaving out one whose carriers are not fielded or
  // took nothing but substitutes, as many as it allows (none where its maximum is 0).
  for (const group of unit.data.uniformOptions ?? []) {
    const members = group.flatMap((id) => options.filter((o) => o.id === id));
    const chosen = members.flatMap((option) => {
      const carriers = option.data.carrier ? (counts.get(option.data.carrier) ?? 0) : total;
      const substitutes = option.data.substitutes ?? [];
      const { max } = optionBounds(option, total, carriers);
      if (!carriers || takenOf(option.id, substitutes) === max) return [];
      return [Object.entries(picked.options?.[option.id] ?? {}).filter(([w, n]) => n > 0 && !substitutes.includes(w)).map(([w]) => w)];
    });
    const choices = new Set(chosen.flat());
    if (choices.size > 1 || (choices.size === 1 && chosen.some((c) => !c.length))) {
      add("option-uniform", `${members.map((o) => o.name).join(", ")} take one choice together, or none of them takes one`);
    }
  }
  for (const group of unit.data.optionGroups ?? []) {
    const taken = group.options.reduce((sum, { option, choices, weight = 1 }) => sum + weight * takenOf(option, choices), 0);
    const carriers = group.carrier ? (counts.get(group.carrier) ?? 0) : total;
    const most = group.bySize?.find(({ size }) => size === total)?.max ?? group.max * blocks(group.per, total, carriers);
    const least = (group.min ?? 0) * blocks(group.per, total, carriers);
    // A limit on named wargear across options is said of that wargear, with what each counts for where that is more than
    // one; a limit on whole options, of the options.
    const weights = new Map(group.options.flatMap(({ choices, weight = 1 }) => (choices ?? []).map((id) => [id, weight] as const)));
    const wargear = group.options.every(({ choices }) => choices?.length)
      ? [...weights].map(([id, weight]) => (weight === 1 ? `wargear:${id}` : `wargear:${id} (counts as ${weight})`))
      : null;
    const names = (wargear ?? group.options.map(({ option }) => `roster-option:${option}`)).join(", ");
    if (taken > most) add("option-group-count", `${names} together take at most ${most}, have ${taken}`);
    else if (taken < least) add("option-group-count", `${names} together take at least ${least}, have ${taken}`);
  }
}

/** Adds `n` of the wargear, and of everything it bundles, to `into`. */
function carryInto(definitions: Pick<RosterDefinitions, "get">, into: Map<string, number>, id: string, n: number) {
  into.set(id, (into.get(id) ?? 0) + n);
  for (const [inner, k] of Object.entries(definitions.get("wargear", id)?.data.includes ?? {})) carryInto(definitions, into, inner, n * k);
}

/** How many of each wargear the unit's selections of one option add, with bundles expanded. */
function addedBy(definitions: Pick<RosterDefinitions, "get">, picked: RosterUnit, option: string): Map<string, number> {
  const added = new Map<string, number>();
  for (const [id, n] of Object.entries(picked.options?.[option] ?? {})) if (n > 0) carryInto(definitions, added, id, n);
  return added;
}

/** Wargear counts after options, with bundles expanded. A model ID limits the counts to that type and its options. */
export function carried(definitions: Pick<RosterDefinitions, "get" | "modelsOf" | "optionsOf">, picked: RosterUnit, modelId?: string): Map<string, number> {
  const held = new Map<string, number>();
  const carry = (id: string, n: number) => carryInto(definitions, held, id, n);
  const counts = modelCounts(definitions, picked);
  for (const model of definitions.modelsOf(picked.unit)) {
    if (modelId !== undefined && model.id !== modelId) continue;
    for (const [id, n] of Object.entries(model.data.wargear)) carry(id, n * (counts.get(model.id) ?? 0));
  }
  if (modelId === undefined) {
    for (const [id, n] of Object.entries(definitions.get("unit", picked.unit)?.data.wargear ?? {})) carry(id, n);
  }
  for (const option of definitions.optionsOf(picked.unit)) {
    if (modelId !== undefined && option.data.carrier !== modelId) continue;
    for (const [id, n] of Object.entries(picked.options?.[option.id] ?? {})) {
      if (!(n > 0)) continue;
      carry(id, n);
      for (const [replaced, k] of Object.entries(option.data.replaces ?? {})) carry(replaced, -n * k);
    }
  }
  return held;
}

/** A printed unit with its total model count and, when present, its complete breakdown by model name. */
export type PrintedUnit = { name: string; models: number; modelCounts?: Record<string, number>; wargear?: Record<string, number> };
export type ImportMiss = {
  code: "unknown-unit" | "ambiguous-unit" | "unknown-model" | "ambiguous-models" | "model-count-mismatch" | "unknown-wargear" | "ambiguous-wargear";
  name: string;
};
export type ImportResult = { ok: true; unit: RosterUnit } | { ok: false; misses: ImportMiss[] };

// Compared as the localisation resolver compares names, so a list's plain hyphen matches the typographic dash a release prints.
const same = (a: string, b: string) => normalizeName(a) === normalizeName(b);

const isCount = (n: number) => Number.isSafeInteger(n) && n >= 0;

/**
 * The count of a choice that two printed spellings name, such as with a plain and a typographic hyphen: their sum, or the
 * first invalid count as printed, so `checkRoster` still reports it rather than a sum that hides it.
 */
const addedCount = (earlier: number | undefined, count: number) =>
  earlier === undefined ? count : !isCount(earlier) ? earlier : !isCount(count) ? count : earlier + count;

function importedModelCounts(models: Definition<"model">[], printed: PrintedUnit, misses: ImportMiss[]): Record<string, number> {
  if (printed.modelCounts) {
    const counts: Record<string, number> = Object.fromEntries(models.map(({ id }) => [id, 0]));
    for (const [name, quantity] of Object.entries(printed.modelCounts)) {
      const matches = models.filter((model) => same(model.name, name));
      if (matches.length !== 1) misses.push({ code: matches.length ? "ambiguous-models" : "unknown-model", name });
      else if (!Number.isSafeInteger(quantity) || quantity < 0) misses.push({ code: "model-count-mismatch", name });
      else counts[matches[0]!.id] += quantity;
    }
    if (!misses.length && (!Number.isSafeInteger(printed.models) || Object.values(counts).reduce((sum, n) => sum + n, 0) !== printed.models)) {
      misses.push({ code: "model-count-mismatch", name: printed.name });
    }
    return counts;
  }

  const bounds = models.map((m) => ({ id: m.id, ...modelBounds(m.data, printed.models) }));
  const variable = bounds.filter(({ min, max }) => min !== max);
  const fixed = bounds.filter(({ min, max }) => min === max).reduce((sum, { min }) => sum + min, 0);
  if (variable.length > 1) misses.push({ code: "ambiguous-models", name: printed.name });
  if (variable.length === 0 && printed.models !== fixed) misses.push({ code: "model-count-mismatch", name: printed.name });
  return Object.fromEntries(bounds.map((m) => [m.id, m === variable[0] ? printed.models - fixed : m.min]));
}

/**
 * Reads a printed unit into catalogue IDs by exact name, never by similarity. Legality is `checkRoster`'s job,
 * so a count that can be assigned to a variable model is checked there.
 */
export function importUnit(definitions: Definitions, faction: string, printed: PrintedUnit): ImportResult {
  const units = definitions.all("unit").filter((u) => u.data.faction === faction && same(u.name, printed.name));
  if (units.length !== 1) return { ok: false, misses: [{ code: units.length ? "ambiguous-unit" : "unknown-unit", name: printed.name }] };
  const unit = units[0]!;
  const misses: ImportMiss[] = [];

  const models = definitions.modelsOf(unit.id);
  const counts = importedModelCounts(models, printed, misses);

  const options = new Map<string, Record<string, number>>();
  const defaults = new Set([...models.flatMap((m) => Object.keys(m.data.wargear)), ...Object.keys(unit.data.wargear ?? {})]);
  const open = definitions.optionsOf(unit.id).filter((o) => armyRequirements(o.data).every((requirement) => armyHolds(requirement, faction)));
  for (const [name, count] of Object.entries(printed.wargear ?? {})) {
    // An option the list's army closes offers nothing, so a choice another army's option also offers is not ambiguous.
    const offers = open.flatMap((o) => o.data.choices.filter((id) => same(definitions.get("wargear", id)?.name ?? "", name)).map((id) => ({ o, id })));
    if (offers.length === 1) {
      const [{ o, id }] = offers as [typeof offers[number]];
      const chosen = options.get(o.id);
      options.set(o.id, { ...chosen, [id]: addedCount(chosen?.[id], count) });
    }
    else if (offers.length > 1) misses.push({ code: "ambiguous-wargear", name });
    else if (![...defaults].some((id) => same(definitions.get("wargear", id)?.name ?? "", name))) misses.push({ code: "unknown-wargear", name });
  }
  return misses.length > 0
    ? { ok: false, misses }
    : { ok: true, unit: { unit: unit.id, models: counts, ...(options.size ? { options: Object.fromEntries(options) } : {}) } };
}

export type PointsGap = { ref: Ref; models?: number; reason: Miss | "no-definition" };

// The mixes of a unit's first-copy rows at one size, where every such row gives one.
function mixesAt(snapshot: PointsSnapshot, ref: { faction: string; unit: string; models: number }) {
  const unit = snapshot.factions.find((f) => f.id === ref.faction)?.units.find((u) => u.id === ref.unit);
  const rows = unit?.tiers.find((t) => t.copies.from === 1)?.costs.filter((c) => c.models === ref.models) ?? [];
  return rows.length > 0 && rows.every((c) => c.mix) ? rows.map((c) => c.mix!) : undefined;
}

/**
 * Joins definitions to a points snapshot that uses the same catalogue IDs: every unit size and enhancement must
 * have a price, every detachment its detachment points, and every priced unit a definition. A unit no roster may
 * hold, with `perRoster` 0 and no limit above it, needs no price.
 */
export function pointsGaps(definitions: Definitions, snapshot: PointsSnapshot): PointsGap[] {
  const gaps: PointsGap[] = [];
  const miss = (ref: Ref, result: ReturnType<typeof lookupPoints>, models?: number) => {
    if (!result.ok) gaps.push({ ref, ...(models === undefined ? {} : { models }), reason: result.reason });
  };
  for (const unit of definitions.all("unit")) {
    if (unit.data.perRoster === 0 && !unit.data.limits?.some((l) => l.perRoster > 0)) continue;
    for (const models of unit.data.sizes) {
      const ref = { kind: "unit", faction: unit.data.faction, unit: unit.id, models } as const;
      const result = lookupPoints(snapshot, ref);
      // Rows of one size told apart by their mixes price it when each mix picks its row.
      const mixes = !result.ok && result.reason === "ambiguous-size" ? mixesAt(snapshot, ref) : undefined;
      if (mixes?.every((mix) => lookupPoints(snapshot, { ...ref, mix }).ok)) continue;
      miss({ kind: "unit", id: unit.id }, result, models);
    }
  }
  for (const detachment of definitions.all("detachment")) {
    miss({ kind: "detachment", id: detachment.id }, lookupPoints(snapshot, { kind: "detachment", faction: detachment.data.faction, detachment: detachment.id }));
  }
  for (const enhancement of definitions.all("enhancement")) {
    const faction = definitions.get("detachment", enhancement.data.detachment)!.data.faction;
    miss(
      { kind: "enhancement", id: enhancement.id },
      lookupPoints(snapshot, { kind: "enhancement", faction, detachment: enhancement.data.detachment, enhancement: enhancement.id }),
    );
  }
  for (const faction of snapshot.factions) {
    for (const unit of faction.units) if (!definitions.get("unit", unit.id)) gaps.push({ ref: { kind: "unit", id: unit.id }, reason: "no-definition" });
  }
  return gaps;
}
