import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { packRelease, writeRelease } from "../releases/release.ts";
import { buildCatalogueRelease, readCatalogueRelease, verifyCatalogueRelease, type Manifest } from "./catalogue.ts";

const usage = "usage: node src/catalogue-releases/cli.ts build <input-dir> <out-dir> <release> [<previous-release-dir> | --first-release] | verify <release-dir>";
const [command, ...args] = process.argv.slice(2);
// A catalogue input can list tens of thousands of files, beyond the default output buffer.
const git = (...gitArgs: string[]) => execFileSync("git", gitArgs, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }).trim();
const fail = (errors: string[]): never => {
  for (const error of errors) console.error(error);
  process.exit(1);
};

if (command === "build" && (args.length === 3 || args.length === 4)) {
  const [input, out, release, baseline] = args;
  const firstRelease = baseline === "--first-release";
  // The manifest names the commit, so the working tree must match it exactly.
  if (git("status", "--porcelain", "--untracked-files=all") !== "") fail(["build: commit or remove every change first"]);
  const root = realpathSync(git("rev-parse", "--show-toplevel"));
  const inputPath = relative(root, realpathSync(input));
  if (isAbsolute(inputPath) || inputPath === ".." || inputPath.startsWith(`..${sep}`)) {
    fail(["build: inputs must be in the repository named by the manifest"]);
  }
  const tracked = new Set(git("-C", root, "ls-files", "-z", "--", inputPath || ".").split("\0"));
  for (const file of readdirSync(input, { recursive: true, withFileTypes: true })) {
    const path = relative(root, join(realpathSync(file.parentPath), file.name));
    if (!file.isDirectory() && !tracked.has(path)) fail([`build: ${path} is not tracked by the release commit`]);
  }
  if (existsSync(out) || existsSync(`${out}.tar`)) fail(["build: the output directory and archive must be new"]);
  const previous = baseline === undefined || firstRelease ? undefined : readCatalogueRelease(baseline);
  if (previous && !previous.ok) fail(previous.errors.map((e) => `previous: ${e}`));
  // An official release line must compare against its predecessor. Skip the tag for the requested
  // version so the same checkout can still reproduce a release it already built.
  const sourcePath = inputPath.split(sep).join("/");
  const line = /^data\/([^/]+)\/rule-summaries$/.exec(sourcePath)?.[1];
  if (line) {
    const prefix = `rules-${line}-v`;
    const tags = git("tag", "--merged", "HEAD", "--list", `${prefix}*`, "--sort=-version:refname").split("\n");
    const predecessor = tags.find((tag) => tag && tag !== `${prefix}${release}`);
    if (predecessor) {
      const manifest: Manifest | undefined = previous?.ok ? JSON.parse(previous.files.get("manifest.json")!) : undefined;
      const { rulesVersion, revision }: Pick<Manifest, "rulesVersion" | "revision"> =
        JSON.parse(git("show", `${predecessor}:${sourcePath}/identity.json`));
      if (manifest?.release !== predecessor.slice(prefix.length) || manifest.commit !== git("rev-parse", `${predecessor}^{commit}`) ||
        manifest.rulesVersion.edition !== rulesVersion.edition || manifest.rulesVersion.update !== rulesVersion.update || manifest.revision !== revision) {
        fail([`previous: supply the unpacked release for ${predecessor}`]);
      }
    } else if (!previous && !firstRelease) {
      fail(["previous: fetch release tags and supply the preceding release, or use --first-release to start a new line"]);
    }
  }
  const result = buildCatalogueRelease(input, { release, commit: git("rev-parse", "HEAD"), previous: previous?.ok ? previous.files : undefined });
  if (!result.ok) fail(result.errors);
  else {
    const archive = packRelease(result.files);
    writeRelease(out, result.files);
    writeFileSync(`${out}.tar`, archive, { flag: "wx" });
    console.log(`${out}: ${result.files.size} files, ${out}.tar`);
  }
} else if (command === "verify" && args.length === 1) {
  const errors = verifyCatalogueRelease(args[0]);
  if (errors.length > 0) fail(errors);
  console.log(`${args[0]}: verified`);
} else {
  console.error(usage);
  process.exit(2);
}
