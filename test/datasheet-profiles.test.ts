import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { checkUpgrade, historyErrors, type Release } from "../src/catalogue-identity/identity.ts";
import { buildCatalogueRelease, type CatalogueRecord, type Manifest } from "../src/catalogue-releases/catalogue.ts";
import { attachedUnitProblems, canAttach, mustAttach, validateProfiles, type AttachedUnit, type AttachmentData, type ConditionalAttachment } from "../src/datasheet-profiles/profiles.ts";

const fixtures = new URL("../fixtures/", import.meta.url);
const json = (path: string): any => JSON.parse(readFileSync(new URL(path, fixtures), "utf8"));
const records = (dir: string) => readdirSync(new URL(dir, fixtures)).map((f) => json(`${dir}${f}`) as CatalogueRecord);
const identity = (version: string): Release => {
  const rosters = json(`roster-definitions/${version}/identity.json`);
  return { ...rosters, entries: [...rosters.entries, ...json(`datasheet-profiles/${version}/identity.json`).entries] };
};
const profileRecords = (version: string) => records(`datasheet-profiles/${version}/records/profiles/`);
const UNIT = "synthetic.ember-host";
const WARDENS = `${UNIT}.flame-wardens`;

function errors(change: (identity: Release, records: CatalogueRecord[]) => void) {
  const id = identity("1.1");
  const recs = profileRecords("1.1");
  change(id, recs);
  const result = validateProfiles(id, recs);
  return result.ok ? [] : result.errors;
}
const record = (recs: CatalogueRecord[], kind: string, id: string): any => recs.find((r) => r.kind === kind && r.id === id)!;
const entry = (id: Release, kind: string, entryId: string) => id.entries.find((e) => e.kind === kind && e.id === entryId)!;

function profiles(version: string) {
  const result = validateProfiles(identity(version), profileRecords(version));
  if (!result.ok) assert.fail(result.errors.join("\n"));
  return result.profiles;
}

test("both rules versions validate", () => {
  assert.deepEqual([profiles("1.0").all("weapon-profile").length, profiles("1.1").all("weapon-profile").length], [2, 6]);
});

test("profile IDs form a valid identity history beside the roster IDs", () => {
  assert.deepEqual(historyErrors([identity("1.0"), identity("1.1")]), []);
});

test("a saved weapon profile that split into firing modes resolves to its replacements", () => {
  const [finding] = checkUpgrade(identity("1.1"), [{ kind: "weapon-profile", id: `${WARDENS}.cinder-cannon` }]);
  assert.deepEqual(finding.resolution.status === "retired" && finding.resolution.replacedBy.map((e) => e.id), [`${WARDENS}.cinder-cannon-focused`, `${WARDENS}.cinder-cannon-dispersed`]);
});

test("profiles build as a category that depends on rosters and reports the retired profile", () => {
  const build = (version: string, release: string, previous?: Parameters<typeof buildCatalogueRelease>[1]["previous"]) => {
    const dir = mkdtempSync(join(tmpdir(), "profiles-"));
    cpSync(fileURLToPath(new URL(`roster-definitions/${version}/records`, fixtures)), join(dir, "records"), { recursive: true });
    cpSync(fileURLToPath(new URL(`datasheet-profiles/${version}/records`, fixtures)), join(dir, "records"), { recursive: true });
    writeFileSync(join(dir, "identity.json"), JSON.stringify(identity(version)));
    const categories = json(`roster-definitions/${version}/categories.json`);
    categories.categories.push({ name: "profiles", status: "included", kinds: ["unit-profile", "weapon-profile", "attachment"], sources: [{ title: "Synthetic datasheet profiles", page: "1" }] });
    writeFileSync(join(dir, "categories.json"), JSON.stringify(categories));
    if (version === "1.1") cpSync(fileURLToPath(new URL("roster-definitions/1.1/dropped-choices.json", fixtures)), join(dir, "dropped-choices.json"));
    const result = buildCatalogueRelease(dir, { release, commit: "0".repeat(40), previous });
    assert.ok(result.ok, JSON.stringify(result));
    return result.files;
  };
  const files = build("1.1", "0.2.0", build("1.0", "0.1.0"));
  assert.ok(files.has("schema/datasheet-profiles/profiles.v1.schema.json"));
  const category = (JSON.parse(files.get("manifest.json")!.toString()) as Manifest).categories.find((c) => c.name === "profiles")!;
  assert.deepEqual([category.status, category.dependsOn, category.changes.retired.map((r) => r.id)], ["complete", ["rosters"], [`${WARDENS}.cinder-cannon`]]);
});

test("a unit's profiles are listed by kind and model", () => {
  const models = profiles("1.1").of("unit-profile", WARDENS).map((p) => p.data.models);
  assert.deepEqual(models, [[`${WARDENS}.warden`], [`${WARDENS}.leader`]]);
});

test("a bodyguard lists every unit that may lead it", () => {
  assert.deepEqual(profiles("1.1").attachedBy(WARDENS, "leads"), [`${UNIT}.pyre-lord`, `${UNIT}.the-kindler`]);
});

test("a profile cannot name a model of another unit", () => {
  const found = errors((id, recs) => {
    const other = `${UNIT}.pyre-lord.lord`;
    record(recs, "unit-profile", `${WARDENS}.warden`).data.models = [other];
    entry(id, "unit-profile", `${WARDENS}.warden`).references!.push({ kind: "model", id: other });
  });
  assert.deepEqual(found, [`unit-profile:${WARDENS}.warden names model:${UNIT}.pyre-lord.lord, which belongs to another unit`]);
});

test("a weapon profile cannot name wargear its unit neither carries nor offers", () => {
  const found = errors((id, recs) => {
    record(recs, "weapon-profile", `${WARDENS}.ember-rifle`).data.wargear = "synthetic.ember-staff";
    entry(id, "weapon-profile", `${WARDENS}.ember-rifle`).references!.push({ kind: "wargear", id: "synthetic.ember-staff" });
  });
  assert.deepEqual(found, [`weapon-profile:${WARDENS}.ember-rifle names wargear:synthetic.ember-staff, which unit:${WARDENS} neither carries nor offers`]);
});

const LORD_STAFF = `${UNIT}.pyre-lord.ember-staff`;
const nameWargear = (id: Release, recs: CatalogueRecord[], profile: string, wargear: string) => {
  record(recs, "weapon-profile", profile).data.wargear = wargear;
  entry(id, "weapon-profile", profile).references!.push({ kind: "wargear", id: wargear });
};

test("a weapon profile may apply only against targets with some keywords", () => {
  assert.deepEqual(errors((_, recs) => (record(recs, "weapon-profile", `${WARDENS}.ember-rifle`).data.onlyAgainst = ["MONSTER", "VEHICLE"])), []);
});

test("an ability-dependent weapon line names an ability of its unit and its own ordinary profile", () => {
  const ordinary = `${WARDENS}.ember-rifle`;
  const variant = `${ordinary}-kindled`;
  const ability = `${WARDENS}.kindle`;
  const add = (identity: Release, recs: CatalogueRecord[], unit = WARDENS, baseProfile = ordinary) => {
    const base = record(recs, "weapon-profile", ordinary);
    identity.entries.push(
      { kind: "ability", id: ability, name: "Kindle", references: [{ kind: "unit", id: unit }] },
      { ...entry(identity, "weapon-profile", ordinary), id: variant, name: "Kindled rifle", references: [
        ...entry(identity, "weapon-profile", ordinary).references!,
        { kind: "weapon-profile", id: baseProfile },
        { kind: "ability", id: ability },
      ] },
    );
    recs.push({
      ...base,
      id: variant,
      data: { ...base.data, keywords: [...(base.data.keywords ?? []), "SUSTAINED HITS 1"], baseProfile, withAbilities: [ability] },
    });
  };
  assert.deepEqual(errors(add), []);
  assert.deepEqual(errors((id, recs) => {
    add(id, recs);
    record(recs, "weapon-profile", variant).data.strength += 1;
  }), [`weapon-profile:${variant} can only add keywords to base weapon-profile:${ordinary}`]);
  assert.deepEqual(errors((id, recs) => {
    add(id, recs);
    const base = record(recs, "weapon-profile", ordinary);
    base.data.keywords = ["PRECISION"];
  }), [`weapon-profile:${variant} can only add keywords to base weapon-profile:${ordinary}`]);
  assert.deepEqual(errors((id, recs) => {
    add(id, recs);
    const changed = record(recs, "weapon-profile", variant);
    changed.data.gaps = [{ field: "strength", reason: "unrepresentable", printed: "X" }];
    delete changed.data.strength;
  }), [`weapon-profile:${variant} needs complete base and variant weapon profiles`]);
  assert.deepEqual(errors((id, recs) => add(id, recs, `${UNIT}.pyre-lord`)), [
    `weapon-profile:${variant} names ability:${ability}, which does not apply to unit:${WARDENS}`,
  ]);
  assert.deepEqual(errors((id, recs) => add(id, recs, WARDENS, `${WARDENS}.cinder-cannon-focused`)), [
    `weapon-profile:${variant} needs a base weapon-profile:${WARDENS}.cinder-cannon-focused of the same unit, wargear, phase and targets without withAbilities`,
  ]);
});

test("a weapon profile may name wargear included by a bundle its unit offers", () => {
  assert.deepEqual(errors((id, recs) => nameWargear(id, recs, LORD_STAFF, "synthetic.ember-maul")), []);
});

test("a weapon profile may name wargear its unit carries itself rather than any model", () => {
  const found = errors((id, recs) => {
    nameWargear(id, recs, `${WARDENS}.ember-rifle`, "synthetic.ember-staff");
    entry(id, "unit", WARDENS).references!.push({ kind: "wargear", id: "synthetic.ember-staff" });
  });
  assert.deepEqual(found, []);
});

test("a weapon profile cannot name wargear only another unit's bundle includes", () => {
  const found = errors((id, recs) => nameWargear(id, recs, `${WARDENS}.ember-rifle`, "synthetic.ward-shield"));
  assert.deepEqual(found, [`weapon-profile:${WARDENS}.ember-rifle names wargear:synthetic.ward-shield, which unit:${WARDENS} neither carries nor offers`]);
});

test("bundles that include each other still bound a weapon profile's wargear", () => {
  const found = errors((id, recs) => {
    entry(id, "wargear", "synthetic.ember-maul").references = [{ kind: "wargear", id: "synthetic.maul-and-shield" }];
    nameWargear(id, recs, LORD_STAFF, "synthetic.ember-maul");
  });
  assert.deepEqual(found, []);
});

const transportLoad = { limit: 4, count: "models", selectors: ["Scouts", "Guard Infantry"] };

function transport(id: Release, records: CatalogueRecord[], capacity: object) {
  const unit = WARDENS;
  id.entries.push({ kind: "transport-profile", id: unit, name: "Transport", references: [{ kind: "unit", id: unit }] });
  records.push({
    formatVersion: 1, kind: "transport-profile", id: unit, rulesVersion: id.rulesVersion,
    source: { title: "Synthetic datasheet", page: "1" }, data: { unit, capacity },
  });
}

test("transport capacity distinguishes extra pools from alternative loads", () => {
  const capacity = {
    loads: [[transportLoad, { limit: 1, count: "models", selectors: ["Hero"] }], [{ limit: 1, count: "units", selectors: ["Monsters"], maxWounds: 3 }]],
    excluded: [{ selectors: ["Flying"], except: ["Friendly Scout"] }],
    space: [{ selectors: ["Heavy"], size: 2 }],
  };
  const id = identity("1.1");
  const recs = profileRecords("1.1");
  transport(id, recs, capacity);
  const result = validateProfiles(id, recs);
  if (!result.ok) assert.fail(result.errors.join("\n"));
  assert.deepEqual(result.profiles.of("transport-profile", WARDENS)[0]?.data.capacity, capacity);
});

test("transport capacity terms address the selectors and the ability that prints them", () => {
  const capacityAbility = `${WARDENS}.transport`;
  const found = (abilityUnit: string, selectorTerms: string[][]) => errors((id, recs) => {
    transport(id, recs, { loads: [[{ ...transportLoad, selectorTerms }]] });
    id.entries.push({
      kind: "ability", id: capacityAbility, name: "Transport", references: [{ kind: "unit", id: abilityUnit }],
    });
    record(recs, "transport-profile", WARDENS).data.capacityAbility = capacityAbility;
    entry(id, "transport-profile", WARDENS).references!.push({ kind: "ability", id: capacityAbility });
  });
  const terms = [["SCOUTS"], ["GUARD", "INFANTRY"]];
  assert.deepEqual(found(WARDENS, terms), []);
  assert.deepEqual(found(`${UNIT}.pyre-lord`, terms), [
    `transport-profile:${WARDENS} names ability:${capacityAbility}, which does not apply to unit:${WARDENS}`,
  ]);
  assert.deepEqual(found(WARDENS, terms.slice(0, 1)), [
    `transport-profile:${WARDENS} needs one keyword set per typed capacity selector`,
  ]);
});

test("an exclusion may refuse models by their Wounds alone", () => {
  const capacity = { loads: [[transportLoad]], excluded: [{ moreWoundsThan: 3, except: ["Hero"] }] };
  const id = identity("1.1");
  const recs = profileRecords("1.1");
  transport(id, recs, capacity);
  const result = validateProfiles(id, recs);
  if (!result.ok) assert.fail(result.errors.join("\n"));
  assert.deepEqual(result.profiles.of("transport-profile", WARDENS)[0]?.data.capacity, capacity);
});

test("an exclusion names selectors or a Wounds threshold", () => {
  const found = errors((id, recs) => transport(id, recs, { loads: [[transportLoad]], excluded: [{ except: ["Hero"] }] }));
  assert.ok(found.some((e) => e.startsWith(`transport-profile:${WARDENS} data/capacity/excluded/0`)), found.join("\n"));
});

test("an exclusion's Wounds threshold leaves some passenger out", () => {
  const found = errors((id, recs) => transport(id, recs, { loads: [[transportLoad]], excluded: [{ moreWoundsThan: 0 }] }));
  assert.ok(found.some((e) => e.startsWith(`transport-profile:${WARDENS} data/capacity/excluded/0/moreWoundsThan`)), found.join("\n"));
});

test("a pool may cap some of its passengers", () => {
  const capacity = {
    loads: [[{ ...transportLoad, selectors: [...transportLoad.selectors, "Walker"], upTo: [{ limit: 2, selectors: ["Walker"] }] }]],
    space: [{ selectors: ["Walker"], size: 6 }],
  };
  const id = identity("1.1");
  const recs = profileRecords("1.1");
  transport(id, recs, capacity);
  const result = validateProfiles(id, recs);
  if (!result.ok) assert.fail(result.errors.join("\n"));
  assert.deepEqual(result.profiles.of("transport-profile", WARDENS)[0]?.data.capacity, capacity);
});

// The Mastodon's Dreadnoughts and the Orca's Battlesuits take places by their Wounds; a Death Korps Grenadier Squad's Heavy
// Weapons Team takes two, and no keyword tells it from the Grenadiers (vs-data#385).
test("a pool may seat models by their Wounds, and a capacity may size a model of another unit by its ID", () => {
  const model = `${UNIT}.pyre-lord.lord`;
  const capacity = {
    loads: [[{ ...transportLoad, byWounds: [{ limit: 2, selectors: ["Walker"] }] }]],
    modelSpace: [{ models: [model], size: 2 }],
  };
  const id = identity("1.1");
  const recs = profileRecords("1.1");
  transport(id, recs, capacity);
  entry(id, "transport-profile", WARDENS).references!.push({ kind: "model", id: model });
  const result = validateProfiles(id, recs);
  if (!result.ok) assert.fail(result.errors.join("\n"));
  assert.deepEqual(result.profiles.of("transport-profile", WARDENS)[0]?.data.capacity, capacity);
});

test("a model a capacity sizes is current and referenced", () => {
  const sized = (model: string) => errors((id, recs) => transport(id, recs, { loads: [[transportLoad]], modelSpace: [{ models: [model], size: 2 }] }));
  const at = `transport-profile:${WARDENS} names model:`;
  assert.deepEqual(sized("synthetic.nobody"), [`${at}synthetic.nobody, which is not current in the identity release`]);
  assert.deepEqual(sized(`${UNIT}.pyre-lord.lord`), [`${at}${UNIT}.pyre-lord.lord but its identity entry does not reference it`]);
});

test("a pool that counts units seats no model by its Wounds", () => {
  const found = errors((id, recs) => transport(id, recs, { loads: [[{ ...transportLoad, count: "units", byWounds: [{ limit: 2, selectors: ["Walker"] }] }]] }));
  assert.ok(found.some((e) => e.startsWith(`transport-profile:${WARDENS} data/capacity/loads/0/0/count`)), found.join("\n"));
});

test("conditional capacity can only name gear the transport carries or offers", () => {
  const found = errors((id, recs) => {
    const wargear = "synthetic.ember-staff";
    transport(id, recs, { loads: [[transportLoad]], whenEquipped: [{ wargear, pool: transportLoad }] });
    entry(id, "transport-profile", WARDENS).references!.push({ kind: "wargear", id: wargear });
  });
  assert.deepEqual(found, [`transport-profile:${WARDENS} names wargear:synthetic.ember-staff, which unit:${WARDENS} neither carries nor offers`]);
});

test("a capacity may depend on a model of the transport's own unit", () => {
  const found = errors((id, recs) => {
    const model = `${WARDENS}.leader`;
    transport(id, recs, { loads: [[transportLoad]], whenEquipped: [{ model, pool: { ...transportLoad, limit: 8 } }] });
    entry(id, "transport-profile", WARDENS).references!.push({ kind: "model", id: model });
  });
  assert.deepEqual(found, []);
});

test("a capacity cannot depend on another unit's model", () => {
  const found = errors((id, recs) => {
    const model = `${UNIT}.pyre-lord.lord`;
    transport(id, recs, { loads: [[transportLoad]], whenEquipped: [{ model, pool: transportLoad }] });
    entry(id, "transport-profile", WARDENS).references!.push({ kind: "model", id: model });
  });
  assert.deepEqual(found, [`transport-profile:${WARDENS} names model:${UNIT}.pyre-lord.lord, which belongs to another unit`]);
});

test("an attachment cannot name a unit its identity entry does not reference", () => {
  const found = errors((_, recs) => record(recs, "attachment", `${UNIT}.pyre-lord`).data.leads.push(`${UNIT}.ash-drones`));
  assert.deepEqual(found, [`attachment:${UNIT}.pyre-lord names unit:${UNIT}.ash-drones but its identity entry does not reference it`]);
});

test("a missing characteristic needs a gap", () => {
  const found = errors((_, recs) => delete record(recs, "weapon-profile", `${WARDENS}.ember-rifle`).data.strength);
  assert.deepEqual(found, [`weapon-profile:${WARDENS}.ember-rifle has no strength and no gap for it`]);
});

test("a stated characteristic cannot also be a gap", () => {
  const found = errors((_, recs) => record(recs, "unit-profile", `${UNIT}.ash-drones.ash-drone`).data.leadership = 7);
  assert.deepEqual(found, [`unit-profile:${UNIT}.ash-drones.ash-drone states leadership and also a gap for it`]);
});

test("an unknown gap field cannot stand in for a profile field", () => {
  const found = errors((_, recs) => (record(recs, "unit-profile", `${WARDENS}.warden`).data.gaps = [{ field: "move", reason: "unrepresentable" }]));
  assert.deepEqual(found, [`unit-profile:${WARDENS}.warden has a gap for unknown field move`]);
});

test("several unit profiles each need models or a gap for them", () => {
  const found = errors((id, recs) => {
    delete record(recs, "unit-profile", `${WARDENS}.warden`).data.models;
    const warden = entry(id, "unit-profile", `${WARDENS}.warden`);
    warden.references = warden.references!.filter((r) => r.kind !== "model");
  });
  assert.deepEqual(found, [`unit:${WARDENS} has 2 unit profiles, so each needs models or a gap for them`]);
});

test("a keyword several weapon-ability records share names its record in keywordRules", () => {
  const RIFLE = `${WARDENS}.ember-rifle`;
  const found = (rules: Record<string, string> | undefined, referenced = true) =>
    errors((id, recs) => {
      id.entries.push({ kind: "weapon-ability", id: "searing-12", name: "Searing" }, { kind: "weapon-ability", id: "searing-18", name: "Searing" }, { kind: "weapon-ability", id: "blaze", name: "Blaze" });
      const rifle = record(recs, "weapon-profile", RIFLE);
      rifle.data.keywords = ["SEARING", "Rapid Fire 1"];
      if (rules) rifle.data.keywordRules = rules;
      if (referenced) entry(id, "weapon-profile", RIFLE).references!.push(...Object.values(rules ?? {}).map((ruleId) => ({ kind: "weapon-ability", id: ruleId })));
    });
  assert.deepEqual(found({ SEARING: "searing-18" }), []);
  assert.deepEqual(found(undefined), [`weapon-profile:${RIFLE} has keyword SEARING, which several weapon-ability records share, without its record in keywordRules`]);
  assert.deepEqual(found({ SEARING: "searing-18" }, false), [`weapon-profile:${RIFLE} names weapon-ability:searing-18 but its identity entry does not reference it`]);
  assert.deepEqual(found({ SEARING: "searing-18", BLAZE: "blaze" }), [`weapon-profile:${RIFLE} links keyword BLAZE, which it does not have`]);
  assert.deepEqual(found({ SEARING: "blaze" }), [`weapon-profile:${RIFLE} links keyword SEARING to weapon-ability:blaze, which has another name`]);
});

test("dice amounts must name a die", () => {
  const found = errors((_, recs) => (record(recs, "weapon-profile", `${UNIT}.pyre-lord.ember-staff`).data.damage = "D+3"));
  assert.ok(found.some((e) => e.startsWith(`weapon-profile:${UNIT}.pyre-lord.ember-staff data/damage`)), found.join("\n"));
});

test("typed weapon keywords cover every occurrence and retain its recorded weapon ability", () => {
  const rifle = `${WARDENS}.ember-rifle`;
  const found = (mechanics: unknown[]) => errors((id, recs) => {
    id.entries.push(
      { kind: "weapon-ability", id: "conversion-12", name: "Conversion" },
      { kind: "weapon-ability", id: "conversion-18", name: "Conversion" },
    );
    const data = record(recs, "weapon-profile", rifle).data;
    data.keywords = ["CONVERSION", "Unrecorded"];
    data.keywordRules = { CONVERSION: "conversion-12" };
    data.mechanics = mechanics;
    entry(id, "weapon-profile", rifle).references!.push(
      { kind: "weapon-ability", id: "conversion-12" },
      { kind: "weapon-ability", id: "conversion-18" },
    );
  });
  const conversion = { mechanic: "conversion", rule: "conversion-12" };
  assert.deepEqual(found([conversion, { unresolved: true }]), []);
  assert.deepEqual(found([conversion]), [`weapon-profile:${rifle} needs one mechanic per keyword occurrence`]);
  assert.deepEqual(found([{ ...conversion, rule: "conversion-18" }, { unresolved: true }]), [
    `weapon-profile:${rifle} mechanics/0 must use its recorded weapon-ability:conversion-12`,
  ]);
});

test("typed weapon mechanics agree with the amounts and targets in the printing", () => {
  const rifle = `${WARDENS}.ember-rifle`;
  const rapid = { mechanic: "rapid-fire", rule: "rapid-fire", amount: 4 };
  const wounds = { mechanic: "devastating-wounds", rule: "devastating-wounds-infantry", target: { anyOf: ["INFANTRY"] } };
  const found = (mechanics: unknown[]) => errors((id, recs) => {
    const rules = [
      { kind: "weapon-ability", id: rapid.rule, name: "Rapid Fire" },
      { kind: "weapon-ability", id: wounds.rule, name: "Devastating Wounds: INFANTRY" },
    ];
    id.entries.push(...rules);
    entry(id, "weapon-profile", rifle).references!.push(...rules.map(({ kind, id }) => ({ kind, id })));
    const data = record(recs, "weapon-profile", rifle).data;
    data.keywords = ["RAPID FIRE 4", "DEVASTATING WOUNDS: INFANTRY"];
    data.mechanics = mechanics;
  });
  assert.deepEqual(found([rapid, wounds]), []);
  assert.equal(found([wounds, rapid]).length, 4);
  assert.deepEqual(found([{ ...rapid, amount: 1 }, wounds]), [
    `weapon-profile:${rifle} mechanics/0 does not describe the printed keyword RAPID FIRE 4`,
  ]);
  assert.deepEqual(found([rapid, { mechanic: wounds.mechanic, rule: wounds.rule }]), [
    `weapon-profile:${rifle} mechanics/1 does not describe the printed keyword DEVASTATING WOUNDS: INFANTRY`,
  ]);
});

test("a transport's Firing Deck is a positive number of models", () => {
  const id = identity("1.1");
  const recs = profileRecords("1.1");
  transport(id, recs, { loads: [[transportLoad]] });
  (recs.at(-1)!.data as { firingDeck?: number }).firingDeck = 0;
  const result = validateProfiles(id, recs);
  assert.deepEqual(result.ok ? [] : result.errors, [`transport-profile:${WARDENS} data/firingDeck must be >= 1`]);
});

const PYRE_LORD = `${UNIT}.pyre-lord.pyre-lord`;
const invulnerableSummary = (save: object) => errors((_, recs) => (record(recs, "unit-profile", PYRE_LORD).data.invulnerableSave = { roll: 4, ...save }));

test("an invulnerable save may apply only to melee attacks", () => {
  assert.deepEqual(invulnerableSummary({ against: "melee" }), []);
});

test("a conditional invulnerable save may summarise when it applies", () => {
  assert.deepEqual(invulnerableSummary({ conditional: true, summary: "Only while this model is within 6\" of an **objective marker**." }), []);
});

test("an invulnerable save summary cannot link to a record", () => {
  const found = invulnerableSummary({ conditional: true, summary: `Only while [Ember Ward](vsdata:ability/${UNIT}.ember-ward) is active.` });
  assert.deepEqual(found, [`unit-profile:${PYRE_LORD} invulnerable save summary has a link`]);
});

test("only a conditional invulnerable save has a summary", () => {
  const found = invulnerableSummary({ summary: "Only against ranged attacks." });
  assert.ok(found.includes(`unit-profile:${PYRE_LORD} data/invulnerableSave must have property conditional when property summary is present`), found.join("\n"));
});

const invulnerableSaves = (saves: object[]) => errors((_, recs) => (record(recs, "unit-profile", PYRE_LORD).data.invulnerableSave = saves));

test("a unit may have one invulnerable save against ranged attacks and another against melee", () => {
  assert.deepEqual(invulnerableSaves([{ roll: 6, against: "ranged" }, { roll: 4, against: "melee" }]), []);
});

test("a list of invulnerable saves names each kind of attack once", () => {
  const found = invulnerableSaves([{ roll: 6, against: "melee" }, { roll: 4, against: "melee" }]);
  assert.deepEqual(found, [`unit-profile:${PYRE_LORD} has more than one invulnerable save against melee attacks`]);
});

test("each save in a list of invulnerable saves names the attacks it applies to", () => {
  const found = invulnerableSaves([{ roll: 6, against: "ranged" }, { roll: 4 }]);
  assert.ok(found.includes(`unit-profile:${PYRE_LORD} data/invulnerableSave/1 must have required property 'against'`), found.join("\n"));
});

const KINDLER = `${UNIT}.the-kindler`;
const DRONES = `${UNIT}.ash-drones`;
const VOW = "synthetic.kindled-vow";
const conditionalAttachment = (entry: Omit<ConditionalAttachment, "role">): AttachmentData => ({ unit: KINDLER, conditional: [{ role: "leads", ...entry }] });
const leadsWardens = (entry: Omit<ConditionalAttachment, "role">, ...contexts: Parameters<typeof canAttach>[3][]) =>
  contexts.map((context) => canAttach(conditionalAttachment(entry), "leads", WARDENS, context));

test("an unconditional attachment holds in any roster", () => {
  assert.equal(canAttach(profiles("1.1").of("attachment", KINDLER)[0]!.data, "leads", WARDENS), true);
});

test("a conditional entry applies only to its own role", () => {
  assert.equal(canAttach(conditionalAttachment({ units: [WARDENS] }), "supports", WARDENS), false);
});

test("a conditional entry may name its targets by keyword", () => {
  const found = leadsWardens({ keywords: ["INFANTRY", "BATTLELINE"] }, { keywords: { [WARDENS]: ["Infantry", "Battleline"] } }, { keywords: { [WARDENS]: ["INFANTRY"] } });
  assert.deepEqual(found, [true, false]);
});

test("a conditional entry may hold only for one faction", () => {
  const found = leadsWardens({ units: [WARDENS], when: { faction: "synthetic.ember-host" } }, { faction: "synthetic.ember-host" }, { faction: "synthetic.ash-court" });
  assert.deepEqual(found, [true, false]);
});

test("a conditional entry may need any of a roster's detachments", () => {
  const found = leadsWardens({ units: [WARDENS], when: { detachment: VOW } }, { detachments: ["synthetic.ash-pact", VOW] }, { detachments: ["synthetic.ash-pact"] });
  assert.deepEqual(found, [true, false]);
});

test("a conditional entry may bar a detachment", () => {
  const found = leadsWardens({ units: [WARDENS], when: { withoutDetachment: VOW } }, {}, { detachments: [VOW] });
  assert.deepEqual(found, [true, false]);
});

test("a conditional entry may need another unit in the roster", () => {
  const found = leadsWardens({ units: [WARDENS], when: { withUnit: `${UNIT}.pyre-lord` } }, { units: [`${UNIT}.pyre-lord`] }, {});
  assert.deepEqual(found, [true, false]);
});

test("a conditional entry may bar another unit from the roster", () => {
  const found = leadsWardens({ units: [WARDENS], when: { withoutUnit: `${UNIT}.pyre-lord` } }, {}, { units: [`${UNIT}.pyre-lord`] });
  assert.deepEqual(found, [true, false]);
});

test("a conditional entry may need a keyword both units hold", () => {
  const found = leadsWardens(
    { units: [WARDENS], shared: "MARK OF ASH" },
    { keywords: { [KINDLER]: ["MARK OF ASH"], [WARDENS]: ["MARK OF ASH"] } },
    { keywords: { [KINDLER]: ["MARK OF ASH"], [WARDENS]: ["MARK OF CINDER"] } },
    { keywords: { [KINDLER]: ["MARK OF CINDER"], [WARDENS]: ["MARK OF ASH"] } },
  );
  assert.deepEqual(found, [true, false, false]);
});

const conditionalErrors = (conditional: object, ...references: { kind: string; id: string }[]) =>
  errors((id, recs) => {
    record(recs, "attachment", KINDLER).data.conditional = [{ role: "leads", ...conditional }];
    entry(id, "attachment", KINDLER).references!.push(...references);
  });

test("a unit named by keyword never joins itself", () => {
  const attachment = conditionalAttachment({ keywords: ["INFANTRY"] });
  assert.equal(canAttach(attachment, "leads", KINDLER, { keywords: { [KINDLER]: ["INFANTRY"] } }), false);
});

test("a conditional entry cannot need and exclude the same detachment", () => {
  const found = conditionalErrors({ units: [WARDENS], when: { detachment: VOW, withoutDetachment: VOW } }, { kind: "detachment", id: VOW });
  assert.ok(found.some((e) => e.includes(`needs and excludes detachment:${VOW}`)), found.join("\n"));
});

test("a conditional entry names its targets", () => {
  const found = conditionalErrors({ when: { detachment: VOW } });
  assert.ok(found.includes(`attachment:${KINDLER} data/conditional/0 must have required property 'units'`), found.join("\n"));
});

test("a conditional entry's keywords are printed in capitals", () => {
  const found = conditionalErrors({ keywords: ["Infantry"] });
  assert.ok(found.some((e) => e.startsWith(`attachment:${KINDLER} data/conditional/0/keywords/0 must match pattern`)), found.join("\n"));
});

test("a conditional entry's condition names an ID its identity entry references", () => {
  const found = conditionalErrors({ units: [DRONES], when: { withoutUnit: `${UNIT}.pyre-lord` } });
  assert.deepEqual(found, [`attachment:${KINDLER} names unit:${UNIT}.pyre-lord but its identity entry does not reference it`]);
});

test("a conditional entry's detachment must be a detachment", () => {
  const found = conditionalErrors({ units: [DRONES], when: { detachment: "synthetic.ember-host" } }, { kind: "faction", id: "synthetic.ember-host" });
  assert.deepEqual(found, [`attachment:${KINDLER} names detachment:synthetic.ember-host, which is not current in the identity release`]);
});

test("a conditional entry cannot attach a unit to itself", () => {
  const found = conditionalErrors({ units: [KINDLER] });
  assert.deepEqual(found, [`attachment:${KINDLER} attaches unit:${KINDLER} to itself`]);
});

const gapErrors = (gaps: object[]) => errors((_, recs) => (record(recs, "attachment", KINDLER).data.gaps = gaps));

test("a conditional gap may name the entry its missing target belongs to", () => {
  assert.deepEqual(gapErrors([{ field: "conditional", reason: "no-target", entry: 0 }]), []);
});

test("a gap names an entry only of conditional, and one the record has", () => {
  const found = gapErrors([
    { field: "conditional", reason: "no-target", entry: 1 },
    { field: "leads", reason: "no-target", entry: 0 },
  ]);
  assert.deepEqual(found, [`attachment:${KINDLER} has a conditional gap for entry 1, which it does not have`, `attachment:${KINDLER} has a leads gap for an entry, which only a conditional gap names`]);
});

test("only an unrepresentable gap records what the source prints", () => {
  const printed = (reason: string) => errors((_, recs) => (record(recs, "unit-profile", `${WARDENS}.warden`).data.gaps = [{ field: "invulnerableSave", reason, printed: "4+*" }]));
  assert.deepEqual([printed("unrepresentable"), printed("no-source")], [[], [`unit-profile:${WARDENS}.warden has a printed value on a no-source gap, which only an unrepresentable gap records`]]);
});

test("only a no-target gap for a stat line's models or a weapon's wargear names models a rule adds", () => {
  const LINE = `${WARDENS}.warden`;
  const added = (gap: object) =>
    errors((_, recs) => {
      const { data } = record(recs, "unit-profile", LINE);
      delete data.models;
      data.gaps = [{ field: "models", reason: "no-target", addedModels: ["Cinder Warden"], ...gap }];
    });
  assert.deepEqual(added({}), []);
  assert.ok(added({ addedModels: [] }).includes(`unit-profile:${LINE} data/gaps/0/addedModels must NOT have fewer than 1 items`));
  const refused = (reason: string, field: string) => `unit-profile:${LINE} has added models on a ${reason} gap for ${field}, which only a no-target gap for a stat line's models or a weapon's wargear names`;
  assert.deepEqual(added({ reason: "no-source" }), [refused("no-source", "models")]);
  assert.ok(added({ field: "invulnerableSave" }).includes(refused("no-target", "invulnerableSave")));
  const weapon = (field: string) =>
    errors((_, recs) => {
      const data = recs.find((r) => r.kind === "weapon-profile")!.data as any;
      delete data.wargear;
      data.gaps = [{ field: "wargear", reason: "no-target", ...(field === "wargear" ? { addedModels: ["Cinder Warden"] } : {}) }, ...(field === "range" ? [{ field, reason: "no-target", addedModels: ["Cinder Warden"] }] : [])];
    });
  assert.deepEqual(weapon("wargear"), []);
  assert.ok(weapon("range").some((e) => e.endsWith("has added models on a no-target gap for range, which only a no-target gap for a stat line's models or a weapon's wargear names")));
});

const STAFF = "synthetic.ember-staff";

test("a conditional entry may need the joining unit to carry some wargear", () => {
  const found = leadsWardens({ units: [WARDENS], when: { withWargear: [STAFF] } }, { wargear: { [KINDLER]: [STAFF] } }, { wargear: { [WARDENS]: [STAFF] } }, {});
  assert.deepEqual(found, [true, false, false]);
});

test("a support entry that needs wargear makes a support unit only of one carrying it", () => {
  const attachment: AttachmentData = { unit: KINDLER, conditional: [{ role: "supports", units: [DRONES], when: { withWargear: [STAFF] } }] };
  assert.deepEqual([mustAttach(attachment, { wargear: { [KINDLER]: [STAFF] } }), mustAttach(attachment, {})], [true, false]);
});

test("a conditional entry's wargear is wargear its unit carries or offers", () => {
  const found = conditionalErrors({ units: [DRONES], when: { withWargear: ["synthetic.ward-shield"] } }, { kind: "wargear", id: "synthetic.ward-shield" });
  assert.deepEqual(found, [`attachment:${KINDLER} names wargear:synthetic.ward-shield, which unit:${KINDLER} neither carries nor offers`]);
});

test("a conditional entry cannot need and exclude the same wargear", () => {
  const found = conditionalErrors({ units: [DRONES], when: { withWargear: [STAFF], withoutWargear: [STAFF] } }, { kind: "wargear", id: STAFF });
  assert.deepEqual(found, [`attachment:${KINDLER} conditional 0 needs and excludes wargear:${STAFF}`]);
});

test("the Champion of Titan's specialism decides the units it leads", () => {
  const titan = "grey-knights.champion-of-titan";
  const armour = `${titan}.terminator-armour`;
  const teleporter = `${titan}.personal-teleporter`;
  const strike = "grey-knights.strike-squad";
  const paladins = "grey-knights.paladin-squad";
  const attachment: AttachmentData = {
    unit: titan,
    conditional: [
      { role: "leads", units: ["grey-knights.purgation-squad", strike], when: { withoutWargear: [armour, teleporter] } },
      { role: "leads", units: ["grey-knights.brotherhood-terminator-squad", paladins], when: { withWargear: [armour] } },
    ],
  };
  const leads = (target: string, wargear: string[]) => canAttach(attachment, "leads", target, { wargear: { [titan]: wargear } });
  assert.deepEqual([leads(strike, []), leads(paladins, []), leads(strike, [armour]), leads(paladins, [armour]), leads(strike, [teleporter])], [true, false, false, true, false]);

  // The same record validates against the MFM 1.6 release, whose Champion of Titan offers both specialisms.
  const mfm = new URL("../data/mfm-1-6/rule-summaries/", import.meta.url);
  const release = JSON.parse(readFileSync(new URL("identity.json", mfm), "utf8")) as Release;
  const printed = JSON.parse(readFileSync(new URL(`records/profiles/attachment.${titan}.json`, mfm), "utf8")) as CatalogueRecord;
  const named = attachment.conditional!.flatMap(({ units = [], when = {} }) => [
    ...units.map((id) => ({ kind: "unit", id })),
    ...[...(when.withWargear ?? []), ...(when.withoutWargear ?? [])].map((id) => ({ kind: "wargear", id })),
  ]);
  entry(release, "attachment", titan).references!.push(...named.filter((r) => !entry(release, "attachment", titan).references!.some((e) => e.kind === r.kind && e.id === r.id)));
  const result = validateProfiles(release, [{ ...printed, data: attachment }]);
  assert.deepEqual(result.ok ? [] : result.errors, []);
});

const WARDEN = `${WARDENS}.warden`;
const LEADER = `${WARDENS}.leader`;
const baseSize = (size: unknown, refs: { kind: string; id: string }[] = []) =>
  errors((id, recs) => {
    record(recs, "unit-profile", WARDEN).data.baseSize = size;
    entry(id, "unit-profile", WARDEN).references!.push(...refs);
  });
/** The wardens' two models under one profile, sized by model. */
const byModel = (entries: object[]) =>
  errors((id, recs) => {
    recs.splice(recs.indexOf(record(recs, "unit-profile", `${WARDENS}.warden-leader`)), 1);
    id.entries.splice(id.entries.indexOf(entry(id, "unit-profile", `${WARDENS}.warden-leader`)), 1);
    Object.assign(record(recs, "unit-profile", WARDEN).data, { models: [WARDEN, LEADER], baseSize: { byModel: entries } });
    entry(id, "unit-profile", WARDEN).references!.push({ kind: "model", id: LEADER });
  });

test("a base size may differ by model", () => {
  assert.deepEqual(byModel([{ models: [LEADER], size: { diameter: 40 } }, { models: [WARDEN], size: { diameter: 32 } }]), []);
});

test("a base size by model gives every model of the profile a size", () => {
  assert.deepEqual(byModel([{ models: [LEADER], size: { diameter: 40 } }, { models: [LEADER], size: { diameter: 32 } }]), [
    `unit-profile:${WARDEN} gives model:${LEADER} more than one base size`,
    `unit-profile:${WARDEN} gives no base size to model:${WARDEN}`,
  ]);
});

test("a base size by model sizes only the profile's models", () => {
  const found = errors((id, recs) => {
    record(recs, "unit-profile", WARDEN).data.baseSize = { byModel: [{ models: [WARDEN], size: { diameter: 32 } }, { models: [LEADER], size: { diameter: 40 } }] };
    entry(id, "unit-profile", WARDEN).references!.push({ kind: "model", id: LEADER });
  });
  assert.deepEqual(found, [`unit-profile:${WARDEN} gives a base size to model:${LEADER}, which the profile does not describe`]);
});

test("a base size by wargear names wargear its unit carries or offers", () => {
  const found = baseSize({ size: { diameter: 32 }, withWargear: [{ wargear: ["synthetic.ember-staff"], size: { diameter: 40 } }] }, [{ kind: "wargear", id: "synthetic.ember-staff" }]);
  assert.deepEqual(found, [`unit-profile:${WARDEN} names wargear:synthetic.ember-staff, which unit:${WARDENS} neither carries nor offers`]);
});

test("a base size names its wargear in the identity entry's references", () => {
  const found = errors((id, recs) => {
    const warden = entry(id, "unit-profile", WARDEN);
    warden.references = warden.references!.filter((r) => r.kind !== "wargear");
  });
  assert.deepEqual(found, [`unit-profile:${WARDEN} names wargear:synthetic.cinder-cannon but its identity entry does not reference it`]);
});

test("unattributed alternatives list distinct bases", () => {
  assert.deepEqual(baseSize({ alternatives: [{ diameter: 32 }, { flyingBase: "small" }] }), []);
  assert.ok(baseSize({ alternatives: [{ diameter: 32 }, { diameter: 32 }] }).some((e) => e.startsWith(`unit-profile:${WARDEN} data/baseSize`)));
});

test("a flying base may carry VS Data's own diameter", () => {
  assert.deepEqual(baseSize({ flyingBase: "large", diameter: 60 }), []);
  assert.deepEqual(baseSize({ flyingBase: "small" }), []);
  assert.ok(baseSize({ flyingBase: "small", diameter: 0 }).some((e) => e.startsWith(`unit-profile:${WARDEN} data/baseSize`)));
});

test("alternatives name each flying base once, with or without its diameter", () => {
  const twice = { alternatives: [{ flyingBase: "small" }, { flyingBase: "small", diameter: 32 }] };
  const once = (found: string[], at: string) => assert.ok(found.includes(`unit-profile:${WARDEN} ${at} must contain at least 0 and no more than 1 valid item(s)`), found.join("\n"));
  once(baseSize(twice), "data/baseSize/alternatives");
  once(baseSize({ size: { diameter: 32 }, withWargear: [{ wargear: ["synthetic.cinder-cannon"], size: twice }] }), "data/baseSize/withWargear/0/size/alternatives");
  assert.deepEqual(baseSize({ alternatives: [{ flyingBase: "small", diameter: 32 }, { flyingBase: "large", diameter: 60 }] }), []);
});

test("a base size's source needs a base size", () => {
  const found = errors((_, recs) => {
    const data = record(recs, "unit-profile", WARDEN).data;
    delete data.baseSize;
    data.gaps = [{ field: "baseSize", reason: "no-source" }];
  });
  assert.ok(found.includes(`unit-profile:${WARDEN} data must have property baseSize when property baseSizeSource is present`), found.join("\n"));
});

test("a base size no official source prints is a no-source gap", () => {
  const found = errors((id, recs) => {
    const data = record(recs, "unit-profile", WARDEN).data;
    delete data.baseSize;
    delete data.baseSizeSource;
    data.gaps = [{ field: "baseSize", reason: "no-source" }];
    const warden = entry(id, "unit-profile", WARDEN);
    warden.references = warden.references!.filter((r) => r.kind !== "wargear");
  });
  assert.deepEqual(found, []);
});

test("a base size by wargear gives each item one size", () => {
  const cannon = "synthetic.cinder-cannon";
  const found = baseSize({ size: { diameter: 32 }, withWargear: [{ wargear: [cannon], size: { diameter: 40 } }, { wargear: [cannon], size: { diameter: 50 } }] });
  assert.deepEqual(found, [`unit-profile:${WARDEN} gives wargear:${cannon} more than one base size`]);
});

const PYRE_LORD_UNIT = `${UNIT}.pyre-lord`;
const COLOSSUS = `${UNIT}.ember-colossus`;
/** The Pyre Lord leads the wardens and the Kindler supports the drones, as in the fixture; `hosts` adds records by unit. */
const lookup = (hosts: Record<string, Omit<AttachmentData, "unit">> = {}) => {
  const records: Record<string, AttachmentData> = {
    [PYRE_LORD_UNIT]: { unit: PYRE_LORD_UNIT, leads: [WARDENS] },
    [KINDLER]: { unit: KINDLER, supports: [DRONES] },
  };
  for (const [unit, data] of Object.entries(hosts)) records[unit] = { ...records[unit], unit, ...data };
  return (unit: string) => records[unit];
};
const joinsInstead = (insteadOf: AttachmentData["insteadOf"], keywords: Record<string, string[]> = {}) =>
  canAttach(lookup()(PYRE_LORD_UNIT)!, "leads", COLOSSUS, { keywords }, lookup({ [COLOSSUS]: { insteadOf } }));

test("a unit may be joined instead of another by whatever may join that one", () => {
  assert.equal(joinsInstead([{ units: [WARDENS] }]), true);
});

test("a stand-in is joined only in the role the other unit is joined in", () => {
  const attachOf = lookup({ [COLOSSUS]: { insteadOf: [{ units: [WARDENS] }] } });
  assert.equal(canAttach(attachOf(PYRE_LORD_UNIT)!, "supports", COLOSSUS, {}, attachOf), false);
});

test("a stand-in may admit only one role", () => {
  const attachOf = lookup({ [COLOSSUS]: { insteadOf: [{ units: [DRONES], role: "leads" }] } });
  assert.equal(canAttach(attachOf(KINDLER)!, "supports", COLOSSUS, {}, attachOf), false);
});

test("a stand-in may admit only units holding its keywords", () => {
  assert.deepEqual([joinsInstead([{ units: [WARDENS], keywords: ["CHARACTER"] }], { [PYRE_LORD_UNIT]: ["CHARACTER"] }), joinsInstead([{ units: [WARDENS], keywords: ["CHARACTER"] }])], [true, false]);
});

test("a stand-in may refuse units holding a keyword", () => {
  assert.equal(joinsInstead([{ units: [WARDENS], excludedKeywords: ["EPIC HERO"] }], { [PYRE_LORD_UNIT]: ["EPIC HERO"] }), false);
});

test("a stand-in for a stand-in may be joined", () => {
  const attachOf = lookup({ [DRONES]: { insteadOf: [{ units: [WARDENS] }] }, [COLOSSUS]: { insteadOf: [{ units: [DRONES] }] } });
  assert.equal(canAttach(attachOf(PYRE_LORD_UNIT)!, "leads", COLOSSUS, {}, attachOf), true);
});

test("stand-ins naming each other join nothing new", () => {
  const attachOf = lookup({ [DRONES]: { insteadOf: [{ units: [COLOSSUS] }] }, [COLOSSUS]: { insteadOf: [{ units: [DRONES] }] } });
  assert.equal(canAttach(attachOf(PYRE_LORD_UNIT)!, "leads", COLOSSUS, {}, attachOf), false);
});

const problems = (attached: Omit<AttachedUnit, "bodyguard">, hosts: Record<string, Omit<AttachmentData, "unit">> = {}, keywords: Record<string, string[]> = {}) =>
  attachedUnitProblems({ bodyguard: WARDENS, ...attached }, { keywords }, lookup(hosts));

test("a bodyguard takes one leader unit by default", () => {
  assert.deepEqual(problems({ leaders: [PYRE_LORD_UNIT, KINDLER] }, { [KINDLER]: { leads: [WARDENS] } }), ["attachment-full"]);
});

test("an attached unit's members must be able to join its bodyguard", () => {
  assert.deepEqual(problems({ supports: [KINDLER] }), [`attachment-target`]);
});

test("a bodyguard's capacity may take more leader units", () => {
  assert.deepEqual(problems({ leaders: [PYRE_LORD_UNIT, KINDLER] }, { [WARDENS]: { capacity: { leads: 2 } }, [KINDLER]: { leads: [WARDENS] } }), []);
});

test("a capacity may hold only from a starting strength", () => {
  const hosts = { [WARDENS]: { capacity: { leads: 2, startingStrength: 20 } }, [KINDLER]: { leads: [WARDENS] } };
  assert.deepEqual([problems({ leaders: [PYRE_LORD_UNIT, KINDLER], startingStrength: 20 }, hosts), problems({ leaders: [PYRE_LORD_UNIT, KINDLER], startingStrength: 10 }, hosts)], [[], ["attachment-full"]]);
});

test("a capacity may refuse two of the same unit", () => {
  assert.deepEqual(problems({ leaders: [PYRE_LORD_UNIT, PYRE_LORD_UNIT] }, { [WARDENS]: { capacity: { leads: 2, distinct: true } } }), ["attachment-duplicate"]);
});

test("a capacity may limit the attached units holding a keyword", () => {
  const hosts = { [WARDENS]: { capacity: { leads: 2, limits: [{ keywords: ["COMMAND SQUAD"], max: 1 }] } } };
  assert.deepEqual(problems({ leaders: [PYRE_LORD_UNIT, PYRE_LORD_UNIT] }, hosts, { [PYRE_LORD_UNIT]: ["COMMAND SQUAD"] }), ["attachment-limit"]);
});

test("a leader may join beside one other leader unit where it says so", () => {
  const hosts = { [KINDLER]: { leads: [WARDENS], withAnotherLeader: [{ units: [WARDENS] }] } };
  assert.deepEqual(problems({ leaders: [PYRE_LORD_UNIT, KINDLER] }, hosts), []);
});

test("a leader joining beside another is never beside its own kind", () => {
  const hosts = { [KINDLER]: { leads: [WARDENS], withAnotherLeader: [{ units: [WARDENS] }] } };
  assert.deepEqual(problems({ leaders: [KINDLER, KINDLER] }, hosts), ["attachment-duplicate"]);
});

test("a leader may join beside only some other leader units", () => {
  const hosts = { [KINDLER]: { leads: [WARDENS], withAnotherLeader: [{ units: [WARDENS], besideUnits: [DRONES] }] }, [DRONES]: { leads: [WARDENS] } };
  assert.deepEqual([problems({ leaders: [DRONES, KINDLER] }, hosts), problems({ leaders: [PYRE_LORD_UNIT, KINDLER] }, hosts)], [[], ["attachment-full"]]);
});

test("a leader may join beside leader units holding a keyword", () => {
  const hosts = { [KINDLER]: { leads: [WARDENS], withAnotherLeader: [{ units: [WARDENS], besideKeywords: ["INQUISITOR"] }] } };
  assert.deepEqual([problems({ leaders: [PYRE_LORD_UNIT, KINDLER] }, hosts, { [PYRE_LORD_UNIT]: ["INQUISITOR"] }), problems({ leaders: [PYRE_LORD_UNIT, KINDLER] }, hosts)], [[], ["attachment-full"]]);
});

test("a leader joins beside only one other leader unit", () => {
  const hosts = { [KINDLER]: { leads: [WARDENS], withAnotherLeader: [{ units: [WARDENS] }] }, [DRONES]: { leads: [WARDENS] } };
  assert.deepEqual(problems({ leaders: [PYRE_LORD_UNIT, KINDLER, DRONES] }, hosts), ["attachment-full"]);
});

test("a joining unit joins a bodyguard holding its keywords", () => {
  const hosts = { [DRONES]: { joins: [{ keywords: ["COMMAND SQUAD"] }] } };
  assert.deepEqual([problems({ joined: [DRONES] }, hosts, { [WARDENS]: ["COMMAND SQUAD"] }), problems({ joined: [DRONES] }, hosts)], [[], ["join-target"]]);
});

test("a joining unit may need its bodyguard led by a unit holding a keyword", () => {
  const hosts = { [DRONES]: { joins: [{ ledBy: ["CRYPTEK"] }] } };
  assert.deepEqual([problems({ leaders: [PYRE_LORD_UNIT], joined: [DRONES] }, hosts, { [PYRE_LORD_UNIT]: ["CRYPTEK"] }), problems({ joined: [DRONES] }, hosts)], [[], ["join-target"]]);
});

test("a joining unit may refuse to share its bodyguard with units holding a keyword", () => {
  const hosts = { [DRONES]: { joins: [{ units: [WARDENS], exclusive: ["RETINUE"] }] }, [COLOSSUS]: { joins: [{ units: [WARDENS] }] } };
  assert.deepEqual(problems({ joined: [DRONES, COLOSSUS] }, hosts, { [COLOSSUS]: ["RETINUE"] }), ["join-exclusive"]);
});

test("a unit that may support a unit must be attached", () => {
  assert.equal(mustAttach(lookup()(KINDLER)!), true);
});

test("a unit that may only lead need not be attached", () => {
  assert.equal(mustAttach(lookup()(PYRE_LORD_UNIT)!), false);
});

test("a unit supporting only in some rosters must be attached only there", () => {
  const cato: AttachmentData = { unit: KINDLER, conditional: [{ role: "supports", units: [WARDENS], when: { withUnit: PYRE_LORD_UNIT } }] };
  assert.deepEqual([mustAttach(cato, { units: [PYRE_LORD_UNIT] }), mustAttach(cato, {})], [true, false]);
});

test("a unit that must join one is not a support unit", () => {
  assert.equal(mustAttach({ unit: DRONES, joins: [{ keywords: ["COMMAND SQUAD"], required: true }] }), false);
});

test("a support unit does not lead a joining unit's bodyguard", () => {
  const hosts = { [DRONES]: { joins: [{ ledBy: ["CRYPTEK"] }] }, [KINDLER]: { supports: [WARDENS] } };
  assert.deepEqual(problems({ supports: [KINDLER], joined: [DRONES] }, hosts, { [KINDLER]: ["CRYPTEK"] }), ["join-target"]);
});

test("a joining unit joins a unit it names or one holding its keywords", () => {
  const hosts = { [DRONES]: { joins: [{ units: [COLOSSUS], keywords: ["INFANTRY"] }] } };
  assert.deepEqual(problems({ joined: [DRONES] }, hosts, { [WARDENS]: ["INFANTRY"] }), []);
});

test("a leader joins beside another on a unit standing in for its bodyguard", () => {
  const hosts = { [KINDLER]: { leads: [WARDENS], withAnotherLeader: [{ units: [WARDENS] }] }, [COLOSSUS]: { insteadOf: [{ units: [WARDENS] }] } };
  assert.deepEqual(attachedUnitProblems({ bodyguard: COLOSSUS, leaders: [PYRE_LORD_UNIT, KINDLER] }, {}, lookup(hosts)), []);
});

test("a capacity taking two of the same unit is not narrowed by a leader joining beside another", () => {
  const hosts = { [WARDENS]: { capacity: { leads: 2 } }, [KINDLER]: { leads: [WARDENS], withAnotherLeader: [{ units: [WARDENS] }] } };
  assert.deepEqual(problems({ leaders: [KINDLER, KINDLER] }, hosts), []);
});

test("each copy of a leader joins with its own wargear", () => {
  const hosts = { [WARDENS]: { capacity: { leads: 2 } }, [KINDLER]: { conditional: [{ role: "leads" as const, units: [WARDENS], when: { withWargear: [STAFF] } }] } };
  const armed = { unit: KINDLER, wargear: [STAFF] };
  const found = [problems({ leaders: [armed, { unit: KINDLER, wargear: [] }] }, hosts), problems({ leaders: [armed, armed] }, hosts)];
  assert.deepEqual(found, [["attachment-target"], []]);
});

test("a leader and a support unit of one datasheet each join with their own wargear", () => {
  const hosts = {
    [KINDLER]: {
      conditional: [
        { role: "leads" as const, units: [WARDENS], when: { withWargear: [STAFF] } },
        { role: "supports" as const, units: [WARDENS], when: { withoutWargear: [STAFF] } },
      ],
    },
  };
  const armed = { unit: KINDLER, wargear: [STAFF] };
  const bare = { unit: KINDLER, wargear: [] };
  const found = [problems({ leaders: [armed], supports: [bare] }, hosts), problems({ leaders: [bare], supports: [armed] }, hosts)];
  assert.deepEqual(found, [[], ["attachment-target"]]);
});

test("a leader joins beside another only on units it leads", () => {
  const found = recordErrors({ withAnotherLeader: [{ units: [DRONES] }] }, { kind: "unit", id: DRONES });
  assert.deepEqual(found, [`attachment:${KINDLER} leads unit:${DRONES} beside another leader but does not lead it`]);
});

test("a leader never joins beside itself", () => {
  const found = recordErrors({ withAnotherLeader: [{ units: [WARDENS], besideUnits: [KINDLER] }] });
  assert.deepEqual(found, [`attachment:${KINDLER} attaches unit:${KINDLER} to itself`]);
});

test("a conditional entry excludes keywords only beside keywords it names", () => {
  const found = conditionalErrors({ units: [WARDENS], excludedKeywords: ["CHARACTER"] });
  assert.ok(found.some((e) => e.includes("data/conditional/0 must have property keywords when property excludedKeywords is present")), found.join("\n"));
});

const recordErrors = (data: object, ...references: { kind: string; id: string }[]) =>
  errors((id, recs) => {
    Object.assign(record(recs, "attachment", KINDLER).data, data);
    entry(id, "attachment", KINDLER).references!.push(...references);
  });

test("a stand-in names units its identity entry references", () => {
  const found = recordErrors({ insteadOf: [{ units: [PYRE_LORD_UNIT] }] });
  assert.deepEqual(found, [`attachment:${KINDLER} names unit:${PYRE_LORD_UNIT} but its identity entry does not reference it`]);
});

test("a unit is never a stand-in for itself", () => {
  const found = recordErrors({ insteadOf: [{ units: [KINDLER] }] });
  assert.deepEqual(found, [`attachment:${KINDLER} stands in for unit:${KINDLER}, itself`]);
});

test("a joining unit names what it joins", () => {
  const found = recordErrors({ joins: [{ required: true }] });
  assert.ok(found.some((e) => e.startsWith(`attachment:${KINDLER} data/joins/0 must`)), found.join("\n"));
});

test("a capacity raises a limit", () => {
  const found = recordErrors({ capacity: { distinct: true } });
  assert.ok(found.some((e) => e.startsWith(`attachment:${KINDLER} data/capacity must`)), found.join("\n"));
});

test("a conditional entry may refuse targets holding a keyword", () => {
  const found = leadsWardens({ keywords: ["INFANTRY"], excludedKeywords: ["CHARACTER"] }, { keywords: { [WARDENS]: ["INFANTRY"] } }, { keywords: { [WARDENS]: ["INFANTRY", "CHARACTER"] } });
  assert.deepEqual(found, [true, false]);
});

test("a leader joins beside another on a stand-in only where the stand-in admits it", () => {
  const hosts = { [KINDLER]: { leads: [WARDENS], withAnotherLeader: [{ units: [WARDENS] }] }, [COLOSSUS]: { insteadOf: [{ units: [WARDENS], keywords: ["CHAPLAIN"] }] }, [PYRE_LORD_UNIT]: { leads: [COLOSSUS] } };
  assert.deepEqual(attachedUnitProblems({ bodyguard: COLOSSUS, leaders: [PYRE_LORD_UNIT, KINDLER] }, {}, lookup(hosts)), ["attachment-target", "attachment-full"]);
});
