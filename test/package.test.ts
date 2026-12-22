import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isBuiltin, registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const src = new URL("../src/", import.meta.url).href;
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

// What each pure subpath reaches as it loads: a page under Praetorium's CSP can't run Ajv, which compiles with
// `new Function`, and has no Node modules. A JSON schema import means a validator is near. Nothing of src is loaded
// before the hook is registered, so it sees the whole graph.
const reached: string[] = [];
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(src) && (isBuiltin(specifier) || /^ajv(\/|$)/.test(specifier) || specifier.endsWith(".json"))) {
      reached.push(`${context.parentURL.slice(src.length)} imports ${specifier}`);
    }
    return nextResolve(specifier, context);
  },
});

const PURE = ["roster", "points", "identity", "terrain", "mission-packs"];

test("the package exports each pure subpath and the Node-only ones", () => {
  assert.deepEqual(Object.keys(pkg.exports).sort(), [...PURE, "validate", "loader"].map((name) => `./${name}`).sort());
});

for (const name of PURE) {
  test(`vs-data/${name} reaches no Ajv, JSON schema or Node module as it loads`, async () => {
    reached.length = 0;
    await import(`../src/package/${name}.ts`);
    assert.deepEqual(reached, []);
  });
}

test("the purity check sees a Node-only subpath reach Ajv", async () => {
  reached.length = 0;
  await import("../src/package/validate.ts");
  assert.ok(reached.some((line) => line.endsWith("imports ajv/dist/2020.js")), reached.join("\n"));
});

test("checkRoster ignores definition fields it does not know, as a MINOR release may add them", async () => {
  const { validateDefinitions } = await import("../src/roster-definitions/definitions.ts");
  const { checkRoster } = await import("../src/package/roster.ts");
  const json = (path: string) => JSON.parse(readFileSync(new URL(`../fixtures/roster-definitions/${path}`, import.meta.url), "utf8"));
  const dir = new URL("../fixtures/roster-definitions/1.1/records/rosters/", import.meta.url);
  const { readdirSync } = await import("node:fs");
  const records = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
  const validated = validateDefinitions(json("1.1/identity.json"), records);
  assert.ok(validated.ok);
  const { definitions } = validated;
  const later = <T extends { data: object }>(found: T | undefined) => found && { ...found, data: { ...found.data, addedLater: { note: "a MINOR field" } } };
  const extended = {
    ...definitions,
    get: ((kind, id) => later(definitions.get(kind, id))) as typeof definitions.get,
    all: ((kind) => definitions.all(kind).map(later)) as typeof definitions.all,
    modelsOf: (unit: string) => definitions.modelsOf(unit).map((d) => later(d)!),
    optionsOf: (unit: string) => definitions.optionsOf(unit).map((d) => later(d)!),
  };
  const roster = { ...json("rosters/legal-1.1.json"), addedLater: true };
  assert.deepEqual(checkRoster(extended, roster), []);
});

test("loadRelease reads a release whose assets match SHA256SUMS, and refuses one that does not", async () => {
  const { packRelease } = await import("../src/releases/release.ts");
  const { loadRelease, DATA_MAJOR } = await import("../src/package/loader.ts");
  const long = `records/${"a".repeat(120)}/entry.json`;
  const tar = packRelease(
    new Map([
      ["manifest.json", '{"release":"x"}'],
      [long, "{}"],
    ]),
  );
  const serve = (asset: Buffer) => {
    const sums = `${createHash("sha256").update(tar).digest("hex")}  vs-data-line.tar\n`;
    const assets: Record<string, Buffer> = { SHA256SUMS: Buffer.from(sums), "vs-data-line.tar": asset };
    return (async (url: string) => {
      const name = decodeURIComponent(url.split("/").pop()!);
      return assets[name] ? new Response(new Uint8Array(assets[name])) : new Response(null, { status: 404 });
    }) as typeof fetch;
  };
  const version = `${DATA_MAJOR}.1.0`;
  const loaded = await loadRelease("line", version, { fetch: serve(tar) });
  assert.equal(loaded.tag, `rules-line-v${version}`);
  assert.deepEqual([...loaded.files.keys()], ["manifest.json", long]);
  assert.equal(loaded.files.get("manifest.json")!.toString(), '{"release":"x"}');
  const tampered = Buffer.from(tar);
  tampered[tampered.length - 2000] ^= 1;
  await assert.rejects(loadRelease("line", version, { fetch: serve(tampered) }), /does not match its SHA256SUMS checksum/);
  await assert.rejects(loadRelease("line", `${DATA_MAJOR + 1}.0.0`, { fetch: serve(tar) }), /reads data/);
});
