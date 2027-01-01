import { Ajv2020 } from "ajv/dist/2020.js";
import { resolve, validateRelease, type Ref } from "../catalogue-identity/identity.ts";
import type { CatalogueRecord } from "../catalogue-releases/catalogue.ts";
import v1Schema from "./definitions.v1.schema.json" with { type: "json" };
import v2Schema from "./definitions.v2.schema.json" with { type: "json" };
import { armyFactions, type ArmyRequirement, armyRequirements, type Counts, type Definition, type DefinitionKind, type Definitions, type DefinitionsValidation, type DetachmentData, type Eligibility, type EnhancementData, type FactionData, KINDS, modelBounds, type OptionData, optionRequirements, type RosterBounds, type SizeBounds, type SizeMaximum, type UnitData, type WargearData, type When } from "./format.ts";
import { checkRoster } from "./roster.ts";

export * from "./format.ts";

// Problems a unit's first fielding cannot be held to: limits on the roster as a whole, and the allegiance it is yet to choose.
const ROSTER_WIDE = new Set(["roster-limit", "crucible-limit", "unit-limit", "unit-excluded", "ally-detachment", "ally-limit", "allegiance-missing"]);

const ajv = new Ajv2020({ allErrors: true }).addSchema(v1Schema).addSchema(v2Schema);
// Version 1 has no allegiance kind, so its map leaves that kind out.
const checkers = (schema: { $id: string }) =>
  new Map(KINDS.map((kind) => [kind, ajv.getSchema(`${schema.$id}#/$defs/${kind}`)] as const).filter((pair): pair is [DefinitionKind, NonNullable<(typeof pair)[1]>] => pair[1] !== undefined));
const checkData = { 1: checkers(v1Schema), 2: checkers(v2Schema) };

const UPGRADE_COPIES = 3;
const counted = (ids: string[] | undefined) => ids && Object.fromEntries(ids.map((id) => [id, 1]));
/**
 * Reads version 1 data as version 2: wargear lists name one of each, an upgrade may be taken by three units, and an
 * enhancement's keywords are its whole eligibility, with no CHARACTER or EPIC HERO rule beside them.
 */
function fromV1(kind: DefinitionKind, data: any): any {
  if (kind === "enhancement") {
    const { keywords: { all, none } = {} as { all?: string[]; none?: string[] }, ...rest } = data;
    const eligibility: Eligibility = { anyOf: [all ? { keywords: all } : {}], ...(none ? { excludedKeywords: none } : {}), epicHeroes: true, nonCharacters: true };
    return { ...rest, ...(data.upgrade ? { perRoster: UPGRADE_COPIES } : {}), eligibility };
  }
  if (kind === "model") return { ...data, wargear: counted(data.wargear) };
  if (kind === "roster-option" && data.replaces) return { ...data, replaces: counted(data.replaces) };
  if (kind === "wargear" && data.includes) return { ...data, includes: counted(data.includes) };
  return data;
}

const whenRefs = (when: When | undefined): Ref[] => [
  ...(when?.faction ? [{ kind: "faction", id: when.faction }] : []),
  ...(when?.detachment ? [{ kind: "detachment", id: when.detachment }] : []),
  ...(when?.warlord ? [{ kind: "model", id: when.warlord }] : []),
  ...(when?.allegiance ? [{ kind: "allegiance", id: when.allegiance }] : []),
  ...(when?.wargear ? [{ kind: "wargear", id: when.wargear }] : []),
];

// Every ID a record's data names, with the kind it must resolve to.
function namedRefs(kind: DefinitionKind, data: any): Ref[] {
  const refs = (k: string, ids: string[] = []) => ids.map((id) => ({ kind: k, id }));
  switch (kind) {
    case "faction": {
      const faction = data as FactionData;
      const allies = faction.allies ?? [];
      return [
        ...refs("detachment", faction.unitLimits?.flatMap((l) => l.detachments?.map((d) => d.detachment) ?? [])),
        ...refs("faction", faction.parent ? [faction.parent] : []),
        ...refs("unit", faction.excludedUnits),
        ...refs("detachment", faction.excludedDetachments),
        ...refs("model", faction.withoutDetachments?.warlords),
        ...refs("unit", allies.flatMap((a) => a.units)),
        ...refs("detachment", allies.flatMap((a) => a.detachments ?? [])),
        ...refs("battle-size", allies.flatMap((a) => [...(a.points ?? []), ...(a.limits ?? [])].map((row) => row.battleSize))),
      ];
    }
    case "detachment": {
      const detachment = data as DetachmentData;
      return [
        ...refs("faction", [detachment.faction]),
        ...refs("unit", detachment.excludedUnits),
        ...refs("model", [...(detachment.warlords ?? []), ...(detachment.requiredWarlords ?? [])]),
        ...refs("allegiance", detachment.allegianceLimits?.flatMap((l) => l.allegiances)),
      ];
    }
    case "enhancement": {
      const { detachment, eligibility } = data as EnhancementData;
      return [
        ...refs("detachment", [detachment]),
        ...refs("unit", eligibility.anyOf.flatMap((entry) => (entry.unit ? [entry.unit] : []))),
        ...refs("wargear", eligibility.requiredWargear),
      ];
    }
    case "unit": {
      const unit = data as UnitData;
      return [
        ...refs("faction", [unit.faction]),
        ...refs("wargear", Object.keys(unit.wargear ?? {})),
        ...(unit.conditionalKeywords ?? []).flatMap((c) => whenRefs(c.when)),
        ...refs("battle-size", unit.limits?.map((l) => l.battleSize)),
        ...(unit.limits ?? []).flatMap((l) => whenRefs(l.when)),
        ...refs("model", unit.compositions?.flatMap((c) => Object.keys(c))),
        ...refs("model", unit.modelGroups?.flatMap((group) => group.models)),
        ...refs("model", unit.optionGroups?.flatMap((group) => (group.carrier ? [group.carrier] : []))),
        ...refs("roster-option", unit.optionGroups?.flatMap((group) => group.options.map((member) => member.option))),
        ...refs("roster-option", unit.uniformOptions?.flat()),
        ...refs("wargear", unit.optionGroups?.flatMap((group) => group.options.flatMap((member) => member.choices ?? []))),
        ...refs("roster-option", Object.keys(unit.defaults ?? {})),
        ...refs("wargear", Object.values(unit.defaults ?? {}).flatMap((counts) => Object.keys(counts))),
        ...refs("model", Object.keys(unit.defaultModels ?? {})),
        ...refs("model", unit.coreAbilities?.flatMap((entry) => entry.models ?? [])),
        ...refs("allegiance", unit.allegiances?.flatMap((offer) => offer.choices)),
        ...refs("detachment", unit.allegiances?.flatMap((offer) => (offer.detachment ? [offer.detachment] : []))),
        ...refs("wargear", unit.allegiances?.flatMap((offer) => Object.values(offer.requires ?? {}))),
        ...refs("wargear", unit.weapons),
      ];
    }
    case "model":
      return [...refs("unit", [data.unit]), ...refs("wargear", [...Object.keys(data.wargear), ...(data.weapons ?? [])])];
    case "roster-option":
      return [
        ...refs("unit", [data.unit]),
        ...refs("model", data.carrier ? [data.carrier] : []),
        ...refs("wargear", [...Object.keys(data.replaces ?? {}), ...data.choices, ...optionRequirements(data).flatMap((r) => r.choices)]),
        ...refs("roster-option", optionRequirements(data).map((r) => r.option)),
        ...refs("faction", armyRequirements(data).flatMap(armyFactions)),
      ];
    case "wargear":
      return refs("wargear", Object.keys(data.includes ?? {}));
    default:
      return [];
  }
}

/** The rule summaries a record names, which are ability entries rather than roster records. */
function namedSummaries(kind: DefinitionKind, data: unknown): string[] {
  if (kind === "wargear") return (data as WargearData).rules ?? [];
  if (kind === "faction") return (data as FactionData).armyRules ?? [];
  if (kind !== "detachment") return [];
  const { stratagems = [], enhancements = [] } = data as DetachmentData;
  return [...stratagems, ...enhancements];
}

/** The weapon profiles a record names, which are datasheet profile entries rather than roster records. */
const namedProfiles = (kind: DefinitionKind, data: unknown): string[] => (kind === "wargear" ? ((data as WargearData).profiles ?? []) : []);

/**
 * Validates the records of a rules version against its identity release. A record's data may only name
 * entries its identity entry references, so release coverage and dependency reports see every join.
 * Records carrying `formatVersion: 2` in their data are version 2; all records of one call share a version.
 * `combatPatrol` holds the IDs of the Combat Patrol Detachments, which the Combat Patrol mission pack's primaries name
 * and no army construction offers.
 */
export function validateDefinitions(identityValue: unknown, records: CatalogueRecord[], { combatPatrol = new Set<string>() }: { combatPatrol?: ReadonlySet<string> } = {}): DefinitionsValidation {
  const identityResult = validateRelease(identityValue);
  if (!identityResult.ok) return { ok: false, errors: identityResult.errors.map((e) => `identity ${e}`) };
  const identity = identityResult.release;
  const errors: string[] = [];
  const byKey = new Map<string, Definition>();
  const key = (kind: string, id: string) => `${kind}:${id}`;
  const entries = new Map(identity.entries.map((entry) => [key(entry.kind, entry.id), entry]));
  const versionOf = (record: CatalogueRecord) => ((record.data as { formatVersion?: unknown })?.formatVersion === 2 ? 2 : 1);
  const formatVersion = records.length > 0 ? versionOf(records[0]!) : 2;
  if (records.some((record) => versionOf(record) !== formatVersion)) return { ok: false, errors: ["records mix roster definition format versions 1 and 2"] };

  for (const record of records) {
    const at = key(record.kind, record.id);
    if (record.rulesVersion.edition !== identity.rulesVersion.edition || record.rulesVersion.update !== identity.rulesVersion.update) {
      errors.push(`${at} belongs to a different rules version`);
      continue;
    }
    const check = checkData[formatVersion].get(record.kind as DefinitionKind);
    if (!check) {
      errors.push(`${at} is not a roster definition kind`);
      continue;
    }
    if (!check(record.data)) {
      errors.push(...(check.errors ?? []).map((e) => `${at} data${e.instancePath} ${e.message}`));
      continue;
    }
    const entry = entries.get(at);
    if (!entry || entry.retired) {
      errors.push(`${at} is ${resolve(identity, record).status} in the identity release`);
      continue;
    }
    if (byKey.has(at)) errors.push(`${at} has more than one record`);
    const data = formatVersion === 1 ? fromV1(record.kind as DefinitionKind, record.data) : record.data;
    byKey.set(at, { id: record.id, name: entry.name, data });
  }

  const kindOf = (at: string) => at.slice(0, at.indexOf(":")) as DefinitionKind;
  const byKind = Map.groupBy(byKey, ([at]) => kindOf(at));
  for (const definitions of byKind.values()) definitions.sort(([a], [b]) => (a < b ? -1 : 1));
  const all = <K extends DefinitionKind>(kind: K) => (byKind.get(kind) ?? []).map(([, definition]) => definition as Definition<K>);
  const get = <K extends DefinitionKind>(kind: K, id: string) => byKey.get(key(kind, id)) as Definition<K> | undefined;
  const models = all("model");
  const options = all("roster-option");
  const modelsByUnit = Map.groupBy(models, (model) => model.data.unit);
  const optionsByUnit = Map.groupBy(options, (option) => option.data.unit);
  const modelsOf = (unit: string) => modelsByUnit.get(unit)?.slice() ?? [];
  const optionsOf = (unit: string) => optionsByUnit.get(unit)?.slice() ?? [];

  for (const [at, definition] of byKey) {
    const kind = kindOf(at);
    const entry = entries.get(at)!;
    for (const ref of namedRefs(kind, definition.data)) {
      const target = key(ref.kind, ref.id);
      if (!byKey.has(target)) errors.push(`${at} names ${target}, which has no record`);
      else if (!entry.references?.some((r) => r.kind === ref.kind && r.id === ref.id)) errors.push(`${at} names ${target} but its identity entry does not reference it`);
    }
    // A faction's army rules, a detachment's cards and a piece of wargear's rules are rule summaries, outside the roster category, so they need
    // a current entry, not a record.
    for (const id of namedSummaries(kind, definition.data)) {
      const target = key("ability", id);
      if (!entries.get(target) || entries.get(target)!.retired) errors.push(`${at} names ${target}, which is not a current entry`);
      else if (!entry.references?.some((r) => r.kind === "ability" && r.id === id)) errors.push(`${at} names ${target} but its identity entry does not reference it`);
    }
    for (const id of namedProfiles(kind, definition.data)) {
      const target = key("weapon-profile", id);
      if (!entries.get(target) || entries.get(target)!.retired) errors.push(`${at} names ${target}, which is not a current entry`);
      else if (!entry.references?.some((r) => r.kind === "weapon-profile" && r.id === id)) errors.push(`${at} names ${target} but its identity entry does not reference it`);
    }
  }

  const checkSizeBounds = (at: string, bounds: readonly (SizeBounds | SizeMaximum)[], unit: string) => {
    const sizes = get("unit", unit)?.data.sizes;
    const seen = new Set<number>();
    for (const row of bounds) {
      if (sizes && !sizes.includes(row.size)) errors.push(`${at} names unlisted size ${row.size}`);
      if (seen.has(row.size)) errors.push(`${at} repeats size ${row.size}`);
      seen.add(row.size);
      if ("min" in row && row.min > row.max) errors.push(`${at} size ${row.size} min is above max`);
    }
  };
  const checkRosterBounds = (at: string, { min, max }: RosterBounds) => {
    if (min !== undefined && max !== undefined && min > max) errors.push(`${at} min is above max`);
  };
  const ownModel = (at: string, id: string, unit: string) => {
    const model = get("model", id);
    if (model && model.data.unit !== unit) errors.push(`${at} names model:${id}, which belongs to another unit`);
  };

  for (const faction of all("faction")) {
    const ownDetachment = (at: string, id: string) => {
      const detachment = get("detachment", id);
      if (detachment && detachment.data.faction !== faction.id && detachment.data.faction !== faction.data.parent) errors.push(`${at} names detachment:${id}, which belongs to another faction`);
    };
    for (const [i, ally] of (faction.data.allies ?? []).entries()) for (const id of ally.detachments ?? []) ownDetachment(`faction:${faction.id} allies/${i}`, id);
    for (const [i, limit] of (faction.data.unitLimits ?? []).entries()) {
      const path = `faction:${faction.id} unitLimits/${i}`;
      checkRosterBounds(path, limit);
      if (limit.anyOf) {
        const named = [...new Set(limit.anyOf.flat())].sort();
        if (JSON.stringify(named) !== JSON.stringify([...limit.keywords].sort())) errors.push(`${path} keywords must list every keyword its anyOf names`);
        // A reader that does not know anyOf counts only units holding every keyword, fewer than the entry counts: a minimum
        // would make it stricter than the entry.
        if (limit.min !== undefined || limit.detachments?.some((row) => row.min !== undefined)) errors.push(`${path} has anyOf and a min`);
        const within = (a: string[], b: string[]) => a.every((k) => b.includes(k));
        if (limit.anyOf.some((a, i) => limit.anyOf!.some((b, j) => i !== j && within(a, b)))) errors.push(`${path} has an anyOf alternative within another`);
      }
      const seen = new Set<string>();
      for (const row of limit.detachments ?? []) {
        checkRosterBounds(`${path} detachment:${row.detachment}`, row);
        if (seen.has(row.detachment)) errors.push(`${path} names detachment:${row.detachment} more than once`);
        seen.add(row.detachment);
        ownDetachment(path, row.detachment);
      }
    }
  }

  for (const detachment of all("detachment")) {
    for (const [i, limit] of (detachment.data.allegianceLimits ?? []).entries()) checkRosterBounds(`detachment:${detachment.id} allegianceLimits/${i}`, limit);
  }
  const includes = (id: string) => Object.keys(get("wargear", id)?.data.includes ?? {});
  for (const faction of all("faction")) {
    const { parent } = faction.data;
    if (parent === faction.id) errors.push(`faction:${faction.id} names itself as its parent`);
    else if (parent && get("faction", parent)?.data.parent) errors.push(`faction:${faction.id} names faction:${parent}, which has a parent of its own`);
    for (const id of faction.data.excludedDetachments ?? []) {
      const owner = get("detachment", id)?.data.faction;
      if (owner !== undefined && (!parent || owner !== parent)) errors.push(`faction:${faction.id} excludes detachment:${id}, which is not its parent's`);
    }
    if (faction.data.withoutDetachments && all("detachment").some((d) => d.data.faction === faction.id || d.data.faction === parent)) {
      errors.push(`faction:${faction.id} takes no detachments but it or its parent has some`);
    }
  }

  for (const unit of all("unit")) {
    const at = key("unit", unit.id);
    const models = modelsOf(unit.id);
    for (const model of models)
      for (const keyword of model.data.keywords ?? []) if (unit.data.keywords.includes(keyword)) errors.push(`${key("model", model.id)} repeats its unit's keyword ${keyword}`);
    for (const keyword of unit.data.factionKeywords ?? []) if (!unit.data.keywords.includes(keyword)) errors.push(`${at} faction keyword ${keyword} is not one of its keywords`);
    // A unit's weapons hold every weapon its models list, so a reader can order a model's from the unit's.
    if (unit.data.weapons)
      for (const model of models)
        for (const id of model.data.weapons ?? []) if (!unit.data.weapons.includes(id)) errors.push(`${key("model", model.id)} lists wargear:${id} among its weapons, but its unit's weapons do not`);
    if (models.length === 0) errors.push(`${at} has no models`);
    for (const size of unit.data.sizes) {
      const bounds = models.map(({ data }) => modelBounds(data, size));
      const least = bounds.reduce((sum, { min }) => sum + min, 0);
      const most = bounds.reduce((sum, { max }) => sum + max, 0);
      if (models.length > 0 && (size < least || size > most)) errors.push(`${at} size ${size} is outside its models' ${least}-${most}`);
    }
    for (const [i, composition] of (unit.data.compositions ?? []).entries()) {
      const path = `${at} compositions/${i}`;
      for (const [id, bounds] of Object.entries(composition)) {
        ownModel(path, id, unit.id);
        if (bounds.min > bounds.max) errors.push(`${path} model:${id} min is above max`);
      }
    }
    if (unit.data.compositions) {
      const reach = unit.data.compositions.map((c) => Object.values(c).reduce((r, b) => ({ min: r.min + b.min, max: r.max + b.max }), { min: 0, max: 0 }));
      for (const size of unit.data.sizes) if (!reach.some(({ min, max }) => size >= min && size <= max)) errors.push(`${at} size ${size} fits none of its compositions`);
    }
    const given = new Set<string>();
    for (const [i, entry] of (unit.data.coreAbilities ?? []).entries()) {
      for (const id of entry.models ?? []) ownModel(`${at} coreAbilities/${i}`, id, unit.id);
      if (entry.record) {
        const target = key(entry.record.kind, entry.record.id);
        const ability = entries.get(target);
        const where = `${at} coreAbilities/${i}/record names ${target}`;
        if (!ability || ability.absent || ability.retired) errors.push(`${where}, which is not a current entry`);
        else if (!entries.get(at)?.references?.some((ref) => key(ref.kind, ref.id) === target)) errors.push(`${where} but its identity entry does not reference it`);
        else if (entry.record.kind === "ability" && !ability.references?.some((ref) => ref.kind === "unit" && ref.id === unit.id)) errors.push(`${where}, which this unit does not print`);
        else if (entry.ability !== "damaged") {
          const core = entries.get(key("core-ability", entry.ability));
          if (!core || !ability.references?.some((ref) => ref.kind === "core-ability" && ref.id === entry.ability)) {
            errors.push(`${where}, which does not reference core-ability:${entry.ability}`);
          } else if (ability.name.toLowerCase() !== core.name.toLowerCase()) {
            errors.push(`${where}, whose printed name is not ${core.name}`);
          }
        }
      }
      for (const id of entry.models ?? models.map((model) => model.id)) {
        if (given.has(`${id} ${entry.ability}`)) errors.push(`${at} gives model:${id} core ability ${entry.ability} more than once`);
        given.add(`${id} ${entry.ability}`);
      }
    }
    for (const [i, group] of (unit.data.modelGroups ?? []).entries()) {
      const path = `${at} modelGroups/${i}`;
      if (group.min > group.max) errors.push(`${path} min is above max`);
      if (group.bySize) checkSizeBounds(`${path} bySize`, group.bySize, unit.id);
      for (const id of group.models) ownModel(path, id, unit.id);
    }
    const tied = new Set<string>();
    for (const [i, group] of (unit.data.uniformOptions ?? []).entries()) {
      const path = `${at} uniformOptions/${i}`;
      const carriers = new Set<string>();
      const offers = new Set<string>();
      for (const id of group) {
        if (tied.has(id)) errors.push(`${path} names roster-option:${id}, which another entry names`);
        tied.add(id);
        const option = get("roster-option", id);
        if (!option) continue;
        if (option.data.unit !== unit.id) errors.push(`${path} names roster-option:${id}, which belongs to another unit`);
        else if (!option.data.uniform) errors.push(`${path} names roster-option:${id}, which is not uniform`);
        if (!option.data.carrier || carriers.has(option.data.carrier)) errors.push(`${path} names roster-option:${id}, whose carrier is not one only it names`);
        if (option.data.carrier) carriers.add(option.data.carrier);
        offers.add(option.data.choices.filter((w) => !(option.data.substitutes ?? []).includes(w)).toSorted().join(","));
      }
      if (offers.size > 1) errors.push(`${path} names options offering different choices besides their substitutes`);
    }
    for (const [i, group] of (unit.data.optionGroups ?? []).entries()) {
      const path = `${at} optionGroups/${i}`;
      const seen = new Map<string, string[] | undefined>();
      for (const { option: id, choices } of group.options) {
        const before = seen.get(id);
        if (seen.has(id) && (!before || !choices || choices.some((w) => before.includes(w)))) errors.push(`${path} names roster-option:${id} more than once`);
        seen.set(id, !seen.has(id) ? choices : before && choices ? [...before, ...choices] : undefined);
        const option = get("roster-option", id);
        if (option && option.data.unit !== unit.id) errors.push(`${path} names roster-option:${id}, which belongs to another unit`);
        for (const w of choices ?? []) if (option && !option.data.choices.includes(w)) errors.push(`${path} names wargear:${w}, which roster-option:${id} does not offer`);
      }
      if ((group.per === "carrier") !== (group.carrier !== undefined)) errors.push(`${path} names a carrier exactly when it scales per carrier`);
      if (group.carrier) ownModel(path, group.carrier, unit.id);
      if (group.bySize) checkSizeBounds(`${path} bySize`, group.bySize, unit.id);
      if ((group.min ?? 0) > group.max) errors.push(`${path} min is above max`);
    }
    if (unit.data.limits?.some((l) => l.when?.allegiance)) errors.push(`${at} limits name an allegiance, which holds only in conditional keywords`);
    if (unit.data.limits?.some((l) => l.when?.wargear)) errors.push(`${at} limits name wargear, which holds only in conditional keywords`);
    // Everything the unit can carry: its models' and its own wargear, its options' choices, and what bundles include.
    const carried = new Set([...models.flatMap((m) => Object.keys(m.data.wargear)), ...Object.keys(unit.data.wargear ?? {}), ...optionsOf(unit.id).flatMap((o) => o.data.choices)]);
    for (const id of carried) for (const inner of includes(id)) carried.add(inner);
    for (const [i, conditional] of (unit.data.conditionalKeywords ?? []).entries()) {
      const path = `${at} conditionalKeywords/${i}`;
      const { wargear } = conditional.when;
      if (wargear && !carried.has(wargear)) errors.push(`${path} names wargear:${wargear}, which the unit cannot carry`);
      for (const keyword of conditional.replaces ?? []) if (!unit.data.keywords.includes(keyword)) errors.push(`${path} replaces ${keyword}, which is not one of its keywords`);
    }
    for (const [i, offer] of (unit.data.allegiances ?? []).entries()) {
      for (const [choice, wargear] of Object.entries(offer.requires ?? {})) {
        if (!offer.choices.includes(choice)) errors.push(`${at} allegiances/${i} requires allegiance:${choice}, which it does not offer`);
        if (!carried.has(wargear)) errors.push(`${at} allegiances/${i} requires wargear:${wargear}, which the unit cannot carry`);
      }
    }
    const always = new Set<string>();
    const seenLimits = new Set<string>();
    for (const limit of unit.data.limits ?? []) {
      const rowKey = JSON.stringify([limit.battleSize, limit.when ?? null]);
      if (seenLimits.has(rowKey)) errors.push(`${at} limits battle-size:${limit.battleSize} more than once`);
      else if (always.has(limit.battleSize)) errors.push(`${at} limits battle-size:${limit.battleSize} after a row that always applies`);
      seenLimits.add(rowKey);
      if (!limit.when) always.add(limit.battleSize);
    }
  }
  for (const model of models) {
    if (model.data.min > model.data.max) errors.push(`model:${model.id} min is above max`);
    if (model.data.bySize) checkSizeBounds(`model:${model.id} bySize`, model.data.bySize, model.data.unit);
  }
  for (const option of options) {
    const at = key("roster-option", option.id);
    const { unit, carrier, choose, bySize, replaces = {}, choices, caps = [], uniform, substitutes } = option.data;
    const carrierModel = carrier ? get("model", carrier) : undefined;
    if (choose.min > choose.max) errors.push(`${at} choose min is above max`);
    if (bySize) checkSizeBounds(`${at} bySize`, bySize, unit);
    if (carrierModel && carrierModel.data.unit !== unit) errors.push(`${at} carrier model:${carrier} belongs to another unit`);
    const carriers = carrier ? [carrierModel?.data] : [...modelsOf(unit).map((m) => m.data), get("unit", unit)?.data];
    for (const [id, n] of Object.entries(replaces)) {
      const most = Math.max(0, ...carriers.map((m) => m?.wargear?.[id] ?? 0));
      if (most === 0) errors.push(`${at} replaces wargear:${id}, which its carriers do not carry`);
      else if (most < n) errors.push(`${at} replaces ${n} of wargear:${id}, but its carriers carry ${most}`);
    }
    for (const id of choices) if (Object.hasOwn(replaces, id)) errors.push(`${at} offers wargear:${id}, which it also replaces`);
    for (const [i, cap] of caps.entries()) {
      for (const id of cap.choices) if (!choices.includes(id)) errors.push(`${at} caps wargear:${id}, which it does not offer`);
      if (cap.bySize) checkSizeBounds(`${at} caps[${i}] bySize`, cap.bySize, unit);
    }
    if (substitutes) {
      if (!uniform) errors.push(`${at} has substitutes but is not uniform`);
      for (const id of substitutes) if (!choices.includes(id)) errors.push(`${at} substitutes wargear:${id}, which it does not offer`);
      if (choices.every((id) => substitutes.includes(id))) errors.push(`${at} has no choice besides its substitutes`);
    }
    for (const requirement of optionRequirements(option.data)) {
      const required = get("roster-option", requirement.option);
      if (requirement.option === option.id) errors.push(`${at} requires itself`);
      else if (required && required.data.unit !== unit) errors.push(`${at} requires roster-option:${requirement.option}, which belongs to another unit`);
      for (const id of requirement.choices) if (required && !required.data.choices.includes(id)) errors.push(`${at} requires wargear:${id}, which roster-option:${requirement.option} does not offer`);
    }
    if (optionRequirements(option.data).length && (choose.min > 0 || bySize?.some(({ min }) => min > 0))) errors.push(`${at} requires another option but has a minimum`);
    // An army requirement names only armies that can hold the unit: its own faction, a faction whose parent that is, or
    // one whose ally entries offer it.
    const holder = get("unit", unit)?.data.faction;
    for (const id of armyRequirements(option.data).flatMap(armyFactions)) {
      const faction = get("faction", id);
      if (faction && holder !== undefined && id !== holder && faction.data.parent !== holder && !faction.data.allies?.some((a) => a.units.includes(unit))) {
        errors.push(`${at} requires faction:${id}, whose rosters cannot hold unit:${unit}`);
      }
    }
  }
  for (const wargear of all("wargear")) {
    const held = Object.values(wargear.data.includes ?? { [wargear.id]: 2 }).reduce((sum, n) => sum + n, 0);
    if (held < 2) errors.push(`wargear:${wargear.id} includes fewer than two items`);
    const reached = new Set(includes(wargear.id));
    for (const id of reached) for (const inner of includes(id)) reached.add(inner);
    if (reached.has(wargear.id)) errors.push(`wargear:${wargear.id} includes itself`);
  }

  if (errors.length > 0) return { ok: false, errors };
  const status = (kind: string, id: string) => resolve(identity, { kind, id }).status;
  const definitions: Definitions = { identity, formatVersion, get, all, modelsOf, optionsOf, status };
  // A unit's first fielding must be one checkRoster accepts under its faction's first Detachment army construction
  // offers; roster-wide limits are not the unit's to meet.
  for (const unit of all("unit")) {
    const { defaults, defaultModels } = unit.data;
    if (!defaults && !defaultModels) continue;
    const detachment = all("detachment").find((d) => d.data.faction === unit.data.faction && !combatPatrol.has(d.id))?.id ?? "";
    const roster = { faction: unit.data.faction, detachment, units: [{ unit: unit.id, ...(defaultModels ? { models: defaultModels } : {}), ...(defaults ? { options: defaults } : {}) }] };
    for (const problem of checkRoster(definitions, roster)) {
      if (problem.unit === 0 && !ROSTER_WIDE.has(problem.code)) errors.push(`unit:${unit.id} defaults are not a legal fielding: ${problem.message}`);
    }
  }
  return errors.length > 0 ? { ok: false, errors } : { ok: true, definitions };
}
