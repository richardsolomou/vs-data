import { Ajv2020 } from "ajv/dist/2020.js";
import { REQUIRED, type Gap, type TransportProfileData, type UnitProfileData, type WeaponProfileData } from "../datasheet-profiles/profiles.ts";
import profilesSchema from "../datasheet-profiles/profiles.v1.schema.json" with { type: "json" };
import type { CoreAbility } from "../roster-definitions/definitions.ts";
import rosterSchema from "../roster-definitions/definitions.v2.schema.json" with { type: "json" };
import { links, parseSummary } from "../rule-summaries/markdown.ts";
import schema from "./combat-patrol.v1.schema.json" with { type: "json" };

/** A Combat Patrol: a fixed force a player takes whole. Its record has the ID of the Detachment it belongs to. */
export type CombatPatrol = {
  units: PatrolUnit[];
  /** The Enhancements a player picks one of. */
  enhancements: PatrolEnhancement[];
  stratagems: string[];
  /** The records of the patrol's army and Detachment rules, Enhancements and Stratagems. */
  rules?: PatrolRuleRef[];
};
/** A rule's record: a `patrol-rule` of the patrol's own, or the `ability` that already summarises the same words. */
export type PatrolRuleRef = { kind: "ability" | "patrol-rule"; id: string };
/** `id` is its `patrol-rule` identity entry's, `units` the units that can have it, and `upgrade` marks one a unit has rather than a model. */
export type PatrolEnhancement = { id?: string; name: string; default?: true; upgrade?: true; units?: string[] };
export type PatrolUnit = {
  id: string;
  name: string;
  warlord?: true;
  /** The keywords every model of the unit holds. */
  keywords?: string[];
  factionKeywords?: string[];
  coreAbilities?: CoreAbility[];
  /** The records of the datasheet's other abilities, in the order it prints them. */
  abilities?: PatrolRuleRef[];
  /** The patrol's units this one can join as a Leader. */
  leads?: string[];
  transport?: Pick<TransportProfileData, "capacity">;
  gaps?: Gap[];
  models: PatrolModel[];
  /** The stat lines of each weapon the unit's models have, by the name in their `wargear`. */
  weapons?: { name: string; profiles: PatrolWeaponProfile[] }[];
};
export type PatrolModel = {
  name: string;
  count: number;
  /** Keywords this model holds beyond the unit's. */
  keywords?: string[];
  profile?: Omit<UnitProfileData, "unit" | "models" | "baseSizeSource">;
  wargear: { name: string; count: number }[];
};
export type PatrolWeaponProfile = Omit<WeaponProfileData, "unit" | "wargear"> & { name?: string };
export type PatrolValidation = { ok: true; patrol: CombatPatrol } | { ok: false; errors: string[] };

const checkSchema = new Ajv2020({ allErrors: true }).addSchema([profilesSchema, rosterSchema]).compile<CombatPatrol>(schema);

// A stat line states each characteristic or gives a gap for it, never both, as a profile record does.
function statErrors(path: string, required: string[], line: { gaps?: Gap[] }): string[] {
  const stated = new Set(Object.keys(line));
  const gapped = new Set((line.gaps ?? []).map((gap) => gap.field));
  return [
    ...[...gapped].filter((field) => stated.has(field)).map((field) => `${path} states ${field} and also a gap for it`),
    ...required.filter((field) => !stated.has(field) && !gapped.has(field)).map((field) => `${path} has no ${field} and no gap for it`),
  ];
}

function sheetErrors(path: string, unit: PatrolUnit, units: PatrolUnit[]): string[] {
  const errors: string[] = [];
  const profiled = unit.models.filter((model) => model.profile).length;
  if (profiled && profiled < unit.models.length) errors.push(`${path}/models has a profile for ${profiled} of ${unit.models.length} models`);
  unit.models.forEach((model, i) => {
    for (const keyword of model.keywords ?? []) if (unit.keywords?.includes(keyword)) errors.push(`${path}/models/${i}/keywords repeats the unit's ${keyword}`);
    if (!model.profile) return;
    const at = `${path}/models/${i}/profile`;
    errors.push(...statErrors(at, REQUIRED["unit-profile"], model.profile));
    for (const { summary } of [model.profile.invulnerableSave ?? []].flat()) {
      if (summary === undefined) continue;
      const parsed = parseSummary(summary);
      if (!parsed.ok) errors.push(`${at} invulnerable save summary ${parsed.error}`);
      else if (links(parsed.blocks).length) errors.push(`${at} invulnerable save summary has a link`);
    }
  });
  const carried = new Set(unit.models.flatMap((model) => model.wargear.map((item) => item.name)));
  unit.weapons?.forEach(({ name, profiles }, i) => {
    const at = `${path}/weapons/${i}`;
    if (!carried.has(name)) errors.push(`${at} is "${name}", which no model of the unit has`);
    // A weapon used at range and in melee prints both lines under its own name, as a Guardian Spear does.
    const modes = new Set(profiles.map((profile) => `${profile.range === "melee"} ${profile.name}`));
    if (profiles.length > 1 && (profiles.some((profile) => !profile.name) || modes.size < profiles.length)) errors.push(`${at} has several profiles, so each needs a name no other ranged or melee one has`);
    profiles.forEach((profile, j) => {
      errors.push(...statErrors(`${at}/profiles/${j}`, REQUIRED["weapon-profile"].filter((field) => field !== "wargear"), profile));
      for (const keyword of Object.keys(profile.keywordRules ?? {})) if (!profile.keywords?.includes(keyword)) errors.push(`${at}/profiles/${j} gives a rule for ${keyword}, which it does not have`);
    });
  });
  for (const id of unit.leads ?? []) if (id === unit.id || !units.some((other) => other.id === id)) errors.push(`${path}/leads names ${id}, which is no other unit of the patrol`);
  const stated = new Set(Object.keys(unit));
  for (const { field } of unit.gaps ?? []) if (stated.has(field)) errors.push(`${path} states ${field} and also a gap for it`);
  return errors;
}

/** What the release knows of a rule a patrol names: its identity name and its record's `ruleType`, or undefined without a record. */
export type RuleLookup = (ref: PatrolRuleRef) => { name: string; ruleType?: string } | undefined;

/** Every rule a patrol names, each once. */
export const patrolRules = (patrol: CombatPatrol): PatrolRuleRef[] => [
  ...new Map([...(patrol.rules ?? []), ...patrol.units.flatMap((unit) => unit.abilities ?? [])].map((ref) => [`${ref.kind}:${ref.id}`, ref])).values(),
];

/** What is wrong with the rules a patrol names, read against the release that holds their records. */
export function patrolRuleErrors(patrol: CombatPatrol, lookup: RuleLookup): string[] {
  const errors: string[] = [];
  const read = (path: string, refs: PatrolRuleRef[] = [], allowed: (ruleType?: string) => boolean) =>
    refs.flatMap((ref, i) => {
      const rule = lookup(ref);
      if (!rule) errors.push(`${path}/${i} names ${ref.kind}:${ref.id}, which has no record`);
      else if (!allowed(rule.ruleType)) errors.push(`${path}/${i} names ${ref.kind}:${ref.id}, a rule of type ${rule.ruleType}`);
      return rule ? [{ ...rule, id: ref.id }] : [];
    });
  patrol.units.forEach((unit, i) => read(`/units/${i}/abilities`, unit.abilities, (type) => type === "unit-ability"));
  const rules = read("/rules", patrol.rules, (type) => type !== undefined && type !== "unit-ability");
  // A Stratagem's or Enhancement's record is found by the name the patrol lists.
  for (const [type, names] of [["stratagem", patrol.stratagems], ["enhancement", patrol.enhancements.map((enhancement) => enhancement.name)]] as const) {
    const found = rules.filter((rule) => rule.ruleType === type).map((rule) => rule.name);
    for (const name of found) if (!names.includes(name)) errors.push(`/rules has the ${type} "${name}", which the patrol does not list`);
    if (new Set(found).size < found.length) errors.push(`/rules has two records of one ${type}`);
    if (patrol.rules) for (const name of names) if (!found.includes(name)) errors.push(`/rules has no record of the ${type} "${name}"`);
  }
  for (const { id, name } of (patrol.rules && patrol.enhancements) ?? []) {
    const rule = rules.find((r) => r.ruleType === "enhancement" && r.name === name);
    if (id !== undefined && rule && rule.id !== id) errors.push(`/rules has ${rule.id} for the enhancement "${name}", whose ID is ${id}`);
  }
  return errors;
}

/** The weapon-ability records a patrol's profiles name in `keywordRules`, each once. */
export const patrolKeywordRules = (patrol: CombatPatrol): string[] => [
  ...new Set(patrol.units.flatMap((unit) => (unit.weapons ?? []).flatMap((weapon) => weapon.profiles.flatMap((profile) => Object.values(profile.keywordRules ?? {}))))),
];

/** Validates a `combat-patrol` record's data. Each error starts with the JSON pointer of the part it is about. */
export function validatePatrol(value: unknown): PatrolValidation {
  if (!checkSchema(value)) return { ok: false, errors: (checkSchema.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`) };
  const errors: string[] = [];
  const repeats = (path: string, items: string[]) =>
    items.forEach((item, i) => {
      if (items.indexOf(item) < i) errors.push(`${path}/${i} repeats "${item}"`);
    });
  // Two units may share a name, as two Vigilant Squads do, but never an ID.
  repeats("/units", value.units.map((unit) => unit.id));
  value.units.forEach((unit, i) => {
    repeats(`/units/${i}/models`, unit.models.map((model) => model.name));
    repeats(`/units/${i}/weapons`, (unit.weapons ?? []).map((weapon) => weapon.name));
    repeats(`/units/${i}/coreAbilities`, (unit.coreAbilities ?? []).map((core) => core.ability));
    errors.push(...sheetErrors(`/units/${i}`, unit, value.units));
    unit.models.forEach((model, j) => repeats(`/units/${i}/models/${j}/wargear`, model.wargear.map((item) => item.name)));
  });
  repeats("/enhancements", value.enhancements.map((enhancement) => enhancement.name));
  const ids = value.enhancements.flatMap((enhancement) => enhancement.id ?? []);
  repeats("/enhancements IDs", ids);
  if (ids.length && ids.length < value.enhancements.length) errors.push(`/enhancements has an ID for ${ids.length} of ${value.enhancements.length}`);
  value.enhancements.forEach((enhancement, i) => {
    for (const id of enhancement.units ?? []) if (!value.units.some((unit) => unit.id === id)) errors.push(`/enhancements/${i}/units names ${id}, which is no unit of the patrol`);
  });
  const warlords = value.units.filter((unit) => unit.warlord).length;
  if (warlords !== 1) errors.push(`/units has ${warlords} Warlord units, not one`);
  if (value.enhancements.filter((enhancement) => enhancement.default).length > 1) errors.push("/enhancements has more than one default");
  return errors.length > 0 ? { ok: false, errors } : { ok: true, patrol: value };
}
