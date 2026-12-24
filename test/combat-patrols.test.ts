import assert from "node:assert/strict";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { buildCatalogueRelease } from "../src/catalogue-releases/catalogue.ts";
import { validatePatrol } from "../src/combat-patrols/patrol.ts";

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

test("a patrol has at most one default Enhancement", () => {
  assert.deepEqual(errors((v) => { v.enhancements[1].default = true; }), ["/enhancements has more than one default"]);
});

const fixtures = fileURLToPath(new URL("../fixtures/catalogue-releases/1.0", import.meta.url));
const source = { title: "Synthetic catalogue source", page: "1" };
const id = "synthetic.vanguard";

// A release input holding a Detachment and its patrol, as `change` leaves the patrol's record and identity entry.
function build(change: (record: any, entry: any) => void = () => {}, { detachment = true } = {}) {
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
    value.categories.push({ name: "combat-patrols", status: "included", kinds: ["combat-patrol"], sources: [source] });
    value.categories.push({ name: "synthetic-rosters", status: detachment ? "included" : "retained", kinds: ["detachment"], sources: [detachment ? source : { ...source, revision: "1" }] });
  });
  edit("identity.json", (value) => value.entries.push({ kind: "detachment", id, name: "Vanguard" }, entry));
  mkdirSync(join(dir, "records", "combat-patrols"));
  writeFileSync(join(dir, "records", "combat-patrols", "vanguard.json"), JSON.stringify(patrolRecord));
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
