import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { canonicalJson } from "../releases/release.ts";
import { suiteErrors } from "./reference.ts";
import { conformanceAsset } from "./suite.ts";

const [line, dir, out, ...rest] = process.argv.slice(2);
if (!line || !dir || !out || rest.length > 0) {
  console.error("usage: node src/conformance/cli.ts <line> <release-dir> <out-dir>");
  process.exit(2);
}
const suite: unknown = JSON.parse(readFileSync(new URL(`../../conformance/${line}.json`, import.meta.url), "utf8"));
const errors = suiteErrors(suite, line, dir);
if (errors.length > 0) {
  for (const error of errors) console.error(error);
  process.exit(1);
}
const { release } = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8")) as { release: string };
const asset = join(out, conformanceAsset(line, release));
writeFileSync(asset, canonicalJson(suite), { flag: "wx" });
console.log(asset);
