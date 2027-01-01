# Using VS Data from an app

The `vs-data` package holds the code that reads VS Data: checking a roster, pricing, resolving IDs, placing terrain and scoring mission packs. It holds no data. An app loads data from the checksummed `rules-<line>` releases, as [catalogue releases](catalogue-releases.md) describe.

## Install

The package is a tarball attached to a `package-v<version>` GitHub release, and never on the npm registry. Install it from the asset URL at an exact version:

```sh
npm install https://github.com/richardsolomou/vs-data/releases/download/package-v1.0.0/vs-data-1.0.0.tgz
```

The lockfile records the tarball's integrity. The release also carries the tarball's SHA-256 and a build provenance attestation, which `gh attestation verify vs-data-1.0.0.tgz --repo richardsolomou/vs-data` checks.

## Subpaths

| Subpath | Use it to | Runs |
| --- | --- | --- |
| `vs-data/roster` | Check a saved roster with `checkRoster` and one unit with `checkUnit`, as [roster definitions](roster-definitions.md#saved-rosters) describe. | Anywhere |
| `vs-data/points` | Look up a cost in a [points snapshot](points.md). | Anywhere |
| `vs-data/identity` | Resolve an ID in a [catalogue identity](catalogue-identity.md) release and list what an upgrade changes. | Anywhere |
| `vs-data/terrain` | Place a [terrain](terrain.md) layout's parts on its board. | Anywhere |
| `vs-data/mission-packs` | Read a [mission pack](mission-packs.md)'s setup, scoring windows and card scores. | Anywhere |
| `vs-data/join` | [Join](#joining-a-release) a catalogue release's records into rosters, datasheets, names and redirects. | Anywhere |
| `vs-data/conformance` | Run a release's [conformance suite](conformance.md) against your app. | Anywhere |
| `vs-data/validate` | Validate records, definitions, snapshots, packs and release archives against their schemas. | Node |
| `vs-data/loader` | Fetch a `rules-<line>` release by tag with `loadRelease(line, version)`, checking each asset against its `SHA256SUMS`, which catches a damaged download but not a changed release. | Node |

The subpaths marked "Anywhere" import no Ajv, JSON schema or Node module, so they run in a browser whose Content Security Policy has no `'unsafe-eval'`. A test fails if one of them reaches any of those. The validators compile schemas with Ajv, so `vs-data/validate` runs in Node or a build step, never on a page. The readers ignore fields they don't know, so an app that reads a later MINOR release's records can do so without changing code. `vs-data/validate` checks records against this package's schemas, which refuse fields a later release adds, so validate with the package of the data's own release.

## Joining a release

A [catalogue release](catalogue-releases.md) keeps each fact in one record and leaves the links between records to `identity.json`. `vs-data/join` follows those links. It does no IO: give `openRelease` a function that returns the parsed JSON of a file by its path in the release, from a directory, from `loadRelease`'s `files`, or from memory. It trusts the release and checks nothing, so verify its checksums and its MAJOR first, as `loadRelease` does. It reads roster definitions in [format version 2](roster-definitions.md#format-versions), which every published release uses.

```ts
import { joinConstruction, joinNames, joinRedirects, joinUnits, openRelease } from "vs-data/join";

const release = openRelease((path) => JSON.parse(readFileSync(join(directory, path), "utf8")));
const construction = joinConstruction(release);
```

| Join | Returns |
| --- | --- |
| `joinConstruction(release)` | Every roster definition, enhancement and datasheet profile by kind and ID, named, with the rules each piece of wargear, unit, detachment and faction has; the points snapshots; the units the rules version does not have, and the unit that replaces each retired one. |
| `joinUnits(release)` | Each unit as its datasheet prints it, by name: models, wargear, bases, invulnerable saves and transport. The conditions on its saves and the shared abilities it has come beside it. Its options stay in the construction. |
| `joinNames(release, { keep })` | Every spelling the release's [localisation](localisation.md) gives each faction, detachment, enhancement, force disposition and unit, and each unit's models and wargear, English first. `keep` leaves out a spelling. |
| `joinRedirects(release, { keep })` | Where a retired entry's key, ID and aliases lead: its one successor, or, where it has several, the one each unit reads it as. `keep` limits the successors to the entries the app holds. |

IDs are unique only within a kind, so a retired entry's bare ID leads to its successor even where an active entry of another kind has that ID. Look a name up by its `kind:id` key where you know the kind.

For an Enhancement with bearer-scoped equipment, the construction join keeps its facts-based eligibility groups and carries the roster definition's `requiredWargearOnBearer` flag and `requiredWargearIds`. The roster checker matches those IDs against the equipment of the same model that meets the eligibility groups.

## Versions

The package's MAJOR is the data MAJOR under [release versions](catalogue-releases.md#release-versions), and `vs-data/loader` reads only releases on it. The data reached `1.0.0` before the first package release, so the package starts at `1.0.0`. Within a MAJOR, a MINOR adds exports or reads new optional fields, and a PATCH fixes behaviour.

To release the package, raise `version` in `package.json` and push a `package-v<version>` tag on `main`. The [Package workflow](../.github/workflows/package.yml) refuses a tag that names another version, a MAJOR other than the `DATA_MAJOR` that `vs-data/loader` reads, or a commit not on `main`. It doesn't mark the release latest, yet GitHub shows it as Latest while every data release is a prerelease, so data users pick their line's archive by its tag. It runs the checks, builds `dist/`, packs the tarball and attaches it to the release with its SHA-256 and attestation.
