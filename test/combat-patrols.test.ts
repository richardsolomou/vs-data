import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { buildCatalogueRelease } from "../src/catalogue-releases/catalogue.ts";
import { patrolRuleErrors, validatePatrol } from "../src/combat-patrols/patrol.ts";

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

test("a stat line states each characteristic or gives a gap for it", () => {
  assert.deepEqual(sheets((v) => { delete v.units[0].models[0].profile.save; }), ["/units/0/models/0/profile has no save and no gap for it"]);
  assert.deepEqual(sheets((v) => { delete v.units[0].models[0].profile.save; v.units[0].models[0].profile.gaps = [{ field: "save", reason: "unrepresentable" }]; }), []);
  assert.deepEqual(sheets((v) => { v.units[1].weapons[0].profiles[0].gaps = [{ field: "damage", reason: "unrepresentable" }]; }), ["/units/1/weapons/0/profiles/0 states damage and also a gap for it"]);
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
  assert.deepEqual(checked((v) => { v.rules.push(ref("lost")); }), ["/rules/6 names patrol-rule:lost, which has no record"]);
  assert.deepEqual(checked((v) => { v.rules.pop(); }), ['/rules has no record of the stratagem "Fall Back"']);
  assert.deepEqual(checked((v) => { v.enhancements[0].id = "other"; v.enhancements[1].id = "grudge"; }), ['/rules has steady for the enhancement "Steady Hand", whose ID is other']);
  assert.deepEqual(checked((v) => { v.stratagems = ["Hold", "Push"]; }), ['/rules has the stratagem "Fall Back", which the patrol does not list']);
});

const fixtures = fileURLToPath(new URL("../fixtures/catalogue-releases/1.0", import.meta.url));
const source = { title: "Synthetic catalogue source", page: "1" };
const id = "synthetic.vanguard";

// A release input holding a Detachment and its patrol, as `change` leaves the patrol's record and identity entry.
function build(change: (record: any, entry: any) => void = () => {}, { detachment = true, rule = false } = {}) {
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
    value.categories.push({ name: "combat-patrols", status: "included", kinds: ["combat-patrol", "patrol-rule"], sources: [source] });
    value.categories.push({ name: "synthetic-rosters", status: detachment ? "included" : "retained", kinds: ["detachment"], sources: [detachment ? source : { ...source, revision: "1" }] });
  });
  edit("identity.json", (value) => value.entries.push({ kind: "detachment", id, name: "Vanguard" }, entry));
  mkdirSync(join(dir, "records", "combat-patrols"));
  writeFileSync(join(dir, "records", "combat-patrols", "vanguard.json"), JSON.stringify(patrolRecord));
  if (rule) {
    edit("identity.json", (value) => value.entries.push({ kind: "patrol-rule", id: `${id}.aim`, name: "Take Aim" }));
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
  const conversion = (record: any) => { record.data.units[0].weapons = [{ name: "Blade", profiles: [{ range: "melee", attacks: 1, skill: 3, strength: 4, armourPenetration: 0, damage: 1, keywords: ["CONVERSION"], keywordRules: { CONVERSION: "conversion-12" } }] }]; };
  assert.deepEqual(refused(conversion), [`identity.json: combat-patrol:${id} must reference weapon-ability:conversion-12`]);
  const chosen = (record: any) => { record.data.enhancements = [{ id: `${id}.steady-hand`, name: "Steady Hand" }]; };
  assert.deepEqual(refused(chosen), [`records/combat-patrols/vanguard.json: Enhancement "Steady Hand" has the ID ${id}.steady-hand, which no current patrol-rule entry of that name has`]);
  assert.deepEqual(refused(() => {}, { detachment: false }), [`records/combat-patrols/vanguard.json: missing detachment "${id}"`]);
});

test("a release holds a patrol rule only where a patrol names and references it", () => {
  const aim = { kind: "patrol-rule", id: `${id}.aim` };
  const refused = (change?: (record: any, entry: any) => void) => {
    const result = build(change, { rule: true });
    return result.ok ? [] : result.errors;
  };
  const named = (record: any) => { record.data.units[1].abilities = [aim]; };
  assert.deepEqual(refused(), ["records/combat-patrols/aim.json: no Combat Patrol names this rule"]);
  assert.deepEqual(refused(named), [`identity.json: combat-patrol:${id} must reference patrol-rule:${id}.aim`]);
  assert.deepEqual(refused((record, entry) => { named(record); entry.references.push(aim); }), []);
});
