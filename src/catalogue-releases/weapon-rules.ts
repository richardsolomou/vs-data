import type { Entry, Release } from "../catalogue-identity/resolve.ts";
import { canAttach, type AttachmentData, type WeaponProfileData } from "../datasheet-profiles/profiles.ts";
import { modelBounds, type DataOf } from "../roster-definitions/format.ts";
import { armyOpens, unitKeywords } from "../roster-definitions/roster.ts";
import type { CatalogueRecord } from "./catalogue.ts";
import { unsupportedWeaponKeywordReason, weaponKeywordStatus } from "./weapon-keywords.ts";

type Phase = "melee" | "ranged";
type TermField = "weapon" | "excludedWeapons";
type KeywordField = "weaponAbility" | "lostWeaponAbility" | "weaponHas" | "weaponLacks";
const keywordFields: KeywordField[] = ["weaponAbility", "lostWeaponAbility", "weaponHas", "weaponLacks"];
type Effect = Partial<Record<KeywordField, string>> & {
  role: "attacker" | "defender";
  weapon?: string;
  excludedWeapons?: string[];
  attacks: Phase[];
  bearerOnly?: true;
  modelKeywords?: string[];
  excludedModelKeywords?: string[];
  attackerKeywords?: string[];
  targetKeywords?: string[];
  excludedTargetKeywords?: string[];
};
type Choice = {
  effects: Effect[];
  conditions?: { kind: string; keywords?: string[]; excludedKeywords?: string[] }[];
};
type Target = { anyOf?: string[][]; excluded?: string[]; none?: true; attached?: true };
type Fields = {
  combat?: {
    applies?: { leading?: true; reachesAttached?: true; selectsOther?: true; target?: Target; recipient?: { target?: Target }; orders?: { target?: Target } };
    readings?: { choices?: Choice[]; shown?: { choices: Choice[] } | null; fallback?: { choices: Choice[] } }[];
  } | null;
  weaponAbilities?: { ability: string }[] | { unresolved: string } | null;
};
type RuleData = {
  detachment?: { kind: "detachment"; id: string };
  facts?: { fields?: Fields };
};
type Model = { id: string; data: DataOf["model"] };
type Scope = { unit: string; faction: string; adjacent: string[]; bearerModels?: Model[] };
type ScopedUnit = Omit<Scope, "adjacent"> & { members: string[] };
type Profile = { id: string; data: WeaponProfileData; name: string };
type PrintedProfile = Profile & { names: string[] };
type Term = { rule: string; field: TermField; label: string; profiles: Set<string> };
type MatchChange = { since: string; rule: string; field: TermField; term: string; added: string[]; removed: string[] };
export type AcceptedWeaponMatches = { formatVersion: 1; accepted: (MatchChange & { reason: string })[] };
type Keyword = { rule: string; field: KeywordField | "weaponAbilities"; label: string; status: "unknown" | "unsupported"; reason?: string };

// Keep in step with normalizeCombatText and combatWeaponNameKey in the Praetorium reader.
const combatKey = (name: string) =>
  name.replaceAll(/<[^>]*>|\*|\^|_/g, "").replaceAll(/[‘’ʼ]/g, "'").replaceAll(/[“”]/g, '"')
    .replaceAll(/\p{Pd}/gu, "-")
    .replaceAll(/\bunmodifed\b/gi, "unmodified")
    .replaceAll(/\breroll\b/gi, "re-roll")
    .replaceAll(/\ba (unmodified|attack)\b/gi, "an $1")
    .replaceAll(/\babilty\b/gi, "ability")
    .replaceAll(/\babilties\b/gi, "abilities")
    .replaceAll("▪", "■").replaceAll(/\s+/g, " ").trim().replace(/^faction:\s*/i, "").toLowerCase();
const weaponNameKey = (name: string) => combatKey(name).replace(/^➤\s*/, "").replace(/^the /, "");
const same = (name: string) => name.normalize("NFKD").toLowerCase().replace(/\bupgrade$/, "").replace(/[^a-z0-9]/g, "");

const key = (kind: string, id: string) => `${kind}:${id}`;
const termKey = (rule: string, field: TermField, term: string) => JSON.stringify([rule, field, weaponNameKey(term)]);
const current = (entries: Entry[]) => entries.filter((entry) => !entry.retired && !entry.absent);
const keywordKey = combatKey;
const allKeywords = (held: Set<string>, terms: string[] = []) => terms.every((term) => held.has(keywordKey(term)));
const noKeywords = (held: Set<string>, terms: string[] = []) => terms.every((term) => !held.has(keywordKey(term)));

// Recorded combat targets sometimes spell a keyword group, such as a faction and a unit type, as a phrase.
function holdsPhrase(held: Set<string>, phrase: string): boolean {
  let rest = keywordKey(phrase);
  for (const word of [...held].sort((a, b) => b.length - a.length)) {
    const escaped = word.replace(/s$/, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    rest = rest.replace(new RegExp(`\\b${escaped}s?\\b`, "g"), "").trim();
  }
  return rest === "";
}

function targetMatches(target: Target | undefined, held: Set<string>, attached: boolean): boolean {
  return !target?.none && (!target?.attached || attached) &&
    (!target?.anyOf?.length || target.anyOf.some((group) => group.every((term) => holdsPhrase(held, term)))) &&
    !target?.excluded?.some((term) => holdsPhrase(held, term));
}

function append<T>(map: Map<string, T[]>, at: string, value: T): void {
  const found = map.get(at);
  if (found) found.push(value);
  else map.set(at, [value]);
}

// VS Data can store just the mode's label. The reader qualifies it with the equipment name when
// several modes share a phase, and uses the equipment name when there is one line per phase.
function printedProfiles(lines: Profile[], equipmentName: (id: string) => string | undefined): PrintedProfile[] {
  const phaseOf = (profile: Profile) => profile.data.range === "melee";
  return lines.map((profile) => {
    const { name, data } = profile;
    const equipment = data.wargear === undefined ? undefined : equipmentName(data.wargear);
    const siblings = data.wargear ? lines.filter((line) => line.data.wargear === data.wargear) : [];
    const multiMode = siblings.filter((line) => phaseOf(line) === phaseOf(profile)).length > 1;
    const printed = equipment && multiMode
      ? same(name).startsWith(same(equipment)) ? name : `${equipment} - ${name}`
      : equipment && siblings.length > 1 ? equipment : name;
    const displayed = data.onlyAgainst?.length
      ? `${printed.replace(/\s+-\s+hunter$/i, "")} HUNTER:${data.onlyAgainst.join("/")}`
      : printed;
    return { ...profile, names: (equipment === undefined ? [displayed] : [displayed, equipment]).map(weaponNameKey) };
  });
}

/** Audit the facts as written, including alternate readings and effects a simulator does not implement. */
export function auditWeaponRules(identity: Release, records: CatalogueRecord[]): { terms: Map<string, Term>; keywords: Keyword[] } {
  const entries = current(identity.entries);
  const names = new Map(entries.map(({ kind, id, name }) => [key(kind, id), name]));
  const byKey = new Map(records.map((record) => [key(record.kind, record.id), record.data]));
  const get = <K extends keyof DataOf>(kind: K, id: string) => byKey.get(key(kind, id)) as DataOf[K] | undefined;
  const units = records.filter(({ kind }) => kind === "unit").map(({ id, data }) => ({ id, data: data as DataOf["unit"] }));
  const models = new Map<string, Model[]>();
  const options = new Map<string, DataOf["roster-option"][]>();
  const attachments = new Map<string, AttachmentData>();
  const profiles = new Map<string, Profile[]>();
  const ruleRefs = new Map(entries.map(({ kind, id, references }) => [key(kind, id), references ?? []]));
  for (const { kind, id, data } of records) {
    if (kind === "model") append(models, (data as DataOf["model"]).unit, { id, data: data as DataOf["model"] });
    if (kind === "roster-option") append(options, (data as DataOf["roster-option"]).unit, data as DataOf["roster-option"]);
    if (kind === "attachment") attachments.set((data as AttachmentData).unit, data as AttachmentData);
    if (kind !== "weapon-profile") continue;
    const profile = data as WeaponProfileData;
    const name = names.get(key(kind, id));
    if (!name) continue;
    append(profiles, profile.unit, { id, data: profile, name });
  }
  const printedByUnit = new Map([...profiles].map(([unit, lines]) =>
    [unit, printedProfiles(lines, (id) => names.get(key("wargear", id)))],
  ));

  const gearByUnit = new Map<string, Set<string>>();
  const fieldable = (id: string) => {
    const sizes = get("unit", id)?.sizes;
    return (models.get(id) ?? []).filter(({ data }) => sizes?.some((size) => modelBounds(data, size).max > 0) !== false);
  };
  const possibleGear = (id: string, faction: string, bearer?: Model): Set<string> => {
    const at = JSON.stringify([id, faction, bearer?.id]);
    const cached = gearByUnit.get(at);
    if (cached) return cached;
    const unit = get("unit", id);
    const gear = new Set<string>();
    const add = (piece: string) => {
      if (gear.has(piece)) return;
      gear.add(piece);
      for (const child of Object.keys(get("wargear", piece)?.includes ?? {})) add(child);
    };
    if (!bearer) for (const piece of Array.isArray(unit?.wargear) ? unit.wargear : Object.keys(unit?.wargear ?? {})) add(piece);
    for (const { data } of bearer ? [bearer] : fieldable(id)) {
      for (const piece of Array.isArray(data.wargear) ? data.wargear : Object.keys(data.wargear ?? {})) add(piece);
    }
    for (const option of options.get(id) ?? []) {
      if (bearer && option.carrier && option.carrier !== bearer.id) continue;
      if (armyOpens(option, faction) === false || Math.max(option.choose.max, ...(option.bySize ?? []).map(({ max }) => max)) < 1) continue;
      for (const piece of option.choices) add(piece);
    }
    // Older lines list what a unit may have without a complete model and option breakdown.
    if (!bearer && !(models.get(id)?.length || options.get(id)?.length)) for (const piece of unit?.weapons ?? []) add(piece);
    gearByUnit.set(at, gear);
    return gear;
  };
  const heldByUnit = (id: string, detachment: string | undefined, faction: string): string[] => {
    const unit = get("unit", id);
    if (!unit) return [];
    return [...unitKeywords({ ...unit, keywords: unit.keywords ?? [] }, { faction, detachment, units: [] }), ...(unit.factionKeywords ?? [])];
  };
  const viable = (id: string, faction: string, detachment: string | undefined) => {
    const roster = get("faction", faction);
    const unit = get("unit", id);
    if (!unit || roster?.excludedUnits?.includes(id) || (detachment && get("detachment", detachment)?.excludedUnits?.includes(id))) return false;
    return [faction, roster?.parent].includes(unit.faction) || Boolean(roster?.allies?.some((ally) =>
      ally.units.includes(id) && (!ally.detachments || Boolean(detachment && ally.detachments.includes(detachment))),
    ));
  };

  const keywordsOfModel = (unit: string, faction: string, detachment: string | undefined, model?: Model) => {
    const name = model && names.get(key("model", model.id));
    return new Set([...heldByUnit(unit, detachment, faction), ...(model?.data.keywords ?? []), ...(name ? [name] : [])].map(keywordKey));
  };
  const hasModel = (
    { unit, faction, detachment }: { unit: string; faction: string; detachment?: string },
    required: string[] | undefined,
    excluded?: string[],
    bearers?: Model[],
  ) => {
    const models = bearers ?? fieldable(unit);
    return (models.length ? models : [undefined]).filter((model) => {
      const own = keywordsOfModel(unit, faction, detachment, model);
      return (!required || required.some((term) => holdsPhrase(own, term))) && !excluded?.some((term) => holdsPhrase(own, term));
    });
  };
  const weaponsOf = (unit: string, faction: string, attacks: Phase[], carriers: (Model | undefined)[]) => {
    const gear = new Set(carriers.flatMap((model) => [...possibleGear(unit, faction, model)]));
    return (printedByUnit.get(unit) ?? []).filter(({ data }) =>
      (data.range === undefined || attacks.includes(data.range === "melee" ? "melee" : "ranged")) &&
      (data.wargear === undefined ? carriers.length > 0 : gear.has(data.wargear)),
    );
  };

  const terms = new Map<string, Term>();
  const keywords = new Map<string, Keyword>();
  for (const { kind, id, data } of records) {
    const rule = key(kind, id);
    const { facts, ...placement } = data as RuleData;
    const fields = facts?.fields;
    if (!fields) continue;
    const recordKeyword = (field: Keyword["field"], label: string) => {
      const status = weaponKeywordStatus(label, field !== "weaponAbility" && field !== "weaponAbilities");
      if (status !== "known") keywords.set(JSON.stringify([rule, field, label]), {
        rule, field, label, status, ...(status === "unsupported" && { reason: unsupportedWeaponKeywordReason(label) }),
      });
    };
    if (Array.isArray(fields.weaponAbilities)) for (const { ability } of fields.weaponAbilities) recordKeyword("weaponAbilities", ability);
    const combat = fields.combat;
    if (!combat?.readings?.length) continue;
    const refs = ruleRefs.get(rule) ?? [];
    const detachment = placement.detachment?.id ?? refs.find(({ kind }) => kind === "detachment")?.id;
    const detachmentFaction = detachment ? get("detachment", detachment)?.faction : undefined;
    const factionRefs = refs.filter(({ kind }) => kind === "faction").map(({ id }) => id);
    const unitRefs = new Set(refs.filter(({ kind }) => kind === "unit").map(({ id }) => id));
    for (const ref of refs) {
      if (ref.kind !== "model") continue;
      const owner = get("model", ref.id)?.unit;
      if (owner) unitRefs.add(owner);
    }
    const enhancement = get("enhancement", id);
    const scopeFor = (): Scope[] => {
      const armies = detachmentFaction ? [detachmentFaction, ...records.filter(({ kind, id, data }) => kind === "faction" && (data as DataOf["faction"]).parent === detachmentFaction && (!detachment || !get("faction", id)?.excludedDetachments?.includes(detachment))).map(({ id }) => id)] : factionRefs;
      const scopes: Scope[] = [];
      for (const { id, data: unit } of units) {
        if (unitRefs.size ? !unitRefs.has(id) : !armies.length) continue;
        for (const faction of armies.length ? armies : [unit.faction]) {
          if (!viable(id, faction, detachment)) continue;
          let bearerModels: Model[] | undefined;
          if (enhancement) {
            const eligibility = enhancement.eligibility;
            const held = heldByUnit(id, detachment, faction);
            const pieces = possibleGear(id, faction);
            if (unit.enhancements === false || (eligibility.requiredWargear && !eligibility.requiredWargear.some((piece) => pieces.has(piece)))) continue;
            const modelsOfUnit = fieldable(id);
            const eligible = (bearer?: Model) => {
              const heldByModel = new Set([...held, ...(bearer?.data.keywords ?? [])].map(keywordKey));
              const mayTake = enhancement.automatic || ((eligibility.nonCharacters || heldByModel.has("character")) && (eligibility.epicHeroes || !heldByModel.has("epic hero")));
              const hasGear = !eligibility.requiredWargearOnBearer || eligibility.requiredWargear?.some((piece) => possibleGear(id, faction, bearer).has(piece));
              return mayTake && hasGear && noKeywords(heldByModel, eligibility.excludedKeywords) &&
                eligibility.anyOf.some((group) => (!group.unit || group.unit === id) && allKeywords(heldByModel, group.keywords));
            };
            if (modelsOfUnit.length) {
              bearerModels = modelsOfUnit.filter(eligible);
              if (!bearerModels.length) continue;
            } else if (!eligible()) continue;
          }
          scopes.push({ unit: id, faction, adjacent: [], bearerModels });
        }
      }
      const recipients = combat.applies?.selectsOther ? [] : scopes;
      if (combat.applies?.selectsOther) {
        const sources = new Map<string, string[]>();
        for (const { unit, faction } of scopes) append(sources, faction, unit);
        for (const [faction, holders] of sources) for (const { id } of units) {
          if (holders.some((holder) => holder !== id) && viable(id, faction, detachment)) recipients.push({ unit: id, faction, adjacent: [] });
        }
      }
      const reachesAttached = combat.applies?.leading || combat.applies?.reachesAttached ||
        (combat.applies?.recipient?.target ?? combat.applies?.target)?.attached;
      const attachmentRoles: ("leads" | "supports")[] = combat.applies?.leading ? ["leads"] : ["leads", "supports"];
      if (reachesAttached) for (const { unit, faction, adjacent } of recipients) {
        const own = attachments.get(unit);
        for (const { id: other } of units) {
          if (other === unit || !viable(other, faction, detachment)) continue;
          const incoming = combat.applies?.leading ? undefined : attachments.get(other);
          if (!own && !incoming) continue;
          const context = {
            faction, detachments: detachment ? [detachment] : [], units: [unit, other],
            keywords: { [unit]: heldByUnit(unit, detachment, faction), [other]: heldByUnit(other, detachment, faction) },
            wargear: { [unit]: [...possibleGear(unit, faction)], [other]: [...possibleGear(other, faction)] },
          };
          const joins = (data: AttachmentData | undefined, host: string) => data && attachmentRoles
            .some((role) => canAttach(data, role, host, context, (id) => attachments.get(id)));
          if (joins(own, other) || joins(incoming, unit)) adjacent.push(other);
        }
      }
      return recipients;
    };
    const target = combat.applies?.orders?.target ?? combat.applies?.recipient?.target ?? combat.applies?.target;
    const candidatesFor = (effect: Effect, conditions: Choice["conditions"], possibleUnits: ScopedUnit[]) => {
      const candidates = new Set<PrintedProfile>();
      let eligibleDefender = false;
      for (const { unit, faction, members, bearerModels } of possibleUnits) {
        const held = new Set(members.flatMap((id) => heldByUnit(id, detachment, faction)).map(keywordKey));
        if (!targetMatches(target, held, members.length > 1)) continue;
        if (conditions?.some(({ kind, keywords, excludedKeywords }) =>
          kind === "for-units" && (!keywords?.some((term) => holdsPhrase(held, term)) || excludedKeywords?.some((term) => holdsPhrase(held, term))),
        )) continue;
        if (effect.role === "defender" &&
          ((effect.targetKeywords && !effect.targetKeywords.some((term) => holdsPhrase(held, term))) ||
            effect.excludedTargetKeywords?.some((term) => holdsPhrase(held, term)))) continue;
        for (const member of effect.bearerOnly ? [unit] : members) {
          const bearers = effect.bearerOnly ? bearerModels : undefined;
          const carriers = bearers || effect.modelKeywords || effect.excludedModelKeywords
            ? hasModel({ unit: member, faction, detachment }, effect.modelKeywords, effect.excludedModelKeywords, bearers)
            : [undefined];
          if (effect.role === "defender") eligibleDefender ||= carriers.length > 0;
          else for (const profile of weaponsOf(member, faction, effect.attacks, carriers)) candidates.add(profile);
        }
      }
      // On a defender's effect the selector names the opposing weapon. The attacker has its
      // own roster and attacker's model restrictions, independent of the defender's detachment.
      if (eligibleDefender) for (const { id: unit, data: { faction } } of units) {
        const carriers = effect.attackerKeywords ? hasModel({ unit, faction }, effect.attackerKeywords) : [undefined];
        for (const profile of weaponsOf(unit, faction, effect.attacks, carriers)) candidates.add(profile);
      }
      return candidates;
    };
    let possibleUnits: ScopedUnit[] | undefined;
    for (const reading of combat.readings) {
      for (const { effects, conditions } of [...(reading.choices ?? []), ...(reading.shown?.choices ?? []), ...(reading.fallback?.choices ?? [])]) {
        for (const effect of effects) {
          for (const field of keywordFields) if (effect[field]) recordKeyword(field, effect[field]);
          const named = [["weapon", effect.weapon ? [effect.weapon] : []], ["excludedWeapons", effect.excludedWeapons ?? []]] as const;
          if (named.every(([, labels]) => !labels.length)) continue;
          possibleUnits ??= scopeFor().flatMap(({ unit, faction, adjacent, bearerModels }) => [
            ...(combat.applies?.leading ? [] : [{ unit, faction, bearerModels, members: [unit] }]),
            ...adjacent.map((other) => ({ unit, faction, bearerModels, members: [unit, other] })),
          ]);
          const candidates = candidatesFor(effect, conditions, possibleUnits);
          for (const [field, labels] of named) for (const label of labels) {
            const normal = weaponNameKey(label);
            const at = termKey(rule, field, label);
            let term = terms.get(at);
            if (!term) {
              term = { rule, field, label, profiles: new Set() };
              terms.set(at, term);
            }
            for (const profile of candidates) if (profile.names.includes(normal)) term.profiles.add(profile.id);
          }
        }
      }
    }
  }
  return { terms, keywords: [...keywords.values()] };
}

type Audit = ReturnType<typeof auditWeaponRules>;
const location = (term: Term) => `${term.rule} ${term.field} ${JSON.stringify(term.label)}`;
const sameIds = (found: string[], accepted: string[]) => JSON.stringify(found) === JSON.stringify(accepted.toSorted());
const difference = (after: Set<string> | undefined, before: Set<string> | undefined) =>
  [...(after ?? [])].filter((id) => !before?.has(id)).sort();

export function weaponRuleErrors(now: Audit, previous?: { release: string; audit: Audit }, accepted: AcceptedWeaponMatches["accepted"] = []): string[] {
  const errors = [...now.terms.values()].filter((term) => !term.profiles.size)
    .map((term) => `${location(term)} has no eligible weapon profile`);
  for (const { rule, field, label, status } of now.keywords) {
    if (status === "unknown") errors.push(`${rule} ${field} ${JSON.stringify(label)} is an unknown weapon keyword`);
  }
  if (!previous) return errors;

  const reviews = new Map<string, MatchChange>();
  for (const entry of accepted) {
    if (entry.since !== previous.release) continue;
    const at = termKey(entry.rule, entry.field, entry.term);
    if (reviews.has(at)) errors.push(`changed-weapon-matches.json repeats ${entry.rule} ${entry.field} ${JSON.stringify(entry.term)}`);
    reviews.set(at, entry);
  }
  const earlier = previous.audit.terms;
  for (const at of new Set([...now.terms.keys(), ...earlier.keys()])) {
    const [current, old] = [now.terms.get(at), earlier.get(at)];
    const added = difference(current?.profiles, old?.profiles);
    const removed = difference(old?.profiles, current?.profiles);
    if (!added.length && !removed.length) continue;
    const review = reviews.get(at);
    if (review && sameIds(added, review.added) && sameIds(removed, review.removed)) reviews.delete(at);
    else {
      errors.push(`${location((current ?? old)!)} changes matches since ${previous.release}: added ${JSON.stringify(added)}, removed ${JSON.stringify(removed)}; review in changed-weapon-matches.json`);
    }
  }
  for (const { rule, field, term } of reviews.values()) {
    errors.push(`changed-weapon-matches.json has no corresponding match change for ${rule} ${field} ${JSON.stringify(term)}`);
  }
  return errors;
}
