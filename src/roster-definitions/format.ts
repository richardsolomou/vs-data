import type { Release, Resolution } from "../catalogue-identity/resolve.ts";

// Mirrors definitions.v2.schema.json, which is the contract consumers rely on. Version 1 data is read into the same
// shape: its wargear lists become counts of one each, which is what version 1 meant by them.
/** How many of each wargear ID. */
export type Counts = Record<string, number>;
/**
 * Holds when the roster's faction is the one named, one of its detachments is, and one of its units has the named
 * warlord model. `allegiance` and `wargear` hold only in a unit's conditional keywords, for a unit that took that
 * allegiance or carries that wargear.
 */
export type When = { faction?: string; detachment?: string; warlord?: string; allegiance?: string; wargear?: string };
export type RosterBounds = { min?: number; max?: number };
/**
 * A roster holds between `min` and `max` units with all `keywords`, or with `anyOf`, at most `max` units matching any one
 * alternative, and with `exclusive`, units that all fit one alternative; a detachment's row replaces the bounds, never
 * `exclusive`. `keywords` then lists every keyword the alternatives name.
 */
export type UnitLimit = RosterBounds & { keywords: string[]; anyOf?: string[][]; exclusive?: true; detachments?: (RosterBounds & { detachment: string })[] };
/** At most `max` of an entry's units holding every keyword; a `free` unit does not count while enough `per` units back it. */
export type AllyLimit = { keywords: string[]; battleSize: string; max: number; free?: { keywords: string[]; per: string[] }[] };
/** Units a roster may hold beyond its own and its parent's, under the entry's conditions. */
export type Ally = {
  units: string[];
  detachments?: string[];
  points?: { battleSize: string; max: number }[];
  limits?: AllyLimit[];
  oneLimit?: true;
  enhancements?: true;
};
/**
 * `excludedDetachments` are its parent's detachments its rosters may not take. With `withoutDetachments`, its rosters take
 * no detachment, their warlord is one of its `warlords`, and `dispositions` are their force dispositions.
 */
export type FactionData = {
  /** The rule summary entries (kind `ability`) of every army rule the version prints for the faction itself. */
  armyRules?: string[];
  unitLimits?: UnitLimit[];
  parent?: string;
  excludedUnits?: string[];
  excludedDetachments?: string[];
  withoutDetachments?: { warlords: string[]; dispositions?: string[] };
  allies?: Ally[];
};
/** `duplicates` caps copies of a unit that has no `perRoster` or limit of its own. */
export type BattleSizeData = { points: number; detachmentPoints?: number; enhancements?: number; duplicates?: number };
/**
 * `stratagems` and `enhancements` list the rule summary entries (kind `ability`) of every card the version gives the
 * detachment; a card it prints without an entry is named in `stratagemsUnlisted` or `enhancementsUnlisted`.
 */
export type DetachmentData = {
  faction: string;
  stratagems?: string[];
  enhancements?: string[];
  stratagemsUnlisted?: string[];
  enhancementsUnlisted?: string[];
  /** Mission-pack force disposition IDs, outside the roster category. */
  dispositions?: string[];
  excludedUnits?: string[];
  /** Models that may be the Warlord with this detachment though they otherwise could not. */
  warlords?: string[];
  /** The Warlord must be one of these models. */
  requiredWarlords?: string[];
  /** A keyword two of a roster's detachments may not share. */
  group?: string;
  /** A unit of a roster with this detachment holding every one of `keywords` takes only this detachment's enhancements. */
  exclusiveEnhancements?: { keywords: string[] };
  /** How many units of a roster with this detachment take one of `allegiances`. */
  allegianceLimits?: (RosterBounds & { allegiances: string[] })[];
};
/**
 * An enhancement may be taken once per roster, or by up to `perRoster` units; only its first copy counts towards the
 * battle size's enhancements, and none of an `outsideLimit` one. Version 1 gives an `upgrade` a `perRoster` of three.
 * An `automatic` one is had by every unit its eligibility's groups match, in a roster with its detachment, whether or
 * not the roster names it; its points are in that unit's cost for the detachment, so it adds none.
 */
export type EnhancementData = { detachment: string; upgrade?: true; perRoster?: number; outsideLimit?: true; automatic?: true; eligibility: Eligibility };
/**
 * Who may bear an enhancement: a fielded model matching one of `anyOf`, an entry holding all its `keywords` and being
 * its `unit` where it names one, and none of `excludedKeywords`; a CHARACTER unless `nonCharacters`, not an EPIC HERO
 * unless `epicHeroes`, in a unit carrying one of `requiredWargear` where named, and not the warlord's when `notWarlord`.
 */
export type Eligibility = {
  anyOf: { keywords?: string[]; unit?: string }[];
  excludedKeywords?: string[];
  requiredWargear?: string[];
  requiredWargearOnBearer?: true;
  epicHeroes?: true;
  nonCharacters?: true;
  notWarlord?: true;
};
/** A choice the unit takes from `choices`, in a roster with `detachment` where named; `requires` maps a choice to wargear the unit must carry. */
export type AllegianceOffer = { choices: string[]; required?: true; detachment?: string; requires?: Record<string, string> };
export type AllegianceData = Record<string, never>;
/** The first of `limits` for the roster's battle size whose `when` holds replaces `perRoster`. */
export type Limit = { battleSize: string; perRoster: number; when?: When };
type PrintedAbility = { kind: "ability"; id: string };
type CoreAbilityValue =
  | { ability: "deep-strike" | "fights-first" | "hover" | "infiltrators" | "leader" | "stealth" | "super-heavy-walker" | "support" }
  | { ability: "feel-no-pain"; threshold: number }
  | { ability: "scouts"; inches: number }
  | { ability: "lone-operative"; inches?: number }
  | { ability: "deadly-demise"; mortalWounds: number | string };

/** A core slot on the unit's datasheet, with its parameters, model scope, and any separate record that prints it. */
export type CoreAbility = { models?: string[] } & (
  | (CoreAbilityValue & { record?: PrintedAbility })
  | { ability: "damaged"; wounds: number; record?: PrintedAbility | { kind: "core-ability"; id: "damaged" } }
);
export type UnitRole = "epic-hero" | "character" | "battleline" | "dedicated-transport" | "fortification" | "mounted" | "vehicle" | "monster" | "swarm" | "beasts" | "drone" | "infantry" | "other";
/** `enhancements: false` bars a unit that the keyword rules would otherwise admit. */
export type UnitData = {
  faction: string;
  keywords: string[];
  factionKeywords?: string[];
  /** Keywords the unit holds where `when` holds, in place of those of its own `keywords` named in `replaces`. */
  conditionalKeywords?: { keywords: string[]; replaces?: string[]; when: When }[];
  sizes: number[];
  /** Model counts must fit one of these, each giving every model's bounds; a model a composition omits fields none. */
  compositions?: Record<string, Bounds>[];
  modelGroups?: (ModelCountBounds & { models: string[] })[];
  /** Bounds the selections its options take together, counting only a member's `choices` where it names them. */
  optionGroups?: OptionGroup[];
  /** Each lists `uniform` options of different carriers that take one choice together, or none of them takes one. */
  uniformOptions?: string[][];
  perRoster?: number;
  limits?: Limit[];
  legends?: true;
  /** A datasheet printed in the Crucible of Champions book; a roster holds `CRUCIBLE_UNITS_PER_ROSTER` such units at most. */
  crucible?: true;
  /**
   * Whether the release checked that the unit's definition accepts exactly the loadouts its datasheet allows (`true`), or
   * could not (`false`); absent in a release published before the field existed. `checkRoster` does not read it.
   */
  exact?: boolean;
  /** The shelf a roster builder lists the unit on, from its keywords; absent in a release published before the field existed. */
  role?: UnitRole;
  /** The core abilities its datasheet gives it, each with its value where it takes one; absent where not recorded. */
  coreAbilities?: CoreAbility[];
  enhancements?: false;
  allegiances?: AllegianceOffer[];
  /** Wargear the unit carries that none of its models does. */
  wargear?: Counts;
  /** The selections the unit takes when first fielded, by option ID, where its models of one kind start with different wargear. */
  defaults?: Record<string, Counts>;
  /** Its model counts when first fielded, where they differ from its models' `min`. */
  defaultModels?: Record<string, number>;
  /**
   * Every wargear any of its models, or the unit itself, may carry that its datasheet prints a weapon profile for, in the
   * order the datasheet prints them; absent where the release does not record the order. `checkRoster` does not read it.
   */
  weapons?: string[];
};
export type Bounds = { min: number; max: number };
/** Each selection of a member's choices counts `weight` (default 1) towards the group's bounds. */
export type OptionGroup = { options: { option: string; choices?: string[]; weight?: number }[]; min?: number; max: number; carrier?: string; per?: Per; bySize?: SizeMaximum[] };
/** Holds once the unit takes one of `choices` from `option`. */
export type OptionRequirement = { option: string; choices: string[] };
/** Holds in a roster whose `faction`, the army the unit is taken in, is one of `factions`, or none of `excludedFactions`. */
export type ArmyRequirement = { factions: string[] } | { excludedFactions: string[] };
export type Requirement = OptionRequirement | ArmyRequirement;
export type SizeBounds = Bounds & { size: number };
export type SizeMaximum = { size: number; max: number };
export type ModelCountBounds = Bounds & { bySize?: SizeBounds[] };
/**
 * `keywords` are those this model has beyond its unit's, as when a squad's leader is a Character. `warlord: false` keeps
 * the model from the warlord role unless a grant lists it: one of the roster's detachments' `warlords` or its faction's
 * `withoutDetachments.warlords`. `warlord: "required"` makes a roster that fields one or more such models take one of them as the warlord.
 * `weapons` are the wargear it may carry that its datasheet prints a weapon profile for, in
 * printed order.
 */
export type ModelData = ModelCountBounds & { unit: string; wargear: Counts; keywords?: string[]; warlord?: false | "required"; weapons?: string[] };
/** Scales a bound by each carrier model, or by every `models` models in the unit; absent means once per unit. */
export type Per = "carrier" | { models: number };
export type OptionData = {
  unit: string;
  carrier?: string;
  choose: Bounds;
  per?: Per;
  bySize?: SizeBounds[];
  uniform?: true;
  /** Choices a `uniform` option allows beside its one uniform choice. */
  substitutes?: string[];
  /** What each selection replaces. */
  replaces?: Counts;
  choices: string[];
  /** Each cap limits how many of its `choices` the option takes together, scaled by its own `per`. */
  caps?: { choices: string[]; max: number; per?: Per; bySize?: SizeMaximum[] }[];
  /** The option is closed until every requirement holds; one closed by its army takes nothing, whatever its minimum. */
  requires?: Requirement | Requirement[];
  /** The one place on the model or role in the unit that every choice fills, as a reader shows it: "Sponsons", "Special weapon". */
  slotLabel?: string;
};
/** `profiles` are its weapon profiles, in the order its datasheet prints their modes; absent where not recorded. */
export type WargearData = { includes?: Counts; rules?: string[]; profiles?: string[] };

export type DataOf = {
  faction: FactionData;
  "battle-size": BattleSizeData;
  detachment: DetachmentData;
  enhancement: EnhancementData;
  unit: UnitData;
  model: ModelData;
  "roster-option": OptionData;
  wargear: WargearData;
  allegiance: AllegianceData;
};
export type DefinitionKind = keyof DataOf;
export type Definition<K extends DefinitionKind = DefinitionKind> = { id: string; name: string; data: DataOf[K] };

/** One rules version's roster definitions, indexed by kind and ID. */
export type Definitions = {
  identity: Release;
  /** The format version every record was written in. */
  formatVersion: 1 | 2;
  get<K extends DefinitionKind>(kind: K, id: string): Definition<K> | undefined;
  all<K extends DefinitionKind>(kind: K): Definition<K>[];
  /** Model and option records of a unit, in ID order. */
  modelsOf(unit: string): Definition<"model">[];
  optionsOf(unit: string): Definition<"roster-option">[];
  /** What the identity release says of an ID: `current` where it is a current entry, whether or not it has a definition. */
  status(kind: string, id: string): Resolution["status"];
};

export type DefinitionsValidation = { ok: true; definitions: Definitions } | { ok: false; errors: string[] };

export const KINDS: DefinitionKind[] = ["faction", "battle-size", "detachment", "enhancement", "unit", "model", "roster-option", "wargear", "allegiance"];

export function modelBounds(model: ModelCountBounds, size: number): Bounds {
  return model.bySize?.find((bounds) => bounds.size === size) ?? model;
}

/** An option's requirements, each of which must hold before it opens. */
export const requirements = (option: OptionData): Requirement[] => (option.requires === undefined ? [] : [option.requires].flat());
export const isArmyRequirement = (requirement: Requirement): requirement is ArmyRequirement => !("option" in requirement);
/** An option's requirements on the unit's other options. */
export const optionRequirements = (option: OptionData): OptionRequirement[] => requirements(option).filter((r): r is OptionRequirement => !isArmyRequirement(r));
/** An option's requirements on the army the unit is taken in. */
export const armyRequirements = (option: OptionData): ArmyRequirement[] => requirements(option).filter(isArmyRequirement);
export const armyFactions = (requirement: ArmyRequirement): string[] => ("factions" in requirement ? requirement.factions : requirement.excludedFactions);
/** Whether an army requirement holds for a roster of `faction`. */
export const armyHolds = (requirement: ArmyRequirement, faction: string): boolean =>
  "factions" in requirement ? requirement.factions.includes(faction) : !requirement.excludedFactions.includes(faction);
