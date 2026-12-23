// vs-data/loader: fetches a `rules-<line>` release from GitHub and checks each asset against the release's SHA256SUMS
// before it reads the archive. For Node: it hashes with node:crypto.
import { createHash } from "node:crypto";

/**
 * The data MAJOR this package reads (`docs/catalogue-releases.md#release-versions`): the package's own MAJOR. The
 * package workflow refuses a tag whose MAJOR differs.
 */
export const DATA_MAJOR = 1;

export type LoadOptions = { repository?: string; fetch?: typeof globalThis.fetch };
/** A release's assets by name, and the files of its archives by path, every asset matching its checksum. */
export type LoadedRelease = { tag: string; assets: Map<string, Buffer>; files: Map<string, Buffer> };

export async function loadRelease(line: string, version: string, { repository = "richardsolomou/vs-data", fetch = globalThis.fetch }: LoadOptions = {}): Promise<LoadedRelease> {
  const major = /^(\d+)\.\d+\.\d+$/.exec(version)?.[1];
  if (major === undefined) throw new Error(`${version} is not a MAJOR.MINOR.PATCH version`);
  if (Number(major) !== DATA_MAJOR) throw new Error(`this package reads data ${DATA_MAJOR}.x, not ${version}`);
  const tag = `rules-${line}-v${version}`;
  const download = async (name: string) => {
    const response = await fetch(`https://github.com/${repository}/releases/download/${tag}/${encodeURIComponent(name)}`);
    if (!response.ok) throw new Error(`${tag}/${name}: HTTP ${response.status}`);
    return Buffer.from(await response.arrayBuffer());
  };
  const sums = (await download("SHA256SUMS")).toString("utf8").split("\n").filter(Boolean);
  const assets = new Map<string, Buffer>();
  const files = new Map<string, Buffer>();
  for (const line of sums) {
    const [, expected, name] = /^([0-9a-f]{64}) [ *](.+)$/.exec(line) ?? [];
    if (!expected || !name || name.includes("/")) throw new Error(`${tag}/SHA256SUMS has an unreadable line: ${line}`);
    const asset = await download(name);
    if (createHash("sha256").update(asset).digest("hex") !== expected) throw new Error(`${tag}/${name} does not match its SHA256SUMS checksum`);
    assets.set(name, asset);
    if (name.endsWith(".tar"))
      for (const [path, body] of readTar(asset, `${tag}/${name}`)) {
        // Two archives holding one path would leave the caller one of them unannounced.
        if (files.has(path)) throw new Error(`${tag}/${name} repeats ${path}, which another archive of the release holds`);
        files.set(path, body);
      }
  }
  if (assets.size === 0) throw new Error(`${tag}/SHA256SUMS lists no assets`);
  return { tag, assets, files };
}

/** The files of an uncompressed tar as `packRelease` writes it: ustar names with a prefix, or a PAX `path`. */
function readTar(tar: Buffer, label: string): Map<string, Buffer> {
  const files = new Map<string, Buffer>();
  const text = (from: number, to: number) => tar.toString("utf8", from, to).replace(/\0.*$/s, "");
  let paxPath: string | undefined;
  for (let at = 0; at + 512 <= tar.length && tar[at] !== 0; ) {
    const size = Number.parseInt(text(at + 124, at + 136).trim() || "0", 8);
    const type = text(at + 156, at + 157);
    const body = tar.subarray(at + 512, at + 512 + size);
    if (type === "x") paxPath = /(?:^|\n)\d+ path=(.*)\n/.exec(body.toString("utf8"))?.[1];
    else if (type === "0" || type === "") {
      const prefix = text(at + 345, at + 500);
      const path = paxPath ?? (prefix ? `${prefix}/${text(at, at + 100)}` : text(at, at + 100));
      // A tar's later entry replaces an earlier one on extraction; a release never writes a path twice.
      if (files.has(path)) throw new Error(`${label} holds ${path} twice`);
      files.set(path, Buffer.from(body));
      paxPath = undefined;
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
