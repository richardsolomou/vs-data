import type { Ref, Resolution, RulesVersion } from "../catalogue-identity/resolve.ts";
import type { Miss, PointsRef } from "../points/lookup.ts";
import type { ProblemCode, Roster } from "../roster-definitions/roster.ts";

// Mirrors suite.v1.schema.json, which checks the suites this repository writes. An app reads a suite through these types.
/** A roster and every problem VS Data finds in it; `points` is the points snapshot it is priced from. */
export type RosterFixture = { kind: "roster"; name: string; roster: Roster; points: string; expect: { legal: boolean; problems: { code: ProblemCode; unit?: number }[] } };
/** A price the release gives, in the points snapshot `snapshot`, or why it gives none. */
export type PointsFixture = { kind: "points"; name: string; snapshot: string; ref: PointsRef; expect: { points: number } | { miss: Miss } };
/** What a saved ID reads as in the release: its status, and the IDs of the active entries that stand for it now. */
export type RedirectFixture = { kind: "redirect"; name: string; ref: Ref; expect: { status: Resolution["status"]; ids: string[] } };
export type Fixture = RosterFixture | PointsFixture | RedirectFixture;
export type Suite = { formatVersion: 1; kind: "conformance-suite"; line: string; rulesVersion: RulesVersion; fixtures: Fixture[] };

/**
 * How an app answers the fixtures, by kind. It leaves out the kinds it doesn't compute, and returns `undefined` for a
 * fixture it has no answer to; both count as skipped. A `problems`, `miss` or `status` it leaves out isn't compared.
 */
export type Implementation = {
  roster?(fixture: RosterFixture): { legal: boolean; problems?: readonly { code: string; unit?: number }[] } | undefined;
  points?(fixture: PointsFixture): { points: number } | { points?: undefined; miss?: string } | undefined;
  redirect?(fixture: RedirectFixture): { ids: readonly string[]; status?: string } | undefined;
};

export type Outcome = { kind: string; name: string };
export type Report = { passed: Outcome[]; skipped: Outcome[]; failed: (Outcome & { expected: unknown; actual: unknown })[] };

/** The name of a release's conformance asset, beside its archive. */
export const conformanceAsset = (line: string, version: string) => `vs-data-${line}-conformance-v${version}.json`;

/**
 * Runs a suite against an app. A kind this package doesn't know is skipped, as a later MINOR release can add one, so
 * check `skipped` for the kinds the app means to cover.
 */
export function runConformance(suite: Suite, implementation: Implementation): Report {
  if (suite.formatVersion !== 1) throw new Error(`this package reads conformance suites of format version 1, not ${suite.formatVersion}`);
  const report: Report = { passed: [], skipped: [], failed: [] };
  for (const fixture of suite.fixtures) {
    const { kind, name } = fixture;
    const compared = compare(fixture, implementation);
    if (!compared) report.skipped.push({ kind, name });
    else if (JSON.stringify(compared.expected) === JSON.stringify(compared.actual)) report.passed.push({ kind, name });
    else report.failed.push({ kind, name, ...compared });
  }
  return report;
}

/** What the fixture expects and what the app answers, in one shape and order, or `undefined` where it has no answer. */
function compare(fixture: Fixture, implementation: Implementation): { expected: unknown; actual: unknown } | undefined {
  switch (fixture.kind) {
    case "roster": {
      const answer = implementation.roster?.(fixture);
      if (!answer) return undefined;
      const { expect } = fixture;
      const shape = (legal: boolean, problems: readonly { code: string; unit?: number }[]) => ({
        legal,
        ...(answer.problems && { problems: problems.map(({ code, unit }) => (unit === undefined ? code : `${code} (unit ${unit})`)).sort() }),
      });
      return { expected: shape(expect.legal, expect.problems), actual: shape(answer.legal, answer.problems ?? []) };
    }
    case "points": {
      const answer = implementation.points?.(fixture);
      if (!answer) return undefined;
      const { expect } = fixture;
      const actual = answer.points === undefined ? { miss: answer.miss ?? ("miss" in expect ? expect.miss : "none") } : { points: answer.points };
      // Only the fields this package knows, as a later MINOR release can add one.
      return { expected: "points" in expect ? { points: expect.points } : { miss: expect.miss }, actual };
    }
    case "redirect": {
      const answer = implementation.redirect?.(fixture);
      if (!answer) return undefined;
      const { expect } = fixture;
      const shape = (status: string | undefined, ids: readonly string[]) => ({ ...(answer.status !== undefined && { status }), ids: [...ids].sort() });
      return { expected: shape(expect.status, expect.ids), actual: shape(answer.status, answer.ids) };
    }
    default:
      return undefined;
  }
}
