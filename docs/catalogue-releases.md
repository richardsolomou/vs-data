# Catalogue releases

A catalogue release packages one revision of the [catalogue identity](catalogue-identity.md) with the data records of each category the catalogue covers, and records which categories still come from their existing source. Consumers pin each category they adopt and can see what changed since the release before it. The contract is the JSON Schemas in [src/catalogue-releases](../src/catalogue-releases) plus the rules below. [src/catalogue-releases/catalogue.ts](../src/catalogue-releases/catalogue.ts) builds and verifies releases.

[Mechanics releases](releases.md) have their own archive format. A catalogue release can list a mechanics archive as a retained category.

## Inputs

A release is built from one tracked directory:

| Path | Content |
| --- | --- |
| `identity.json` | An identity release: rules version, catalogue revision, and every entry. |
| `categories.json` | Every category, with its `name`, the identity `kinds` it owns, its `sources`, and a `status` of `included` or `retained`. |
| `records/<category>/<name>.json` | One record for an entry of an included category. |
| `localisation/<language>.json` | Optional [localised names](localisation.md) in one language, for entries of the identity and the force dispositions of its mission packs. |
| `dropped-choices.json` | Optional [accepted drops](#dropped-choices) of roster option choices, left out of the artifact. |
| `changed-weapon-matches.json` | Optional [reviewed changes](#weapon-rule-matches) to named weapon selectors, left out of the artifact. |
| `README.md` | Optional review notes, left out of the artifact. |

Each identity kind belongs to exactly one category. An included category holds records in this repository. A retained category holds no records and gives a `revision` for each source, such as a commit or an archive version.

A record names its entry by `kind` and `id`, repeats the identity's `rulesVersion`, gives the `source` it was checked against, and carries its category's facts in `data`. A record adapted from upstream data also gives its `attribution`: the upstream `url`, pinned `revision`, contributor `credit`, `licence` URL and the `changes` made, as in [mechanic records](records.md). Joins between records come from the identity entry's `references`, not from the record. The category's own work item defines the shape of `data`.

An archive includes the schemas for roster definitions, datasheet profiles, rule summaries, points and their history, mission packs, Combat Patrols, terrain records, and localisation. It uses PAX path headers for record names longer than the ustar file-name field, so unpacking preserves the full ID.

The build fails when:

- the directory holds anything else, or a category directory holds anything but `.json` records
- the identity release or a record fails validation, or the categories or accepted drops do not match their schema
- a kind belongs to two categories or none, or a category is declared twice
- a record sits under a retained or undeclared category, or under a category that does not own its kind
- a record's entry is missing, an alias, retired, or absent, its rules version differs from the identity's, or two records name the same entry
- an included category has no records
- two mission packs define a force disposition with the same ID
- a localisation file is not named `<language>.json` for the language it gives, fails [validation](localisation.md#validation), or fails [`releaseErrors`](localisation.md#checking-a-file-against-a-release) against the identity and the release's mission packs

## Layout

| Path | Content |
| --- | --- |
| `manifest.json` | The index described below. |
| `identity.json` | The identity release, with entries in kind and ID order. |
| `schema/catalogue-identity/release.v1.schema.json` | The identity schema. |
| `schema/catalogue-releases/*.schema.json` | The record, manifest, and shared definition schemas. |
| `records/<category>/<kind>/<id>.json` | One record. |
| `localisation/<language>.json` | One language's localised names. |

Builds follow the [mechanics release rules](releases.md#repeatable-builds): canonical JSON, files in path order, and an uncompressed `.tar` with fixed metadata. Input file names, entry order, key order, and formatting do not affect the output, so the same commit always gives the same bytes.

## Manifest

| Field | Meaning |
| --- | --- |
| `formatVersion` | Always `1`. |
| `release` | The release version, `MAJOR.MINOR.PATCH`, set by the [version rule](#release-versions). |
| `commit` | The Git commit the release was built from. |
| `rulesVersion`, `revision` | The identity release's rules version and catalogue revision. |
| `previous` | The release this one follows: its `release`, `rulesVersion`, `revision`, and the SHA-256 of its `manifest.json`. `null` for the first release. |
| `schemas`, `identity` | The `path` and `sha256` of each schema and of `identity.json`. |
| `localisation` | Each localisation file in language order: its `language`, `path`, `sha256` and number of `entries`. Absent when the release has none. |
| `categories` | One entry per category in name order, described below. |

Each category lists:

| Field | Meaning |
| --- | --- |
| `name`, `kinds`, `sources` | As declared in `categories.json`. |
| `status` | `complete`, `partial`, or `retained`. |
| `statusBefore` | The status in the previous release, or `null`. |
| `entries` | The number of active identity entries of the category's kinds, which leaves out retired and absent ones. |
| `records` | The `kind`, `id`, `path`, and `sha256` of each record, in kind and ID order. |
| `unresolved` | Active entries of an included category that have no record. |
| `unresolvedReferences` | References from this category's records to entries of an included category that have no record. |
| `dependsOn` | Other categories its records refer to, including retained ones. |
| `changes` | What changed since the previous release, described below. |

An included category is `complete` when every active entry has a record and none of its records refers to an unresolved entry. Otherwise it is `partial`. The status measures coverage against the release's own identity entries. Validate the payload with each category's format and compare it with the consumer's baseline before switching sources. A retained category is always `retained` and still counts its entries, so consumers can see what they must keep sourcing.

## Changes from the previous release

Pass the previous release when building. The build checks it against the [identity history rules](catalogue-identity.md#when-an-id-changes) and fails when an ID is dropped, a retired ID is reused, an alias becomes an entry, a category disappears, the release version is not newer, or the revision goes backwards for the same rules version. It also fails when a roster option [stops offering a choice](#dropped-choices). Each category then reports:

| Field | Meaning |
| --- | --- |
| `added` | Entries that are new in this release. |
| `renamed` | Entries whose name changed, with the old and new names. |
| `aliased` | Earlier IDs that now resolve to another entry, with the `canonical` ID. |
| `retired` | Entries removed from play since the previous release, with `replacedBy` and any `sources` that retired them. An empty `replacedBy` means the entity left the game. |
| `recordsAdded`, `recordsChanged`, `recordsRemoved` | Records that are new, have a different checksum, or are gone. |

The first release reports every entry and record as added.

### Dropped choices

A saved roster holds an option's choice by its wargear ID, and `checkRoster` accepts neither an alias nor a retired ID in its place. So the build fails when a `roster-option` no longer offers a choice the previous release offered, even if the wargear itself stays, and names the option and the choices.

| The option in this release | Compared with |
| --- | --- |
| Current | Its own choices. Without a record it offers none. |
| Retired with `replacedBy` | The choices of all its replacements together: one that any of them offers is kept. |
| Merged into another as an alias | The choices of the entry it now resolves to. |
| Retired with an empty `replacedBy` | Nothing. The option left the game with all its choices, and the identity history already records that. |

This holds across rules versions too. The first release of a new Munitorum Field Manual needs an acceptance for each choice the rules removed, because a dropped choice breaks saved lists whatever the reason.

To accept a drop, name it in the input's `dropped-choices.json`:

```json
{
  "formatVersion": 1,
  "accepted": [
    { "since": "1.2.0", "option": "<roster-option ID>", "choices": ["<wargear ID>"], "reason": "<why saved rosters may break>" }
  ]
}
```

`option` is the ID the previous release gave the option, even if it is retired now. `since` is that release's version, and an entry counts only for a build that follows it. Such a build fails when the entry names a choice it does not drop, which includes an unknown option or choice ID, so remove an entry once its choice is restored. Entries for other releases can stay as the record of what was accepted. A build without a previous release compares nothing and ignores every entry.

### Weapon rule matches

The build checks included and excluded weapon names in `combat` effects against eligible weapon profiles. A name must match the whole name of a profile as printed, including its mode qualifier where present, or its linked wargear name. The check normalises case, typography and the printed mode marker. It uses the rule's unit or detachment scope, recorded target and bearer restrictions, attack phase and attached reach. The check also covers effects that a consumer cannot calculate.

The build checks weapon keyword grants, removals and predicates. Supa-Hazardous and Psychic Assassin are explicitly unsupported by the combat calculator. Other unknown keywords fail the build.

If a selector gains or loses profile IDs since the previous release, add the exact change to `changed-weapon-matches.json` in the input directory. This example records one new match.

```json
{
  "formatVersion": 1,
  "accepted": [
    {
      "since": "1.2.0",
      "rule": "ability:synthetic.lance-drill",
      "field": "weapon",
      "term": "Aether Lance",
      "added": ["synthetic.retinue.burst"],
      "removed": [],
      "reason": "The Retinue's new weapon is an Aether Lance."
    }
  ]
}
```

Use the previous release's version for `since` and `weapon` or `excludedWeapons` for `field`. A review must match the complete change for that term. Every current term must still resolve. Old review entries can remain in the input for later builds. Verification of an existing archive still checks its integrity using the archive's published format.

### Cross-rule option links

A release build requires exactly one `optionIdentity` link for each cross-rule option label in a pick, extra use, selection override, restriction or bonus allowance. Each link must name a choice ID offered by its target rule. Unused links fail the build. Existing archives verify using their published format.

### Release lines

A release follows the latest release of its own rules version, or of the rules version it replaces in play, so the history rules carry IDs forward. An earlier rules version published after a later one, to keep data saved under it resolvable, starts a line of its own with no previous release: it predates the later version's splits and retirements, so following that release would drop their IDs. IDs still name the same entity in every rules version that has it, and its catalogue revisions count from 1 within its own line.

A retired line publishes no further releases; its published releases stay available and keep resolving. The Custodes codex line (`rules-custodes-11e-v*`) is retired: its data is folded into MFM 1.6, and v0.4.0 is its last release.

MFM 1.7 is the active line. MFM 1.6 and the `current-rosters`, `legacy-marine-old`, `legacy-profiles`, `legacy-rosters`, `marine-2026-10-13`, `marine-main` and `marine-points-1013` lines are retired. CI checks the structure of their tracked inputs. Weapon-rule and option-link checks apply when building a new archive. The archive verifier still checks published releases from retired lines.

### Release versions

Each release is tagged `rules-<line>-vMAJOR.MINOR.PATCH`, and its manifest's `release` is the same `MAJOR.MINOR.PATCH`. The version compares a release with the previous release on its line:

| Part | Meaning |
| --- | --- |
| MAJOR | A consumer built for the previous release must change code to read it: a removed or renamed field, a changed type or meaning, a new required field, or a `formatVersion` change. |
| MINOR | Additive schema: new optional fields, or new kinds or categories. |
| PATCH | Data only. |

Raising one part resets the parts after it to `0`. When a release has changes of more than one class, the highest class sets the version.

MINOR holds only for a reader that ignores fields, kinds and categories it doesn't know. The manifest schema is closed, and [verification](#building-and-verifying) checks a manifest against the reader's own copy of it, so any change to the manifest schema is MAJOR.

`0.x` releases predate the rule, and their versions say nothing about compatibility. The first release cut under the rule on each active line is `1.0.0`.

A MAJOR is cut on every active line in the same cut, so all active lines share one MAJOR. A line with no breaking change of its own still takes the new MAJOR in that cut, and a line started after the rule starts at the current MAJOR, as `<MAJOR>.0.0`.

The `vs-data` code package's MAJOR is that MAJOR, and it reads only releases on it. The package is a tarball on a vs-data GitHub release, not on npm. It started at `1.0.0`, the first MAJOR under the rule. Consumers pin data within that MAJOR, and the package's readers take any later MINOR or PATCH release on a line without changing code. `vs-data/validate` checks records against the package's own schemas, which refuse fields a later MINOR adds, as [the package](package.md) says.

## Building and verifying

Build from a clean checkout with every input tracked at the release commit:

```sh
node src/catalogue-releases/cli.ts build <input-dir> <out-dir> <release> [<previous-release-dir> | --first-release]
```

Fetch the release tags before building. For a tracked release line, pass the unpacked archive of the preceding tag or `--first-release` when the line has no predecessor. The command verifies the previous archive, writes the new release to `<out-dir>`, which must not exist yet, and writes the archive to `<out-dir>.tar`.

```sh
node src/catalogue-releases/cli.ts verify <release-dir>
```

Verification checks the manifest schema, that the release holds exactly the listed files with their checksums, that record paths match their kind and ID and localisation paths their language, that categories, records and localisation files are in order, and that retained categories list no records. Like the mechanics check, it does not re-run validation, so later changes never invalidate a published release.

Then write the line's [conformance suite](conformance.md) as the release's second asset:

```sh
node src/conformance/cli.ts <line> <release-dir> <out-dir>
```

It checks every fixture against the release with VS Data's own code, writes `vs-data-<line>-conformance-v<version>.json`, and writes nothing if one fails. List both assets in the release's `SHA256SUMS`, as `vs-data/loader` fetches only what it lists:

```sh
sha256sum <archive>.tar vs-data-<line>-conformance-v<version>.json > SHA256SUMS
```

The suite is not in the archive or its manifest, so an app that reads only the archive is unaffected.

## Upgrading

Check each category's coverage and unresolved references in the manifest before switching an app to the release. Use the change report to check saved IDs and data joins. Pin a category to its earlier archive or retained source to roll it back.

## Fixtures

[fixtures/catalogue-releases](../fixtures/catalogue-releases) holds two inputs for an invented catalogue with roster, mission, and terrain records and retained mechanics and points. The second renames a unit, merges a duplicate wargear entry, splits a roster option, retires a mission layout, and adds entries without records. [test/catalogue-releases.test.ts](../test/catalogue-releases.test.ts) covers coverage status, cross-category references, change reports, history checks, and repeatable archives.
