import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { buildCatalogueRelease } from "../src/catalogue-releases/catalogue.ts";
import { patrolRuleErrors, validatePatrol } from "../src/combat-patrols/patrol.ts";
import type { WeaponMechanic } from "../src/datasheet-profiles/profiles.ts";

const patrol = (): any => ({
  units: [
    { id: "synthetic.vanguard.captain", name: "Vanguard Captain", warlord: true, models: [{ name: "Captain", count: 1, wargear: [{ name: "Blade", count: 1 }] }] },
    { id: "synthetic.vanguard.squad", name: "Vanguard Squad", models: [{ name: "Trooper", count: 4, wargear: [{ name: "Rifle", count: 1 }] }] },
    { id: "synthetic.vanguard.squad-2", name: "Vanguard Squad", models: [{ name: "Trooper", count: 4, wargear: [] }] },
  ],
  enhancements: [{ name: "Steady Hand", default: true }, { name: "Old Grudge" }],
  stratagems: ["Hold", "Push", "Fall Back"],
});
const errors = (change: (value: any) => void): string[] => {
  const value = patrol();
  change(value);
  const result = validatePatrol(value);
  return result.ok ? [] : result.errors;
};

test("a patrol may field two units of one name", () => assert.deepEqual(errors(() => {}), []));

test("a patrol has one Warlord unit", () => {
  assert.deepEqual(errors((v) => { delete v.units[0].warlord; }), ["/units has 0 Warlord units, not one"]);
  assert.deepEqual(errors((v) => { v.units[1].warlord = true; }), ["/units has 2 Warlord units, not one"]);
});

test("a patrol repeats no unit ID, model, wargear or Enhancement", () => {
  assert.deepEqual(errors((v) => { v.units[2].id = v.units[1].id; }), ['/units/2 repeats "synthetic.vanguard.squad"']);
  assert.deepEqual(errors((v) => { v.units[1].models.push(v.units[1].models[0]); }), ['/units/1/models/1 repeats "Trooper"']);
  assert.deepEqual(errors((v) => { v.units[0].models[0].wargear.push({ name: "Blade", count: 2 }); }), ['/units/0/models/0/wargear/1 repeats "Blade"']);
  assert.deepEqual(errors((v) => { v.enhancements[1].name = "Steady Hand"; }), ['/enhancements/1 repeats "Steady Hand"']);
});

// The first two units with their datasheets, as `change` leaves the patrol.
const sheets = (change: (value: any) => void = () => {}): string[] =>
  errors((v) => {
    const profile = () => ({ movement: 6, toughness: 4, save: 3, wounds: 2, leadership: 6, objectiveControl: 1, baseSize: { diameter: 32 } });
    const line = (range: number | "melee") => ({ range, attacks: 2, skill: 3, strength: 4, armourPenetration: 0, damage: 1 });
    const [captain, squad] = v.units;
    Object.assign(captain, { keywords: ["INFANTRY"], coreAbilities: [{ ability: "leader" }], leads: [squad.id], weapons: [{ name: "Blade", profiles: [{ name: "Blade", ...line(12) }, { name: "Blade", ...line("melee") }] }] });
    captain.models[0].profile = profile();
    Object.assign(squad, { keywords: ["INFANTRY"], coreAbilities: [], weapons: [{ name: "Rifle", profiles: [{ ...line(24), keywords: ["CONVERSION"], keywordRules: { CONVERSION: "conversion-12" } }] }] });
    squad.models[0].profile = profile();
    change(v);
  });

test("a patrol's Enhancements all have an ID or none has, and name the patrol's own units", () => {
  const ids = (change: (enhancements: any[]) => void = () => {}) => errors((v) => { v.enhancements.forEach((e: any, i: number) => Object.assign(e, { id: `synthetic.vanguard.${i}`, units: ["synthetic.vanguard.captain"] })); change(v.enhancements); });
  assert.deepEqual(ids(), []);
  assert.deepEqual(ids((e) => { delete e[1].id; }), ["/enhancements has an ID for 1 of 2"]);
  assert.deepEqual(ids((e) => { e[1].id = e[0].id; }), ['/enhancements IDs/1 repeats "synthetic.vanguard.0"']);
  assert.deepEqual(ids((e) => { e[0].units = ["synthetic.other"]; }), ["/enhancements/0/units names synthetic.other, which is no unit of the patrol"]);
});

test("a patrol's units may carry their datasheets", () => assert.deepEqual(sheets(), []));

test("a patrol transport's term arrays align with its printed selectors and exceptions", () => {
  const found = (selectorTerms: string[][], exceptTerms: string[][]) => sheets((v) => {
    v.units[0].transport = {
      capacity: {
        loads: [[{ limit: 6, count: "models", selectors: ["GUARD INFANTRY"], selectorTerms }]],
        excluded: [{ selectors: ["CHARACTER"], except: ["CAPTAIN"], exceptTerms }],
      },
    };
  });
  assert.deepEqual(found([["GUARD", "INFANTRY"]], [["CAPTAIN"]]), []);
  assert.deepEqual(found([["GUARD"], ["INFANTRY"]], [["CAPTAIN"], ["OFFICER"]]), [
    "/units/0/transport/capacity needs one keyword set per typed capacity selector",
    "/units/0/transport/capacity needs one keyword set per typed capacity exception",
  ]);
});

test("patrol Damaged slots use the patrol's own rules", () => {
  assert.deepEqual(sheets((v) => { v.units[0].coreAbilities = [{ ability: "damaged", wounds: 4 }]; }), []);
  const found = sheets((v) => {
    v.units[0].coreAbilities = [{ ability: "damaged", wounds: 4, record: { kind: "ability", id: "synthetic.damaged" } }];
  });
  assert.ok(found.some((error) => error.startsWith("/units/0/coreAbilities/0")), found.join("\n"));
});

test("a stat line states each characteristic or gives a gap for it", () => {
  assert.deepEqual(sheets((v) => { delete v.units[0].models[0].profile.save; }), ["/units/0/models/0/profile has no save and no gap for it"]);
  assert.deepEqual(sheets((v) => { delete v.units[0].models[0].profile.save; v.units[0].models[0].profile.gaps = [{ field: "save", reason: "unrepresentable" }]; }), []);
  assert.deepEqual(sheets((v) => { v.units[1].weapons[0].profiles[0].gaps = [{ field: "damage", reason: "unrepresentable" }]; }), ["/units/1/weapons/0/profiles/0 states damage and also a gap for it"]);
  assert.deepEqual(sheets((v) => { v.units[0].models[0].profile.gaps = [{ field: "luck", reason: "no-source" }]; }), ["/units/0/models/0/profile has a gap for unknown field luck"]);
  assert.deepEqual(sheets((v) => { v.units[0].models[0].profile.invulnerableSave = [{ roll: 4, against: "melee" }, { roll: 5, against: "melee" }]; }), ["/units/0/models/0/profile has more than one invulnerable save against melee attacks"]);
  assert.deepEqual(sheets((v) => { v.units[1].gaps = [{ field: "save", reason: "no-source" }]; }), ["/units/1 has a gap for unknown field save"]);
  assert.deepEqual(sheets((v) => { v.units[1].models.push({ name: "Sergeant", count: 1, wargear: [] }); }), ["/units/1/models has a profile for 1 of 2 models"]);
});

test("a patrol weapon is one its models have, and tells its profiles apart", () => {
  assert.deepEqual(sheets((v) => { v.units[1].weapons[0].name = "Pistol"; }), ['/units/1/weapons/0 is "Pistol", which no model of the unit has']);
  assert.deepEqual(sheets((v) => { v.units[0].weapons[0].profiles[1].range = 24; }), ["/units/0/weapons/0 has several profiles, so each needs a name no other ranged or melee one has"]);
});

test("a Leader joins only another unit of its patrol, and a model repeats no keyword of its unit", () => {
  assert.deepEqual(sheets((v) => { v.units[0].leads = ["synthetic.vanguard.captain"]; }), ["/units/0/leads names synthetic.vanguard.captain, which is no other unit of the patrol"]);
  assert.deepEqual(sheets((v) => { v.units[0].leads = ["synthetic.other"]; }), ["/units/0/leads names synthetic.other, which is no other unit of the patrol"]);
  assert.deepEqual(sheets((v) => { v.units[0].models[0].keywords = ["INFANTRY"]; }), ["/units/0/models/0/keywords repeats the unit's INFANTRY"]);
});

test("a patrol has at most one default Enhancement", () => {
  assert.deepEqual(errors((v) => { v.enhancements[1].default = true; }), ["/enhancements has more than one default"]);
});

test("a patrol's rules are the ones it lists, each where its type belongs", () => {
  const rules: Record<string, { name: string; ruleType: string }> = Object.fromEntries(
    [["army", "Drill", "army-rule"], ["steady", "Steady Hand", "enhancement"], ["grudge", "Old Grudge", "enhancement"], ["hold", "Hold", "stratagem"], ["push", "Push", "stratagem"], ["back", "Fall Back", "stratagem"], ["aim", "Take Aim", "unit-ability"]].map(([id, name, ruleType]) => [id!, { name: name!, ruleType: ruleType! }]),
  );
  const ref = (id: string) => ({ kind: "patrol-rule" as const, id });
  const checked = (change: (value: any) => void = () => {}) => {
    const value = patrol();
    value.rules = ["army", "steady", "grudge", "hold", "push", "back"].map(ref);
    value.units[1].abilities = [ref("aim")];
    change(value);
    const result = validatePatrol(value);
    if (!result.ok) assert.fail(result.errors.join("\n"));
    return patrolRuleErrors(result.patrol, ({ id }) => rules[id]);
  };
  assert.deepEqual(checked(), []);
  assert.deepEqual(checked((v) => { v.units[1].abilities = [ref("army")]; }), ["/units/1/abilities/0 names patrol-rule:army, a rule of type army-rule"]);
  assert.deepEqual(checked((v) => { v.rules.push(ref("aim")); }), ["/rules/6 names patrol-rule:aim, a rule of type unit-ability"]);
  rules.keyword = { name: "Lethal Hits", ruleType: "weapon-ability" };
  assert.deepEqual(checked((v) => { v.rules.push({ kind: "ability", id: "keyword" }); }), ["/rules/6 names ability:keyword, a rule of type weapon-ability"]);
  assert.deepEqual(checked((v) => { v.rules.push(ref("lost")); }), ["/rules/6 names patrol-rule:lost, which has no record"]);
  assert.deepEqual(checked((v) => { v.rules.pop(); }), ['/rules has no record of the stratagem "Fall Back"']);
  assert.deepEqual(checked((v) => { v.enhancements[0].id = "other"; v.enhancements[1].id = "grudge"; }), ['/rules has patrol-rule:steady for the enhancement "Steady Hand", whose ID is other']);
  assert.deepEqual(checked((v) => { v.stratagems = ["Hold", "Push"]; }), ['/rules has the stratagem "Fall Back", which the patrol does not list']);
});

const fixtures = fileURLToPath(new URL("../fixtures/catalogue-releases/1.0", import.meta.url));
const source = { title: "Synthetic catalogue source", page: "1" };
const id = "synthetic.vanguard";

// A release input holding a Detachment and its patrol, as `change` leaves the patrol's record and identity entry.
function build(change: (record: any, entry: any) => void = () => {}, { detachment = true, rule = false, entries = [] as object[] } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "combat-patrols-test-"));
  test.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(fixtures, dir, { recursive: true });
  const edit = (name: string, apply: (value: any) => void) => {
    const value = JSON.parse(readFileSync(join(dir, name), "utf8"));
    apply(value);
    writeFileSync(join(dir, name), JSON.stringify(value));
  };
  const record = (kind: string, data: object): any => ({ formatVersion: 1, kind, id, rulesVersion: { edition: "synthetic", update: "1.0" }, source, data });
  const patrolRecord = record("combat-patrol", patrol());
  const entry: any = { kind: "combat-patrol", id, name: "Vanguard", references: [{ kind: "detachment", id }] };
  change(patrolRecord, entry);
  edit("categories.json", (value) => {
    value.categories.find(({ name }: { name: string }) => name === "mechanics").kinds.push("weapon-ability");
    value.categories.push({ name: "combat-patrols", status: "included", kinds: ["combat-patrol", "patrol-rule"], sources: [source] });
    value.categories.push({ name: "synthetic-rosters", status: detachment ? "included" : "retained", kinds: ["detachment"], sources: [detachment ? source : { ...source, revision: "1" }] });
  });
  edit("identity.json", (value) => value.entries.push({ kind: "detachment", id, name: "Vanguard" }, entry, ...entries));
  mkdirSync(join(dir, "records", "combat-patrols"));
  writeFileSync(join(dir, "records", "combat-patrols", "vanguard.json"), JSON.stringify(patrolRecord));
  if (rule) {
    const data = { ruleType: "unit-ability", summary: "This unit gets +1 to Hit.", citations: [{ type: "publisher", title: "Synthetic", url: "https://example.com/rules" }] };
    writeFileSync(join(dir, "records", "combat-patrols", "aim.json"), JSON.stringify({ ...record("patrol-rule", data), id: `${id}.aim` }));
  }
  if (detachment) {
    mkdirSync(join(dir, "records", "synthetic-rosters"));
    writeFileSync(join(dir, "records", "synthetic-rosters", "vanguard.json"), JSON.stringify(record("detachment", { formatVersion: 2, faction: "synthetic" })));
  }
  return buildCatalogueRelease(dir, { release: "0.2.0", commit: "0123456789abcdef0123456789abcdef01234567" });
}

test("a release publishes a patrol and its schema", () => {
  const result = build();
  if (!result.ok) assert.fail(result.errors.join("\n"));
  assert.ok(result.files.has(`records/combat-patrols/combat-patrol/${id}.json`));
  assert.ok(result.files.has("schema/combat-patrols/combat-patrol.v1.schema.json"));
});

test("a release refuses a patrol that fails validation or doesn't join its Detachment", () => {
  const refused = (...args: Parameters<typeof build>) => {
    const result = build(...args);
    return result.ok ? [] : result.errors;
  };
  assert.deepEqual(refused((record) => { record.data.stratagems = []; }), ["records/combat-patrols/vanguard.json: /stratagems must NOT have fewer than 1 items"]);
  assert.deepEqual(refused((_, entry) => { delete entry.references; }), [`identity.json: combat-patrol:${id} must reference the same-ID detachment`]);
  assert.deepEqual(refused(() => {}, { detachment: false }), [`records/combat-patrols/vanguard.json: missing detachment "${id}"`]);
});

test("a release holds a patrol rule only where a patrol names and references it", () => {
  const aim = { kind: "patrol-rule", id: `${id}.aim` };
  const refused = (change?: (record: any, entry: any) => void, entries: object[] = [{ ...aim, name: "Take Aim" }]) => {
    const result = build(change, { rule: true, entries });
    return result.ok ? [] : result.errors;
  };
  const named = (record: any) => { record.data.units[1].abilities = [aim]; };
  assert.deepEqual(refused(), ["records/combat-patrols/aim.json: no Combat Patrol names this rule"]);
  assert.deepEqual(refused(named), [`identity.json: combat-patrol:${id} must reference patrol-rule:${id}.aim`]);
  assert.deepEqual(refused((record, entry) => { named(record); entry.references.push(aim); }), []);
  // A rule whose identity entry was forgotten is an error to list, not a crash, and a patrol that can't be read hides which rules it names.
  assert.ok(refused(named, []).includes("records/combat-patrols/vanguard.json: /units/1/abilities/0 names patrol-rule:synthetic.vanguard.aim, which has no record"));
  assert.deepEqual(refused((record) => { record.data.stratagems = []; }), ["records/combat-patrols/vanguard.json: /stratagems must NOT have fewer than 1 items"]);
});

test("a release takes an Enhancement's ID before its rule has a record, and refuses one the patrol does not hold", () => {
  const rule = { kind: "patrol-rule", id: `${id}.steady-hand`, name: "Steady Hand" };
  const chosen = (record: any, entry: any) => {
    record.data.enhancements = [{ id: rule.id, name: "Steady Hand" }];
    entry.references.push({ kind: rule.kind, id: rule.id });
  };
  const unresolved = (result: ReturnType<typeof build>) => (result.ok ? JSON.parse(result.files.get("manifest.json")!.toString()).categories.find((c: any) => c.name === "combat-patrols").unresolved : result.errors);
  assert.deepEqual(unresolved(build(chosen, { entries: [rule] })), [{ kind: rule.kind, id: rule.id }]);
  const missing = `records/combat-patrols/vanguard.json: Enhancement "Steady Hand" has the ID ${rule.id}, which no current patrol-rule entry of that name has`;
  assert.deepEqual(unresolved(build(chosen, { entries: [{ ...rule, name: "Steadier Hand" }] })), [missing]);
  assert.deepEqual(unresolved(build((record, entry) => { chosen(record, entry); entry.references.pop(); }, { entries: [rule] })), [`identity.json: combat-patrol:${id} must reference patrol-rule:${rule.id}`]);
});

test("a release holds a patrol weapon's keyword to the rule it means, as it does a weapon profile's", () => {
  const abilities = [["conversion-12", "Conversion"], ["conversion-24", "Conversion"], ["lethal-hits", "Lethal Hits"]].map(([ability, name]) => ({ kind: "weapon-ability", id: ability, name }));
  const errorsOf = (keywordRules?: Record<string, string>, referenced = Object.values(keywordRules ?? {})) => {
    const result = build((record, entry) => {
      record.data.units[0].weapons = [{ name: "Blade", profiles: [{ range: "melee", attacks: 1, skill: 3, strength: 4, armourPenetration: 0, damage: 1, keywords: ["CONVERSION"], ...(keywordRules ? { keywordRules } : {}) }] }];
      entry.references.push(...referenced.map((ability) => ({ kind: "weapon-ability", id: ability })));
    }, { entries: abilities });
    return result.ok ? [] : result.errors.filter((e) => !/belongs to/.test(e));
  };
  const at = "records/combat-patrols/vanguard.json: /units/0/weapons/0/profiles/0";
  assert.deepEqual(errorsOf({ CONVERSION: "conversion-12" }), []);
  assert.deepEqual(errorsOf(), [`${at} has keyword CONVERSION, which several weapon-ability records share, without its record in keywordRules`]);
  assert.deepEqual(errorsOf({ CONVERSION: "lethal-hits" }), [`${at} links keyword CONVERSION to weapon-ability:lethal-hits, which has another name`]);
  assert.deepEqual(errorsOf({ CONVERSION: "conversion-12" }, []), [`identity.json: combat-patrol:${id} must reference weapon-ability:conversion-12`]);
});

test("a patrol weapon can carry one mechanic per keyword and references the rules it uses", () => {
  const rule = { kind: "weapon-ability", id: "lethal-hits" };
  const lethalHits = { mechanic: "lethal-hits", rule: rule.id } as const;
  const errorsOf = (mechanics: WeaponMechanic[], linked = true) => {
    const result = build((record, entry) => {
      record.data.units[0].weapons = [{
        name: "Blade",
        profiles: [{ range: "melee", attacks: 1, skill: 3, strength: 4, armourPenetration: 0, damage: 1, keywords: ["LETHAL HITS", "UNREAD"], mechanics }],
      }];
      if (linked) entry.references.push(rule);
    }, { entries: [{ ...rule, name: "Lethal Hits" }] });
    return result.ok ? [] : result.errors;
  };
  const at = "records/combat-patrols/vanguard.json: /units/0/weapons/0/profiles/0";
  assert.deepEqual(errorsOf([lethalHits, { unresolved: true }]), []);
  assert.deepEqual(errorsOf([lethalHits]), [`${at} needs one mechanic per keyword occurrence`]);
  assert.deepEqual(errorsOf([lethalHits, { unresolved: true }], false), [`identity.json: combat-patrol:${id} must reference weapon-ability:lethal-hits`]);
});
