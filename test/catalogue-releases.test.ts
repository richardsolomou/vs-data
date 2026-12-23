import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { buildCatalogueRelease, readCatalogueRelease, verifyCatalogueRelease, type Manifest } from "../src/catalogue-releases/catalogue.ts";
import { validatePack } from "../src/mission-packs/validate.ts";
import { packRelease, writeRelease, type ReleaseFiles } from "../src/releases/release.ts";

const fixtures = fileURLToPath(new URL("../fixtures/catalogue-releases/", import.meta.url));
const COMMIT = "0123456789abcdef0123456789abcdef01234567";

function scratch(): string {
  const dir = mkdtempSync(join(tmpdir(), "catalogue-releases-test-"));
  test.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function input(name: string): string {
  const dir = join(scratch(), name);
  cpSync(join(fixtures, name), dir, { recursive: true });
  return dir;
}

function edit(path: string, change: (value: any) => void): void {
  const value = JSON.parse(readFileSync(path, "utf8"));
  change(value);
  writeFileSync(path, JSON.stringify(value));
}

function build(dir: string, release = "0.2.0", previous?: ReleaseFiles): ReleaseFiles {
  const result = buildCatalogueRelease(dir, { release, commit: COMMIT, previous });
  if (!result.ok) assert.fail(result.errors.join("\n"));
  return result.files;
}

function errors(dir: string, release = "0.2.0", previous?: ReleaseFiles): string[] {
  const result = buildCatalogueRelease(dir, { release, commit: COMMIT, previous });
  return result.ok ? [] : result.errors;
}

function written(files: ReleaseFiles): string {
  const dir = join(scratch(), "release");
  writeRelease(dir, files);
  return dir;
}

// The first release as a consumer reads it back: written, verified, and loaded from disk.
function first(): ReleaseFiles {
  const result = readCatalogueRelease(written(build(input("1.0"))));
  if (!result.ok) assert.fail(result.errors.join("\n"));
  return result.files;
}

const manifest = (files: ReleaseFiles): Manifest => JSON.parse(files.get("manifest.json")!);
const category = (files: ReleaseFiles, name: string) => manifest(files).categories.find((c) => c.name === name)!;
const second = () => build(input("1.1"), "0.3.0", first());
const statuses = (files: ReleaseFiles) => Object.fromEntries(manifest(files).categories.map((c) => [c.name, c.status]));

test("a release with every owned entry recorded reports those categories complete and the rest retained", () => {
  assert.deepEqual(statuses(build(input("1.0"))), {
    mechanics: "retained",
    missions: "complete",
    points: "retained",
    rosters: "complete",
    terrain: "complete",
  });
});

test("retained categories add no files to the release", () => {
  const categories = [...build(input("1.0")).keys()].filter((p) => p.startsWith("records/")).map((p) => p.split("/")[1]);
  assert.deepEqual([...new Set(categories)], ["missions", "rosters", "terrain"]);
});

test("a category names the categories its entries refer to, including retained ones", () => {
  assert.deepEqual(category(build(input("1.0")), "rosters").dependsOn, ["mechanics"]);
});

test("input file names, key order, and formatting do not change the archive", () => {
  const expected = packRelease(build(input("1.0")));
  const dir = input("1.0");
  renameSync(join(dir, "records/rosters/warden-squad.json"), join(dir, "records/rosters/a.json"));
  edit(join(dir, "identity.json"), (value) => value.entries.reverse());
  edit(join(dir, "categories.json"), (value) => value.categories.reverse());
  const path = join(dir, "records/missions/crossfire.json");
  writeFileSync(path, JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(readFileSync(path, "utf8"))).reverse())));
  assert.equal(Buffer.compare(packRelease(build(dir)), expected), 0);
});

test("standard tar unpacks the archive to a release that verifies", () => {
  const dir = join(scratch(), "unpacked");
  mkdirSync(dir);
  const archive = join(dir, "..", "release.tar");
  writeFileSync(archive, packRelease(second()));
  execFileSync("tar", ["-xf", archive, "-C", dir]);
  assert.deepEqual(verifyCatalogueRelease(dir), []);
});

test("standard tar preserves a catalogue record ID longer than the ustar file name field", () => {
  const dir = mkdtempSync(join(tmpdir(), "long-catalogue-archive-"));
  const path = `records/profiles/weapon-profile/${"synthetic-long-profile-".repeat(6)}named.json`;
  const archive = join(dir, "release.tar");
  writeFileSync(archive, packRelease(new Map([[path, "{}\n"]])));
  execFileSync("tar", ["-xf", archive, "-C", dir]);
  assert.equal(readFileSync(join(dir, path), "utf8"), "{}\n");
});

test("nested catalogue paths longer than the tar name field round-trip", () => {
  const dir = input("1.0");
  const id = "synthetic.terrain." + "long-layout-".repeat(4) + "east";
  const original = "synthetic.terrain.ruins-a";
  edit(join(dir, "identity.json"), (value) => {
    for (const entry of value.entries) {
      if (entry.id === original) entry.id = id;
      for (const ref of entry.references ?? []) if (ref.id === original) ref.id = id;
    }
  });
  edit(join(dir, "records/terrain/ruins-a.json"), (value) => (value.id = id));
  const path = `records/terrain/terrain-layout/${id}.json`;
  assert.ok(Buffer.byteLength(path) > 100);
  const out = scratch();
  const archive = join(out, "release.tar");
  writeFileSync(archive, packRelease(build(dir)));
  const listed = execFileSync("tar", ["-tf", archive], { encoding: "utf8" });
  assert.ok(listed.split("\n").includes(path));
});

test("verification rejects a changed record", () => {
  const dir = written(build(input("1.0")));
  writeFileSync(join(dir, "records/terrain/terrain-layout/synthetic.terrain.ruins-a.json"), "{}\n");
  assert.deepEqual(verifyCatalogueRelease(dir), ["records/terrain/terrain-layout/synthetic.terrain.ruins-a.json: checksum mismatch"]);
});

test("verification rejects records listed under a retained category", () => {
  const dir = written(build(input("1.0")));
  edit(join(dir, "manifest.json"), (value) => {
    const points = value.categories.find((c: { name: string }) => c.name === "points");
    points.records.push(value.categories.find((c: { name: string }) => c.name === "terrain").records[0]);
  });
  assert.ok(verifyCatalogueRelease(dir).includes("/categories/2 is retained but lists records"));
});

// The first input with French names for its faction, unit and one piece of wargear.
function localised(change: (file: any) => void = () => {}): string {
  const dir = input("1.0");
  const file = {
    formatVersion: 1,
    language: "fr",
    rulesVersion: { edition: "synthetic", update: "1.0" },
    source: { title: "Synthetic names", reuse: "Invented for this project's tests." },
    entries: [
      { kind: "faction", id: "synthetic.iron-choir", name: "Iron Choir", display: "Chœur de Fer" },
      { kind: "unit", id: "synthetic.iron-choir.warden-squad", name: "Warden Squad", display: "Escouade de Gardiens" },
      { kind: "wargear", id: "synthetic.pulse-lance", name: "Pulse Lance", display: "Lance à impulsion", aliases: [{ name: "Lance pulsée", use: "spelling" }] },
    ],
  };
  change(file);
  mkdirSync(join(dir, "localisation"));
  writeFileSync(join(dir, "localisation", "fr.json"), JSON.stringify(file));
  return dir;
}

test("the manifest lists each language's names with their checksum", () => {
  const files = build(localised());
  assert.deepEqual(manifest(files).localisation, [
    { language: "fr", path: "localisation/fr.json", sha256: createHash("sha256").update(files.get("localisation/fr.json")!).digest("hex"), entries: 3 },
  ]);
});

test("a release without localised names lists none", () => {
  assert.equal(manifest(build(input("1.0"))).localisation, undefined);
});

test("a localised entry the identity names differently blocks the release", () => {
  const dir = localised((file) => (file.entries[1].name = "Warden Squads"));
  assert.deepEqual(errors(dir), ['localisation/fr.json: /entries/1/name is "Warden Squads" but the release names unit synthetic.iron-choir.warden-squad "Warden Squad"']);
});

test("a localisation file must be named for its language", () => {
  assert.deepEqual(errors(localised((file) => (file.language = "es"))), ["localisation/fr.json: names language es"]);
});

test("a regional language is listed after its base language and the release verifies", () => {
  const dir = localised();
  const regional = JSON.parse(readFileSync(join(dir, "localisation", "fr.json"), "utf8"));
  writeFileSync(join(dir, "localisation", "fr-CA.json"), JSON.stringify({ ...regional, language: "fr-CA" }));
  const files = build(dir);
  assert.deepEqual([manifest(files).localisation!.map((file) => file.language), verifyCatalogueRelease(written(files))], [["fr", "fr-CA"], []]);
});

test("the order of localised entries does not change the archive", () => {
  const reversed = localised((file) => file.entries.reverse());
  assert.equal(build(reversed).get("localisation/fr.json"), build(localised()).get("localisation/fr.json"));
});

test("a force disposition two mission packs define blocks the release", () => {
  const dir = input("1.0");
  edit(join(dir, "categories.json"), (value) => value.categories.find((c: { name: string }) => c.name === "missions").kinds.push("mission-pack"));
  for (const pack of ["synthetic.pack-a", "synthetic.pack-b"]) {
    edit(join(dir, "identity.json"), (value) => value.entries.push({ kind: "mission-pack", id: pack, name: pack }));
    writeFileSync(
      join(dir, "records", "missions", `${pack}.json`),
      JSON.stringify({
        formatVersion: 1,
        kind: "mission-pack",
        id: pack,
        rulesVersion: { edition: "synthetic", update: "1.0" },
        source: { title: "Synthetic catalogue source", page: "1" },
        data: { dispositions: [{ id: "synthetic.hold", name: pack }] },
      }),
    );
  }
  assert.deepEqual(errors(dir), ["records/mission-packs: disposition synthetic.hold is defined by more than one mission pack"]);
});

test("a malformed disposition list on a standalone mission pack blocks the release", () => {
  const dir = input("1.0");
  const id = "synthetic.pack";
  const kind = "mission-pack";
  edit(join(dir, "categories.json"), (value) => value.categories.find((c: { name: string }) => c.name === "missions").kinds.push(kind));
  edit(join(dir, "identity.json"), (value) => value.entries.push({ kind, id, name: "Synthetic pack" }));
  writeFileSync(join(dir, "records", "missions", "pack.json"), JSON.stringify({
    formatVersion: 1,
    kind,
    id,
    rulesVersion: { edition: "synthetic", update: "1.0" },
    source: { title: "Synthetic catalogue source", page: "1" },
    data: { dispositions: {} },
  }));
  assert.deepEqual(errors(dir), ["records/missions/pack.json: /dispositions must be array"]);
});

function objectiveSetupRelease(withPredecessor = false) {
  const dir = input("1.0");
  const pack = JSON.parse(readFileSync(new URL("../fixtures/mission-packs/synthetic-pack.json", import.meta.url), "utf8"));
  const kind = "mission-objective-setup";
  const source = { title: "Synthetic catalogue source", page: "1" };
  const envelope = { formatVersion: 1, id: pack.id, rulesVersion: { edition: "synthetic", update: "1.0" }, source };
  pack.rulesVersion = envelope.rulesVersion;
  assert.ok(validatePack(pack).ok);
  const categoriesPath = join(dir, "categories.json");
  const identityPath = join(dir, "identity.json");
  edit(categoriesPath, (value) => {
    value.categories.push({ name: "mission-packs", status: "included", kinds: ["mission-pack"], sources: [source] });
  });
  edit(identityPath, (value) => {
    value.entries.push({ kind: "mission-pack", id: pack.id, name: pack.name });
  });
  mkdirSync(join(dir, "records", "mission-packs"));
  const packRecord = { ...envelope, kind: "mission-pack", data: pack };
  writeFileSync(join(dir, "records", "mission-packs", "pack.json"), JSON.stringify(packRecord));
  const before = withPredecessor ? build(dir) : undefined;

  edit(categoriesPath, (value) => {
    value.categories.push({ name: "mission-objectives", status: "included", kinds: [kind], sources: [source] });
  });
  edit(identityPath, (value) => {
    value.revision += 1;
    value.entries.push({ kind, id: pack.id, name: pack.name, references: [{ kind: "mission-pack", id: pack.id }] });
  });
  mkdirSync(join(dir, "records", "mission-objectives"));
  const setupPath = join(dir, "records", "mission-objectives", "setup.json");
  const layouts = Object.fromEntries(pack.layouts.map(({ id }: { id: string }) => [id, { home: ["attacker"], expansion: ["defender"], central: 2, page: "4" }]));
  writeFileSync(setupPath, JSON.stringify({ ...envelope, kind, data: { layouts } }));
  return { dir, setupPath, identityPath, before, packId: pack.id, kind, layouts };
}

test("publishes objective setup independently of the original mission pack", () => {
  const { dir, before, packId, kind, layouts } = objectiveSetupRelease(true);
  assert.ok(before);
  const release = build(dir, "0.3.0", before);
  const packPath = `records/mission-packs/mission-pack/${packId}.json`;
  assert.equal(release.get(packPath), before.get(packPath));
  assert.deepEqual(JSON.parse(release.get(`records/mission-objectives/${kind}/${packId}.json`)!).data.layouts, layouts);
  assert.deepEqual(category(release, "mission-objectives").dependsOn, ["mission-packs"]);
});

test("rejects a setup that names a layout the pack does not offer", () => {
  const { dir, setupPath, layouts } = objectiveSetupRelease();
  edit(setupPath, (value) => { value.data.layouts["synthetic.missing"] = layouts["split-field-a"]; });
  assert.deepEqual(errors(dir), ["records/mission-objectives/setup.json: /layouts/synthetic.missing names an unknown layout"]);
});

test("rejects a setup that omits a layout the pack offers", () => {
  const { dir, setupPath } = objectiveSetupRelease();
  edit(setupPath, (value) => { delete value.data.layouts["split-field-a"]; });
  assert.deepEqual(errors(dir), ["records/mission-objectives/setup.json: /layouts/split-field-a is missing objective setup"]);
});

test("requires a setup identity to reference the pack it describes", () => {
  const { dir, identityPath, packId, kind } = objectiveSetupRelease();
  edit(identityPath, (value) => { delete value.entries.find((entry: { kind: string }) => entry.kind === kind).references; });
  assert.deepEqual(errors(dir), [`identity.json: ${kind}:${packId} must reference the same-ID mission pack`]);
});

test("rejects a companion identity pointing to another published pack", () => {
  const { dir, identityPath, packId, kind } = objectiveSetupRelease();
  const other = "synthetic.other-pack";
  edit(identityPath, (value) => {
    value.entries.push({ kind: "mission-pack", id: other, name: "Other pack" });
    value.entries.find((entry: { kind: string }) => entry.kind === kind).references[0].id = other;
  });
  const original = JSON.parse(readFileSync(join(dir, "records", "mission-packs", "pack.json"), "utf8"));
  const otherPack = {
    ...original.data,
    id: other,
    dispositions: [],
    primaries: original.data.primaries.map((card: object) => ({ ...card, pairings: [] })),
  };
  assert.ok(validatePack(otherPack).ok);
  writeFileSync(join(dir, "records", "mission-packs", "other.json"), JSON.stringify({
    ...original,
    id: other,
    data: otherPack,
  }));
  assert.deepEqual(errors(dir), [`identity.json: ${kind}:${packId} must reference the same-ID mission pack`]);
});

test("rejects a companion setup with an invalid player role", () => {
  const { dir, setupPath } = objectiveSetupRelease();
  edit(setupPath, (value) => { value.data.layouts["split-field-a"].home = ["vanguard"]; });
  assert.deepEqual(errors(dir), ["records/mission-objectives/setup.json: /layouts/split-field-a/home/0 must be equal to one of the allowed values"]);
});

test("rejects a companion whose mission pack repeats a layout", () => {
  const { dir } = objectiveSetupRelease();
  edit(join(dir, "records", "mission-packs", "pack.json"), (value) => { value.data.layouts.push(value.data.layouts[0]); });
  assert.deepEqual(errors(dir), ["records/mission-packs/pack.json: mission pack repeats a layout ID"]);
});

test("rejects a companion whose mission pack has an invalid layout list", () => {
  const { dir } = objectiveSetupRelease();
  edit(join(dir, "records", "mission-packs", "pack.json"), (value) => { value.data.layouts = {}; });
  assert.deepEqual(errors(dir), ["records/mission-packs/pack.json: /layouts must be array"]);
});

test("rejects a companion whose pack payload has a different ID from its record", () => {
  const { dir } = objectiveSetupRelease();
  edit(join(dir, "records", "mission-packs", "pack.json"), (value) => { value.data.id = "synthetic.other-pack"; });
  assert.deepEqual(errors(dir), ["records/mission-packs/pack.json: mission pack ID or rules version differs from its record"]);
});

test("rejects a companion whose pack payload names another rules version", () => {
  const { dir } = objectiveSetupRelease();
  edit(join(dir, "records", "mission-packs", "pack.json"), (value) => { value.data.rulesVersion.update = "0.9"; });
  assert.deepEqual(errors(dir), ["records/mission-packs/pack.json: mission pack ID or rules version differs from its record"]);
});

test("verification rejects changed localised names", () => {
  const dir = written(build(localised()));
  writeFileSync(join(dir, "localisation/fr.json"), "{}\n");
  assert.deepEqual(verifyCatalogueRelease(dir), ["localisation/fr.json: checksum mismatch"]);
});

test("the manifest pins the release it follows", () => {
  const before = first();
  assert.deepEqual(manifest(build(input("1.1"), "0.3.0", before)).previous, {
    release: "0.2.0",
    rulesVersion: { edition: "synthetic", update: "1.0" },
    revision: 1,
    manifest: createHash("sha256").update(before.get("manifest.json")!).digest("hex"),
  });
});

test("entries removed from play are reported with their replacements", () => {
  const files = second();
  assert.deepEqual(
    [...category(files, "rosters").changes.retired, ...category(files, "missions").changes.retired],
    [
      { kind: "roster-option", id: "synthetic.warden-squad.lance-upgrade", replacedBy: ["synthetic.warden-squad.one-lance", "synthetic.warden-squad.two-lances"] },
      { kind: "mission-layout", id: "synthetic.layout.hammer", replacedBy: [] },
    ],
  );
});

test("records that leave the release are reported", () => {
  const files = second();
  assert.deepEqual(
    [...category(files, "rosters").changes.recordsRemoved, ...category(files, "missions").changes.recordsRemoved],
    [
      { kind: "roster-option", id: "synthetic.warden-squad.lance-upgrade" },
      { kind: "wargear", id: "synthetic.chainglaive" },
      { kind: "mission-layout", id: "synthetic.layout.hammer" },
    ],
  );
});

test("an ID merged into another entry is reported as an alias", () => {
  assert.deepEqual(category(second(), "rosters").changes.aliased, [
    { kind: "wargear", id: "synthetic.chainglaive", canonical: "synthetic.chain-glaive" },
  ]);
});

test("active entries without a record are reported as unresolved", () => {
  const files = second();
  assert.deepEqual(
    [...category(files, "rosters").unresolved, ...category(files, "terrain").unresolved],
    [
      { kind: "roster-option", id: "synthetic.warden-squad.two-lances" },
      { kind: "terrain-layout", id: "synthetic.terrain.ruins-b" },
    ],
  );
});

test("a record that refers to an unresolved entry in another category is reported", () => {
  assert.deepEqual(category(second(), "missions").unresolvedReferences, [
    { from: { kind: "mission-layout", id: "synthetic.layout.crossfire" }, to: { kind: "terrain-layout", id: "synthetic.terrain.ruins-b" } },
  ]);
});

test("unresolved entries or references make a category partial", () => {
  assert.deepEqual(statuses(second()), {
    mechanics: "retained",
    missions: "partial",
    points: "retained",
    rosters: "partial",
    terrain: "partial",
  });
});

test("an ID dropped since the previous release blocks the release", () => {
  const dir = input("1.1");
  edit(join(dir, "identity.json"), (value) => {
    value.entries = value.entries.filter((e: { id: string }) => e.id !== "synthetic.layout.hammer");
  });
  assert.deepEqual(errors(dir, "0.3.0", first()), ["identity.json: synthetic 1.1 drops mission-layout:synthetic.layout.hammer"]);
});

test("a release no newer than the previous one is blocked", () => {
  assert.deepEqual(errors(input("1.1"), "0.2.0", first()), ["previous: release 0.2.0 must be newer than 0.2.0"]);
});

test("a category dropped since the previous release blocks the release", () => {
  const dir = input("1.1");
  edit(join(dir, "categories.json"), (value) => {
    value.categories = value.categories.filter((c: { name: string }) => c.name !== "points");
    value.categories.find((c: { name: string }) => c.name === "rosters").kinds.push("points");
  });
  assert.deepEqual(errors(dir, "0.3.0", first()), ["categories.json: drops points"]);
});

test("a record without an identity entry blocks the release", () => {
  const dir = input("1.0");
  edit(join(dir, "records/rosters/pulse-lance.json"), (value) => (value.id = "synthetic.plasma-lance"));
  assert.deepEqual(errors(dir), ["records/rosters/pulse-lance.json: wargear:synthetic.plasma-lance is missing in identity.json"]);
});

test("a record for a retired entry blocks the release", () => {
  const dir = input("1.1");
  cpSync(join(fixtures, "1.0/records/missions/hammer.json"), join(dir, "records/missions/hammer.json"));
  edit(join(dir, "records/missions/hammer.json"), (value) => (value.rulesVersion.update = "1.1"));
  assert.deepEqual(errors(dir), ["records/missions/hammer.json: mission-layout:synthetic.layout.hammer is retired in identity.json"]);
});

test("an absent entry is neither counted nor unresolved", () => {
  const dir = input("1.1");
  edit(join(dir, "identity.json"), (value) => value.entries.push({ kind: "wargear", id: "synthetic.void-blade", name: "Void Blade", absent: true }));
  const rosters = category(build(dir, "0.3.0", first()), "rosters");
  assert.deepEqual([rosters.entries, rosters.unresolved], [category(second(), "rosters").entries, category(second(), "rosters").unresolved]);
});

test("a record for an absent entry blocks the release", () => {
  const dir = input("1.0");
  edit(join(dir, "identity.json"), (value) => (value.entries.find((e: { id: string }) => e.id === "synthetic.chain-glaive").absent = true));
  assert.deepEqual(errors(dir), ["records/rosters/chain-glaive.json: wargear:synthetic.chain-glaive is absent in identity.json"]);
});

test("a record in the wrong category blocks the release", () => {
  const dir = input("1.0");
  renameSync(join(dir, "records/terrain/ruins-a.json"), join(dir, "records/missions/ruins-a.json"));
  rmSync(join(dir, "records/terrain"), { recursive: true });
  assert.deepEqual(errors(dir), [
    "records/missions/ruins-a.json: terrain-layout does not belong to missions",
    "records/terrain: an included category needs records",
  ]);
});

test("records for a retained category block the release", () => {
  const dir = input("1.0");
  mkdirSync(join(dir, "records/points"));
  assert.deepEqual(errors(dir), ["records/points: not an included category"]);
});

test("a retained source must name the revision consumers should keep using", () => {
  const dir = input("1.0");
  edit(join(dir, "categories.json"), (value) => {
    delete value.categories.find((c: { name: string }) => c.name === "points").sources[0].revision;
  });
  assert.ok(errors(dir).includes("categories.json: /categories/4/sources/0 must have required property 'revision'"));
});

test("an identity kind without a category blocks the release", () => {
  const dir = input("1.0");
  edit(join(dir, "categories.json"), (value) => {
    value.categories = value.categories.filter((c: { name: string }) => c.name !== "points");
  });
  assert.deepEqual(errors(dir), ["identity.json: points belongs to no category"]);
});

test("a record from another rules version blocks the release", () => {
  const dir = input("1.1");
  cpSync(join(fixtures, "1.0/records/terrain/ruins-a.json"), join(dir, "records/terrain/ruins-a.json"));
  assert.deepEqual(errors(dir), ["records/terrain/ruins-a.json: rules version differs from identity.json"]);
});

const option = "synthetic.warden-squad.lance-upgrade";
const squadWith = (choices: string[] | undefined) => {
  const dir = input("1.0");
  edit(join(dir, "records/rosters/lance-upgrade.json"), (value) => (value.data.choices = choices));
  return dir;
};
// Release 0.2.0 offers three choices, and the next revision of the same rules version offers only those given.
const threeChoices = () => build(squadWith(["synthetic.pulse-lance", "synthetic.chain-glaive", "synthetic.chainglaive"]));
function nextOffering(choices: string[], accepted?: object[]): string {
  const dir = squadWith(choices);
  edit(join(dir, "identity.json"), (value) => (value.revision = 2));
  if (accepted) writeFileSync(join(dir, "dropped-choices.json"), JSON.stringify({ formatVersion: 1, accepted }));
  return dir;
}
const dropped = (...choices: string[]) =>
  `records: roster-option:${option} no longer offers ${choices.map((id) => `wargear:${id}`).join(", ")}, which release 0.2.0 offered; restore the choices or accept the drop in dropped-choices.json`;

test("a choice an option stops offering blocks the release while its wargear stays current", () => {
  assert.deepEqual(errors(nextOffering(["synthetic.pulse-lance"]), "0.2.1", threeChoices()), [dropped("synthetic.chain-glaive", "synthetic.chainglaive")]);
});

test("a choice merged into another as an alias blocks the release", () => {
  const dir = nextOffering(["synthetic.pulse-lance", "synthetic.chain-glaive"]);
  rmSync(join(dir, "records/rosters/chainglaive.json"));
  edit(join(dir, "identity.json"), (value) => {
    value.entries = value.entries.filter((e: { id: string }) => e.id !== "synthetic.chainglaive");
    value.entries.find((e: { id: string }) => e.id === "synthetic.chain-glaive").aliases = ["synthetic.chainglaive"];
  });
  assert.deepEqual(errors(dir, "0.2.1", threeChoices()), [dropped("synthetic.chainglaive")]);
});

test("a current option that loses its record blocks the release", () => {
  const dir = nextOffering([]);
  rmSync(join(dir, "records/rosters/lance-upgrade.json"));
  assert.deepEqual(errors(dir, "0.2.1", threeChoices()), [dropped("synthetic.pulse-lance", "synthetic.chain-glaive", "synthetic.chainglaive")]);
});

// Release 1.1 retires the option in favour of two others, offering these choices.
function splitOffering(one: string[], two: string[]): string {
  const dir = input("1.1");
  const path = join(dir, "records/rosters/one-lance.json");
  edit(path, (value) => (value.data.choices = one));
  cpSync(path, join(dir, "records/rosters/two-lances.json"));
  edit(join(dir, "records/rosters/two-lances.json"), (value) => {
    value.id = "synthetic.warden-squad.two-lances";
    value.data.choices = two;
  });
  return dir;
}

test("a retired option's choices are kept when any of its replacements offers them", () => {
  const dir = splitOffering(["synthetic.pulse-lance", "synthetic.chain-glaive"], ["synthetic.chainglaive"]);
  assert.deepEqual(errors(dir, "0.3.0", threeChoices()), []);
});

test("a choice none of a retired option's replacements offers blocks the release", () => {
  const dir = splitOffering(["synthetic.pulse-lance"], ["synthetic.chain-glaive"]);
  assert.deepEqual(errors(dir, "0.3.0", threeChoices()), [dropped("synthetic.chainglaive").replace(option, `${option} (now roster-option:synthetic.warden-squad.one-lance, roster-option:synthetic.warden-squad.two-lances)`)]);
});

test("an option merged into another as an alias is compared with that option", () => {
  const dir = nextOffering([]);
  const merged = "synthetic.warden-squad.lances";
  edit(join(dir, "identity.json"), (value) => {
    const entry = value.entries.find((e: { id: string }) => e.id === option);
    Object.assign(entry, { id: merged, aliases: [option] });
  });
  edit(join(dir, "records/rosters/lance-upgrade.json"), (value) => Object.assign(value, { id: merged, data: { choices: ["synthetic.pulse-lance", "synthetic.chain-glaive"] } }));
  assert.deepEqual(errors(dir, "0.2.1", threeChoices()), [dropped("synthetic.chainglaive").replace(option, `${option} (now roster-option:${merged})`)]);
});

test("the choices of an option that left the game do not block the release", () => {
  const dir = input("1.1");
  edit(join(dir, "identity.json"), (value) => (value.entries.find((e: { id: string }) => e.id === option).retired.replacedBy = []));
  assert.deepEqual(errors(dir, "0.3.0", threeChoices()), []);
});

test("added and reordered choices do not block the release", () => {
  const before = build(squadWith(["synthetic.pulse-lance", "synthetic.chain-glaive"]));
  assert.deepEqual(errors(nextOffering(["synthetic.chainglaive", "synthetic.chain-glaive", "synthetic.pulse-lance"]), "0.2.1", before), []);
});

test("an accepted drop builds, and the acceptance stays out of the release", () => {
  const accepted = [{ since: "0.2.0", option, choices: ["synthetic.chain-glaive", "synthetic.chainglaive"], reason: "The invented datasheet lost both glaives." }];
  const files = build(nextOffering(["synthetic.pulse-lance"], accepted), "0.2.1", threeChoices());
  assert.deepEqual([...files.keys()].filter((path) => path.includes("dropped-choices")), []);
});

test("an acceptance covers only its own choices and previous release", () => {
  const reason = "The invented datasheet lost both glaives.";
  const accepted = [
    { since: "0.2.0", option, choices: ["synthetic.chain-glaive"], reason },
    { since: "0.1.0", option, choices: ["synthetic.chainglaive"], reason },
  ];
  assert.deepEqual(errors(nextOffering(["synthetic.pulse-lance"], accepted), "0.2.1", threeChoices()), [dropped("synthetic.chainglaive")]);
});

test("an acceptance without a reason blocks the release", () => {
  const dir = nextOffering(["synthetic.pulse-lance"], [{ since: "0.2.0", option, choices: ["synthetic.chain-glaive", "synthetic.chainglaive"] }]);
  assert.deepEqual(errors(dir, "0.2.1", threeChoices()), ["dropped-choices.json: /accepted/0 must have required property 'reason'"]);
});

const unmatched = (id: string, ...choices: string[]) =>
  `dropped-choices.json: /accepted/0 accepts ${choices.map((choice) => `wargear:${choice}`).join(", ")} from roster-option:${id}, which this release does not drop since 0.2.0; remove what it does not drop`;

test("an acceptance of a choice the option still offers blocks the release", () => {
  const accepted = [{ since: "0.2.0", option, choices: ["synthetic.chain-glaive", "synthetic.chainglaive"], reason: "The invented datasheet lost a glaive." }];
  const dir = nextOffering(["synthetic.pulse-lance", "synthetic.chain-glaive"], accepted);
  assert.deepEqual(errors(dir, "0.2.1", threeChoices()), [unmatched(option, "synthetic.chain-glaive")]);
});

test("an acceptance naming an unknown option blocks the release", () => {
  const id = "synthetic.warden-squad.lance-upgrades";
  const accepted = [{ since: "0.2.0", option: id, choices: ["synthetic.chain-glaive"], reason: "A mistyped option." }];
  const dir = nextOffering(["synthetic.pulse-lance", "synthetic.chain-glaive", "synthetic.chainglaive"], accepted);
  assert.deepEqual(errors(dir, "0.2.1", threeChoices()), [unmatched(id, "synthetic.chain-glaive")]);
});

test("acceptances since other releases stay as a record, with or without a previous release", () => {
  const accepted = [{ since: "0.1.0", option, choices: ["synthetic.chain-glaive"], reason: "An earlier release dropped it." }];
  const all = ["synthetic.pulse-lance", "synthetic.chain-glaive", "synthetic.chainglaive"];
  assert.deepEqual([errors(nextOffering(all, accepted), "0.2.1", threeChoices()), errors(nextOffering(all, accepted), "0.2.1")], [[], []]);
});
