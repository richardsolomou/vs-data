import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { buildCatalogueRelease } from "../src/catalogue-releases/catalogue.ts";
import { validateProfiles } from "../src/datasheet-profiles/profiles.ts";
import { joinConstruction, joinNames, joinRedirects, joinUnits, openRelease, type Construction } from "../src/package/join.ts";
import { checkRoster, type Roster, type RosterDefinitions } from "../src/package/roster.ts";
import { validateDefinitions } from "../src/roster-definitions/definitions.ts";
import { validateSummaries } from "../src/rule-summaries/summaries.ts";

const built = buildCatalogueRelease(fileURLToPath(new URL("../fixtures/catalogue-joins", import.meta.url)), { release: "1.0.0", commit: "0123456789abcdef0123456789abcdef01234567" });
if (!built.ok) assert.fail(built.errors.join("\n"));
const { files } = built;
const release = openRelease((path) => JSON.parse(files.get(path) ?? assert.fail(`${path} is not in the release`)));
const { definitions, ...construction } = joinConstruction(release);

const WARDENS = "ember.wardens";
const CHAMPION = "ember.champion";
const BRAZIER = `${WARDENS}.brazier`;

test("the fixture is a release VS Data's own validators accept", () => {
  const { identity } = release;
  const errors = [validateDefinitions(identity, release.records(["rosters"])), validateProfiles(identity, release.records(["profiles"])), validateSummaries(identity, release.records(["rules-reference"]))];
  assert.deepEqual(errors.flatMap((result) => (result.ok ? [] : result.errors)), []);
});

test("a piece of wargear has the rules its record names and each ability tied to it, by the ability's record before its entry", () => {
  assert.deepEqual(definitions.wargear?.[BRAZIER]?.data.rules, [BRAZIER, `${WARDENS}.glow`]);
  assert.deepEqual(definitions.wargear?.[`${WARDENS}.rifle`]?.data.rules, [`${CHAMPION}.relic`, `${WARDENS}.volley`]);
});

test("the weapon an enhancement improves does not give the enhancement to its holder", () => {
  const id = "ember.vow.sigil";
  const rifle = { kind: "wargear", id: `${WARDENS}.rifle` };
  const withTarget = (target: typeof rifle, asIdentityReference = false) => openRelease((path) => {
    const value = JSON.parse(files.get(path)!);
    if (path === `records/rules-reference/ability/${id}.json`) {
      value.data.facts.fields.weaponUpgrade = { weapon: "Ember rifle", add: { damage: 1 } };
      value.data.facts.fields.weaponUpgradeTargets = [target];
    }
    if (path === release.manifest.identity.path) {
      value.entries.push({ kind: "weapon-profile", id: `${WARDENS}.rifle-profile`, name: "Ember rifle" });
      if (asIdentityReference) value.entries.find((entry: { kind: string; id: string }) => entry.kind === "ability" && entry.id === id).references.push(target);
    }
    return value;
  });
  const targeted = withTarget(rifle);
  const checked = validateSummaries(targeted.identity, targeted.records(["rules-reference"]));
  if (!checked.ok) assert.fail(checked.errors.join("\n"));
  assert.deepEqual(joinConstruction(targeted).definitions.wargear, definitions.wargear);

  const mistakenGrant = withTarget(rifle, true);
  assert.ok(joinConstruction(mistakenGrant).definitions.wargear?.[rifle.id]?.data.rules?.includes(id));
  const grantErrors = validateSummaries(mistakenGrant.identity, mistakenGrant.records(["rules-reference"]));
  assert.ok(!grantErrors.ok && grantErrors.errors.some((error) => error.includes("would grant the upgrade")));

  const missingTarget = withTarget({ kind: "wargear", id: "ember.missing-rifle" });
  const missingErrors = validateSummaries(missingTarget.identity, missingTarget.records(["rules-reference"]));
  assert.ok(!missingErrors.ok && missingErrors.errors.some((error) => error.includes("not current in the identity release")));
});

test("a unit has the unit abilities and army rules that reference it, and no provisional, absent or retired one", () => {
  const { abilities, armyRules } = definitions.unit![WARDENS]!.data;
  assert.deepEqual({ abilities, armyRules }, { abilities: [BRAZIER, `${WARDENS}.vigil`, `${WARDENS}.volley`], armyRules: ["ember.oath"] });
});

test("a Crucible unit has its provisional abilities, except one tied to wargear", () => {
  assert.deepEqual(definitions.unit![CHAMPION]!.data.abilities, [`${CHAMPION}.duel`]);
});

test("a detachment has its rules, and a faction every army rule filed under it", () => {
  assert.deepEqual(definitions.detachment?.["ember.vow"]?.data.rules, ["ember.vow.fervour"]);
  assert.deepEqual(definitions.faction?.ember?.data.armyRules, ["ember.oath", "ember.pyre"]);
});

test("an enhancement is its rule facts, with its detachment and whether its definition makes it automatic", () => {
  assert.deepEqual(definitions.enhancement, {
    "ember.vow.sigil": {
      name: "Sigil of Ash",
      data: { type: "model", points: 15, eligibility: { basis: "rule-text", anyOf: [{ keywords: ["CHARACTER"] }] }, automatic: true, detachment: "ember.vow" },
    },
  });
});

function rosterIndex(joined: Construction["definitions"]): RosterDefinitions {
  return {
    get(kind, id) {
      const entry = joined[kind]?.[id];
      return entry && { id, ...entry };
    },
    all(kind) {
      return Object.keys(joined[kind] ?? {}).map((id) => this.get(kind, id)!);
    },
    modelsOf(unit) {
      return this.all("model").filter(({ data }) => data.unit === unit);
    },
    optionsOf(unit) {
      return this.all("roster-option").filter(({ data }) => data.unit === unit);
    },
  };
}

test("Iron Ambassador's joined facts require the eligible bearer to carry the catalogue weapon ID", () => {
  const faction = "leagues-of-votann";
  const detachment = `${faction}.needgaard-oathband`;
  const enhancement = `${detachment}.iron-ambassador`;
  const unit = `${faction}.kahl`;
  const model = `${unit}.kahl`;
  const bolter = `${unit}.autoch-pattern-combi-bolter`;
  const catalogue = new URL("../data/mfm-1-7/rule-summaries/", import.meta.url);
  const read = (file: string) => JSON.parse(readFileSync(new URL(file, catalogue), "utf8"));
  const rosterFiles = [
    `faction.${faction}.json`,
    `detachment.${detachment}.json`,
    `enhancement.${enhancement}.json`,
    ...readdirSync(new URL("records/rosters/", catalogue)).filter((file) => file.endsWith(`.${unit}.json`) || file.includes(`.${unit}.`)),
  ];
  const categories = [
    { name: "rosters", files: rosterFiles },
    { name: "rules-reference", files: [`ability.${enhancement}.json`] },
  ].map(({ name, files }) => ({
    name,
    records: files.map((file) => ({ kind: file.slice(0, file.indexOf(".")), path: `records/${name}/${file}` })),
  }));
  const identity = read("identity.json");
  const ironRelease = openRelease((path) => path === "manifest.json"
    ? { release: "1.17.0", rulesVersion: identity.rulesVersion, identity: { path: "identity.json" }, categories }
    : read(path));
  const joined = joinConstruction(ironRelease).definitions;
  const data = joined.enhancement![enhancement]!.data;
  assert.ok("type" in data && data.type === "model");
  assert.equal(data.eligibility.requiredWargearOnBearer, true);
  assert.ok(data.eligibility.requiredWargearIds?.includes(bolter));

  const roster: Roster = { faction, detachment, units: [{ unit, enhancement }] };
  const withoutBolter: Roster = {
    ...roster,
    units: [{ unit, enhancement, options: { [`${unit}.kahl-autoch-pattern-combi-bolter`]: { [`${unit}.volkanite-disintegrator`]: 1 } } }],
  };
  assert.deepEqual(checkRoster(rosterIndex(joined), roster), []);
  assert.deepEqual(checkRoster(rosterIndex(joined), withoutBolter).map(({ code }) => code), ["enhancement-keywords"]);

  const mixed = structuredClone(joined);
  mixed.unit![unit]!.data.sizes = [2];
  mixed.unit![unit]!.data.keywords = mixed.unit![unit]!.data.keywords.filter((keyword) => keyword !== "CHARACTER");
  mixed.model![model]!.data.keywords = ["CHARACTER"];
  mixed.model![`${unit}.test-crew`] = { name: "Crew", data: { unit, min: 1, max: 1, wargear: { [bolter]: 1 } } };
  assert.deepEqual(checkRoster(rosterIndex(mixed), roster), []);
  assert.deepEqual(checkRoster(rosterIndex(mixed), withoutBolter).map(({ code }) => code), ["enhancement-keywords"]);
});

test("the construction names the units no roster may hold, and only a sole successor as a replacement", () => {
  assert.deepEqual([construction.unavailable, construction.replacements], [["ember.lost", "ember.old-wardens", "ember.split-pack"], { "ember.old-wardens": WARDENS }]);
  assert.deepEqual(construction.points.map(({ id }) => id), ["ember-2"]);
});

test("a unit's datasheet names its models and wargear by their own kind, though an ability shares the ID", () => {
  const { units, conditions, sharedAbilities } = joinUnits(release);
  assert.deepEqual(units[WARDENS], {
    sizes: [5, 10],
    models: [
      { name: "Warden Leader", min: 1, max: 1, wargear: [["Ember rifle", 1]] },
      { name: "Warden", min: 4, max: 9, wargear: [["Ember rifle", 2]] },
    ],
    defaultModels: [["Warden Leader", 1], ["Warden", 9]],
    bases: [
      { models: ["Warden Leader"], size: null },
      { models: ["Warden"], size: { size: { diameter: 32 }, withWargear: [{ wargear: ["Brazier"], size: { diameter: 40 } }] } },
    ],
    invulnerableSaves: [
      { profile: `${WARDENS}.leader`, model: "Warden Leader", roll: 5, conditional: true, condition: `${WARDENS}.leader` },
      { profile: `${WARDENS}.warden`, model: "Warden", roll: 6, against: "ranged" },
      { profile: `${WARDENS}.warden`, model: "Warden", roll: 4, against: "melee", conditional: true, condition: `${WARDENS}.warden#1` },
    ],
  });
  // A profile under the unit's own ID is the whole unit's, so its save names no model.
  assert.deepEqual(units[CHAMPION]?.invulnerableSaves, [{ profile: CHAMPION, roll: 4 }]);
  const pool = (limit: number) => ({ count: "models", limit, selectors: ["Infantry"] });
  assert.deepEqual(units[CHAMPION]?.transport, { loads: [[pool(6)]], whenEquipped: [{ wargear: "Brazier", pool: pool(3) }, { model: "Champion", pool: pool(5) }], modelSpace: [{ models: ["Warden Leader"], size: 2 }], firingDeck: 2 });
  assert.deepEqual(conditions.map(({ id, summary }) => [id, summary]), [[`${WARDENS}.leader`, "While it is not Battle-shocked."], [`${WARDENS}.warden#1`, "While it holds an objective."]]);
  assert.deepEqual(sharedAbilities, { [WARDENS]: ["shared.wardens.damaged"], [CHAMPION]: ["shared.wardens.damaged"] });
});

test("a base or transport condition in a form a later release adds is named as far as it reads, not refused", () => {
  const later = openRelease((path) => {
    const value = JSON.parse(files.get(path)!);
    if (path === `records/profiles/unit-profile/${CHAMPION}.json`) value.data.baseSize = { models: { crew: { diameter: 32 } } };
    if (path === `records/profiles/transport-profile/${CHAMPION}.json`) value.data.capacity.whenEquipped = [{ later: "form" }];
    return value;
  });
  const { units } = joinUnits(later);
  assert.deepEqual(units[CHAMPION]?.bases?.[0]?.size, { models: { crew: { diameter: 32 } } });
  assert.deepEqual(units[CHAMPION]?.transport?.whenEquipped, [{ later: "form" }]);
});

test("names hold every language's spellings, English first, with a unit's pieces and the packs' dispositions", () => {
  const names = joinNames(release, { keep: (spelling) => !spelling.endsWith(".") });
  assert.deepEqual(names.factions, [["Ember Host", "Hueste de Ascuas"]]);
  assert.deepEqual(names.detachments, { "ember.vow": ["Kindled Vow"] });
  assert.deepEqual(names.enhancements, [["Sigil of Ash", "Sello de Ceniza"]]);
  assert.deepEqual(names.dispositions, [["Vanguard", "Vanguardia"]]);
  assert.deepEqual(names.units, {
    // The leader's one other spelling is left out by `keep`, so it is spelled one way.
    [WARDENS]: { name: ["Wardens", "Guardianes", "Gardiens", "Les Gardiens"], pieces: [["Ember rifle", "Rifle de ascuas"], ["Brazier", "Brasero"]] },
    // Its option offers a rifle filed under the Wardens.
    [CHAMPION]: { name: ["Champion"], pieces: [["Brazier", "Brasero"], ["Ember rifle", "Rifle de ascuas"]] },
  });
  assert.equal(names.abilities[`${WARDENS}.vigil`], "Vigil");
  assert.ok(!(`${WARDENS}.old-vigil` in names.abilities) && !(`${WARDENS}.relic-shield` in names.abilities));
});

test("a retired entry's key, ID and aliases lead to its successor, or by unit to the one of several that references it", () => {
  const vigil = `ability:${WARDENS}.vigil`;
  assert.deepEqual(joinRedirects(release), {
    // The retired ability's other alias is one the active Wardens hold, so it leads nowhere.
    redirects: {
      "unit:ember.old-wardens": `unit:${WARDENS}`,
      "ember.old-wardens": `unit:${WARDENS}`,
      "other-source.old-wardens": `unit:${WARDENS}`,
      [`ability:${WARDENS}.old-vigil`]: vigil,
      [`${WARDENS}.old-vigil`]: vigil,
      "other-source.vigil": vigil,
    },
    // Two of its successors reference the Champion, so the Champion reads it as neither.
    unitRedirects: { "ability:ember.split-rule": { [WARDENS]: vigil }, "ember.split-rule": { [WARDENS]: vigil } },
  });
});

test("no name leads to an entry the app leaves out, and a unit it shares with a kept one still reads neither", () => {
  const without = (left: string) => joinRedirects(release, { keep: ({ id }) => id !== left });
  const { redirects, unitRedirects } = without(`${WARDENS}.vigil`);
  assert.deepEqual([Object.keys(redirects), unitRedirects], [["unit:ember.old-wardens", "ember.old-wardens", "other-source.old-wardens"], {}]);
  assert.deepEqual(without(`${CHAMPION}.relic`).unitRedirects["ember.split-rule"], { [WARDENS]: `ability:${WARDENS}.vigil` });
});
