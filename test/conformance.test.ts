import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { referenceImplementation, suiteErrors } from "../src/conformance/reference.ts";
import { runConformance, type Suite } from "../src/conformance/suite.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const input = (line: string) => `${root}data/${line}/rule-summaries`;
const suite = (line: string): Suite => JSON.parse(readFileSync(`${root}conformance/${line}.json`, "utf8"));
const names = (outcomes: { name: string }[]) => outcomes.map(({ name }) => name).sort();

// A line with roster definitions has the data every fixture kind reads.
const lines = readdirSync(`${root}data`).filter((line) => existsSync(`${input(line)}/records/rosters`));

test("every rules line with roster definitions has a conformance suite", () => {
  assert.deepEqual(readdirSync(`${root}conformance`).sort(), [...lines.map((line) => `${line}.json`), "README.md"].sort());
});

for (const line of lines) {
  test(`VS Data's own code passes the ${line} conformance suite`, () => {
    const value = suite(line);
    assert.deepEqual(suiteErrors(value, line, input(line)), []);
    assert.deepEqual([...new Set(value.fixtures.map(({ kind }) => kind))].sort(), ["points", "redirect", "roster"]);
  });
}

test("a wrong expectation of each kind fails, and only that", () => {
  const wrong = suite("mfm-1-7");
  const change = <K extends Suite["fixtures"][number]["kind"]>(kind: K, name: string, edit: (fixture: Extract<Suite["fixtures"][number], { kind: K }>) => void) => {
    const fixture = wrong.fixtures.find((f) => f.kind === kind && f.name === name);
    assert.ok(fixture, name);
    edit(fixture as never);
  };
  change("roster", "No Detachment", (f) => { f.expect.problems[0]!.code = "detachment-group"; });
  change("roster", "Two warlords", (f) => { f.expect.problems[0]!.unit = 2; });
  change("points", "Priced wargear", (f) => { f.expect = { points: 6 }; });
  change("points", "A size the unit does not come in", (f) => { f.expect = { miss: "no-tier" }; });
  change("redirect", "A unit replaced by one other", (f) => { f.expect.ids = ["space-marines.sicaran-battle-tank"]; });
  change("redirect", "A unit under another project's ID", (f) => { f.expect.status = "current"; });
  const report = runConformance(wrong, referenceImplementation(input("mfm-1-7")));
  assert.deepEqual(names(report.failed), ["A size the unit does not come in", "A unit replaced by one other", "A unit under another project's ID", "No Detachment", "Priced wargear", "Two warlords"]);
  assert.equal(report.passed.length, wrong.fixtures.length - 6);
});

test("a suite of another line or rules version, or with a repeated name, does not ship", () => {
  const value = suite("mfm-1-7");
  value.rulesVersion.update = "MFM 0.0";
  value.fixtures.push(value.fixtures[0]!);
  assert.deepEqual(suiteErrors(value, "mfm-1-6", input("mfm-1-7")), [
    "/line must be mfm-1-6",
    "/rulesVersion must be 11th MFM 1.7",
    `"${value.fixtures[0]!.name}" names more than one fixture`,
  ]);
});

const synthetic = (fixtures: unknown[]) => ({ formatVersion: 1, kind: "conformance-suite", line: "synthetic", rulesVersion: { edition: "synthetic", update: "1" }, fixtures }) as Suite;
const price = { kind: "points", name: "price", snapshot: "s", ref: { kind: "detachment", faction: "f", detachment: "d" }, expect: { points: 2 } };
const absentPrice = { ...price, name: "no price", expect: { miss: "unknown-detachment" } };
const illegal = { kind: "roster", name: "illegal", points: "s", roster: { faction: "f", units: [] }, expect: { legal: false, problems: [{ code: "unit-size", unit: 1 }, { code: "detachment-count" }] } };
const moved = { kind: "redirect", name: "moved", ref: { kind: "unit", id: "a" }, expect: { status: "retired", ids: ["b", "c"] } };

test("a fixture the app does not answer, and a kind this package does not know, are skipped", () => {
  const report = runConformance(synthetic([price, absentPrice, illegal, { kind: "terrain", name: "later" }]), {
    points: ({ name }) => (name === "price" ? { points: 2 } : undefined),
  });
  assert.deepEqual(names(report.passed), ["price"]);
  assert.deepEqual(report.skipped, [{ kind: "points", name: "no price" }, { kind: "roster", name: "illegal" }, { kind: "terrain", name: "later" }]);
});

test("a field a later release adds to a fixture changes no result", () => {
  const later = [price, illegal, moved].map((fixture) => ({ ...fixture, note: "later", expect: { ...fixture.expect, note: "later" } }));
  const report = runConformance(synthetic(later), {
    points: () => ({ points: 2 }),
    roster: () => ({ legal: false, problems: [{ code: "detachment-count" }, { code: "unit-size", unit: 1 }] }),
    redirect: () => ({ status: "retired", ids: ["b", "c"] }),
  });
  assert.equal(report.passed.length, 3);
});

test("an app is held only to what it answers, in any order", () => {
  const fixtures = synthetic([absentPrice, illegal, moved]);
  const loose = runConformance(fixtures, { points: () => ({}), roster: () => ({ legal: false }), redirect: () => ({ ids: ["c", "b"] }) });
  assert.equal(loose.failed.length, 0);
  const exact = runConformance(fixtures, {
    points: () => ({ miss: "unknown-detachment" }),
    roster: () => ({ legal: false, problems: [{ code: "detachment-count" }, { code: "unit-size", unit: 1 }] }),
    redirect: () => ({ status: "retired", ids: ["b", "c"] }),
  });
  assert.equal(exact.failed.length, 0);
  const wrong = runConformance(fixtures, { points: () => ({ points: 0 }), roster: () => ({ legal: true }), redirect: () => ({ ids: ["b"] }) });
  assert.deepEqual(names(wrong.failed), ["illegal", "moved", "no price"]);
});

test("a price the release has must be answered", () => {
  assert.deepEqual(runConformance(synthetic([price]), { points: () => ({}) }).failed, [{ kind: "points", name: "price", expected: { points: 2 }, actual: { miss: "none" } }]);
});

test("a suite in another format version is refused", () => {
  assert.throws(() => runConformance({ ...synthetic([]), formatVersion: 2 } as never, {}), /format version 1, not 2/);
});
