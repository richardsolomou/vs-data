import { Ajv2020 } from "ajv/dist/2020.js";
import { resolve, validateRelease, type Ref, type Release } from "../catalogue-identity/identity.ts";
import type { CatalogueRecord } from "../catalogue-releases/catalogue.ts";
import { validate as validateMechanic } from "../validate.ts";
import factsSchema from "./facts.v1.schema.json" with { type: "json" };
import { links, parseSummary } from "./markdown.ts";
export { links, parseSummary, plain } from "./markdown.ts";
import schema from "./summaries.v2.schema.json" with { type: "json" };

// Mirrors summaries.v2.schema.json, which is the contract consumers rely on.
export type Citation =
  | { type: "app"; title: string; appVersion: string; dataBuild: number; releaseDate: string }
  | { type: "publisher"; title: string; page?: string; url: string };
/** Typed facts in a named format; VS Data checks `vs-data-facts` version `1` against its schema and `vs-data-mechanic` version `1` as mechanic fields. */
export type Facts = { format: string; version?: string; fields: Record<string, unknown> };
export type SummaryData = {
  /** Markdown in the summary grammar: paragraphs, lists, bold and `vsdata:` links (see markdown.ts). */
  summary: string;
  citations: Citation[];
  /** The open questions the summary's reading rests on. */
  interpretation?: { question: string }[];
  /** Written with no official source in reach to check it against, so `citations` is empty; replaced once one prints the rule. */
  provisional?: true;
  facts?: Facts;
};
/** Each part is summary text that opens with a paragraph. */
export type StratagemParts = { when: string; target: string; effect: string; restrictions?: string };
/** `end-of-turn` is a turn's end, after its Fight phase. */
type Phase = "command" | "movement" | "shooting" | "charge" | "fight" | "end-of-turn";
type Turn = "own" | "opponent" | "any";
type Card = "primary" | "secondary";
export type AbilityData = SummaryData & {
  ruleType: "army-rule" | "detachment-rule" | "stratagem" | "core-stratagem" | "enhancement" | "unit-ability" | "core-ability" | "weapon-ability";
  group?: string;
  /** Which placement a rule shared by several datasheets uses. */
  sharedBy?: { kind: "army" | "datasheet-group" };
  /** The Detachment entry a Stratagem, Enhancement or detachment rule belongs to. */
  detachment?: Ref;
  /** The wargear entries a unit ability is the rule of. */
  wargear?: Ref[];
  /** The unit abilities a unit ability has the player pick from, in the order the datasheet prints them. */
  offers?: Ref[];
  /** Required for Stratagems and absent otherwise, like `stratagem`. */
  cp?: number;
  /** A Stratagem's parts as the official app gives them; its `summary` is `stratagemSummary(parts)`. */
  parts?: StratagemParts;
  /** `windows` gives each phase its turn where the phases' turns differ; `turn` is then `any`. */
  stratagem?: {
    phases: Phase[];
    turn: Turn;
    windows?: { phase: Phase; turn: Turn }[];
    type?: "battle-tactic" | "strategic-ploy" | "epic-deed" | "wargear";
    oncePerPhase?: true;
  };
};
/**
 * `parent` is the rule a numbered clarification sits under, such as 01.02.06 under Units and Models. `order` is the
 * rule's reading position in its document and `anchor` its permanent address there, each unique per document.
 * `stratagem` is the core Stratagem the rule prints, whose own record carries its CP cost.
 */
export type CoreRuleData = SummaryData & { document: string; section?: string; ruleNumber?: string; order?: number; anchor?: string; parent?: Ref; stratagem?: Ref };
export type KeywordData = SummaryData & { parameterized?: true };
/** `amendsUnlisted` names targets the catalogue has no entry for yet, by the kind they will have. */
export type FaqData = SummaryData & { publication: string; amends: Ref[]; amendsUnlisted?: { kind: string; name: string }[] };
export type MissionAwardData = SummaryData & { pack: string; card: Card; vp: number; max?: number };
/** A rule the official source prints no text for beyond its parts, such as a mission card whose rules are its awards and actions. */
export type NoTextData = { text: "none"; reason: string; citations: Citation[] };
export type MissionCardData = (SummaryData | NoTextData) & { pack: string; card: Card };
export type PackRuleData = SummaryData & { pack: string };

type DataOf = {
  ability: AbilityData;
  /** A Combat Patrol's rule, in the form an `ability` has, under a kind of its own so that no list of an army's rules holds it. */
  "patrol-rule": AbilityData;
  "core-rule": CoreRuleData;
  "core-ability": KeywordData;
  /** A keyword the core rules read that has no rule of its own, such as MOBILE; its summary links each rule that reads it. */
  "core-keyword": SummaryData;
  "weapon-ability": KeywordData;
  faq: FaqData;
  "mission-award": MissionAwardData;
  "mission-card": MissionCardData;
  "mission-action": PackRuleData;
  "mission-twist": PackRuleData;
};
export type SummaryKind = keyof DataOf;
export type Summary<K extends SummaryKind = SummaryKind> = { kind: K; id: string; name: string; data: DataOf[K] };

/** One rules version's rule summaries. */
export type Summaries = {
  get<K extends SummaryKind>(kind: K, id: string): Summary<K> | undefined;
  /** FAQ records that amend `rule`, in ID order. */
  amendedBy(rule: Ref): Summary<"faq">[];
};
export type SummariesValidation = { ok: true; summaries: Summaries } | { ok: false; errors: string[] };

export const KINDS: SummaryKind[] = ["ability", "patrol-rule", "core-rule", "core-ability", "core-keyword", "weapon-ability", "faq", "mission-award", "mission-card", "mission-action", "mission-twist"];

const ajv = new Ajv2020({ allErrors: true }).addSchema(schema).addSchema(factsSchema);
const checkData = new Map(KINDS.map((kind) => [kind, ajv.getSchema(`${schema.$id}#/$defs/${kind}`)!]));
const checkFacts = new Map(
  ["plain", "core-rule-fields", "ability-fields", "stratagem", "enhancement-fields", "mission-award"].map((shape) => [shape, ajv.getSchema(`${factsSchema.$id}#/$defs/${shape}`)!]),
);
// Which `vs-data-facts` shape a record's fields take: its kind's, or for an ability its rule type's.
const isAbility = (kind: SummaryKind) => kind === "ability" || kind === "patrol-rule";
function factsShape(kind: SummaryKind, data: SummaryData): string {
  if (kind === "mission-award") return "mission-award";
  if (kind === "core-rule") return "core-rule-fields";
  const ruleType = (data as AbilityData).ruleType;
  if (isAbility(kind) && ruleType === "enhancement") return "enhancement-fields";
  if (isAbility(kind) && STRATAGEMS.has(ruleType)) return "stratagem";
  if (isAbility(kind) || kind === "core-ability" || kind === "weapon-ability") return "ability-fields";
  return "plain";
}

type Choices = { choices: { conditions: { kind: string }[]; effects: (Record<string, unknown> & { coverFrom?: Ref; activates?: string[] })[]; option?: string }[]; default: number };
type CombatFacts = {
  readings: (Partial<Choices> & { shown?: Choices | null; fallback?: Choices; picks?: { max: number } })[];
  optionSummaries?: Record<string, string>;
  trees: ({ reading: number } | { yes: number; no: number })[][];
  contexts: Record<string, number>;
};

/** A selection's parts, each with its name and the options it offers. */
type Parts = { name: string; options: string[] }[];
type OptionKey = { id: string; record?: never } | { record: Ref; id?: never };
type OptionRef = OptionKey & { rule: Ref };
type LabelledOption = OptionKey & { label: string };
type OptionIdentity = {
  choices?: (LabelledOption & { aliases?: string[] })[];
  links?: { rule: Ref; category?: string; options?: LabelledOption[]; activates?: LabelledOption[] }[];
  alert?: OptionRef;
  requiresOption?: OptionRef;
};
type CombatMetadata = {
  reading: number;
  branch?: "shown" | "fallback";
  choice: number;
  optionRef?: OptionRef;
  effects?: { index: number; lasts?: unknown; activatesOptions?: OptionRef[] }[];
};
type CombatEffectAddress = Pick<CombatMetadata, "reading" | "branch" | "choice"> & { index: number };
type CombatAttackerScope = (CombatEffectAddress | { extraAttack: number }) & { attackerScope: unknown };
type TargetRemainder = { alternative?: number; member?: number; scope: "selection-only" | "can-affect-effects" };
type TargetSelection = { more?: true; oneOf?: TargetSelection[]; allOf?: TargetSelection[] };
type GrantIdentity = { grant: number; normalized?: true; localId?: string; counterpartUnits?: Ref[] };
type AbilityGrant = { ability: string; to: string; core?: Record<string, unknown>; option?: string; record?: string; statedIn?: string; counterpart?: string[] };
type Given = { keywords?: { keyword: string; to: string; option?: string }[]; abilities?: AbilityGrant[]; normalized?: { abilities: AbilityGrant[] } | null };
const attackerChoiceConditions = new Set(["enemy-status", "attacker-within", "target-closest", "selected-visible-attacker"]);
const choosesByAttacker = (conditions: readonly { kind: string }[]) => conditions.some(({ kind }) => attackerChoiceConditions.has(kind));
type CombatDurationDefaults = {
  rule: Ref;
  effects: CombatEffectAddress[];
};
const optionKey = (option: OptionKey) => option.record ? key(option.record) : option.id;
const savedOptionKey = (label: string) => label.normalize("NFKD").replace(/\p{M}/gu, "").replace(/[‘’]/g, "'").toLowerCase().replace(/\s+/g, " ").trim();

/** Metadata addresses one concrete choice so distinct readings of an option can have different durations. */
function metadataErrors(
  metadata: CombatMetadata[],
  combat: CombatFacts | undefined,
  source: string,
  menuOf: (ref: string) => OptionIdentity | undefined,
  pickedMenus: Set<string>,
  stratagem: boolean,
): string[] {
  const errors: string[] = [];
  const slots = new Set<string>();
  const menuChoice = (option: OptionRef) => menuOf(key(option.rule))?.choices?.find((choice) => optionKey(choice) === optionKey(option));
  const choiceLabels = (choice: LabelledOption & { aliases?: string[] }) => [choice.label, ...(choice.aliases ?? [])].map(savedOptionKey);
  const links = menuOf(source)?.links ?? [];
  for (const [i, row] of metadata.entries()) {
    const path = `${source} facts/combatMetadata/${i}`;
    const slot = `${row.reading}/${row.branch ?? "choices"}/${row.choice}`;
    if (slots.has(slot)) errors.push(`${path} repeats choice ${slot}`);
    slots.add(slot);
    const reading = combat?.readings[row.reading];
    const choice = (row.branch ? reading?.[row.branch] : reading)?.choices?.[row.choice];
    if (!choice) {
      errors.push(`${path} names a combat choice that does not exist`);
      continue;
    }
    if (row.optionRef) {
      const rule = key(row.optionRef.rule);
      const option = menuChoice(row.optionRef);
      if ((rule !== source && !pickedMenus.has(rule)) || !option || !choice.option || !choiceLabels(option).includes(savedOptionKey(choice.option))) {
        errors.push(`${path}/optionRef does not identify this combat option`);
      }
    }
    const effectIndexes = new Set<number>();
    for (const [j, entry] of (row.effects ?? []).entries()) {
      const where = `${path}/effects/${j}`;
      if (effectIndexes.has(entry.index)) errors.push(`${where} repeats effect ${entry.index}`);
      effectIndexes.add(entry.index);
      const effect = choice.effects[entry.index];
      if (!effect) {
        errors.push(`${where} names a combat effect that does not exist`);
        continue;
      }
      if (entry.lasts !== undefined && (!stratagem || effect.role !== "defender")) errors.push(`${where}/lasts needs a defensive Stratagem effect`);
      if (!entry.activatesOptions) continue;
      const matched = new Set<string>();
      for (const activation of entry.activatesOptions) {
        const rule = key(activation.rule);
        const option = menuChoice(activation);
        const linked = links.filter((link) => key(link.rule) === rule).flatMap((link) => link.activates ?? []);
        const labels = linked.length ? linked.filter((item) => optionKey(item) === optionKey(activation)).map(({ label }) => savedOptionKey(label))
          : option && (rule === source || pickedMenus.has(rule)) ? choiceLabels(option) : [];
        const matches = (effect.activates ?? []).filter((label) => labels.includes(savedOptionKey(label)));
        if (!option || matches.length !== 1 || matched.has(matches[0]!)) errors.push(`${where}/activatesOptions does not match an activation of this combat effect`);
        else matched.add(matches[0]!);
      }
      if (matched.size !== (effect.activates?.length ?? 0)) errors.push(`${where}/activatesOptions leaves an activation without an identity`);
    }
  }
  return errors;
}

/** The members of `options` that name another rule, as far as the checks the schema can't express read them. */
type OptionsFacts = {
  offered?: string[];
  allowances?: { options: string; also?: string }[];
  selection?: { choose: number; starts?: string[]; parts?: Parts };
  picks?: { rule: Ref; to: string; options?: string[]; copies?: { ability: string } }[];
  extraUses?: { rule: Ref; options?: string[] }[];
  overrides?: { rule: Ref; selection: { starts?: string[]; parts?: Parts } }[];
  restricts?: { rule: Ref; only: string[] }[];
};

function referencedOptions(options: OptionsFacts): [string, { rule: Ref }, string[], Parts?][] {
  return [
    ...(options.picks ?? []).map((p, i) => [`picks/${i}`, p, p.options ?? []] as [string, { rule: Ref }, string[]]),
    ...(options.extraUses ?? []).map((u, i) => [`extraUses/${i}`, u, u.options ?? []] as [string, { rule: Ref }, string[]]),
    ...(options.overrides ?? []).map((o, i) => [`overrides/${i}`, o, o.selection.starts ?? [], o.selection.parts] as [string, { rule: Ref }, string[], Parts?]),
    ...(options.restricts ?? []).map((r, i) => [`restricts/${i}`, r, r.only] as [string, { rule: Ref }, string[]]),
  ];
}

/** Before publishing, require each cross-rule option label to have one exact link to an existing option. */
export function optionLinkCoverageErrors(records: Iterable<CatalogueRecord>): string[] {
  const errors: string[] = [];
  const fields = new Map<string, { options?: OptionsFacts; optionIdentity?: OptionIdentity }>();
  const categories = new Map<string, string[]>();
  for (const record of records) {
    const data = record.data as SummaryData;
    const facts = data.facts;
    if (facts?.format !== "vs-data-facts" || (facts.fields?.options === undefined && facts.fields?.optionIdentity === undefined)) continue;
    const at = key(record);
    const check = checkFacts.get(factsShape(record.kind as SummaryKind, data))!;
    if (!check(facts.fields)) {
      errors.push(...(check.errors ?? []).map((e) => `${at} facts${e.instancePath} ${e.message}`));
      continue;
    }
    const options = facts.fields.options as OptionsFacts | { unresolved: string } | undefined;
    const usable = options && !("unresolved" in options) ? options : undefined;
    const optionIdentity = facts.fields.optionIdentity as OptionIdentity | undefined;
    fields.set(at, { options: usable, optionIdentity });
    for (const category of usable?.offered ?? []) {
      const offeredBy = categories.get(category);
      if (offeredBy) offeredBy.push(at);
      else categories.set(category, [at]);
    }
  }
  for (const [source, { options, optionIdentity }] of fields) {
    const links = (optionIdentity?.links ?? []).flatMap(({ rule, category, options }) =>
      (options ?? []).map(({ label, ...option }) => ({ target: key(rule), category, label, id: optionKey(option) })),
    );
    const used = new Set<(typeof links)[number]>();
    const check = (where: string, target: string, label: string, category?: string) => {
      const matching = links.filter((link) => link.target === target && link.label === label && (category === undefined || link.category === category));
      for (const link of matching) used.add(link);
      if (matching.length !== 1) {
        errors.push(`${source} facts/options/${where}: ${label} needs exactly one optionIdentity link to ${target} (found ${matching.length})`);
      }
    };
    for (const [where, { rule }, labels, parts] of referencedOptions(options ?? {})) {
      const target = key(rule);
      for (const label of labels) check(where, target, label);
      for (const [i, part] of (parts ?? []).entries())
        for (const label of part.options) check(`${where}/selection/parts/${i}`, target, label);
    }
    for (const [i, { options: category, also }] of (options?.allowances ?? []).entries()) {
      if (also === undefined) continue;
      const menus = categories.get(category) ?? [];
      if (!menus.length) errors.push(`${source} facts/options/allowances/${i}: no menu offers ${category} for ${also}`);
      for (const target of menus) check(`allowances/${i}`, target, also, category);
    }
    for (const link of links) {
      const where = `${source} facts/optionIdentity/links/options`;
      if (!used.has(link)) errors.push(`${where}: ${link.label} is unused for ${link.target}`);
      if (!fields.get(link.target)?.optionIdentity?.choices?.some((choice) => optionKey(choice) === link.id))
        errors.push(`${where}: ${link.target} has no option ${link.id}`);
    }
  }
  return errors;
}

/**
 * What a selection's parts get wrong about the options its rule offers: each part has its own name, and every option
 * is in exactly one part, so a reader can tell which part a pick belongs to.
 */
function partsErrors(where: string, parts: Parts, offered: Set<string>): string[] {
  const errors: string[] = [];
  const partOf = new Map<string, string>();
  parts.forEach(({ name, options }, i) => {
    if (parts.findIndex((p) => p.name === name) !== i) errors.push(`${where}/parts/${i} has the name ${name}, which an earlier part has`);
    for (const option of options) {
      if (!offered.has(option)) errors.push(`${where}/parts/${i} names ${option}, which is no option of its rule's combat choices`);
      else if (partOf.has(option)) errors.push(`${where}/parts/${i} names ${option}, which part ${partOf.get(option)} names too`);
      else partOf.set(option, name);
    }
  });
  for (const option of offered) if (!partOf.has(option)) errors.push(`${where}/parts puts ${option}, an option of its rule's combat choices, in no part`);
  return errors;
}

/** The named options a `combat` block's choices give, calculated, shown or fallen back to. */
const combatChoices = (combat: CombatFacts) =>
  combat.readings.flatMap((r) => [...(r.choices ?? []), ...(r.shown?.choices ?? []), ...(r.fallback?.choices ?? [])]);

function optionsOf(combat: CombatFacts): Set<string> {
  return new Set(combatChoices(combat).flatMap((c) => (c.option ? [c.option] : [])));
}

/** The wargear IDs every `carries` condition in a record's facts names, wherever the condition stands. */
function carriedWargear(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(carriedWargear);
  if (!value || typeof value !== "object") return [];
  const node = value as { kind?: unknown; wargear?: unknown };
  const own = node.kind === "carries" && Array.isArray(node.wargear) ? (node.wargear as string[]) : [];
  // `detail` is open vocabulary, so a `carries` object inside it is no typed condition and names no wargear ID.
  return [...own, ...Object.entries(node).flatMap(([key, child]) => (key === "detail" ? [] : carriedWargear(child)))];
}

type TriggeredEffect = { mortalWounds?: { to?: unknown }; deadlyDemise?: { results?: unknown } };
/** Whether any effect of a record's `combat` block passes `test`. */
function someEffect(value: unknown, test: (effect: TriggeredEffect) => boolean): boolean {
  if (Array.isArray(value)) return value.some((item) => someEffect(item, test));
  if (!value || typeof value !== "object") return false;
  return test(value) || Object.values(value).some((child) => someEffect(child, test));
}
/** Mortal wounds given to the unit a Stratagem's `when.after` names. */
const toTriggering = (effect: TriggeredEffect) => effect.mortalWounds?.to === "triggering";
/** An effect measured from, or picking the Deadly Demise result of, the model whose destruction a Stratagem answers. */
const onDestroyedModel = (effect: TriggeredEffect) => effect.mortalWounds?.to === "around-destroyed" || effect.deadlyDemise?.results !== undefined;

/** The index rules of a `combat` block, which the schema cannot express: each points at an entry that exists. */
function combatErrors(combat: CombatFacts, coverReference: (where: string, ref: Ref) => void): string[] {
  const errors: string[] = [];
  const sets = combat.readings.flatMap((r, i) => [
    ...(r.choices ? [[`readings/${i}`, { choices: r.choices, default: r.default! }] as const] : []),
    ...(r.shown ? [[`readings/${i}/shown`, r.shown] as const] : []),
    ...(r.fallback ? [[`readings/${i}/fallback`, r.fallback] as const] : []),
  ]);
  combat.readings.forEach((r, i) => {
    // `picks` counts the choices a reading calculates, else, where it has none, the choices it shows.
    const counted = r.choices?.length ? r.choices : (r.shown?.choices ?? []);
    if (r.picks && r.picks.max > counted.length) errors.push(`readings/${i}/picks/max is past its choices`);
  });
  const options = optionsOf(combat);
  for (const option of Object.keys(combat.optionSummaries ?? {})) if (!options.has(option)) errors.push(`optionSummaries/${option} names no option of its readings`);
  for (const [at, set] of sets) {
    if (set.default > set.choices.length) errors.push(`${at}/default is past its choices`);
    set.choices.forEach((c, j) => {
      if (c.conditions.some((p) => p.kind === "option") && !c.option) errors.push(`${at}/choices/${j} names its option without an option`);
      c.effects.forEach((e, k) => {
        if (e.coverFrom) coverReference(`${at}/choices/${j}/effects/${k}/coverFrom`, e.coverFrom);
        if (e.weaponAbility !== undefined && e.weaponAbility === e.lostWeaponAbility) errors.push(`${at}/choices/${j}/effects/${k} gives and removes ${e.weaponAbility}`);
        if (e.weaponHas !== undefined && e.weaponHas === e.weaponLacks) errors.push(`${at}/choices/${j}/effects/${k} applies to weapons with and without ${e.weaponHas}`);
        const lacked = e.weaponLacks !== undefined && [e.weaponAbility, e.lostWeaponAbility].find((ability) => ability === e.weaponLacks);
        if (lacked) errors.push(`${at}/choices/${j}/effects/${k} changes ${lacked} on weapons without it`);
        if (e.role === "defender" && e.weaponHas === "PSYCHIC" && e.feelNoPain !== undefined) errors.push(`${at}/choices/${j}/effects/${k} states a Feel No Pain against Psychic Attacks as feelNoPain`);
      });
    });
  }
  combat.trees.forEach((tree, t) =>
    tree.forEach((node, n) => {
      if ("reading" in node) {
        if (node.reading >= combat.readings.length) errors.push(`trees/${t}/${n} names a reading that does not exist`);
      } else if (node.yes >= tree.length || node.no >= tree.length || node.yes <= n || node.no <= n) errors.push(`trees/${t}/${n} branches outside its tree or backwards`);
    }),
  );
  for (const [context, tree] of Object.entries(combat.contexts)) if (tree >= combat.trees.length) errors.push(`contexts/${context} names a tree that does not exist`);
  return errors;
}
const key = ({ kind, id }: Ref) => `${kind}:${id}`;

function targetRemainderErrors(at: string, rows: TargetRemainder[], target: TargetSelection | undefined): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const [index, { alternative, member }] of rows.entries()) {
    const where = `${at} facts/stratagemTargetRemainders/${index}`;
    const branch = alternative === undefined ? target : target?.oneOf?.[alternative];
    const selected = member === undefined ? branch : branch?.allOf?.[member];
    const address = JSON.stringify([alternative, member]);
    if (!selected?.more) errors.push(`${where} must name a target with more: true`);
    if (seen.has(address)) errors.push(`${where} repeats a target address`);
    seen.add(address);
  }
  return errors;
}

function grantIdentityErrors(at: string, rows: GrantIdentity[], grants: Given | undefined, current: (ref: Ref) => boolean): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  const labels = new Map<string, string>();
  for (const [index, row] of rows.entries()) {
    const where = `${at} facts/grantIdentities/${index}`;
    const address = `${row.normalized ? "normalized/" : ""}abilities/${row.grant}`;
    if (seen.has(address)) errors.push(`${where} repeats grant ${address}`);
    seen.add(address);
    const grant = (row.normalized ? grants?.normalized : grants)?.abilities?.[row.grant];
    if (!grant) {
      errors.push(`${where} names no grant at ${address}`);
      continue;
    }
    if (row.localId) {
      if (grant.record || grant.core) errors.push(`${where} gives a local ID to an already identified ability`);
      const label = labels.get(row.localId);
      if (label !== undefined && label !== grant.ability) errors.push(`${where} reuses a local ID for a different ability`);
      labels.set(row.localId, grant.ability);
    }
    if (row.counterpartUnits && !grant.counterpart?.length) errors.push(`${where} has no counterpart selector to resolve`);
    for (const ref of row.counterpartUnits ?? []) {
      // These units match a grant's condition. An identity edge would say they print the granting ability.
      if (!current(ref)) errors.push(`${where} names ${key(ref)}, which is not current in the identity release`);
    }
  }
  return errors;
}
/** An ability's name, whatever label in parentheses follows it: "Distortion Fields (Aura)" is granted as "Distortion Fields". */
export const bareAbilityName = (name: string) =>
  name
    .normalize("NFKC")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s*\([^()]*\)\s*$/, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
/** The abilities a summary states: a bold name, any label after it, that opens the ability's text ("**Countercharge**: …"). */
export const statedAbilities = (summary: string | undefined) =>
  new Set([...(summary ?? "").matchAll(/\*\*([^*[\]]+?)\*\*(?=\s*(?:ability\b\s*)?:\s*\S)/g)].map((m) => bareAbilityName(m[1]!)));
const PLAIN_CORE: Record<string, string> = {
  "deep strike": "deep-strike",
  "fights first": "fights-first",
  hover: "hover",
  infiltrators: "infiltrators",
  leader: "leader",
  "lone operative": "lone-operative",
  stealth: "stealth",
  "super-heavy walker": "super-heavy-walker",
  support: "support",
};
/**
 * The core ability a grant's label names, with the value it prints, as a grant's `core` states it: "Feel No Pain 4+" is
 * `{ ability: "feel-no-pain", threshold: 4 }` and `Scouts 6"` is `{ ability: "scouts", inches: 6 }`. Undefined for any
 * other label.
 */
export function coreOfLabel(label: string): Record<string, unknown> | undefined {
  // Inch marks become a plain quote before NFKC, which would turn ″ into two primes.
  const name = label.replace(/[″“”]/g, '"').normalize("NFKC").replace(/\s+/g, " ").trim();
  const plain = PLAIN_CORE[name.toLowerCase()];
  if (plain) return { ability: plain };
  const fnp = /^Feel No Pain ([2-6])\+$/i.exec(name);
  if (fnp) return { ability: "feel-no-pain", threshold: Number(fnp[1]) };
  const scouts = /^Scouts ([1-9][0-9]*)"$/i.exec(name);
  if (scouts) return { ability: "scouts", inches: Number(scouts[1]) };
  const lone = /^Lone Operative ([1-9][0-9]*)"$/i.exec(name);
  if (lone) return { ability: "lone-operative", inches: Number(lone[1]) };
  const demise = /^Deadly Demise ((?:[1-9][0-9]*)?D[1-9][0-9]*(?:\+[1-9][0-9]*)?|[1-9][0-9]*)$/i.exec(name);
  if (demise) return { ability: "deadly-demise", mortalWounds: /^\d+$/.test(demise[1]!) ? Number(demise[1]) : demise[1]!.toUpperCase() };
  return undefined;
}
/** Core abilities whose name carries a value, by the name alone, which a removal may print to take the ability at any value. */
const VALUED_CORE: Record<string, string> = { "deadly demise": "deadly-demise", "feel no pain": "feel-no-pain", scouts: "scouts" };
/** The core ability a removal's label names, as its `core` states it: as a grant's, or without the value its name leaves out. */
export function coreOfRemoval(label: string): Record<string, unknown> | undefined {
  const valued = VALUED_CORE[label.normalize("NFKC").replace(/\s+/g, " ").trim().toLowerCase()];
  return coreOfLabel(label) ?? (valued ? { ability: valued } : undefined);
}
/**
 * The rules versions published before a grant's `core` existed, whose grants name core abilities without it. Every
 * other rules version types each granted core ability, so leaving one out fails validation instead of passing quietly.
 */
const BEFORE_TYPED_CORE = new Set([
  "MFM 1.4",
  "MFM 1.4 · 2 Sep 2026",
  "MFM 1.5",
  "MFM 1.5 · 2 Oct 2026",
  "MFM 1.6",
  "Space Marines codex · 3 Oct 2026",
  "Space Marines codex · 12 Oct 2026",
  "Space Marines codex · 13 Oct 2026",
  "Custodes codex · 17 Oct 2026",
]);
const sameCore = (a: Record<string, unknown>, b: Record<string, unknown>) => Object.keys(a).length === Object.keys(b).length && Object.entries(a).every(([k, v]) => b[k] === v);
/** The units whose datasheets print an ability, by its identity entry's references. */
const unitsOf = (entry: Release["entries"][number]) => (entry.references ?? []).flatMap((r) => (r.kind === "unit" ? [r.id] : []));
const STRATAGEMS = new Set<AbilityData["ruleType"]>(["stratagem", "core-stratagem"]);
const PART_LABELS = { when: "When", target: "Target", effect: "Effect", restrictions: "Restrictions" } as const;

/** A Stratagem's summary: its parts in order, each a paragraph that opens with its bold label. */
export function stratagemSummary(parts: StratagemParts): string {
  return (Object.keys(PART_LABELS) as (keyof StratagemParts)[])
    .filter((part) => parts[part] !== undefined)
    .map((part) => `**${PART_LABELS[part]}:** ${parts[part]}`)
    .join("\n\n");
}

/**
 * Validates rule summary records against the identity release of their rules version. Every rule a
 * summary links to or an FAQ amends must be current and listed in the record's identity references, so a
 * release reports it in `dependsOn` and `unresolvedReferences`.
 */
export function validateSummaries(identityValue: unknown, records: CatalogueRecord[]): SummariesValidation {
  const identityResult = validateRelease(identityValue);
  if (!identityResult.ok) return { ok: false, errors: identityResult.errors.map((e) => `identity ${e}`) };
  const identity: Release = identityResult.release;
  const entries = new Map(identity.entries.map((entry) => [key(entry), entry]));
  const abilitiesNamed = new Map<string, number>();
  const weaponProfileNames = new Set(identity.entries.flatMap((e) => (e.kind === "weapon-profile" && !e.retired && !e.absent ? [e.name] : [])));
  for (const e of identity.entries) if (e.kind === "ability" && !e.retired && !e.absent) abilitiesNamed.set(e.name, (abilitiesNamed.get(e.name) ?? 0) + 1);
  const typesCore = !BEFORE_TYPED_CORE.has(identity.rulesVersion.update);
  const errors: string[] = [];
  const byKey = new Map<string, Summary>();
  // Grants naming the record that states their ability, checked once every summary is read.
  const stated: { where: string; ref: string; ability: string }[] = [];
  // Picks of another rule's options, checked once every summary is read: that rule's combat choices name them.
  const picked: { source: string; where: string; ref: string; names: string[]; parts?: { where: string; parts: Parts } }[] = [];
  // The Orders a record limits its Officer to, checked once every summary is read: an army rule offers each.
  const ordered: { where: string; names: string[] }[] = [];
  // The records whose facts pass their schema, the only ones a pick's target is read from.
  const checkedFacts = new Set<string>();
  // The Detachment each ability declares: a Detachment's ID need not prefix its records' IDs.
  const detachmentOf = new Map(records.map((r) => [key(r), (r.data as { detachment?: { id?: string } } | null | undefined)?.detachment?.id]));

  for (const record of records) {
    const at = key(record);
    if (record.rulesVersion.edition !== identity.rulesVersion.edition || record.rulesVersion.update !== identity.rulesVersion.update) {
      errors.push(`${at} belongs to a different rules version`);
      continue;
    }
    const check = checkData.get(record.kind as SummaryKind);
    if (!check) {
      errors.push(`${at} is not a rule summary kind`);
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
    const summary = { kind: record.kind as SummaryKind, id: record.id, name: entry.name, data: record.data as SummaryData };
    byKey.set(at, summary as Summary);
    if ((record.data as { text?: string }).text === "none") continue;

    if (isAbility(summary.kind)) {
      const { ruleType, cp, stratagem, detachment, wargear, offers, parts } = summary.data as AbilityData;
      if (STRATAGEMS.has(ruleType)) {
        if (cp === undefined) errors.push(`${at} is a Stratagem with no CP cost`);
      } else if (cp !== undefined || stratagem || parts) errors.push(`${at} is not a Stratagem but has a CP cost, Stratagem timing or Stratagem parts`);
      if (parts && STRATAGEMS.has(ruleType)) {
        for (const [part, text] of Object.entries(parts)) {
          const parsed = parseSummary(text);
          if (!parsed.ok) errors.push(`${at} parts/${part} ${parsed.error}`);
          else if (!("paragraph" in parsed.blocks[0]!)) errors.push(`${at} parts/${part} does not open with a paragraph`);
        }
        if (summary.data.summary !== stratagemSummary(parts)) errors.push(`${at} summary is not its Stratagem parts joined`);
      }
      const { phases = [], turn, windows } = stratagem ?? {};
      if (windows && (windows.map((w) => w.phase).join() !== phases.join() || turn !== "any" || new Set(windows.map((w) => w.turn)).size < 2))
        errors.push(`${at} Stratagem windows must give each of its phases, in order, turns that differ, with turn any`);
      if (detachment) {
        const target = entries.get(key(detachment));
        if (ruleType !== "stratagem" && ruleType !== "enhancement" && ruleType !== "detachment-rule") errors.push(`${at} names a Detachment but is not a Stratagem, Enhancement or detachment rule`);
        else if (!target || target.retired) errors.push(`${at} names ${key(detachment)}, which is not current in the identity release`);
        else if (!entry.references?.some((r) => key(r) === key(detachment))) errors.push(`${at} names ${key(detachment)} but its identity entry does not reference it`);
      }
      if (wargear && ruleType !== "unit-ability") errors.push(`${at} names wargear but is not a unit ability`);
      for (const item of wargear ?? []) {
        const target = entries.get(key(item));
        if (!target || target.retired) errors.push(`${at} names ${key(item)}, which is not current in the identity release`);
        else if (!entry.references?.some((r) => key(r) === key(item))) errors.push(`${at} names ${key(item)} but its identity entry does not reference it`);
      }
      if (offers && ruleType !== "unit-ability") errors.push(`${at} offers abilities but is not a unit ability`);
      const units = unitsOf(entry);
      for (const item of offers ?? []) {
        const target = entries.get(key(item));
        if (key(item) === at) errors.push(`${at} offers itself`);
        else if (!target || target.retired) errors.push(`${at} offers ${key(item)}, which is not current in the identity release`);
        else if (!entry.references?.some((r) => key(r) === key(item))) errors.push(`${at} offers ${key(item)} but its identity entry does not reference it`);
        else if (!units.length || !units.every((unit) => unitsOf(target).includes(unit))) errors.push(`${at} offers ${key(item)}, which a datasheet printing it does not print`);
      }
    }
    const parent = summary.kind === "core-rule" ? (summary.data as CoreRuleData).parent : undefined;
    if (parent) {
      const target = entries.get(key(parent));
      if (parent.kind !== "core-rule" || key(parent) === at) errors.push(`${at} parent must be another core-rule`);
      else if (!target || target.retired) errors.push(`${at} parent ${key(parent)} is not current in the identity release`);
      else if (!entry.references?.some((r) => key(r) === key(parent))) errors.push(`${at} parent ${key(parent)} is not a reference of its identity entry`);
    }
    const printed = summary.kind === "core-rule" ? (summary.data as CoreRuleData).stratagem : undefined;
    if (printed) {
      const target = entries.get(key(printed));
      if (!target || target.retired) errors.push(`${at} prints ${key(printed)}, which is not current in the identity release`);
      else if (!entry.references?.some((r) => key(r) === key(printed))) errors.push(`${at} prints ${key(printed)} but its identity entry does not reference it`);
    }
    if (isAbility(summary.kind)) {
      const { sharedBy, ruleType } = summary.data as AbilityData;
      if (sharedBy && (summary.kind !== "ability" || ruleType !== (sharedBy.kind === "army" ? "army-rule" : "unit-ability"))) {
        errors.push(`${at} sharedBy/${sharedBy.kind} does not match its rule type`);
      } else if (sharedBy && unitsOf(entry).length < 2) {
        errors.push(`${at} sharedBy needs two or more referenced units`);
      }
    }
    const { summary: text, facts } = summary.data;
    // A summary may link its own rule's name, which needs no reference.
    const linked = (where: string, refs: Ref[]) => {
      for (const ref of refs.filter((r) => key(r) !== at)) {
        const target = entries.get(key(ref));
        if (!target || target.retired) errors.push(`${where} names ${key(ref)}, which is not current in the identity release`);
        else if (!entry.references?.some((r) => key(r) === key(ref))) errors.push(`${where} names ${key(ref)} but its identity entry does not reference it`);
      }
    };
    const parsed = parseSummary(text);
    if (!parsed.ok) errors.push(`${at} summary ${parsed.error}`);
    linked(at, [...(parsed.ok ? links(parsed.blocks) : []), ...((summary.data as FaqData).amends ?? [])]);
    // byKey keeps a key's last record, so a pick's target is read only when that record's facts passed.
    checkedFacts.delete(at);
    if (facts?.format === "vs-data-facts") {
      const check = checkFacts.get(factsShape(summary.kind, summary.data))!;
      if (facts.version !== "1") errors.push(`${at} facts use vs-data-facts version ${facts.version ?? "(none)"}, not 1`);
      else if (!check(facts.fields)) errors.push(...(check.errors ?? []).map((e) => `${at} facts${e.instancePath} ${e.message}`));
      else {
        checkedFacts.add(at);
        if (facts.fields.scoutsTransport && at !== "core-rule:scouts") {
          errors.push(`${at} facts/scoutsTransport belongs on core-rule:scouts`);
        }
        if (typeof facts.fields.partOf === "string") {
          const ref = `ability:${facts.fields.partOf}`;
          const target = entries.get(ref);
          const where = `${at} facts/partOf names ${ref}`;
          if (ref === at) errors.push(`${where}, which is the rule itself`);
          else if (!target || target.retired || target.absent) errors.push(`${where}, which is not current in the identity release`);
          else if (!entry.references?.some((r) => key(r) === ref)) errors.push(`${where}, which its identity entry does not reference`);
        }
        const models = (facts.fields.embarking as { modelIds?: string[] } | undefined)?.modelIds ?? [];
        linked(`${at} facts/embarking/modelIds`, models.map((id) => ({ kind: "model", id })));
        for (const id of models) {
          const model = entries.get(`model:${id}`);
          const units = unitsOf(entry);
          if (model && (model.absent || !units.length || !units.every((unit) => unitsOf(model).includes(unit)))) {
            errors.push(`${at} facts/embarking/modelIds names model:${id}, which does not belong to every unit that has this ability`);
          }
        }
        const identities = facts.fields.optionIdentity as OptionIdentity | undefined;
        if (identities) {
          const where = `${at} facts/optionIdentity`;
          const ids = new Set<string>();
          const labels = new Map<string, string>();
          for (const choice of identities.choices ?? []) {
            const id = optionKey(choice);
            if (choice.record) linked(`${where}/choices`, [choice.record]);
            if (ids.has(id)) errors.push(`${where}/choices repeats ${id}`);
            ids.add(id);
            for (const label of [choice.label, ...(choice.aliases ?? [])]) {
              const spelling = savedOptionKey(label);
              const other = labels.get(spelling);
              if (other !== undefined && other !== id) errors.push(`${where}/choices gives ${label} to both ${other} and ${id}`);
              labels.set(spelling, id);
            }
          }
          for (const { rule, options, activates } of identities.links ?? [])
            linked(`${where}/links`, [rule, ...[...(options ?? []), ...(activates ?? [])].flatMap((option) => option.record ? [option.record] : [])]);
          for (const field of ["alert", "requiresOption"] as const) {
            const option = identities[field];
            if (option) linked(`${where}/${field}`, option.record ? [option.rule, option.record] : [option.rule]);
          }
        }
        const rounds = (facts.fields.award as { rounds?: number[] } | undefined)?.rounds ?? [];
        if (rounds.some((r, i) => i > 0 && r <= rounds[i - 1])) errors.push(`${at} facts/award/rounds are not in ascending order`);
        const weapons = facts.fields.weaponUpgradeTargets as Ref[] | undefined;
        if (weapons) {
          const where = `${at} facts/weaponUpgradeTargets`;
          if (!(facts.fields.weaponUpgrade as { weapon?: string } | undefined)?.weapon) errors.push(`${where} needs a typed weapon upgrade`);
          for (const weapon of weapons) {
            const target = entries.get(key(weapon));
            if (!target || target.absent || target.retired) errors.push(`${where} names ${key(weapon)}, which is not current in the identity release`);
            if (entry.references?.some((ref) => key(ref) === key(weapon))) errors.push(`${where} names ${key(weapon)} as an identity reference, which would grant the upgrade from the wargear`);
          }
        }
        for (const row of facts.fields.combatMetadata as CombatMetadata[] | undefined ?? []) {
          const refs = [row.optionRef, ...(row.effects ?? []).flatMap((effect) => effect.activatesOptions ?? [])];
          for (const option of refs) if (option) linked(`${at} facts/combatMetadata`, option.record ? [option.rule, option.record] : [option.rule]);
        }
        const durationDefaults = facts.fields.combatDurationDefaults as CombatDurationDefaults | undefined;
        if (durationDefaults) linked(`${at} facts/combatDurationDefaults`, [durationDefaults.rule]);
        // A threshold a condition makes better is a lower roll.
        const core = facts.fields.coreStratagems as { hitsOn?: number; hitsOnInstead?: { hitsOn: number }; sharedLimit?: true; limit?: string; armyLimit?: true; stratagem: string }[] | { unresolved: string } | undefined;
        if (Array.isArray(core)) {
          core.forEach((e, i) => {
            if (e.hitsOn !== undefined && e.hitsOnInstead && e.hitsOnInstead.hitsOn >= e.hitsOn) errors.push(`${at} facts/coreStratagems/${i}/hitsOnInstead is no better than hitsOn`);
          });
          const shared = core.filter((e) => e.sharedLimit);
          if (shared.length && (new Set(shared.map((e) => e.stratagem)).size < 2 || shared.some((e) => e.limit !== shared[0]!.limit || e.armyLimit !== shared[0]!.armyLimit))) {
            errors.push(`${at} facts/coreStratagems sharedLimit needs two Stratagems with the same limit and scope`);
          }
        }
        const combat = facts.fields.combat as CombatFacts | { unresolved: string } | null | undefined;
        if (combat && !("unresolved" in combat)) {
          const sourceErrors = combatErrors(combat, (where, ref) => linked(`${at} facts/combat/${where}`, [ref]));
          errors.push(...sourceErrors.map((e) => `${at} facts/combat/${e}`));
          for (const [option, markdown] of Object.entries(combat.optionSummaries ?? {})) {
            const where = `${at} facts/combat/optionSummaries/${option}`;
            const parsedOption = parseSummary(markdown);
            if (!parsedOption.ok) errors.push(`${where} ${parsedOption.error}`);
            else linked(where, links(parsedOption.blocks));
          }
        }
        // Removals apply before grants, so taking away and giving one thing to one recipient says nothing.
        const removes = facts.fields.removes as Given | { unresolved: string } | undefined;
        const grants = facts.fields.grants as Given | { unresolved: string } | undefined;
        const grantIdentities = facts.fields.grantIdentities as GrantIdentity[] | undefined;
        if (grantIdentities) {
          errors.push(...grantIdentityErrors(at, grantIdentities, grants && !("unresolved" in grants) ? grants : undefined, (ref) => {
            const target = entries.get(key(ref));
            return Boolean(target && !target.absent && !target.retired);
          }));
        }
        const remainders = facts.fields.stratagemTargetRemainders as TargetRemainder[] | undefined;
        if (remainders) {
          const target = (facts.fields.stratagem as { target?: TargetSelection } | undefined)?.target;
          errors.push(...targetRemainderErrors(at, remainders, target));
        }
        // A grant's option is one its rule's combat choices name, where they name any.
        const named = combat && !("unresolved" in combat) ? optionsOf(combat) : new Set<string>();
        if (named.size && grants && !("unresolved" in grants))
          for (const [list, given] of [["abilities", grants.abilities], ["keywords", grants.keywords]] as const)
            given?.forEach((g, i) => {
              if (g.option !== undefined && !named.has(g.option)) errors.push(`${at} facts/grants/${list}/${i}/option names no option of its combat choices`);
            });
        // A grant's record is the one current ability of the grant's name, so a consumer joins the two by ID: the one of the
        // whole rules version spelled exactly, or the one of the granting rule's own Detachment, a label in parentheses aside.
        // A grant whose ability has no record of its own may name the record whose summary states it (`statedIn`).
        if (grants && !("unresolved" in grants)) {
          const detachment = isAbility(summary.kind) ? (summary.data as AbilityData).detachment?.id : undefined;
          const given = (list: string, abilities?: { ability: string; core?: Record<string, unknown>; record?: string; statedIn?: string }[]) =>
            abilities?.forEach((g, i) => {
              // A grant's core ability is the one its label names, with the value the label prints.
              if (g.core !== undefined) {
                const named = coreOfLabel(g.ability);
                if (!named) errors.push(`${at} facts/grants/${list}/${i}/core types ${g.ability}, which names no core ability`);
                else if (!sameCore(named, g.core)) errors.push(`${at} facts/grants/${list}/${i}/core is not the ${g.ability} its ability names`);
              }
              else if (typesCore && coreOfLabel(g.ability)) errors.push(`${at} facts/grants/${list}/${i} gives ${g.ability}, a core ability, with no core`);
              if (g.record !== undefined && g.statedIn !== undefined) errors.push(`${at} facts/grants/${list}/${i} names both a record and the record that states it`);
              if (g.statedIn !== undefined) {
                const ref = `ability:${g.statedIn}`;
                const target = entries.get(ref);
                const where = `${at} facts/grants/${list}/${i}/statedIn names ${ref}`;
                if (!target || target.retired || target.absent) errors.push(`${where}, which is not current in the identity release`);
                else if (ref !== at && !entry.references?.some((r) => key(r) === ref)) errors.push(`${where}, which its identity entry does not reference`);
                else stated.push({ where, ref, ability: g.ability });
              }
              if (g.record === undefined) return;
              const ref = `ability:${g.record}`;
              const target = entries.get(ref);
              const where = `${at} facts/grants/${list}/${i}/record names ${ref}`;
              const labelled = (e: Ref & { name: string }) => detachment !== undefined && detachmentOf.get(key(e)) === detachment && bareAbilityName(e.name) === bareAbilityName(g.ability);
              const explicitlyReferenced = target && bareAbilityName(target.name) === bareAbilityName(g.ability)
                && (facts.fields.references as Ref[] | undefined)?.some((reference) => key(reference) === ref);
              if (!target || target.retired || target.absent) errors.push(`${where}, which is not current in the identity release`);
              else if (!explicitlyReferenced && target.name !== g.ability && !labelled(target)) errors.push(`${where}, which is not named ${g.ability}`);
              else if (!explicitlyReferenced && target.name === g.ability && abilitiesNamed.get(g.ability)! > 1) errors.push(`${where}, though more than one current ability is named ${g.ability}`);
              else if (!explicitlyReferenced && target.name !== g.ability && identity.entries.filter((e) => e.kind === "ability" && !e.retired && !e.absent && labelled(e)).length > 1)
                errors.push(`${where}, though more than one current ability of its Detachment is named ${g.ability}`);
              else if (ref !== at && !entry.references?.some((r) => key(r) === ref)) errors.push(`${where}, which its identity entry does not reference`);
            });
          given("abilities", grants.abilities);
          given("normalized/abilities", grants.normalized?.abilities);
        }
        // A removal's core ability is the one its label names, with the value the label prints or, where it prints none, any value.
        if (removes && !("unresolved" in removes))
          removes.abilities?.forEach((r, i) => {
            if (r.core === undefined) return;
            const named = coreOfRemoval(r.ability);
            if (!named) errors.push(`${at} facts/removes/abilities/${i}/core types ${r.ability}, which names no core ability`);
            else if (!sameCore(named, r.core)) errors.push(`${at} facts/removes/abilities/${i}/core is not the ${r.ability} its ability names`);
          });
        if (removes && !("unresolved" in removes) && grants && !("unresolved" in grants)) {
          removes.keywords?.forEach((r, i) => {
            if (grants.keywords?.some((g) => g.keyword === r.keyword && g.to === r.to)) errors.push(`${at} facts/removes/keywords/${i} takes away ${r.keyword} from the ${r.to} and gives it`);
          });
          removes.abilities?.forEach((r, i) => {
            if (grants.abilities?.some((g) => g.ability === r.ability && g.to === r.to)) errors.push(`${at} facts/removes/abilities/${i} takes away ${r.ability} from the ${r.to} and gives it`);
          });
        }
        // A datasheet's standing permission is roster.movement's; a movement entry never states the same move again for the
        // units the rule is on. One that gives the move to other units, as an aura or an attached leader, is no repeat.
        type Moves = { kind: string; to?: string; move?: string; then?: string[]; when?: string }[];
        const standing = (facts.fields.roster as { movement?: string[] } | undefined)?.movement ?? [];
        const movement = facts.fields.movement as Moves | { unresolved: string } | undefined;
        if (Array.isArray(movement)) {
          movement.forEach((m, i) => {
            const states =
              m.to !== "unit" && m.to !== "bearer" ? undefined
              : m.kind === "allows" && m.move === "advance" && m.then?.includes("charge") ? "advance-and-charge"
              : m.kind === "extra-move" && m.move === "surge" && m.when === "after-enemy-shooting" ? "surge-after-enemy-shooting"
              : undefined;
            if (states && standing.includes(states)) errors.push(`${at} facts/movement/${i} states ${states}, which facts/roster/movement already states`);
          });
        }
        const modes = ((facts.fields.givenWeapon as { profiles?: { mode?: string }[] } | undefined)?.profiles ?? []).flatMap((p) => (p.mode ? [p.mode] : []));
        for (const mode of new Set(modes.filter((m, i) => modes.indexOf(m) !== i))) errors.push(`${at} facts/givenWeapon names the mode ${mode} twice`);
        // An upgraded weapon is spelled as its profiles are, so a reader finds the bearer's copy by name.
        const upgraded = (facts.fields.weaponUpgrade as { weapon?: string } | undefined)?.weapon;
        if (upgraded !== undefined && !weaponProfileNames.has(upgraded)) errors.push(`${at} facts/weaponUpgrade names the weapon ${upgraded}, which no current weapon profile is named`);
        // A heal's activation is the record's own rule or one it references, so a reader can join heals that add to it.
        const heals = facts.fields.heals as { entries?: { activation?: Ref }[] } | undefined;
        (heals?.entries ?? []).forEach((h, i) => {
          if (!h.activation) return;
          const target = entries.get(key(h.activation));
          if (!target || target.retired) errors.push(`${at} facts/heals/entries/${i}/activation names ${key(h.activation)}, which is not current in the identity release`);
          else if (key(h.activation) !== at && !entry.references?.some((r) => key(r) === key(h.activation!))) errors.push(`${at} facts/heals/entries/${i}/activation names ${key(h.activation)} but its identity entry does not reference it`);
        });
        const only = (facts.fields.orders as { issues?: { only?: string[] } } | undefined)?.issues?.only;
        if (only) ordered.push({ where: `${at} facts/orders/issues/only`, names: only });
        // A status other rules read is named in `statuses` alone: an `enemyChanges` state is a label no condition is matched to.
        const statuses = facts.fields.statuses as { gives?: { status: string }[] } | undefined;
        const changes = facts.fields.enemyChanges as { state?: string }[] | { unresolved: string } | undefined;
        if (Array.isArray(changes))
          changes.forEach(({ state }, i) => {
            if (state !== undefined && statuses?.gives?.some((g) => g.status === state)) errors.push(`${at} facts/enemyChanges/${i}/state names ${state}, a status facts/statuses gives`);
          });
        // The rule whose use gains a resource is one the record references, so a reader can tell when it is used.
        const resources = facts.fields.resources as { gains?: { rule?: Ref }[] } | { unresolved: string } | undefined;
        if (resources && !("unresolved" in resources))
          resources.gains?.forEach(({ rule }, i) => {
            if (!rule) return;
            const target = entries.get(key(rule));
            if (!target || target.retired) errors.push(`${at} facts/resources/gains/${i}/rule names ${key(rule)}, which is not current in the identity release`);
            else if (!entry.references?.some((r) => key(r) === key(rule))) errors.push(`${at} facts/resources/gains/${i}/rule names ${key(rule)} but its identity entry does not reference it`);
          });
        // Each pick, extra use, override and restriction names a rule the record references, so a reader can join it to
        // that rule's options, and every option it names is one of them. A selection's starting options are the record's own.
        const options = facts.fields.options as OptionsFacts | { unresolved: string } | undefined;
        if (options && !("unresolved" in options)) {
          for (const [member, { rule }, names, parts] of referencedOptions(options)) {
            const where = `${at} facts/options/${member}/rule names ${key(rule)}`;
            const target = entries.get(key(rule));
            if (!target || target.retired) errors.push(`${where}, which is not current in the identity release`);
            else if (!entry.references?.some((r) => key(r) === key(rule))) errors.push(`${where} but its identity entry does not reference it`);
            else picked.push({ source: at, where, ref: key(rule), names, ...(parts ? { parts: { where: `${at} facts/options/${member}/selection`, parts } } : {}) });
          }
          if (options.selection) {
            const own = combat && !("unresolved" in combat) ? optionsOf(combat) : new Set<string>();
            const offers = summary.kind === "ability" ? (summary.data as AbilityData).offers : undefined;
            // A unit ability's selection picks from the abilities it offers, which are records of their own: no option is
            // named in the facts, so none can start active or fall into a part.
            if (offers) {
              if (options.selection.starts || options.selection.parts) errors.push(`${at} facts/options/selection picks from the abilities the record offers, so it has no starts or parts`);
              if (own.size) errors.push(`${at} facts/options/selection has two sets of options, the abilities the record offers and its combat choices`);
              if (options.selection.choose > offers.length) errors.push(`${at} facts/options/selection chooses ${options.selection.choose} of ${offers.length} offered abilities`);
            } else if (own.size === 0) errors.push(`${at} facts/options/selection is on a rule whose combat choices name no options`);
            else {
              for (const name of options.selection.starts ?? []) if (!own.has(name)) errors.push(`${at} facts/options/selection/starts names ${name}, which is no option of its combat choices`);
              if (options.selection.parts) errors.push(...partsErrors(`${at} facts/options/selection`, options.selection.parts, own));
            }
          }
          (options.picks ?? []).forEach((p, i) => {
            // Only a Stratagem has a target of its own.
            if (p.to === "target" && !(isAbility(summary.kind) && STRATAGEMS.has((summary.data as AbilityData).ruleType))) errors.push(`${at} facts/options/picks/${i} picks for its target, but the record is not a Stratagem`);
            if (p.copies && !abilitiesNamed.has(p.copies.ability)) errors.push(`${at} facts/options/picks/${i}/copies names ${p.copies.ability}, which no current ability is named`);
          });
        }
        // The wargear a `carries` condition names is current wargear the record references, so a reader can settle it
        // from a unit's loadout by ID.
        for (const id of new Set(carriedWargear(facts.fields))) {
          const ref = `wargear:${id}`;
          const target = entries.get(ref);
          if (!target || target.retired) errors.push(`${at} facts carry ${ref}, which is not current in the identity release`);
          else if (!entry.references?.some((r) => key(r) === ref)) errors.push(`${at} facts carry ${ref} but its identity entry does not reference it`);
        }
        // Mortal wounds for the unit a When names need a Stratagem whose When names one, as a triggering Battle-shock test
        // does; the schema can't reach from a combat effect up to the record's Stratagem.
        const after = (facts.fields.stratagem as { when?: { after?: unknown } } | undefined)?.when?.after;
        if (someEffect(facts.fields.combat, toTriggering) && typeof after !== "string") errors.push(`${at} facts give mortal wounds to the unit a When names, but no Stratagem When names one`);
        if (someEffect(facts.fields.combat, onDestroyedModel) && after !== "friendly-destroyed") errors.push(`${at} facts act on a destroyed model, but no Stratagem When answers a friendly model's destruction`);
        // Rules the facts name are references of the record, as its summary links are.
        for (const ref of (facts.fields.references as Ref[] | undefined) ?? []) {
          const target = entries.get(key(ref));
          if (!target || target.retired) errors.push(`${at} facts name ${key(ref)}, which is not current in the identity release`);
          else if (key(ref) !== at && !entry.references?.some((r) => key(r) === key(ref))) errors.push(`${at} facts name ${key(ref)} but its identity entry does not reference it`);
        }
      }
    }
    if (facts?.format === "vs-data-mechanic" && facts.version === "1") {
      const mechanic = validateMechanic({ ...facts.fields, formatVersion: 1, id: record.id, name: entry.name, rulesVersion: record.rulesVersion, source: record.source });
      if (!mechanic.ok) errors.push(...mechanic.errors.map((e) => `${at} facts${e}`));
    }
  }

  // A unit has an offered ability only while it is picked, so an ability it always has, as an army rule, is never offered.
  for (const [at, s] of byKey)
    for (const item of (s.kind === "ability" && (s.data as AbilityData).offers) || [])
      if (key(item) !== at && entries.has(key(item)) && (byKey.get(key(item))?.data as AbilityData | undefined)?.ruleType !== "unit-ability")
        errors.push(`${at} offers ${key(item)}, which has no unit ability record`);

  // A clarification's parent is a rule of its own, never another clarification: one level. A document's rules each
  // hold their own reading position and address, and a printed Stratagem is a core Stratagem.
  const held = new Map<string, string>();
  for (const [at, s] of byKey) {
    if (s.kind !== "core-rule") continue;
    const { document, order, anchor, parent, stratagem } = s.data as CoreRuleData;
    if (parent && key(parent) !== at && (byKey.get(key(parent))?.data as CoreRuleData | undefined)?.parent) errors.push(`${at} parent ${key(parent)} has a parent of its own`);
    for (const [field, value] of [["order", order], ["anchor", anchor]] as const) {
      if (value === undefined) continue;
      const slot = JSON.stringify([document, field, value]);
      if (held.has(slot)) errors.push(`${at} ${field} ${value} is ${held.get(slot)}'s in ${document}`);
      else held.set(slot, at);
    }
    const ruleType = stratagem && (byKey.get(key(stratagem))?.data as AbilityData | undefined)?.ruleType;
    if (ruleType && ruleType !== "core-stratagem") errors.push(`${at} prints ${key(stratagem!)}, which is not a core Stratagem`);
  }
  for (const { where, ref, ability } of stated)
    if (!statedAbilities((byKey.get(ref)?.data as AbilityData | undefined)?.summary).has(bareAbilityName(ability))) errors.push(`${where}, whose summary does not state ${ability}`);
  const combatOf = (ref: string) => {
    const facts = (byKey.get(ref)?.data as { facts?: { format?: string; fields?: { combat?: CombatFacts | { unresolved: string } | null } } } | undefined)?.facts;
    const combat = checkedFacts.has(ref) && facts?.format === "vs-data-facts" ? facts.fields?.combat : undefined;
    return combat && !("unresolved" in combat) ? combat : undefined;
  };
  const fieldsOf = (ref: string) => {
    const data = byKey.get(ref)?.data;
    return checkedFacts.has(ref) && data && "facts" in data ? data.facts?.fields : undefined;
  };
  const identitiesOf = (ref: string) => fieldsOf(ref)?.optionIdentity as OptionIdentity | undefined;
  const optionsAt = (ref: string) => fieldsOf(ref)?.options as OptionsFacts | undefined;
  for (const at of checkedFacts) {
    const combat = combatOf(at);
    const metadata = fieldsOf(at)?.combatMetadata as CombatMetadata[] | undefined;
    if (metadata) {
      const ruleType = (byKey.get(at)?.data as AbilityData | undefined)?.ruleType;
      errors.push(...metadataErrors(metadata, combat, at, identitiesOf, new Set(picked.filter((pick) => pick.source === at).map((pick) => pick.ref)), ruleType !== undefined && STRATAGEMS.has(ruleType)));
    }
    const attackerScopes = fieldsOf(at)?.combatAttackerScopes as CombatAttackerScope[] | undefined;
    if (attackerScopes) {
      const slots = new Set<string>();
      const extraAttacks = fieldsOf(at)?.extraAttacks;
      for (const [i, address] of attackerScopes.entries()) {
        const where = `${at} facts/combatAttackerScopes/${i}`;
        const slot = "extraAttack" in address
          ? `extraAttacks/${address.extraAttack}`
          : `${address.reading}/${address.branch ?? "choices"}/${address.choice}/${address.index}`;
        if (slots.has(slot)) errors.push(`${where} repeats effect ${slot}`);
        slots.add(slot);
        let defensive = false;
        let choosesForAttacker = false;
        if ("extraAttack" in address) {
          const extra = Array.isArray(extraAttacks) ? extraAttacks[address.extraAttack] : undefined;
          defensive = extra?.kind === "after-destroyed" && extra.attack === "fight";
          choosesForAttacker = choosesByAttacker(extra?.rollInstead?.conditions ?? []);
        } else {
          const { reading, branch, choice, index } = address;
          const row = combat?.readings[reading];
          const choices = (branch ? row?.[branch] : row)?.choices;
          defensive = choices?.[choice]?.effects[index]?.role === "defender";
          choosesForAttacker = choices?.some(({ conditions }) => choosesByAttacker(conditions)) ?? false;
        }
        if (!defensive) errors.push(`${where} must name a defensive combat effect`);
        if (address.attackerScope === "all-attackers" && choosesForAttacker) {
          errors.push(`${where} cannot cover all attackers when the reading chooses by attacker`);
        }
      }
    }
    const defaults = fieldsOf(at)?.combatDurationDefaults as CombatDurationDefaults | undefined;
    if (defaults) {
      const where = `${at} facts/combatDurationDefaults`;
      const target = key(defaults.rule);
      if (entries.get(target)?.absent || !fieldsOf(target)?.effectDurationDefault) {
        errors.push(`${where} names ${target}, which has no current effect duration default`);
      }
      for (const [i, { reading, branch, choice, index }] of defaults.effects.entries()) {
        const row = metadata?.find((row) => row.reading === reading && row.branch === branch && row.choice === choice);
        const lasts = row?.effects?.find((effect) => effect.index === index)?.lasts;
        if (typeof lasts !== "object" || lasts === null || !("unresolved" in lasts)) {
          errors.push(`${where}/effects/${i} must name a combat effect with an unresolved duration`);
        }
      }
    }
    const identity = identitiesOf(at);
    if (!identity) continue;
    const where = `${at} facts/optionIdentity`;
    const named = combat ? optionsOf(combat) : new Set<string>();
    const offered = (byKey.get(at)?.data as AbilityData | undefined)?.offers ?? [];
    for (const { label, record } of identity.choices ?? []) {
      if (!named.has(label) && !(record && offered.some((ref) => key(ref) === key(record))))
        errors.push(`${where}/choices names ${label}, which is no option in this rule's facts`);
    }
    const activations = new Set(
      combat ? combatChoices(combat).flatMap(({ effects }) => effects.flatMap(({ activates }) => Array.isArray(activates) ? activates : [])) : [],
    );
    const menuOption = (ref: string, option: OptionKey) => {
      const id = optionKey(option);
      const choice = identitiesOf(ref)?.choices?.find((choice) => optionKey(choice) === id);
      if (!choice) errors.push(`${where} names ${id}, which is no option in ${ref}`);
      return choice;
    };
    const seen = new Map<string, string>();
    for (const link of identity.links ?? []) {
      const ref = key(link.rule);
      if (link.category && !optionsAt(ref)?.offered?.includes(link.category))
        errors.push(`${where}/links names the category ${link.category}, which ${ref} does not offer`);
      const sourceLabels = new Set(picked.filter((pick) => pick.source === at && pick.ref === ref)
        .flatMap(({ names, parts }) => [...names, ...(parts?.parts.flatMap(({ options }) => options) ?? [])]));
      for (const allowance of optionsAt(at)?.allowances ?? [])
        if (allowance.options === link.category && allowance.also) sourceLabels.add(allowance.also);
      for (const [member, links, labels] of [["options", link.options, sourceLabels], ["activates", link.activates, activations]] as const) {
        for (const option of links ?? []) {
          const choice = menuOption(ref, option);
          if (!labels.has(option.label)) errors.push(`${where}/links/${member} names ${option.label}, which this rule does not use there`);
          const slot = JSON.stringify([ref, member, option.label]);
          const id = optionKey(option);
          const other = seen.get(slot);
          if (other !== undefined && other !== id)
            errors.push(`${where}/links/${member} gives ${option.label} both ${other} and ${id} in ${ref}`);
          seen.set(slot, id);
          if (member === "options" && choice && savedOptionKey(option.label) !== savedOptionKey(choice.label))
            errors.push(`${where}/links/options binds ${option.label} to the different legacy option ${choice.label} in ${ref}`);
        }
      }
    }
    if (identity.alert) menuOption(key(identity.alert.rule), identity.alert);
    if (identity.requiresOption) menuOption(key(identity.requiresOption.rule), identity.requiresOption);
  }
  if (ordered.length) {
    const orders = new Set([...byKey].flatMap(([ref, r]) => (r.kind === "ability" && (r.data as AbilityData).ruleType === "army-rule" && combatOf(ref) ? [...optionsOf(combatOf(ref)!)] : [])));
    for (const { where, names } of ordered) for (const name of names) if (!orders.has(name)) errors.push(`${where} names ${name}, which no army rule offers`);
  }
  for (const { where, ref, names, parts } of picked) {
    const combat = combatOf(ref);
    const offered = combat ? optionsOf(combat) : new Set<string>();
    if (offered.size === 0) errors.push(`${where}, whose combat choices name no options`);
    else {
      for (const name of names) if (!offered.has(name)) errors.push(`${where}, whose combat choices name no option ${name}`);
      // An override's parts split the options of the rule it overrides.
      if (parts) errors.push(...partsErrors(parts.where, parts.parts, offered));
    }
  }
  if (errors.length > 0) return { ok: false, errors };
  const faqs = [...byKey.values()].filter((s): s is Summary<"faq"> => s.kind === "faq").sort((a, b) => (a.id < b.id ? -1 : 1));
  return {
    ok: true,
    summaries: {
      get: <K extends SummaryKind>(kind: K, id: string) => byKey.get(key({ kind, id })) as Summary<K> | undefined,
      amendedBy: (rule) => faqs.filter((faq) => faq.data.amends.some((r) => key(r) === key(rule))),
    },
  };
}
