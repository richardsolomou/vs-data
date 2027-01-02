import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Ref } from "../src/catalogue-identity/resolve.ts";
import { buildCatalogueRelease } from "../src/catalogue-releases/catalogue.ts";
import { writeRelease, type ReleaseFiles } from "../src/releases/release.ts";

const source = { title: "Synthetic Iron Choir cards", page: "1" };
const rulesVersion = { edition: "synthetic", update: "1.0" };
const commit = "0123456789abcdef0123456789abcdef01234567";

function build(
  t: { after(fn: () => void): void },
  { previous, field = "weapon", label = "Aether Lance", changedGear = false, foreign = false,
    restricted = false, addressedTarget = false, reachesAttached = false, lostWeaponAbility = "Rapid Fire",
    weaponAbility = "Sustained Hits D3", weaponHas = "Anti", weaponLacks = "Ignores Cover: Non-Monster/Vehicle",
    selectsOther = false, enhancement = false, effect = {}, weaponAbilities, acceptance }: {
    previous?: ReleaseFiles; field?: "weapon" | "excludedWeapons"; label?: string; changedGear?: boolean; foreign?: boolean;
    restricted?: boolean; addressedTarget?: boolean; reachesAttached?: boolean; lostWeaponAbility?: string;
    weaponAbility?: string; weaponHas?: string; weaponLacks?: string; acceptance?: object; selectsOther?: boolean;
    enhancement?: boolean; effect?: { role?: "defender"; attackerKeywords?: string[]; bearerOnly?: true };
    weaponAbilities?: { unresolved: string } | { ability: string; to: string; attacks: string[] }[];
  } = {},
) {
  const dir = mkdtempSync(join(tmpdir(), "vs-data-weapon-rules-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const write = (path: string, value: unknown) => writeFileSync(join(dir, path), JSON.stringify(value));
  const entries: (Ref & { name: string; references?: Ref[] })[] = [];
  mkdirSync(join(dir, "records", "test"), { recursive: true });
  const put = (kind: string, id: string, name: string, data: object, references?: Ref[]) => {
    entries.push({ kind, id, name, ...(references && { references }) });
    write(`records/test/${kind}.${id}.json`, { formatVersion: 1, kind, id, rulesVersion, source, data });
  };
  put("faction", "choir", "Iron Choir", {});
  put("faction", "forge", "Copper Forge", {});
  put("detachment", "choir.sentinels", "Choir Sentinels", { faction: "choir" });
  put("unit", "warden", "Warden", { faction: "choir", sizes: [1], keywords: ["WARDEN"] });
  put("model", "warden.leader", "Warden", { unit: "warden", min: 1, max: 1, wargear: { "warden.lance": 1 } });
  put("wargear", "warden.lance", "Aether Lance", {});
  put("weapon-profile", "warden.focused", "focused", { unit: "warden", wargear: "warden.lance", range: 24 });
  put("weapon-profile", "warden.diffuse", "diffuse", { unit: "warden", wargear: "warden.lance", range: 24 });
  put("unit", "retinue", "Retinue", { faction: foreign ? "forge" : "choir", sizes: [enhancement ? 2 : 1], keywords: ["RETINUE"] });
  put("model", "retinue.guard", "Guard", { unit: "retinue", min: 1, max: 1, wargear: {} });
  put("roster-option", "retinue.weapon", "Weapon", {
    unit: "retinue", carrier: "retinue.guard", choices: ["retinue.lance"], choose: { min: 0, max: 1 },
    ...(restricted ? { requires: { factions: ["forge"] } } : {}),
  });
  put("wargear", "retinue.lance", changedGear ? "Light Spear" : "Aether Lance", {});
  put("weapon-profile", "retinue.burst", "Burst discharge", { unit: "retinue", wargear: "retinue.lance", range: 12 });
  put("attachment", "warden", "Warden joins Retinue", { unit: "warden", leads: ["retinue"] });
  if (enhancement) {
    put("model", "retinue.champion", "Champion", { unit: "retinue", min: 1, max: 1, wargear: {}, keywords: ["CHARACTER"] });
    put("enhancement", "lance-drill", "Lance Drill", { detachment: "choir.sentinels", eligibility: { anyOf: [{ unit: "retinue" }] } });
  }
  const applies = {
    ...(reachesAttached && { reachesAttached: true }),
    ...(selectsOther && { selectsOther: true }),
    ...(addressedTarget && { target: { anyOf: [["RETINUE"]] } }),
  };
  put("ability", "lance-drill", "Lance Drill", {
    facts: { fields: { weaponAbilities, combat: {
      applies,
      readings: [{ shown: { choices: [{ effects: [{
        role: "attacker", attacks: ["ranged"], [field]: field === "weapon" ? label : [label],
        lostWeaponAbility, weaponAbility, weaponHas, weaponLacks, ...effect,
      }] }] } }],
    } } },
  }, reachesAttached || selectsOther || effect.role === "defender"
    ? [{ kind: "unit", id: "warden" }]
    : [{ kind: "detachment", id: "choir.sentinels" }]);
  write("identity.json", { formatVersion: 1, rulesVersion, revision: previous ? 2 : 1, entries });
  write("categories.json", {
    formatVersion: 1,
    categories: [{ name: "test", status: "included", kinds: [...new Set(entries.map(({ kind }) => kind))], sources: [source] }],
  });
  if (acceptance) write("changed-weapon-matches.json", { formatVersion: 1, accepted: [acceptance] });
  return buildCatalogueRelease(dir, { commit, release: previous ? "1.1.0" : "1.0.0", previous });
}

test("release validation accepts a printed mode or its linked wargear and rejects a different weapon name", (t) => {
  assert.ok(build(t, { label: "Aether Lance" }).ok);
  assert.ok(build(t, { label: "aether lance – focused" }).ok);
  assert.equal(build(t, { label: "focused" }).ok, false);
  const misses = build(t, { label: "Aether" });
  assert.deepEqual(misses, { ok: false, errors: ['weapon rules: ability:lance-drill weapon "Aether" has no eligible weapon profile'] });
});

test("an exclusion must resolve in the eligible target and army, including its optional gear", (t) => {
  const field = "excludedWeapons";
  const label = "Burst discharge";
  assert.ok(build(t, { field, label }).ok);
  for (const constraint of [{ foreign: true }, { restricted: true }]) {
    assert.deepEqual(build(t, { field, label, ...constraint }), {
      ok: false,
      errors: ['weapon rules: ability:lance-drill excludedWeapons "Burst discharge" has no eligible weapon profile'],
    });
  }
  assert.equal(build(t, { label: "Aether Lance - focused", addressedTarget: true }).ok, false);
  assert.ok(build(t, { label, addressedTarget: true }).ok);
  assert.ok(build(t, { label, reachesAttached: true }).ok);
});

test("release validation checks keyword grants, removals and both predicate fields", (t) => {
  assert.ok(build(t).ok);
  assert.ok(build(t, { weaponAbility: "Supa-Hazardous", weaponHas: "Psychic Assassin" }).ok);
  const result = build(t, {
    weaponAbility: "Sustained Hits", lostWeaponAbility: "Heavy 2", weaponHas: "Anti-X 9+", weaponLacks: "Melta zero",
  });
  assert.equal(result.ok, false);
  if (!result.ok) assert.equal(result.errors.filter((error) => error.endsWith("is an unknown weapon keyword")).length, 4);
  assert.ok(build(t, { weaponAbilities: { unresolved: "No supported reading" } }).ok);
  assert.equal(build(t, { weaponAbilities: [{ ability: "Heavy 2", to: "own-unit", attacks: ["ranged"] }] }).ok, false);
});

test("the selector uses the eligible bearer, selected friendly unit or opposing attacker", (t) => {
  const label = "Burst discharge";
  assert.ok(build(t, { label, enhancement: true }).ok);
  assert.equal(build(t, { label, enhancement: true, effect: { bearerOnly: true } }).ok, false);
  assert.ok(build(t, { label, selectsOther: true }).ok);
  assert.equal(build(t, { label: "Aether Lance - focused", selectsOther: true }).ok, false);
  assert.ok(build(t, { label, foreign: true, effect: { role: "defender", attackerKeywords: ["RETINUE"] } }).ok);
  assert.equal(build(t, { label, foreign: true, effect: { role: "defender", attackerKeywords: ["WARDEN"] } }).ok, false);
});

test("a partial match-set change needs an exact review for the previous release", (t) => {
  const before = build(t);
  if (!before.ok) assert.fail(before.errors.join("\n"));
  const options = { previous: before.files, changedGear: true };
  const acceptance = {
    since: "1.0.0", rule: "ability:lance-drill", field: "weapon", term: "AETHER LANCE",
    removed: ["retinue.burst"], added: [], reason: "The Retinue switched to the new spear.",
  };
  const rejected = build(t, options);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.match(rejected.errors.join("\n"), /changes matches.*removed \["retinue\.burst"\]/);
  assert.equal(build(t, { ...options, acceptance: { ...acceptance, since: "0.9.0" } }).ok, false);
  assert.equal(build(t, { ...options, acceptance: { ...acceptance, removed: ["warden.diffuse"] } }).ok, false);
  assert.equal(build(t, { ...options, acceptance: { ...acceptance, reason: " " } }).ok, false);
  assert.equal(build(t, { previous: before.files, acceptance }).ok, false);
  const reviewed = build(t, { ...options, acceptance });
  assert.ok(reviewed.ok);
  assert.equal(reviewed.files.has("changed-weapon-matches.json"), false);
});

test("the release CLI requires the preceding tag's archive for a tracked release line", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "vs-data-release-history-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const cwd = join(dir, "repo");
  const input = join(cwd, "data", "synthetic", "rule-summaries");
  mkdirSync(input, { recursive: true });
  cpSync(fileURLToPath(new URL("../fixtures/catalogue-releases/1.0", import.meta.url)), input, { recursive: true });
  const git = (...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
  const commitInput = () => {
    git("add", "data");
    git("-c", "user.name=Release Test", "-c", "user.email=release@example.test", "-c", "commit.gpgsign=false", "commit", "-m", "Record synthetic release");
  };
  git("init");
  commitInput();
  const cli = fileURLToPath(new URL("../src/catalogue-releases/cli.ts", import.meta.url));
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: "utf8" });
  const previous = join(dir, "first");
  assert.match(run("build", input, previous, "1.0.0").stderr, /use --first-release/);
  const first = run("build", input, previous, "1.0.0", "--first-release");
  assert.equal(first.status, 0, first.stderr);
  git("update-ref", "refs/tags/rules-synthetic-v1.0.0", "HEAD");
  const taggedCommit = git("rev-parse", "HEAD").toString().trim();
  const identityPath = join(input, "identity.json");
  const identity = JSON.parse(readFileSync(identityPath, "utf8"));
  identity.revision++;
  writeFileSync(identityPath, JSON.stringify(identity));
  commitInput();
  const out = join(dir, "next");
  const withoutPrevious = run("build", input, out, "1.1.0");
  assert.equal(withoutPrevious.status, 1);
  assert.match(withoutPrevious.stderr, /supply the unpacked release for rules-synthetic-v1.0.0/);
  assert.equal(run("build", input, out, "1.1.0", "--first-release").status, 1);
  const wrongPrevious = join(dir, "wrong-revision");
  const wrong = buildCatalogueRelease(input, { release: "1.0.0", commit: taggedCommit });
  if (!wrong.ok) assert.fail(wrong.errors.join("\n"));
  writeRelease(wrongPrevious, wrong.files);
  assert.match(run("build", input, out, "1.1.0", wrongPrevious).stderr, /supply the unpacked release for rules-synthetic-v1.0.0/);
  const next = run("build", input, out, "1.1.0", previous);
  assert.equal(next.status, 0, next.stderr);
});
