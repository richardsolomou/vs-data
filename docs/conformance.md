# Conformance suites

A conformance suite lists questions about one rules line and VS Data's answers, so an app can check that it reads a release the way VS Data means it. The suites are in [conformance](../conformance), one per rules line. A release cut after this page was added ships its line's suite beside the archive as `vs-data-<line>-conformance-v<version>.json`, listed in `SHA256SUMS`.

A suite names its `line` and `rulesVersion`, and each of its `fixtures` has a `kind`, a `name` no other fixture has, and what to `expect`:

| `kind` | Asks | Expects |
| --- | --- | --- |
| `roster` | Is this [saved roster](roster-definitions.md#saved-rosters) legal, priced from the points snapshot `points`? | `legal`, and each problem's `code` with the position of its `unit`, where it has one. |
| `points` | What does `ref` cost in the [points snapshot](points.md) `snapshot`? | `points`, or the `miss` that says why there is no price. |
| `redirect` | What does the saved ID `ref` read as in the release's [identity](catalogue-identity.md#resolving-a-reference)? | Its `status`, and the `ids` of the active entries that stand for it: itself, the entry it is an alias of, or its successors. |

A later release may add a kind, such as placed terrain layouts, or a field. Both are MINOR under the [version rule](catalogue-releases.md#release-versions), so skip a kind and ignore a field you don't know, as `runConformance` does. The JSON Schema in [src/conformance/suite.v1.schema.json](../src/conformance/suite.v1.schema.json) refuses both: it checks the suites in this repository, so don't validate a downloaded suite against it.

## Running a suite

`runConformance` in `vs-data/conformance` runs a suite against your app. Give it a function for each kind your app computes itself:

```ts
import { runConformance } from "vs-data/conformance";

const { failed, skipped } = runConformance(suite, {
  points: ({ ref }) => ({ points: priceOf(ref) }),
});
```

A function returns `undefined` for a fixture your app has no answer to, which is then skipped. Check `skipped`, so a kind you mean to cover never drops out unnoticed. A roster's `problems`, a price's `miss` and a redirect's `status` are compared only where your answer has them, because an app may not keep them.

## Adding a fixture

Write a fixture by hand, or take it from a published record. Work out what it expects from the rule or the record, never by copying what the code returns. Never take one from an app's saved lists.

`pnpm test` runs every suite against VS Data's own code, on the data in this repository. A change to the data a fixture reads, such as a new price, changes the fixture in the same pull request.
