import assert from "node:assert/strict";
import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import type { Release } from "../src/catalogue-identity/identity.ts";
import { buildCatalogueRelease, type CatalogueRecord, type Manifest } from "../src/catalogue-releases/catalogue.ts";
import type { ReleaseFiles } from "../src/releases/release.ts";
import { parseSummary, plain, stratagemSummary, validateSummaries } from "../src/rule-summaries/summaries.ts";
import { commonmark } from "./commonmark.ts";

const fixtures = fileURLToPath(new URL("../fixtures/rule-summaries/", import.meta.url));
const json = (path: string): any => JSON.parse(readFileSync(join(fixtures, path), "utf8"));
const identity = (): Release => json("identity.json");
const records = (): CatalogueRecord[] => readdirSync(join(fixtures, "records")).flatMap((c) => readdirSync(join(fixtures, "records", c)).map((f) => json(`records/${c}/${f}`)));
const OATH = { kind: "ability", id: "synthetic.ember-host.smouldering-oath" };
const VOLLEY = "synthetic.ember-host.kindled-vow.ember-volley";
const ERRATA = "synthetic-codex.errata.smouldering-oath";

function errors(change: (identity: Release, records: CatalogueRecord[]) => void) {
  const [id, recs] = [identity(), records()];
  change(id, recs);
  const result = validateSummaries(id, recs);
  return result.ok ? [] : result.errors;
}
const data = (recs: CatalogueRecord[], kind: string, id: string): any => recs.find((r) => r.kind === kind && r.id === id)!.data;

function build(change: (dir: string) => void = () => {}, release = "0.1.0", previous?: ReleaseFiles): ReleaseFiles {
  const dir = mkdtempSync(join(tmpdir(), "rule-summaries-"));
  test.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(fixtures, dir, { recursive: true });
  change(dir);
  const result = buildCatalogueRelease(dir, { release, commit: "0".repeat(40), previous });
  if (!result.ok) assert.fail(result.errors.join("\n"));
  return result.files;
}
const category = (files: ReleaseFiles, name: string) => (JSON.parse(files.get("manifest.json")!) as Manifest).categories.find((c) => c.name === name)!;

test("the synthetic summaries validate and list the FAQ that amends a rule", () => {
  const result = validateSummaries(identity(), records());
  if (!result.ok) assert.fail(result.errors.join("\n"));
  assert.deepEqual(result.summaries.amendedBy(OATH).map((faq) => faq.id), [ERRATA]);
});

test("a mission card with no text of its own validates as complete without a summary", () => {
  const card = (recs: CatalogueRecord[]) => data(recs, "mission-card", "synthetic-pack.hold-the-pyre");
  const none = { text: "none", reason: "The card prints no rules text beyond its awards and actions." };
  assert.deepEqual(errors((_, recs) => { const d = card(recs); delete d.summary; Object.assign(d, none); }), []);
});

test("a mission card cannot carry both a summary and the no-text marker", () => {
  assert.ok(errors((_, recs) => Object.assign(data(recs, "mission-card", "synthetic-pack.hold-the-pyre"), { text: "none", reason: "None." })).length > 0);
});

// A core keyword's record carries the summary and its citations alone: the rules that read it are its summary's
// links and its identity entry's references, never a field of its own.
test("a core keyword's data takes no field beyond the common summary fields", () => {
  assert.ok(errors((_, recs) => Object.assign(data(recs, "core-keyword", "synthetic.veiled"), { parameterized: true })).length > 0);
});

test("rules reference and mission rules build as categories, with undrafted entries unresolved", () => {
  const files = build();
  assert.ok(files.has("schema/rule-summaries/summaries.v2.schema.json"));
  const rules = category(files, "rules-reference");
  const missions = category(files, "mission-rules");
  assert.deepEqual(
    [rules.status, rules.unresolved, missions.status, missions.dependsOn],
    ["partial", [{ kind: "ability", id: "synthetic.ember-host.kindled-vow.cinder-ward" }], "complete", ["rules-reference"]],
  );
});

test("a retired FAQ reports the publications that superseded it", () => {
  const sources = [{ title: "Synthetic Faction Pack: Version 1.2", page: "5" }];
  const files = build(
    (dir) => {
      const path = join(dir, "identity.json");
      const value = JSON.parse(readFileSync(path, "utf8"));
      value.revision = 2;
      value.entries.find((e: { id: string }) => e.id === ERRATA).retired = { replacedBy: [], sources };
      writeFileSync(path, JSON.stringify(value));
      rmSync(join(dir, `records/rules-reference/faq.${ERRATA}.json`));
    },
    "0.2.0",
    build(),
  );
  assert.deepEqual(category(files, "rules-reference").changes.retired, [{ kind: "faq", id: ERRATA, replacedBy: [], sources }]);
});

test("a catalogue record's attribution must be complete", () => {
  const dir = mkdtempSync(join(tmpdir(), "rule-summaries-"));
  test.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(fixtures, dir, { recursive: true });
  const path = join(dir, `records/rules-reference/ability.${OATH.id}.json`);
  const value = JSON.parse(readFileSync(path, "utf8"));
  delete value.attribution.licence;
  writeFileSync(path, JSON.stringify(value));
  const result = buildCatalogueRelease(dir, { release: "0.1.0", commit: "0".repeat(40) });
  assert.deepEqual(result.ok ? [] : result.errors, [`records/rules-reference/ability.${OATH.id}.json: /attribution must have required property 'licence'`]);
});

test("a provisional summary has no citations", () => {
  assert.deepEqual(
    errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { provisional: true, citations: [] })),
    [],
  );
});

test("a provisional summary cannot cite a source it was not checked against", () => {
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).provisional = true)).includes(`ability:${OATH.id} data/citations must NOT have more than 0 items`));
});

test("a summary that is not provisional cites an official source", () => {
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).citations = [])).includes(`ability:${OATH.id} data/citations must NOT have fewer than 1 items`));
});

const CLARIFICATION = "synthetic.shooting-phase.selecting-targets";

test("a clarification's parent is another core rule", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "core-rule", CLARIFICATION).parent = { kind: "core-rule", id: CLARIFICATION })),
    [`core-rule:${CLARIFICATION} parent must be another core-rule`],
  );
});

test("a clarification's parent is a reference of its identity entry", () => {
  assert.deepEqual(
    errors((id) => (id.entries.find((e) => e.id === CLARIFICATION)!.references = [])),
    [`core-rule:${CLARIFICATION} parent core-rule:synthetic.shooting-phase is not a reference of its identity entry`],
  );
});

test("a clarification's parent has no parent of its own", () => {
  assert.deepEqual(
    errors((id, recs) => {
      data(recs, "core-rule", "synthetic.shooting-phase").parent = { kind: "core-rule", id: CLARIFICATION };
      id.entries.find((e) => e.id === "synthetic.shooting-phase")!.references = [{ kind: "core-rule", id: CLARIFICATION }];
    }),
    [`core-rule:synthetic.shooting-phase parent core-rule:${CLARIFICATION} has a parent of its own`, `core-rule:${CLARIFICATION} parent core-rule:synthetic.shooting-phase has a parent of its own`],
  );
});

test("a core rule's order is unique in its document", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "core-rule", CLARIFICATION).order = 1)),
    [`core-rule:${CLARIFICATION} order 1 is core-rule:synthetic.shooting-phase's in Synthetic Core Rules`],
  );
});

test("a core rule's anchor is unique in its document", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "core-rule", CLARIFICATION).anchor = "3.01")),
    [`core-rule:${CLARIFICATION} anchor 3.01 is core-rule:synthetic.shooting-phase's in Synthetic Core Rules`],
  );
});

test("rules of different documents may share an order and an anchor", () => {
  assert.deepEqual(
    errors((_, recs) => Object.assign(data(recs, "core-rule", CLARIFICATION), { document: "Synthetic Event Guide", order: 1, anchor: "3.01" })),
    [],
  );
});

const FLARE_UP = "synthetic.flare-up";

test("a core rule's printed Stratagem is a reference of its identity entry", () => {
  assert.deepEqual(
    errors((id) => delete id.entries.find((e) => e.id === FLARE_UP)!.references),
    [`core-rule:${FLARE_UP} prints ability:synthetic.core.flare-up but its identity entry does not reference it`],
  );
});

test("a core rule's printed Stratagem is a core Stratagem", () => {
  assert.deepEqual(
    errors((id, recs) => {
      data(recs, "core-rule", FLARE_UP).stratagem = { kind: "ability", id: VOLLEY };
      id.entries.find((e) => e.id === FLARE_UP)!.references!.push({ kind: "ability", id: VOLLEY });
    }),
    [`core-rule:${FLARE_UP} prints ability:${VOLLEY}, which is not a core Stratagem`],
  );
});

test("a core rule's printed Stratagem is current", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "core-rule", FLARE_UP).stratagem = { kind: "ability", id: "synthetic.core.missing" })),
    [`core-rule:${FLARE_UP} prints ability:synthetic.core.missing, which is not current in the identity release`],
  );
});

// The volley Stratagem as a Combat Patrol's own rule, as `change` leaves its data.
const patrolErrors = (change: (data: any) => void = () => {}) =>
  errors((id, recs) => {
    const record = structuredClone(recs.find((r) => r.kind === "ability" && r.id === VOLLEY)!);
    change(record.data);
    recs.push({ ...record, kind: "patrol-rule" });
    const { aliases, ...entry } = id.entries.find((e) => e.kind === "ability" && e.id === VOLLEY)!;
    id.entries.push({ ...entry, kind: "patrol-rule" });
  });

test("a Combat Patrol's rule is checked as an ability is", () => {
  assert.deepEqual(patrolErrors(), []);
  assert.deepEqual(patrolErrors((d) => { delete d.cp; }), [`patrol-rule:${VOLLEY} is a Stratagem with no CP cost`]);
  assert.ok(patrolErrors((d) => { d.facts = { format: "vs-data-facts", version: "1", fields: { stratagem: { limit: 3 } } }; }).length > 0);
});

test("a Combat Patrol's rule is of a type a patrol has, and names no wargear or offers", () => {
  const wargear = { kind: "wargear", id: "synthetic.blade" };
  for (const change of [(d: any) => { d.ruleType = "core-stratagem"; }, (d: any) => { d.wargear = [wargear]; }, (d: any) => { d.offers = [OATH, { ...OATH, id: VOLLEY }]; }]) assert.ok(patrolErrors(change).some((e) => e.startsWith(`patrol-rule:${VOLLEY} data`)));
});

test("a Stratagem needs its CP cost", () => {
  assert.deepEqual(
    errors((_, recs) => delete data(recs, "ability", VOLLEY).cp),
    [`ability:${VOLLEY} is a Stratagem with no CP cost`],
  );
});

test("only a Stratagem has a CP cost", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "ability", OATH.id).cp = 1)),
    [`ability:${OATH.id} is not a Stratagem but has a CP cost, Stratagem timing or Stratagem parts`],
  );
});

test("only a Stratagem has parts", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "ability", OATH.id).parts = data(recs, "ability", VOLLEY).parts)),
    [`ability:${OATH.id} is not a Stratagem but has a CP cost, Stratagem timing or Stratagem parts`],
  );
});

test("a Stratagem's summary is its parts joined", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "ability", VOLLEY).parts.target = "An **INFANTRY** or **CHARACTER** unit of yours.")),
    [`ability:${VOLLEY} summary is not its Stratagem parts joined`],
  );
});

test("a Stratagem's parts are joined in order, each after its bold label", () => {
  assert.equal(
    stratagemSummary({ when: "W.", target: "T.", effect: "E.", restrictions: "R." }),
    "**When:** W.\n\n**Target:** T.\n\n**Effect:** E.\n\n**Restrictions:** R.",
  );
});

test("a Stratagem part follows the summary grammar", () => {
  assert.ok(errors((_, recs) => (data(recs, "ability", VOLLEY).parts.effect = "The unit gets _hot_.")).includes(`ability:${VOLLEY} parts/effect block 1 uses markup outside the summary grammar (_)`));
});

test("a Stratagem part opens with a paragraph", () => {
  assert.ok(errors((_, recs) => (data(recs, "ability", VOLLEY).parts.effect = "- one\n- two")).includes(`ability:${VOLLEY} parts/effect does not open with a paragraph`));
});

test("a Stratagem's Detachment is a reference of its identity entry", () => {
  assert.deepEqual(
    errors((id) => id.entries.find((e) => e.id === VOLLEY)!.references!.pop()),
    [`ability:${VOLLEY} names detachment:synthetic.ember-host.kindled-vow but its identity entry does not reference it`],
  );
});

test("a detachment rule names its Detachment as a Stratagem does", () => {
  const detachment = { kind: "detachment", id: "synthetic.ember-host.kindled-vow" };
  assert.deepEqual(
    errors((id, recs) => {
      Object.assign(data(recs, "ability", OATH.id), { ruleType: "detachment-rule", detachment });
      id.entries.find((e) => e.id === OATH.id)!.references!.push(detachment);
    }),
    [],
  );
});

test("an army rule names no Detachment", () => {
  const detachment = { kind: "detachment", id: "synthetic.ember-host.kindled-vow" };
  assert.deepEqual(
    errors((id, recs) => {
      data(recs, "ability", OATH.id).detachment = detachment;
      id.entries.find((e) => e.id === OATH.id)!.references!.push(detachment);
    }),
    [`ability:${OATH.id} names a Detachment but is not a Stratagem, Enhancement or detachment rule`],
  );
});

test("a Stratagem's windows give each of its phases a turn, and differ", () => {
  const timing = (recs: CatalogueRecord[], windows: object[]) => Object.assign(data(recs, "ability", VOLLEY).stratagem, { phases: ["shooting", "fight"], turn: "any", windows });
  assert.deepEqual(errors((_, recs) => timing(recs, [{ phase: "shooting", turn: "opponent" }, { phase: "fight", turn: "any" }])), []);
  assert.deepEqual(
    errors((_, recs) => timing(recs, [{ phase: "fight", turn: "any" }, { phase: "shooting", turn: "opponent" }])),
    [`ability:${VOLLEY} Stratagem windows must give each of its phases, in order, turns that differ, with turn any`],
  );
});

test("a summary must follow the summary grammar", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "weapon-ability", "synthetic.searing").summary = "Searing is _hot_.")),
    ["weapon-ability:synthetic.searing summary block 1 uses markup outside the summary grammar (_)"],
  );
});

test("a summary link must point to a catalogue entry", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "weapon-ability", "synthetic.searing").summary = "See [the codex](https://example.com).")),
    ["weapon-ability:synthetic.searing summary block 1 uses markup outside the summary grammar (https://)"],
  );
});

test("the summary grammar rejects what CommonMark would read as other markup or merge", () => {
  const rejected = ["# Heading", "> Quote", "Two\n\n\nblank lines", "- a\n\n- b", "Lead\n- item", "2. starts at two", "- - nested", "a *b*", "a ***b***", "**open", "[x](vsdata:Bad/id)", "![x](vsdata:a/b)", "`code`", "<b>x</b>", "x &amp; y", "trailing \nspace"];
  assert.deepEqual(rejected.filter((summary) => parseSummary(summary).ok), []);
});

test("plain text keeps the summary's blocks and drops its markup", () => {
  assert.equal(
    plain(data(records(), "core-rule", "synthetic.shooting-phase").summary),
    "In your Shooting phase, each of your units that is eligible to shoot shoots in turn.\n\nFor each unit:\n\n1. Select targets for its ranged weapons.\n2. Resolve those attacks.\n3. Select the next unit.\n\nA unit that has no eligible target cannot be selected.",
  );
});

test("CommonMark reads every fixture summary as the strict parser does", () => {
  for (const record of records()) {
    const parsed = parseSummary((record.data as { summary: string }).summary);
    assert.deepEqual(parsed.ok && parsed.blocks, commonmark((record.data as { summary: string }).summary), record.id);
  }
});

test("a linked rule must be a reference of the record's identity entry", () => {
  assert.deepEqual(
    errors((id) => delete id.entries.find((e) => e.id === OATH.id)!.references),
    [`ability:${OATH.id} names core-ability:synthetic.ashwalk but its identity entry does not reference it`],
  );
});

test("an FAQ must amend at least one catalogued rule", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "faq", ERRATA).amends = [])),
    [`faq:${ERRATA} data/amends must NOT have fewer than 1 items`],
  );
});

test("mechanic facts are checked as mechanic fields", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "ability", VOLLEY).facts.fields.effect.by = 0)),
    [`ability:${VOLLEY} facts/effect/by must NOT be valid`],
  );
});

const AWARD = "synthetic-pack.hold-the-pyre.each-objective";
const ENHANCEMENT = {
  format: "vs-data-facts",
  version: "1",
  fields: { enhancement: { type: "model", points: 15, eligibility: { anyOf: [{ keywords: ["INFANTRY"], factionKeywords: ["SYNTHETIC"] }], excludedKeywords: ["EPIC HERO"] } } },
};

test("typed facts are checked against the shape for the record's kind", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "mission-award", AWARD).facts.fields = { detail: { window: "turn-end" } })),
    [`mission-award:${AWARD} facts must have required property 'award'`],
  );
});

test("a core rule's turn numbers are typed facts of a core rule only", () => {
  const facts = { format: "vs-data-facts", version: "1", fields: { coreCp: { cp: 1 } } };
  assert.deepEqual(errors((_, recs) => (data(recs, "core-rule", CLARIFICATION).facts = facts)), []);
  assert.deepEqual(
    errors((_, recs) => (data(recs, "core-rule", CLARIFICATION).facts = { ...facts, fields: { coreCp: { cp: 0 } } })),
    [`core-rule:${CLARIFICATION} facts/coreCp/cp must be >= 1`],
  );
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", VOLLEY).facts = facts)), [`ability:${VOLLEY} facts must NOT have additional properties`]);
});

test("a core rule can type its tactical draw and the Strategic Reserves share and rounds, beside the detail that printed them", () => {
  const core = (fields: object) => errors((_, recs) => (data(recs, "core-rule", CLARIFICATION).facts = { format: "vs-data-facts", version: "1", fields }));
  assert.deepEqual(core({ tacticalDraw: { draw: 2, phase: "command", at: "phase-start" }, detail: { commandStart: { draw: 2 } } }), []);
  assert.deepEqual(core({ reservesLimit: { percent: 50 }, detail: { pointsCap: { percentOfBattleSizeLimit: 50 } } }), []);
  assert.deepEqual(core({ reservesArrival: { fromRound: 2, destroyedAfterRound: 3 } }), []);
  assert.ok(core({ tacticalDraw: { draw: 2 } }).length);
  assert.ok(core({ reservesLimit: { percent: 0 } }).length);
  assert.ok(core({ reservesLimit: { percent: 101 } }).length);
  assert.ok(core({ reservesArrival: { fromRound: 2 } }).length);
  assert.ok(core({ reservesArrival: { fromRound: 0, destroyedAfterRound: 3 } }).length);
});

test("an Enhancement's eligibility is typed facts of an Enhancement only", () => {
  const asEnhancement = (recs: CatalogueRecord[], facts: object) => Object.assign(data(recs, "ability", OATH.id), { ruleType: "enhancement", facts });
  assert.deepEqual(errors((_, recs) => asEnhancement(recs, ENHANCEMENT)), []);
  assert.deepEqual(
    errors((_, recs) => (data(recs, "ability", VOLLEY).facts = ENHANCEMENT)),
    [`ability:${VOLLEY} facts must NOT have additional properties`],
  );
});

test("typed keywords are upper case", () => {
  const lower = structuredClone(ENHANCEMENT);
  lower.fields.enhancement.eligibility.anyOf[0].keywords = ["Infantry"];
  assert.deepEqual(
    errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { ruleType: "enhancement", facts: lower })),
    [`ability:${OATH.id} facts/enhancement/eligibility/anyOf/0/keywords/0 must match pattern "^[^a-z]*[A-Z0-9][^a-z]*$"`],
  );
});

test("award rounds are ascending", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "mission-award", AWARD).facts.fields.award.rounds = [3, 2])),
    [`mission-award:${AWARD} facts/award/rounds are not in ascending order`],
  );
});

test("typed facts name their format version", () => {
  assert.deepEqual(
    errors((_, recs) => (data(recs, "mission-award", AWARD).facts.version = "2")),
    [`mission-award:${AWARD} facts use vs-data-facts version 2, not 1`],
  );
});

const STRATAGEM = {
  format: "vs-data-facts",
  version: "1",
  fields: {
    stratagem: {
      limit: "battle",
      when: { at: "phase", after: "enemy-selected-targets" },
      target: { count: 1, side: "friendly", entity: "unit", keywords: ["INFANTRY"], conditions: ["targeted-by-the-attacking-unit"] },
    },
  },
};

test("a Stratagem's typed facts give its limit, moment and target, or say what is unresolved", () => {
  const unresolved = structuredClone(STRATAGEM);
  (unresolved.fields.stratagem as { when: object }).when = { unresolved: "event not typed" };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", VOLLEY).facts = STRATAGEM)), []);
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", VOLLEY).facts = unresolved)), []);
});

test("a Stratagem's moment names a typed event", () => {
  const unknown = structuredClone(STRATAGEM);
  unknown.fields.stratagem.when.after = "enemy-sneezed";
  assert.deepEqual(
    errors((_, recs) => (data(recs, "ability", VOLLEY).facts = unknown)),
    [
      `ability:${VOLLEY} facts/stratagem/when/after must be equal to one of the allowed values`,
      `ability:${VOLLEY} facts/stratagem/when/after must match "else" schema`,
      `ability:${VOLLEY} facts/stratagem/when must match "else" schema`,
    ],
  );
});

const EFFECTS = {
  format: "vs-data-facts",
  version: "1",
  fields: {
    grants: { abilities: [{ ability: "Feel No Pain 5+", core: { ability: "feel-no-pain", threshold: 5 }, to: "unit", whileAttached: true, against: ["mortal-wounds"] }] },
    weaponAbilities: [{ ability: "LETHAL HITS", attacks: ["melee"], to: "led-unit" }],
    reminder: { timings: [{ at: "phase-start", phase: "shooting", turn: "own" }] },
    combat: {
      applies: { target: { anyOf: [["INFANTRY"]] }, leading: true },
      readings: [
        { choices: [{ conditions: [{ kind: "leading" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] }], default: 1, roles: ["attacker"] },
        { roles: ["attacker"] },
      ],
      trees: [[{ ask: { unitHas: "INFANTRY" }, yes: 1, no: 2 }, { reading: 0 }, { reading: 1 }]],
      contexts: { "own.many.known": 0, "leading.many.known": 0 },
    },
  },
};

test("an ability's effect blocks give its grants, weapon abilities, reminders and combat readings", () => {
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = EFFECTS)), []);
});

test("a cover source names a current core ability referenced by the record", () => {
  const ashwalk = { kind: "core-ability", id: "synthetic.ashwalk" };
  const path = `ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/coverFrom`;
  const check = (coverFrom: typeof ashwalk, keepReference = true) => errors((identity, records) => {
    if (!keepReference) identity.entries.find((entry) => entry.kind === OATH.kind && entry.id === OATH.id)!.references = [];
    const facts = structuredClone(EFFECTS);
    data(records, "ability", OATH.id).facts = facts;
    data(records, "ability", OATH.id).facts.fields.combat.readings[0].choices[0].effects = [
      { role: "defender", attacks: ["ranged"], rolls: { cover: true }, coverFrom },
    ];
  });
  assert.deepEqual(check(ashwalk), []);
  assert.ok(check({ ...ashwalk, id: "synthetic.unknown" }).includes(`${path} names core-ability:synthetic.unknown, which is not current in the identity release`));
  assert.ok(check(ashwalk, false).includes(`${path} names core-ability:synthetic.ashwalk but its identity entry does not reference it`));
});

test("an activated choice can last one phase, and phase is the only duration it takes", () => {
  const lasting = (condition: unknown) => {
    const facts = structuredClone(EFFECTS);
    facts.fields.combat.readings[0].choices![0].conditions = [condition as { kind: string }];
    return errors((_, recs) => (data(recs, "ability", OATH.id).facts = facts));
  };
  assert.deepEqual(lasting({ kind: "activated" }), []);
  assert.deepEqual(lasting({ kind: "activated", lasts: "phase" }), []);
  assert.notDeepEqual(lasting({ kind: "activated", lasts: "turn" }), []);
  assert.notDeepEqual(lasting({ kind: "leading", lasts: "phase" }), []);
});

const SPEAR = "synthetic.ember-host.cinder-spear";
type Facts = typeof EFFECTS & { fields: { detail?: unknown } };
type Place = (facts: Facts, condition: { kind: string }) => void;
const inFirstChoice: Place = (facts, condition) => {
  facts.fields.combat.readings[0].choices![0].conditions = [condition];
};
const carrying = (wargear: string[], change: (identity: Release) => void = () => {}, place: Place = inFirstChoice) => {
  const facts: Facts = structuredClone(EFFECTS);
  place(facts, { kind: "carries", wargear } as { kind: string });
  return errors((id, recs) => {
    id.entries.push({ kind: "wargear", id: SPEAR, name: "Cinder spear" } as (typeof id.entries)[number]);
    change(id);
    data(recs, "ability", OATH.id).facts = facts;
  });
};
const referencingSpear = (id: Release) => {
  const oath = id.entries.find((e) => e.kind === OATH.kind && e.id === OATH.id)!;
  oath.references = [...(oath.references ?? []), { kind: "wargear", id: SPEAR }];
};

test("a choice can hold while the model carries wargear the record references", () => {
  assert.deepEqual(carrying([SPEAR], referencingSpear), []);
});

test("a carries condition names at least one piece of wargear, each once", () => {
  assert.ok(carrying([], referencingSpear).some((e) => e.endsWith("/conditions/0/wargear must NOT have fewer than 1 items")));
  // Ajv's generated code, which any change to the schema can move, decides the order the two items are named in.
  assert.ok(carrying([SPEAR, SPEAR], referencingSpear).some((e) => /\/conditions\/0\/wargear must NOT have duplicate items \(items ## (0 and 1|1 and 0) are identical\)$/.test(e)));
});

test("a carries condition names current wargear its identity entry references", () => {
  assert.ok(carrying([SPEAR]).includes(`ability:${OATH.id} facts carry wargear:${SPEAR} but its identity entry does not reference it`));
  assert.ok(carrying(["synthetic.ember-host.lost-spear"]).includes(`ability:${OATH.id} facts carry wargear:synthetic.ember-host.lost-spear, which is not current in the identity release`));
  assert.ok(
    carrying([SPEAR, "synthetic.ember-host.lost-spear"], referencingSpear).includes(
      `ability:${OATH.id} facts carry wargear:synthetic.ember-host.lost-spear, which is not current in the identity release`,
    ),
  );
});

test("a carries condition in a shown choice names wargear its identity entry references", () => {
  const inShownChoice: Place = (facts, condition) => {
    facts.fields.combat.readings[1] = {
      roles: ["attacker"],
      shown: { choices: [{ conditions: [condition], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] }], default: 0 },
    } as (typeof facts.fields.combat.readings)[1];
  };
  assert.deepEqual(carrying([SPEAR], referencingSpear, inShownChoice), []);
  assert.ok(carrying([SPEAR], undefined, inShownChoice).includes(`ability:${OATH.id} facts carry wargear:${SPEAR} but its identity entry does not reference it`));
});

test("a carries object in an open detail block names no wargear ID", () => {
  assert.deepEqual(carrying(["Cinder spear"], undefined, (facts, condition) => void (facts.fields.detail = { condition })), []);
});

// Devoted to Pain needs two macro-scalpels on one model (vs-data#331): `count` is how many of each piece, one when left out.
test("a carries condition can ask for more than one of each piece, and leaves one unsaid", () => {
  const counted = (count: unknown) => carrying([SPEAR], referencingSpear, (facts) => void (facts.fields.combat.readings[0].choices![0].conditions = [{ kind: "carries", wargear: [SPEAR], count } as { kind: string }]));
  assert.deepEqual(counted(2), []);
  for (const count of [1, 0, 1.5]) assert.ok(counted(count).some((e) => e.includes("/conditions/0/count must")), String(count));
});

const withCpGain = (cpGain: unknown) =>
  errors((_, recs) => (data(recs, "ability", OATH.id).facts = { format: "vs-data-facts", version: "1", fields: { cpGain } }));

test("a CP gain block gives the moment or the event a rule gains 1CP at, and the condition it needs", () => {
  for (const cpGain of [
    { timing: { at: "phase-start", phase: "command", turn: "own" }, condition: "on-battlefield" },
    { timing: { at: "round-start" }, condition: "warlord" },
    { timing: { at: "round-end", firstRoundOnly: true } },
    { timing: { at: "phase-end", phase: "fight", turn: "any" } },
    { timing: { at: "turn-start", turn: "own" } },
    { timing: { at: "turn-end", turn: "opponent" } },
    { event: "oath-deed-completed" },
    { event: "oath-deed-completed", conditional: true },
    { unresolved: "Gains 1CP only on a 4+." },
  ])
    assert.deepEqual(withCpGain(cpGain), [], JSON.stringify(cpGain));
});

test("a CP gain happens in one named phase, in a named player's turn, or as a battle round starts or ends for both players", () => {
  for (const cpGain of [
    { timing: { at: "phase-start", phase: "any", turn: "own" } },
    { timing: { at: "turn-start" } },
    { timing: { at: "round-start", turn: "any" } },
    { timing: { at: "round-start", turn: "own" } },
  ])
    assert.notDeepEqual(withCpGain(cpGain), [], JSON.stringify(cpGain));
});

test("a CP gain is one 1CP entry with a known moment and condition or a known event, or a stated reason it is unresolved", () => {
  for (const cpGain of [
    { condition: "warlord" },
    { timing: { at: "round-start" }, condition: "on-objective" },
    { timing: { at: "round-start" }, amount: 2 },
    [{ timing: { at: "round-start" } }],
    { unresolved: " " },
    { event: "unit-destroyed" },
    { event: "oath-deed-completed", conditional: false },
    { event: "oath-deed-completed", condition: "warlord" },
    { event: "oath-deed-completed", timing: { at: "round-start" } },
    { event: "oath-deed-completed", unresolved: "Gains 1CP only on a 4+." },
    { event: "enemy-unit-destroyed" },
  ])
    assert.notDeepEqual(withCpGain(cpGain), [], JSON.stringify(cpGain));
});

test("MFM 1.6 types exactly the CP gains a consumer applies on its own, and marks the rest", () => {
  // A converted update that drops or changes one of these changes how many CP a tracked battle gives, or hides a gain a
  // player records by hand.
  const dir = fileURLToPath(new URL("../data/mfm-1-6/rule-summaries/records/rules-reference/", import.meta.url));
  const gains = readdirSync(dir)
    .map((file): any => JSON.parse(readFileSync(join(dir, file), "utf8")))
    .filter((record) => record.kind === "ability" && record.data.facts?.fields?.cpGain);
  const unresolved: Record<string, string[]> = {};
  for (const record of gains) {
    const reason = record.data.facts.fields.cpGain.unresolved;
    if (reason) (unresolved[reason] ??= []).push(record.id);
  }
  for (const ids of Object.values(unresolved)) ids.sort();
  assert.deepEqual(unresolved, {
    "The CP follows an event, not a moment of the battle.": [
      "adepta-sororitas.champions-of-faith.eyes-of-the-oracle",
      "adeptus-mechanicus.archaeopter-fusilave.command-uplink",
      "adeptus-mechanicus.archaeopter-stratoraptor.command-uplink",
      "adeptus-mechanicus.archaeopter-transvector.command-uplink",
      "adeptus-mechanicus.ironstrider-ballistarii.broad-spectrum-data-tether",
      "adeptus-mechanicus.onager-dunecrawler.broad-spectrum-data-tether",
      "adeptus-mechanicus.secutarii-hoplites.enhanced-data-tether",
      "adeptus-mechanicus.secutarii-peltasts.enhanced-data-tether",
      "adeptus-mechanicus.serberys-raiders.enhanced-data-tether",
      "adeptus-mechanicus.skitarii-rangers.enhanced-data-tether",
      "adeptus-mechanicus.skitarii-vanguard.enhanced-data-tether",
      "adeptus-mechanicus.skorpius-disintegrator.broad-spectrum-data-tether",
      "adeptus-mechanicus.skorpius-dunerider.broad-spectrum-data-tether",
      "adeptus-mechanicus.sydonian-dragoons-with-radium-jezzails.broad-spectrum-data-tether",
      "adeptus-mechanicus.sydonian-dragoons-with-taser-lances.broad-spectrum-data-tether",
      "astra-militarum.cadian-recon-squad.vox-caster",
      "astra-militarum.cadian-shock-troops.vox-caster",
      "astra-militarum.catachan-jungle-fighters.vox-caster",
      "astra-militarum.death-korps-of-krieg.vox-caster",
      "astra-militarum.kasrkin.vox-caster",
      "astra-militarum.tempestus-scions.vox-caster",
      "chaos-daemons.skulltaker.skulls-for-khorne",
      "chaos-space-marines.abaddon-the-despoiler.dark-destiny",
      "chaos-space-marines.master-of-executions.trophy-taker",
      "chaos-space-marines.pactbound-zealots.eye-of-tzeentch",
      "chaos-space-marines.soulforged-warpack.soul-harvester",
      "chaos-space-marines.veterans-of-the-long-war.eye-of-abaddon",
      "drukhari.archtormentor.cruel-example",
      "drukhari.succubus.bloody-spectacle",
      "grey-knights.brotherhood-champion.inspiring-exemplar",
      "imperial-agents.inquisitor-coteaz.spy-network",
      "imperial-agents.inquisitor.power-of-the-rosette",
      "imperial-agents.spectrus-kill-team.infiltrator-comms-array",
      "leagues-of-votann.hernkyn-pioneers.multiwave-comms-array",
      "necrons.canoptek-court.autodivinator",
      "necrons.cryptek-conclave.quantum-abacus",
      "space-marines.apothecary-on-bike.gene-seed-recovery",
      "space-marines.rhino-primaris.orbital-comms-array",
      "tau-empire.commander-shadowsun.command-link-drone-aura",
      "tau-empire.remote-sensor-tower.orbital-comms-array-aura",
      "tau-empire.retaliation-cadre.puretide-engram-neurochip",
      "tyranids.deathleaper.feeder-tendrils",
      "tyranids.lictor.feeder-tendrils",
      "tyranids.macro-organism.feeder-tendrils",
      "tyranids.neurolictor.feeder-tendrils",
      "world-eaters.bloodcult-champion.murderous-insight",
      "world-eaters.master-of-executions.a-worthy-skull",
      "world-eaters.possessed-slaughterband.killing-clarity",
    ],
    "The CP depends on a roll or a test.": [
      "adeptus-mechanicus.explorator-maniple.magos",
      "aeldari.windrider-host.echoes-of-ulthanesh",
      "chaos-daemons.kairos-fateweaver.one-head-looks-forward",
      "chaos-space-marines.cult-of-the-arkifane.wyredjinn",
      "chaos-space-marines.dread-talons.eater-of-dread",
      "chaos-space-marines.renegade-raiders.despots-claim",
      "death-guard.tallyman.sevenfold-chant",
      "emperors-children.infractors.icon-of-excess",
      "emperors-children.tormentors.icon-of-excess",
      "genestealer-cults.acolyte-hybrids-with-autopistols.claimed-for-the-cult",
      "tau-empire.ethereal.coordinated-leadership",
      "unaligned-forces.bastion.comms-antenna",
      "unaligned-forces.castellum-stronghold.comms-antenna",
      "unaligned-forces.firestorm-redoubt.comms-antenna",
      "unaligned-forces.wall-of-martyrs-bunker.comms-antenna",
    ],
    "The CP depends on a choice or a cost.": [
      "adepta-sororitas.junith-eruita.fiery-conviction",
      "chaos-space-marines.masters-of-the-maelstrom.choice-samples",
      "drukhari.realspace-raiders.labyrinthine-cunning",
      "leagues-of-votann.brandfast-oathband.tactical-alchemy",
    ],
    "The CP depends on a condition no field types.": [
      "chaos-daemons.epidemius.tally-of-pestilence",
    ],
    "The CP is an exception to the limit of 1CP per battle round.": [
      "imperial-knights.code-chivalric",
    ],
  });
  const typed = Object.fromEntries(
    gains.filter((record) => !("unresolved" in record.data.facts.fields.cpGain)).map((record) => [record.id, record.data.facts.fields.cpGain]),
  );
  const commandPhase = { timing: { at: "phase-start", phase: "command", turn: "own" }, condition: "on-battlefield" };
  const roundStart = { timing: { at: "round-start" }, condition: "warlord" };
  assert.deepEqual(typed, {
    "adeptus-custodes.aquila-commander": roundStart,
    "aeldari.eldrad-ulthran.diviner-of-futures": commandPhase,
    "astra-militarum.lord-solar-leontus.the-lord-solar": commandPhase,
    "imperial-knights.questoris-companions.heroes-of-legend": { event: "oath-deed-completed", conditional: true },
    "necrons.imotekh-the-stormlord.grand-strategist": commandPhase,
    "orks.da-boss": roundStart,
    "space-marines.transhuman-strategist": roundStart,
    "tyranids.the-swarmlord.hive-commander": commandPhase,
  });
});

const BATTLE_SHOCK = {
  format: "vs-data-facts",
  version: "1",
  fields: {
    battleShock: {
      tests: [
        { timing: { at: "phase-start", phase: "fight", turn: "any" }, to: "engaged", modifier: -1 },
        { after: "shooting", to: "hit", select: "one", recipientKeywords: ["INFANTRY"], excludedKeywords: ["FLY"], limit: "once-per-turn" },
        { battleShockStep: "opponent", to: "within", withinInches: 6, conditions: [{ kind: "target-below-starting-strength" }] },
      ],
      modifiers: [
        { tests: ["battle-shock", "leadership"], to: "enemy", withinInches: 6, add: -1 },
        { tests: ["battle-shock"], to: "friendly", withinInches: 6, recipientKeywords: ["ADEPTA SORORITAS"], reroll: true },
        { tests: ["leadership"], to: "led-unit", reroll: true },
      ],
      clears: [{ timing: { at: "phase-start", phase: "any", turn: "any" }, to: "friendly", withinInches: 12, recipientKeywords: ["ASTRA MILITARUM INFANTRY"], limit: "once-per-turn", cost: "one-model-destroyed" }],
    },
  },
};

test("a Battle-shock block gives the tests a rule forces on enemy units, its test modifiers and the units it clears", () => {
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = BATTLE_SHOCK)), []);
});

test("a forced Battle-shock test has one trigger", () => {
  const both = structuredClone(BATTLE_SHOCK);
  Object.assign(both.fields.battleShock.tests[0]!, { after: "fighting" });
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = both)).includes(`ability:${OATH.id} facts/battleShock/tests/0 must match exactly one schema in oneOf`));
});

test("an ability's or Enhancement's forced Battle-shock test or clear gives its trigger", () => {
  const untriggered = structuredClone(BATTLE_SHOCK);
  delete (untriggered.fields.battleShock.tests[1] as Record<string, unknown>).after;
  delete (untriggered.fields.battleShock.clears[0] as Record<string, unknown>).timing;
  for (const ruleType of ["unit-ability", "enhancement"]) {
    const found = errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { ruleType, facts: untriggered }));
    assert.ok(found.includes(`ability:${OATH.id} facts/battleShock/tests/1 must match a schema in anyOf`), found.join("\n"));
    assert.ok(found.includes(`ability:${OATH.id} facts/battleShock/clears/0 must match a schema in anyOf`), found.join("\n"));
  }
});

// A Stratagem's Battle-shock test and clear, with no trigger of their own.
const STRATAGEM_SHOCK = { tests: [{ to: "engaged" }], clears: [{ to: "unit" }] };
const stratagemShock = (change: (fields: { stratagem?: { when: Record<string, unknown> }; battleShock: typeof STRATAGEM_SHOCK }) => void = () => {}) => {
  const fields = structuredClone({ ...STRATAGEM.fields, battleShock: STRATAGEM_SHOCK });
  change(fields);
  return errors((_, recs) => (data(recs, "ability", VOLLEY).facts = { ...STRATAGEM, fields }));
};

test("a Stratagem's Battle-shock test or clear takes its moment from the Stratagem's typed When", () => {
  assert.deepEqual(stratagemShock(), []);
});

test("a Stratagem's Battle-shock entry gives its own trigger where the Stratagem's When is not typed", () => {
  for (const change of [
    (f: { stratagem?: { when: Record<string, unknown> } }) => (f.stratagem!.when = { unresolved: "event not typed" }),
    (f: { stratagem?: { when: Record<string, unknown> } }) => (f.stratagem!.when.after = { unresolved: "event not typed" }),
    (f: { stratagem?: { when: Record<string, unknown> } }) => delete f.stratagem,
  ]) {
    const found = stratagemShock(change);
    assert.ok(found.includes(`ability:${VOLLEY} facts/battleShock/tests/0 must match a schema in anyOf`), found.join("\n"));
    assert.ok(found.includes(`ability:${VOLLEY} facts/battleShock/clears/0 must match a schema in anyOf`), found.join("\n"));
    // An entry that gives its own trigger needs no typed When.
    const { tests, clears } = BATTLE_SHOCK.fields.battleShock;
    assert.deepEqual(stratagemShock((f) => (change(f), (f.battleShock = { tests, clears }))), []);
  }
});

test("a Stratagem's Battle-shock test can go to the unit its When names, apart from its target", () => {
  assert.deepEqual(stratagemShock((f) => (f.battleShock.tests[0]!.to = "triggering")), []);
});

test("a Battle-shock test for the unit a When names needs a Stratagem whose When names one", () => {
  for (const change of [
    (f: { stratagem?: { when: Record<string, unknown> } }) => delete f.stratagem!.when.after,
    (f: { stratagem?: { when: Record<string, unknown> } }) => (f.stratagem!.when.after = { unresolved: "event not typed" }),
    (f: { stratagem?: { when: Record<string, unknown> } }) => delete f.stratagem,
  ]) {
    const found = stratagemShock((f) => (change(f), (f.battleShock.tests[0]!.to = "triggering")));
    assert.ok(found.length > 0, String(change));
  }
  const untyped = stratagemShock((f) => (delete f.stratagem!.when.after, (f.battleShock.tests[0]!.to = "triggering")));
  assert.ok(untyped.includes(`ability:${VOLLEY} facts/stratagem/when must have required property 'after'`), untyped.join("\n"));
  for (const ruleType of ["unit-ability", "enhancement"]) {
    const found = errors((_, recs) =>
      Object.assign(data(recs, "ability", OATH.id), { ruleType, facts: { format: "vs-data-facts", version: "1", fields: { battleShock: { tests: [{ to: "triggering" }] } } } }),
    );
    assert.ok(found.includes(`ability:${OATH.id} facts/battleShock/tests/0 must match a schema in anyOf`), found.join("\n"));
  }
});

// Grav-inhibitor Field's charging unit takes a mortal wound for each 6 on a D6 rolled for each of its models (vs-data#383).
const TRIGGERING_MORTALS = { timing: "outside-attacks", rolls: 1, perModel: true, to: "triggering", outcomes: [{ min: 6, max: 6, damage: { dice: 0, sides: 6, bonus: 1 } }] };
const stratagemMortals = (change: (fields: { stratagem?: { when: Record<string, unknown> }; combat: typeof EFFECTS.fields.combat }) => void = () => {}) => {
  const combat = structuredClone(EFFECTS.fields.combat);
  combat.readings[0]!.choices![0]!.effects = [{ role: "attacker", attacks: ["melee"], mortalWounds: structuredClone(TRIGGERING_MORTALS) } as never];
  const fields = structuredClone({ ...STRATAGEM.fields, combat });
  change(fields);
  return errors((_, recs) => Object.assign(data(recs, "ability", VOLLEY), { facts: { ...STRATAGEM, fields } }));
};
const mortalsOf = (fields: { combat: typeof EFFECTS.fields.combat }) =>
  (fields.combat.readings[0]!.choices![0]!.effects[0] as unknown as { mortalWounds: Record<string, unknown> }).mortalWounds;

test("a Stratagem's mortal wounds can go to the unit its When names, rolled for each of its models", () => {
  assert.deepEqual(stratagemMortals(), []);
});

test("mortal wounds for the unit a When names need a Stratagem whose When names one", () => {
  for (const change of [
    (f: { stratagem?: { when: Record<string, unknown> } }) => delete f.stratagem!.when.after,
    (f: { stratagem?: { when: Record<string, unknown> } }) => (f.stratagem!.when.after = { unresolved: "event not typed" }),
    (f: { stratagem?: { when: Record<string, unknown> } }) => delete f.stratagem,
  ]) {
    const found = stratagemMortals(change);
    assert.ok(found.includes(`ability:${VOLLEY} facts give mortal wounds to the unit a When names, but no Stratagem When names one`), `${String(change)}\n${found.join("\n")}`);
  }
});

test("mortal wounds for the unit a When names fall outside the attacks", () => {
  for (const timing of ["before", "after"]) {
    const found = stratagemMortals((f) => (mortalsOf(f).timing = timing));
    assert.ok(found.some((e) => e.endsWith("/mortalWounds/timing must be equal to constant")), `${timing}\n${found.join("\n")}`);
  }
  assert.ok(stratagemMortals((f) => (mortalsOf(f).to = "target")).some((e) => e.endsWith("/mortalWounds/to must be equal to one of the allowed values")));
});

// Fail-safe Detonator answers a friendly model's destruction: it picks that model's Deadly Demise result, or rolls for each
// unit within 6" of the model (vs-data#384).
type Destroyed = Parameters<NonNullable<Parameters<typeof stratagemMortals>[0]>>[0];
const aroundDestroyed = (fields: Destroyed) => {
  fields.stratagem!.when.after = "friendly-destroyed";
  fields.combat.readings[0]!.choices![0]!.effects = [
    { role: "attacker", attacks: ["melee"], mortalWounds: { timing: "outside-attacks", rolls: 1, to: "around-destroyed", withinInches: 6, outcomes: [{ min: 4, max: 6, damage: { dice: 1, sides: 3, bonus: 0 } }] } } as never,
  ];
};
const pickedDemise = (fields: Destroyed, results: number[] = [1, 6]) => {
  fields.stratagem!.when.after = "friendly-destroyed";
  fields.combat.readings[0]!.choices![0]!.effects = [{ role: "attacker", attacks: ["melee"], deadlyDemise: { results } } as never];
};

test("a Stratagem can pick a destroyed model's Deadly Demise result, or give mortal wounds around the model", () => {
  assert.deepEqual(stratagemMortals(aroundDestroyed), []);
  assert.deepEqual(stratagemMortals((f) => pickedDemise(f)), []);
  for (const results of [[], [0], [7], [6, 6]]) assert.ok(stratagemMortals((f) => pickedDemise(f, results)).some((e) => e.includes("/deadlyDemise/results")), String(results));
});

test("any rule can say when a Deadly Demise goes off, though only a Stratagem picks its result", () => {
  const demise = (deadlyDemise: object) => {
    const given = structuredClone(EFFECTS);
    given.fields.combat.readings[0]!.choices![0]!.effects = [{ role: "attacker", attacks: ["ranged"], deadlyDemise } as never];
    return errors((_, recs) => (data(recs, "ability", OATH.id).facts = given));
  };
  assert.deepEqual(demise({ min: 3 }), []);
  assert.ok(demise({ results: [6] }).includes(`ability:${OATH.id} facts act on a destroyed model, but no Stratagem When answers a friendly model's destruction`));
  for (const both of [{}, { min: 6 }, { min: 3, results: [6] }]) assert.ok(demise(both).some((e) => e.includes("/deadlyDemise")), JSON.stringify(both));
});

test("an effect on a destroyed model needs a Stratagem that answers a friendly model's destruction", () => {
  for (const effect of [aroundDestroyed, (f: Destroyed) => pickedDemise(f)]) {
    for (const change of [(f: Destroyed) => (f.stratagem!.when.after = "enemy-shot"), (f: Destroyed) => delete f.stratagem]) {
      const found = stratagemMortals((f) => (effect(f), change(f)));
      assert.ok(found.includes(`ability:${VOLLEY} facts act on a destroyed model, but no Stratagem When answers a friendly model's destruction`), `${String(change)}\n${found.join("\n")}`);
    }
  }
});

test("mortal wounds around a destroyed model give their range, fall outside the attacks and count units, not models", () => {
  for (const change of [(m: Record<string, unknown>) => delete m.withinInches, (m: Record<string, unknown>) => (m.timing = "after"), (m: Record<string, unknown>) => (m.perModel = true), (m: Record<string, unknown>) => (m.to = "triggering")]) {
    const found = stratagemMortals((f) => (aroundDestroyed(f), change(mortalsOf(f))));
    assert.ok(found.some((e) => e.includes("/mortalWounds")), `${String(change)}\n${found.join("\n")}`);
  }
});

test("a Battle-shock test for the unit a When names takes no trigger, range or pick of its own", () => {
  for (const own of [{ after: "fighting" }, { battleShockStep: "own" }, { withinInches: 6 }, { select: "one" }]) {
    const found = stratagemShock((f) => Object.assign(f.battleShock.tests[0]!, { to: "triggering", ...own }));
    assert.ok(found.includes(`ability:${VOLLEY} facts/battleShock/tests/0 must NOT be valid`), `${JSON.stringify(own)}\n${found.join("\n")}`);
  }
});

test("a Stratagem's Battle-shock entry has at most one trigger", () => {
  const found = stratagemShock((f) => Object.assign(f.battleShock.tests[0]!, { after: "fighting", battleShockStep: "own" }));
  assert.ok(found.includes(`ability:${VOLLEY} facts/battleShock/tests/0 must match exactly one schema in oneOf`), found.join("\n"));
});

test("a Stratagem's Battle-shock modifier reaches no unit the rule's model leads", () => {
  const modifier = (to: string) => stratagemShock((f) => Object.assign(f.battleShock, { modifiers: [{ tests: ["leadership"], to, reroll: true }] }));
  assert.deepEqual(modifier("unit"), []);
  const found = modifier("led-unit");
  assert.ok(found.includes(`ability:${VOLLEY} facts/battleShock/modifiers/0/to must be equal to one of the allowed values`), found.join("\n"));
});

test("a Battle-shock test modifier adds to tests or re-rolls them, not both", () => {
  const mixed = structuredClone(BATTLE_SHOCK);
  Object.assign(mixed.fields.battleShock.modifiers[0]!, { reroll: true });
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = mixed)).includes(`ability:${OATH.id} facts/battleShock/modifiers/0 must match exactly one schema in oneOf`));
});

test("a Battle-shock aura gives its range", () => {
  const unranged = structuredClone(BATTLE_SHOCK);
  delete (unranged.fields.battleShock.clears[0] as Record<string, unknown>).withinInches;
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = unranged)).includes(`ability:${OATH.id} facts/battleShock/clears/0 must have required property 'withinInches'`));
});

const RESTORES = {
  format: "vs-data-facts",
  version: "1",
  fields: {
    restores: {
      entries: [
        {
          kind: "return",
          when: { phase: "command", turn: "own", start: true },
          to: "led-unit",
          models: { dice: 1, sides: 3, bonus: 1 },
          upTo: true,
          excludedModelKeywords: ["CHARACTER"],
          bodyguard: true,
          conditions: [{ kind: "below-starting-strength" }],
          instead: [{ conditions: [{ kind: "on-objective" }], models: 3 }],
        },
        { kind: "return", after: "kill", to: "friendly", select: "one", withinInches: 12, recipientKeywords: ["PLAGUEBEARERS"], excludedKeywords: ["CHARACTER"], models: 1, modelNames: ["Plaguebearer"], wounds: "full", limit: "once-per-phase" },
        { kind: "return", to: "unit", all: true, modelKeywords: ["GUARDIANS"] },
        { kind: "revive", destroyed: true, to: "self", roll: { min: 2 }, wounds: 3, limit: "once-per-battle" },
      ],
    },
  },
};

const restoresErrors = (facts: unknown) => errors((_, recs) => (data(recs, "ability", OATH.id).facts = facts));
const entry = (facts: typeof RESTORES, i: number) => facts.fields.restores.entries[i] as Record<string, unknown>;

test("a restores block gives the destroyed models a rule returns, revives or replaces", () => {
  assert.deepEqual(restoresErrors(RESTORES), []);
});

test("only a Stratagem's restore goes to its target", () => {
  const targeted = structuredClone(RESTORES);
  Object.assign(entry(targeted, 2), { to: "target" });
  for (const ruleType of ["unit-ability", "detachment-rule", "enhancement"]) {
    const found = errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { ruleType, facts: targeted }));
    assert.ok(found.includes(`ability:${OATH.id} facts/restores/entries/2/to must be equal to one of the allowed values`), found.join("\n"));
  }
});

// A Stratagem's restores: to the unit its Target names, a new unit in its place, or a friendly unit near it.
const STRATAGEM_RESTORES = {
  entries: [
    { kind: "return", to: "target", all: true, modelKeywords: ["GUARDIANS"] },
    { kind: "new-unit", to: "target" },
    { kind: "return", to: "friendly", withinInches: 6, models: 1 },
  ] as Record<string, unknown>[],
};
const stratagemRestores = (change: (entries: Record<string, unknown>[]) => void = () => {}) => {
  const fields = structuredClone({ ...STRATAGEM.fields, restores: STRATAGEM_RESTORES });
  change(fields.restores.entries);
  return errors((_, recs) => (data(recs, "ability", VOLLEY).facts = { ...STRATAGEM, fields }));
};

test("a Stratagem's restore goes to its target or a friendly unit, not to a unit or model of the rule's own", () => {
  assert.deepEqual(stratagemRestores(), []);
  for (const own of [{ ...STRATAGEM_RESTORES.entries[0], to: "unit" }, { ...STRATAGEM_RESTORES.entries[0], to: "led-unit" }, { kind: "revive", destroyed: true, to: "self" }]) {
    const found = stratagemRestores((e) => (e[0] = own));
    assert.ok(found.includes(`ability:${VOLLEY} facts/restores/entries/0/to must be equal to one of the allowed values`), found.join("\n"));
  }
});

test("a restore has at most one trigger", () => {
  const both = structuredClone(RESTORES);
  Object.assign(entry(both, 0), { after: "kill" });
  assert.ok(restoresErrors(both).includes(`ability:${OATH.id} facts/restores/entries/0 must NOT be valid`));
});

test("a return counts its models or returns them all, not both", () => {
  const both = structuredClone(RESTORES);
  Object.assign(entry(both, 1), { all: true });
  assert.ok(restoresErrors(both).includes(`ability:${OATH.id} facts/restores/entries/1 must NOT be valid`));
});

test("a return of up to a number gives that number", () => {
  const uncounted = structuredClone(RESTORES);
  Object.assign(entry(uncounted, 2), { upTo: true });
  assert.ok(restoresErrors(uncounted).includes(`ability:${OATH.id} facts/restores/entries/2 must have required property 'models'`));
});

test("a restore to a friendly unit gives its range", () => {
  const unranged = structuredClone(RESTORES);
  delete entry(unranged, 1).withinInches;
  assert.ok(restoresErrors(unranged).includes(`ability:${OATH.id} facts/restores/entries/1 must have required property 'withinInches'`));
});

test("a revive happens when its model is destroyed", () => {
  const untriggered = structuredClone(RESTORES);
  delete entry(untriggered, 3).destroyed;
  assert.ok(restoresErrors(untriggered).includes(`ability:${OATH.id} facts/restores/entries/3 must have required property 'destroyed'`));
});

test("only a revive is triggered by its own model's destruction", () => {
  const misplaced = structuredClone(RESTORES);
  Object.assign(entry(misplaced, 2), { destroyed: true });
  assert.ok(restoresErrors(misplaced).includes(`ability:${OATH.id} facts/restores/entries/2/kind must be equal to constant`));
});

test("a revive counts no models", () => {
  const counted = structuredClone(RESTORES);
  Object.assign(entry(counted, 3), { models: 1 });
  assert.ok(restoresErrors(counted).includes(`ability:${OATH.id} facts/restores/entries/3 must NOT be valid`));
});

test("a returned model's wounds are full or a number", () => {
  const rolled = structuredClone(RESTORES);
  Object.assign(entry(rolled, 1), { wounds: { dice: 1, sides: 3, bonus: 0 } });
  assert.ok(restoresErrors(rolled).includes(`ability:${OATH.id} facts/restores/entries/1/wounds must match exactly one schema in oneOf`));
});

test("only a revive restores the rule's own model", () => {
  const own = structuredClone(RESTORES);
  Object.assign(entry(own, 0), { to: "self" });
  assert.ok(restoresErrors(own).includes(`ability:${OATH.id} facts/restores/entries/0/kind must be equal to constant`));
});

test("a range belongs to a restore to a friendly unit", () => {
  const ranged = structuredClone(RESTORES);
  Object.assign(entry(ranged, 0), { withinInches: 6 });
  assert.ok(restoresErrors(ranged).includes(`ability:${OATH.id} facts/restores/entries/0/to must be equal to constant`));
});

test("a selection belongs to a restore to a friendly unit", () => {
  const selected = structuredClone(RESTORES);
  Object.assign(entry(selected, 2), { select: "one" });
  assert.ok(restoresErrors(selected).includes(`ability:${OATH.id} facts/restores/entries/2/to must be equal to constant`));
});

test("a unit below its own Starting Strength is a restores condition only", () => {
  const elsewhere = structuredClone(BATTLE_SHOCK);
  elsewhere.fields.battleShock.tests[2]!.conditions = [{ kind: "below-starting-strength" }];
  assert.ok(restoresErrors(elsewhere).includes(`ability:${OATH.id} facts/battleShock/tests/2/conditions/0 must match exactly one schema in oneOf`));
});

const HEALS = {
  format: "vs-data-facts",
  version: "1",
  fields: {
    heals: {
      entries: [
        { kind: "unit", wounds: { dice: 1, sides: 6, bonus: 0 }, when: { phase: "any", turn: "any", end: true }, to: "friendly", select: "one", withinInches: 6, recipientKeywords: ["NECRONS INFANTRY"], activation: { kind: "ability", id: OATH.id }, limit: "once-per-battle", shared: { name: "resurrect", limit: "once-per-turn" }, optional: true },
        { kind: "additional", wounds: 1, activation: { kind: "ability", id: OATH.id }, to: "friendly", withinInches: 3, recipientKeywords: ["NECRONS"], limit: "once-per-round" },
        { kind: "model", wounds: { dice: 1, sides: 3, bonus: 0 }, upTo: true, when: { phase: "movement", turn: "own", end: true }, to: "unit", perTarget: "turn" },
      ],
    },
  },
};

const healsErrors = (facts: unknown) => errors((_, recs) => (data(recs, "ability", OATH.id).facts = facts));
const heal = (facts: typeof HEALS, i: number) => facts.fields.heals.entries[i] as Record<string, unknown>;

test("a heals block gives the wounds a rule heals between attacks", () => {
  assert.deepEqual(healsErrors(HEALS), []);
});

test("a heal happens at a moment, and an additional heal whenever the rule it adds to does", () => {
  const untimed = structuredClone(HEALS);
  delete heal(untimed, 2).when;
  assert.ok(healsErrors(untimed).includes(`ability:${OATH.id} facts/heals/entries/2 must have required property 'when'`));
  const timed = structuredClone(HEALS);
  Object.assign(heal(timed, 1), { when: { phase: "command", turn: "own" } });
  assert.ok(healsErrors(timed).includes(`ability:${OATH.id} facts/heals/entries/1 must NOT be valid`));
  const unnamed = structuredClone(HEALS);
  delete heal(unnamed, 1).activation;
  assert.ok(healsErrors(unnamed).includes(`ability:${OATH.id} facts/heals/entries/1 must have required property 'activation'`));
});

test("a heal's activation is the record's own rule or one it references", () => {
  const elsewhere = structuredClone(HEALS);
  heal(elsewhere, 1).activation = { kind: "ability", id: "necrons.reanimation-protocols" };
  assert.ok(healsErrors(elsewhere).some((e) => e.startsWith(`ability:${OATH.id} facts/heals/entries/1/activation names ability:necrons.reanimation-protocols`)), healsErrors(elsewhere).join("\n"));
});

test("a Stratagem never carries heals", () => {
  const found = errors((_, recs) => (data(recs, "ability", VOLLEY).facts = { ...STRATAGEM, fields: { ...STRATAGEM.fields, heals: HEALS.fields.heals } }));
  assert.ok(found.some((error) => error.includes("must NOT have additional properties")), found.join("\n"));
});

test("a heal happens as its phase starts or as it ends, not both", () => {
  const both = structuredClone(HEALS);
  Object.assign(heal(both, 2).when as Record<string, unknown>, { start: true });
  assert.ok(healsErrors(both).includes(`ability:${OATH.id} facts/heals/entries/2/when must NOT be valid`));
});

test("a heal to a friendly unit gives its range, and only such a heal has one", () => {
  const unranged = structuredClone(HEALS);
  delete heal(unranged, 1).withinInches;
  assert.ok(healsErrors(unranged).includes(`ability:${OATH.id} facts/heals/entries/1 must have required property 'withinInches'`));
  const ranged = structuredClone(HEALS);
  Object.assign(heal(ranged, 2), { withinInches: 6 });
  assert.ok(healsErrors(ranged).includes(`ability:${OATH.id} facts/heals/entries/2/to must be equal to constant`));
  const selected = structuredClone(HEALS);
  Object.assign(heal(selected, 2), { select: "one" });
  assert.ok(healsErrors(selected).includes(`ability:${OATH.id} facts/heals/entries/2/to must be equal to constant`));
});

const CORE_STRATAGEMS = {
  format: "vs-data-facts",
  version: "1",
  fields: {
    coreStratagems: [
      { stratagem: "fire-overwatch", target: "unit", hitsOn: 5, hitsOnInstead: { hitsOn: 4, conditions: [{ kind: "on-objective" }] } },
      { stratagem: "fire-overwatch", target: "unit", cp: { set: 0 }, otherUses: "ignored", limit: "turn", armyLimit: true, perTarget: "turn", conditions: [{ kind: "leading" }], more: true },
      { stratagem: "heroic-intervention", target: "unit", cp: { add: -1 }, otherUses: "uncounted", limit: "battle-round", optional: true },
      { stratagem: "fire-overwatch", target: "selected-enemy", denied: true, withinInches: 6, excludedKeywords: ["MONSTER", "VEHICLE"] },
    ],
  },
};
const coreStratagemErrors = (change: (entries: Record<string, unknown>[]) => void) => {
  const facts = structuredClone(CORE_STRATAGEMS);
  change(facts.fields.coreStratagems as Record<string, unknown>[]);
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = facts));
};
// Whether the schema rejects an entry of the block itself, not the block as unknown.
const rejectsEntry = (errs: string[]) => errs.some((e) => e.includes(`ability:${OATH.id} facts/coreStratagems/`));

test("a core Stratagems block gives what a rule changes about Fire Overwatch and Heroic Intervention", () => {
  assert.deepEqual(coreStratagemErrors(() => {}), []);
});

test("only Fire Overwatch has a hit threshold", () => {
  assert.ok(rejectsEntry(coreStratagemErrors((e) => Object.assign(e[2]!, { hitsOn: 5 }))));
});

test("a core Stratagem entry changes something", () => {
  assert.ok(rejectsEntry(coreStratagemErrors((e) => (e[0] = { stratagem: "fire-overwatch", target: "unit" }))));
});

test("a rule that keeps an enemy unit from a Stratagem denies it", () => {
  assert.ok(coreStratagemErrors((e) => delete e[3]!.denied).includes(`ability:${OATH.id} facts/coreStratagems/3 must have required property 'denied'`));
});

test("only an enemy unit is denied a Stratagem", () => {
  assert.ok(rejectsEntry(coreStratagemErrors((e) => Object.assign(e[0]!, { denied: true }))));
});

test("a threshold instead comes with the threshold it replaces", () => {
  assert.ok(coreStratagemErrors((e) => delete e[0]!.hitsOn).includes(`ability:${OATH.id} facts/coreStratagems/0 must have property hitsOn when property hitsOnInstead is present`));
});

test("a threshold instead is a better roll than the threshold", () => {
  assert.ok(coreStratagemErrors((e) => Object.assign(e[0]!, { hitsOn: 4, hitsOnInstead: { hitsOn: 5, conditions: [{ kind: "on-objective" }] } })).includes(`ability:${OATH.id} facts/coreStratagems/0/hitsOnInstead is no better than hitsOn`));
});

test("a CP change sets the cost or adds to it, not both", () => {
  assert.ok(rejectsEntry(coreStratagemErrors((e) => Object.assign(e[1]!, { cp: { set: 0, add: -1 } }))));
});

test("an army-wide limit has a limit", () => {
  assert.ok(rejectsEntry(coreStratagemErrors((e) => delete e[1]!.limit)));
});

test("a combat reading's trees and contexts point at entries that exist", () => {
  const broken = structuredClone(EFFECTS);
  broken.fields.combat.trees[0]![2] = { reading: 2 } as never;
  (broken.fields.combat.contexts as Record<string, number>)["army.one.known"] = 1;
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = broken)), [
    `ability:${OATH.id} facts/combat/trees/0/2 names a reading that does not exist`,
    `ability:${OATH.id} facts/combat/contexts/army.one.known names a tree that does not exist`,
  ]);
});

test("an effect names only the fields the format lists", () => {
  const unknown = structuredClone(EFFECTS);
  (unknown.fields.combat.readings[0]!.choices![0]!.effects[0] as Record<string, unknown>).reroll = "all";
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = unknown)).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0 must NOT have additional properties`));
});

test("rules the facts name are references of the record", () => {
  const named = { ...EFFECTS, fields: { ...EFFECTS.fields, references: [{ kind: "ability", id: VOLLEY }] } };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = named)), [`ability:${OATH.id} facts name ability:${VOLLEY} but its identity entry does not reference it`]);
});

test("an effect block can be withheld as unresolved", () => {
  const withheld = { ...EFFECTS, fields: { ...EFFECTS.fields, combat: { unresolved: "the reading gives the effect to the wrong unit" } } };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = withheld)), []);
});

test("a combat block can say the rule was read and changes no attack", () => {
  const read = { ...EFFECTS, fields: { ...EFFECTS.fields, combat: null } };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = read)), []);
});

test("a Stratagem's combat block can say it was read and changes no attack", () => {
  const read = { ...STRATAGEM, fields: { ...STRATAGEM.fields, combat: null } };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", VOLLEY).facts = read)), []);
});

test("an Enhancement's combat block can say it was read and changes no attack", () => {
  const read = { ...ENHANCEMENT, fields: { ...ENHANCEMENT.fields, combat: null } };
  assert.deepEqual(errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { ruleType: "enhancement", facts: read })), []);
});

test("an effect can be the bearer's alone, and a target only an Attached unit", () => {
  const scoped = structuredClone(EFFECTS);
  (scoped.fields.combat.readings[0]!.choices![0]!.effects[0] as Record<string, unknown>).bearerOnly = true;
  (scoped.fields.combat.applies.target as Record<string, unknown>).attached = true;
  scoped.fields.combat.readings[0]!.choices![0]!.conditions.push({ kind: "enemy-status", status: "BATTLE-SHOCKED" } as never);
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = scoped)), []);
});

test("a grant, an invulnerable save and an effect can be limited to some models or a stated condition", () => {
  const limited = structuredClone(EFFECTS);
  (limited.fields.grants.abilities[0] as Record<string, unknown>).conditional = true;
  (limited.fields as Record<string, unknown>).invulnerableSave = { roll: 4, keywords: ["CHARACTER"], conditional: true };
  (limited.fields.combat.readings[0]!.choices![0]!.effects[0] as Record<string, unknown>).modelKeywords = ["CHARACTER"];
  limited.fields.combat.readings[0]!.choices![0]!.conditions.push({ kind: "own-status", status: "EMPOWERED" } as never, { kind: "target-tougher" } as never);
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = limited)), []);
});

test("a grant can go to the units the player picks as the battle begins", () => {
  const picked = structuredClone(EFFECTS);
  Object.assign(picked.fields.grants.abilities[0] as Record<string, unknown>, { picked: { count: 2, withinInches: 6, limited: true }, conditional: true });
  (picked.fields.grants as Record<string, unknown>).keywords = [{ keyword: "MOBILE", to: "unit", picked: {}, conditional: true }];
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = picked)), []);
});

test("a grant can go to the units the player picks at a moment of the battle, until the next pick", () => {
  const picked = structuredClone(EFFECTS);
  Object.assign(picked.fields.grants.abilities[0] as Record<string, unknown>, { picked: { timing: { at: "round-start", turn: "any" } }, conditional: true });
  (picked.fields.grants as Record<string, unknown>).keywords = [
    { keyword: "MOBILE", to: "unit", recipientKeywords: ["INFANTRY"], picked: { count: 2, timing: { at: "phase-start", phase: "command", turn: "own" } }, conditional: true },
  ];
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = picked)), []);
});

test("a grant can hold only under a named option of its rule", () => {
  const chosen = structuredClone(EFFECTS);
  Object.assign(chosen.fields.grants.abilities[0] as Record<string, unknown>, { option: "Shrouding Veil", conditional: true });
  (chosen.fields.grants as Record<string, unknown>).keywords = [{ keyword: "MOBILE", to: "unit", option: "Swift Stride", conditional: true }];
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = chosen)), []);
});

test("a grant under a named option is conditional", () => {
  const chosen = structuredClone(EFFECTS);
  (chosen.fields.grants.abilities[0] as Record<string, unknown>).option = "Shrouding Veil";
  const found = errors((_, recs) => (data(recs, "ability", OATH.id).facts = chosen));
  assert.ok(found.includes(`ability:${OATH.id} facts/grants/abilities/0 must have property conditional when property option is present`), found.join("\n"));
});

test("a keyword grant under a named option is conditional", () => {
  const chosen = structuredClone(EFFECTS);
  (chosen.fields.grants as Record<string, unknown>).keywords = [{ keyword: "MOBILE", to: "unit", option: "Swift Stride" }];
  const found = errors((_, recs) => (data(recs, "ability", OATH.id).facts = chosen));
  assert.ok(found.includes(`ability:${OATH.id} facts/grants/keywords/0 must have property conditional when property option is present`), found.join("\n"));
});

// The Visarch's Feel No Pain leaves out the bearer, and Huskarl to the Jarl needs another CHARACTER model (vs-data#274).
const bodyguard = (grant: Record<string, unknown>) => {
  const facts = structuredClone(EFFECTS);
  facts.fields.grants.abilities = [{ ability: "Feel No Pain 4+", core: { ability: "feel-no-pain", threshold: 4 }, ...grant }] as never;
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = facts));
};

test("a grant may leave out the bearer or need another model beside it", () => {
  const models = { to: "models", models: "CHARACTER", whileAttached: true, conditional: true };
  assert.deepEqual(bodyguard({ ...models, exceptBearer: true }), []);
  assert.deepEqual(bodyguard({ ...models, beside: ["CHARACTER"] }), []);
});

test("a grant that leaves out the bearer or needs a model beside it is conditional", () => {
  for (const field of [{ exceptBearer: true }, { beside: ["CHARACTER"] }]) {
    const found = bodyguard({ to: "models", models: "CHARACTER", ...field });
    assert.ok(found.includes(`ability:${OATH.id} facts/grants/abilities/0 must have property conditional when property ${Object.keys(field)[0]} is present`), found.join("\n"));
  }
});

test("only a grant to some models leaves out the bearer", () => {
  const found = bodyguard({ to: "unit", exceptBearer: true, conditional: true });
  assert.ok(found.includes(`ability:${OATH.id} facts/grants/abilities/0 must NOT be valid`), found.join("\n"));
});

test("a picked grant is conditional", () => {
  const picked = structuredClone(EFFECTS);
  (picked.fields.grants.abilities[0] as Record<string, unknown>).picked = { count: 2 };
  const found = errors((_, recs) => (data(recs, "ability", OATH.id).facts = picked));
  assert.ok(found.includes(`ability:${OATH.id} facts/grants/abilities/0 must have property conditional when property picked is present`), found.join("\n"));
});

test("a grant's option is one its rule's combat choices name, where they name any", () => {
  const chosen = structuredClone(EFFECTS);
  chosen.fields.combat.readings[0] = {
    choices: ["Shrouding Veil", "Swift Stride"].map((option) => ({ option, conditions: [{ kind: "option" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] })),
    default: 0,
    roles: ["attacker"],
  } as (typeof chosen.fields.combat.readings)[0];
  Object.assign(chosen.fields.grants.abilities[0] as Record<string, unknown>, { option: "Shrouded Veil", conditional: true });
  const found = errors((_, recs) => (data(recs, "ability", OATH.id).facts = chosen));
  assert.ok(found.includes(`ability:${OATH.id} facts/grants/abilities/0/option names no option of its combat choices`), found.join("\n"));
});

const WARD = "synthetic.ember-host.kindled-vow.cinder-ward";
test("a rule part names a current whole ability through its identity references", () => {
  const part = (of: string, change: (identity: Release) => void = () => {}) =>
    errors((id, recs) => {
      change(id);
      data(recs, "ability", OATH.id).facts = { format: "vs-data-facts", version: "1", fields: { partOf: of } };
    });
  const where = `ability:${OATH.id} facts/partOf names`;
  const refer = (id: Release) => id.entries.find((e) => e.id === OATH.id)!.references!.push({ kind: "ability", id: WARD });
  assert.deepEqual(part(WARD, refer), []);
  assert.ok(part(WARD).includes(`${where} ability:${WARD}, which its identity entry does not reference`));
  assert.ok(part(OATH.id).includes(`${where} ability:${OATH.id}, which is the rule itself`));
  assert.ok(part("synthetic.missing").includes(`${where} ability:synthetic.missing, which is not current in the identity release`));
  const inactive = `${where} ability:${WARD}, which is not current in the identity release`;
  assert.ok(part(WARD, (id) => {
    id.entries.find((e) => e.id === WARD)!.retired = {
      replacedBy: [],
      sources: [{ title: "Synthetic Faction Pack: Version 1.2", page: "5", url: "https://example.com/synthetic/faction-pack.pdf#page=5" }],
    };
  }).includes(inactive));
  assert.ok(part(WARD, (id) => {
    id.entries.find((e) => e.id === WARD)!.absent = true;
  }).includes(inactive));
});

const grantingWard = (change: (identity: Release) => void = () => {}) => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).abilities = [{ ability: "Cinder Ward", to: "unit", record: WARD }];
  return errors((id, recs) => {
    id.entries.find((e) => e.kind === OATH.kind && e.id === OATH.id)!.references!.push({ kind: "ability", id: WARD });
    change(id);
    data(recs, "ability", OATH.id).facts = given;
  });
};

test("a grant can name the granted ability's record", () => {
  assert.deepEqual(grantingWard(), []);
});

test("an explicit reference identifies a grant across labels and namesakes", () => {
  const check = (name: string) => errors((identity, records) => {
    const ref = { kind: "ability", id: WARD };
    const rule = identity.entries.find(({ id }) => id === WARD)!;
    rule.name = name;
    identity.entries.push({ kind: "ability", id: "synthetic.ember-host.another-cinder-ward", name });
    identity.entries.find(({ id }) => id === OATH.id)!.references!.push(ref);
    data(records, "ability", OATH.id).facts = {
      format: "vs-data-facts", version: "1",
      fields: { grants: { abilities: [{ ability: "Cinder Ward", to: "unit", record: WARD }] }, references: [ref] },
    };
  });
  assert.deepEqual(check("Cinder Ward"), []);
  assert.deepEqual(check("Cinder Ward (Aura)"), []);
});

test("a grant's record is a reference of the granting rule's identity entry", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).abilities = [{ ability: "Cinder Ward", to: "unit", record: WARD }];
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/grants/abilities/0/record names ability:${WARD}, which its identity entry does not reference`));
});

test("a grant's record is not an ability absent from the rules version", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).abilities = [{ ability: "Cinder Ward", to: "unit", record: WARD }];
  const found = errors((id, recs) => {
    id.entries.find((e) => e.id === WARD)!.absent = true;
    data(recs, "ability", OATH.id).facts = given;
  });
  assert.ok(found.includes(`ability:${OATH.id} facts/grants/abilities/0/record names ability:${WARD}, which is not current in the identity release`), found.join("\n"));
});

test("a grant names no record where several current abilities share its name", () => {
  const found = grantingWard((id) => id.entries.push({ kind: "ability", id: "synthetic.ember-host.cinder-ward", name: "Cinder Ward", aliases: ["synthetic.second-cinder-ward"], references: [] }));
  assert.ok(found.includes(`ability:${OATH.id} facts/grants/abilities/0/record names ability:${WARD}, though more than one current ability is named Cinder Ward`), found.join("\n"));
});

test("a grant's record is an ability of the grant's name", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).abilities = [{ ability: "Cinder Ward", to: "unit", record: VOLLEY }];
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/grants/abilities/0/record names ability:${VOLLEY}, which is not named Cinder Ward`));
});

test("a normalized grant's record is checked as a grant's is", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).normalized = { abilities: [{ ability: "Cinder Ward", to: "unit", record: VOLLEY }] };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/grants/normalized/abilities/0/record names ability:${VOLLEY}, which is not named Cinder Ward`));
});

test("a grant's record can be its Detachment's ability of the name, the label in parentheses aside", () => {
  const found = grantingWard((id) => (id.entries.find((e) => e.id === WARD)!.name = "Cinder Ward (Aura)"));
  assert.ok(found.includes(`ability:${OATH.id} facts/grants/abilities/0/record names ability:${WARD}, which is not named Cinder Ward`), found.join("\n"));
  // Membership is the Detachment a record declares, never its ID's prefix: Flare Up declares Kindled Vow, and Cinder Ward,
  // whose ID Kindled Vow's prefixes, has no record that declares it.
  const VOW = { kind: "detachment", id: "synthetic.ember-host.kindled-vow" };
  const inDetachment = (record: string) =>
    errors((id, recs) => {
      for (const e of id.entries) if (e.id === WARD || e.id === "synthetic.core.flare-up") e.name = "Cinder Ward (Aura)";
      const flare = id.entries.find((e) => e.kind === "ability" && e.id === "synthetic.core.flare-up")!;
      flare.references = [...(flare.references ?? []), VOW];
      Object.assign(data(recs, "ability", "synthetic.core.flare-up"), { detachment: VOW });
      id.entries.find((e) => e.kind === OATH.kind && e.id === OATH.id)!.references!.push({ kind: "ability", id: record }, VOW);
      const given = structuredClone(EFFECTS);
      (given.fields.grants as Record<string, unknown>).abilities = [{ ability: "Cinder Ward", to: "unit", record }];
      Object.assign(data(recs, "ability", OATH.id), { facts: given, ruleType: "detachment-rule", detachment: VOW });
    });
  // Flare Up stands in for a Detachment's ability, so only the granting rule's errors count.
  assert.deepEqual(inDetachment("synthetic.core.flare-up").filter((e) => e.startsWith(`ability:${OATH.id} `)), []);
  assert.ok(inDetachment(WARD).includes(`ability:${OATH.id} facts/grants/abilities/0/record names ability:${WARD}, which is not named Cinder Ward`));
});

const stating = (summary: string, grant: Record<string, unknown> = { statedIn: OATH.id }) => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).abilities = [{ ability: "Banked Embers", to: "unit", ...grant }];
  return errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { facts: given, summary }));
};

test("a grant whose ability has no record names the record whose summary states it", () => {
  assert.deepEqual(stating("Your **EMBER HOST** units get this ability:\n\n**Banked Embers (Aura)**: they get +1 OC."), []);
  assert.ok(stating("Your **EMBER HOST** units get the **Banked Embers** ability.").includes(`ability:${OATH.id} facts/grants/abilities/0/statedIn names ability:${OATH.id}, whose summary does not state Banked Embers`));
  assert.ok(stating("Your **EMBER HOST** units get this ability: **Banked Embers**:").includes(`ability:${OATH.id} facts/grants/abilities/0/statedIn names ability:${OATH.id}, whose summary does not state Banked Embers`));
  assert.ok(stating("Your **EMBER HOST** units get **Banked Embers**.").includes(`ability:${OATH.id} facts/grants/abilities/0/statedIn names ability:${OATH.id}, whose summary does not state Banked Embers`));
  assert.ok(stating("**Banked Embers**: +1 OC.", { statedIn: OATH.id, record: WARD }).includes(`ability:${OATH.id} facts/grants/abilities/0 names both a record and the record that states it`));
});

test("a grant's record is current in the identity release", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).abilities = [{ ability: "Cinder Ward", to: "unit", record: "synthetic.ember-host.lost-ward" }];
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/grants/abilities/0/record names ability:synthetic.ember-host.lost-ward, which is not current in the identity release`));
});

test("a picked grant names how many units, not none", () => {
  const picked = structuredClone(EFFECTS);
  (picked.fields.grants.abilities[0] as Record<string, unknown>).picked = { count: 0 };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = picked)).includes(`ability:${OATH.id} facts/grants/abilities/0/picked/count must be >= 1`));
});

test("a rule can give keywords, to the unit or the bearer", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).keywords = [{ keyword: "MOBILE", to: "unit" }, { keyword: "DAEMON", to: "bearer", conditional: true }];
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)), []);
});

test("a keyword grant names a keyword in capitals", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).keywords = [{ keyword: "Mobile", to: "unit" }];
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/grants/keywords/0/keyword must match pattern "^[^a-z]*[A-Z0-9][^a-z]*$"`));
});

test("a rule can take keywords and abilities away and give another in their place", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).removes = { keywords: [{ keyword: "INFANTRY", to: "bearer" }], abilities: [{ ability: "Deadly Demise D3", to: "bearer" }] };
  (given.fields.grants as Record<string, unknown>).keywords = [{ keyword: "MOUNTED", to: "bearer" }];
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)), []);
});

const withCore = (ability: string, core: unknown) => {
  const given = structuredClone(EFFECTS);
  given.fields.grants.abilities = [{ ...given.fields.grants.abilities[0]!, ability, core } as (typeof given.fields.grants.abilities)[0]];
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = given));
};

test("a granted core ability is typed as its label names it", () => {
  assert.deepEqual(withCore("Feel No Pain 5+", { ability: "feel-no-pain", threshold: 5 }), []);
  assert.deepEqual(withCore('Scouts 6"', { ability: "scouts", inches: 6 }), []);
  assert.deepEqual(withCore("Scouts 9″", { ability: "scouts", inches: 9 }), []);
  assert.deepEqual(withCore("Deadly Demise D3", { ability: "deadly-demise", mortalWounds: "D3" }), []);
  assert.deepEqual(withCore("Deep Strike", { ability: "deep-strike" }), []);
  assert.ok(withCore("Feel No Pain 5+", { ability: "feel-no-pain", threshold: 4 }).includes(`ability:${OATH.id} facts/grants/abilities/0/core is not the Feel No Pain 5+ its ability names`));
  assert.ok(withCore("Deep Strike", { ability: "infiltrators" }).includes(`ability:${OATH.id} facts/grants/abilities/0/core is not the Deep Strike its ability names`));
  assert.ok(withCore("Shoot and Scoot", { ability: "stealth" }).includes(`ability:${OATH.id} facts/grants/abilities/0/core types Shoot and Scoot, which names no core ability`));
  // A valued core ability carries its value, and a plain one none.
  assert.ok(withCore("Feel No Pain 5+", { ability: "feel-no-pain" }).some((e) => e.startsWith(`ability:${OATH.id} facts/grants/abilities/0/core`)));
  assert.ok(withCore("Deep Strike", { ability: "deep-strike", inches: 9 }).some((e) => e.startsWith(`ability:${OATH.id} facts/grants/abilities/0/core`)));
});

test("a granted core ability always carries its core, except in rules versions published before the field", () => {
  const untyped = (update?: string) =>
    errors((id, recs) => {
      if (update) for (const r of [id, ...recs]) r.rulesVersion.update = update;
      const given = structuredClone(EFFECTS);
      delete (given.fields.grants.abilities[0] as { core?: unknown }).core;
      data(recs, "ability", OATH.id).facts = given;
    });
  assert.ok(untyped().includes(`ability:${OATH.id} facts/grants/abilities/0 gives Feel No Pain 5+, a core ability, with no core`));
  assert.deepEqual(untyped("MFM 1.6"), []);
});

const removedCore = (ability: string, core: unknown) => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).removes = { abilities: [{ ability, core, to: "unit" }] };
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = given));
};

test("a removed core ability is typed as its label names it, at any value where the label prints none", () => {
  assert.deepEqual(removedCore('Scouts 9"', { ability: "scouts", inches: 9 }), []);
  assert.deepEqual(removedCore("Deadly Demise D3", { ability: "deadly-demise", mortalWounds: "D3" }), []);
  assert.deepEqual(removedCore("Deep Strike", { ability: "deep-strike" }), []);
  assert.deepEqual(removedCore("Deadly Demise", { ability: "deadly-demise" }), []);
  assert.deepEqual(removedCore("Feel No Pain", { ability: "feel-no-pain" }), []);
  assert.deepEqual(removedCore("Scouts", { ability: "scouts" }), []);
  assert.ok(removedCore("Deadly Demise D3", { ability: "deadly-demise" }).includes(`ability:${OATH.id} facts/removes/abilities/0/core is not the Deadly Demise D3 its ability names`));
  assert.ok(removedCore("Deadly Demise", { ability: "deadly-demise", mortalWounds: "D3" }).includes(`ability:${OATH.id} facts/removes/abilities/0/core is not the Deadly Demise its ability names`));
  assert.ok(removedCore("Shoot and Scoot", { ability: "stealth" }).includes(`ability:${OATH.id} facts/removes/abilities/0/core types Shoot and Scoot, which names no core ability`));
  // Only a valued ability goes without its value, and a plain one never takes one.
  assert.ok(removedCore("Damaged", { ability: "damaged" }).some((e) => e.startsWith(`ability:${OATH.id} facts/removes/abilities/0/core`)));
  assert.ok(removedCore("Deep Strike", { ability: "deep-strike", inches: 9 }).some((e) => e.startsWith(`ability:${OATH.id} facts/removes/abilities/0/core`)));
});

test("a rule never takes away and gives the same ability to the same recipient", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).removes = { abilities: [{ ability: (given.fields.grants.abilities[0] as { ability: string }).ability, to: (given.fields.grants.abilities[0] as { to: string }).to }] };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).some((e) => e.startsWith(`ability:${OATH.id} facts/removes/abilities/0 takes away`)));
});

test("a rule never takes away and gives the same keyword to the same recipient", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).removes = { keywords: [{ keyword: "MOBILE", to: "unit" }] };
  (given.fields.grants as Record<string, unknown>).keywords = [{ keyword: "MOBILE", to: "unit" }];
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/removes/keywords/0 takes away MOBILE from the unit and gives it`));
});

test("an attachment list can replace the bearer's own", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).attachment = { units: ["Inceptor Squad"], replaces: true };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)), []);
});

// As Blessings of Khorne: each blessing once, and up to two of them applied together.
const picking = (picks: unknown, options = ["Martial Excellence", "Warp Blades"]) => {
  const given = structuredClone(EFFECTS);
  given.fields.combat.readings[0] = {
    choices: options.map((option) => ({ option, conditions: [{ kind: "option" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] })),
    default: 0,
    picks,
    roles: ["attacker"],
  } as (typeof given.fields.combat.readings)[0];
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = given));
};

test("a reading can let a player apply up to a number of its choices together", () => {
  assert.deepEqual(picking({ max: 2 }), []);
});

test("a reading cannot let a player apply more choices together than it has", () => {
  assert.ok(picking({ max: 3 }).includes(`ability:${OATH.id} facts/combat/readings/0/picks/max is past its choices`));
});

// As Combat Drugs where only its Move drug is shown: no choice to calculate, two to show, and up to two at once.
const showing = (picks: unknown, reading: Record<string, unknown>) => {
  const given = structuredClone(EFFECTS);
  const shown = { choices: ["Hypex", "Adrenalight"].map((option) => ({ option, conditions: [{ kind: "option" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] })), default: 0 };
  given.fields.combat.readings[0] = { ...reading, shown, picks, roles: ["attacker"] } as (typeof given.fields.combat.readings)[0];
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = given));
};

test("a reading with no choices to calculate can let a player apply up to a number of the choices it shows", () => {
  assert.deepEqual(showing({ max: 2 }, { choices: [], default: 0 }), []);
});

test("a reading that only shows its choices can say how many apply together", () => {
  assert.deepEqual(showing({ max: 2 }, {}), []);
});

test("a reading cannot let a player apply more shown choices together than it shows", () => {
  assert.ok(showing({ max: 3 }, { choices: [], default: 0 }).includes(`ability:${OATH.id} facts/combat/readings/0/picks/max is past its choices`));
});

test("a reading with neither choices nor shown choices lets a player apply none together", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.combat.readings[1] as Record<string, unknown>).picks = { max: 2 };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/combat/readings/1 must match a schema in anyOf`));
});

// Blessings of Khorne as single options with picks: each option a chip can explain.
const summarising = (optionSummaries: Record<string, string>) => {
  const given = structuredClone(EFFECTS);
  given.fields.combat.readings[0] = {
    choices: ["Martial Excellence", "Warp Blades"].map((option) => ({ option, conditions: [{ kind: "option" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] })),
    default: 0,
    picks: { max: 2 },
    roles: ["attacker"],
  } as (typeof given.fields.combat.readings)[0];
  (given.fields.combat as Record<string, unknown>).optionSummaries = optionSummaries;
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = given));
};

test("a reading's single options can each carry a summary, some or all of them", () => {
  assert.deepEqual(summarising({ "Martial Excellence": "Melee attacks get +1 to Hit.", "Warp Blades": "Melee attacks get +1 to Hit." }), []);
});

test("an option summary names an option its readings name", () => {
  assert.ok(summarising({ "Martial Excellence and Warp Blades": "Both apply." }).includes(`ability:${OATH.id} facts/combat/optionSummaries/Martial Excellence and Warp Blades names no option of its readings`));
});

test("an option summary is not empty", () => {
  assert.ok(summarising({ "Warp Blades": "" }).includes(`ability:${OATH.id} facts/combat/optionSummaries/Warp Blades must NOT have fewer than 1 characters`));
});

test("an option summary is summary Markdown", () => {
  assert.ok(summarising({ "Warp Blades": "**open" }).some((e) => e.startsWith(`ability:${OATH.id} facts/combat/optionSummaries/Warp Blades `)));
});

test("a rule an option summary links is a reference of the record", () => {
  assert.ok(summarising({ "Warp Blades": `Works as [Ember Volley](vsdata:ability/${VOLLEY}).` }).includes(`ability:${OATH.id} facts/combat/optionSummaries/Warp Blades names ability:${VOLLEY} but its identity entry does not reference it`));
});

test("an attachment can hold only while the bearer has some keywords", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).attachment = { units: ["Neurogaunts"], bearerKeywords: ["INFANTRY"] };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)), []);
});

test("a bearer's keywords limit no attachment without units", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).attachment = { substitutes: ["Tactical Squad"], bearerKeywords: ["INFANTRY"] };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/attachment must have property units when property bearerKeywords is present`));
});

test("an attachment may let its bearer join units as a support unit", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).attachment = { units: ["Lokhust Destroyers", "Skorpekh Destroyers"], role: "supports" };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)), []);
});

test("an attachment may name the Leader role it holds without a role", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).attachment = { units: ["Lokhust Destroyers"], role: "leads" };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)), []);
});

test("an attachment's role is one an attachment profile names", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).attachment = { units: ["Lokhust Destroyers"], role: "support" };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/attachment/role must be equal to one of the allowed values`));
});

test("an attachment's role applies only to units it names", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).attachment = { substitutes: ["Tactical Squad"], role: "supports" };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/attachment must have property units when property role is present`));
});

test("an attachment list replaces nothing without units", () => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).attachment = { substitutes: ["Tactical Squad"], replaces: true };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/attachment must have property units when property replaces is present`));
});

test("a keyword grant goes to the bearer, the leader or the unit, never to some models", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).keywords = [{ keyword: "MOBILE", to: "models" }];
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/grants/keywords/0/to must be equal to one of the allowed values`));
});

test("a keyword grant names only the fields the format lists", () => {
  const given = structuredClone(EFFECTS);
  (given.fields.grants as Record<string, unknown>).keywords = [{ keyword: "MOBILE", to: "unit", named: true }];
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/grants/keywords/0 must NOT have additional properties`));
});

test("an effect can change Wounds, regain wounds, cap mortal wounds and re-roll saves", () => {
  const more = structuredClone(EFFECTS);
  Object.assign(more.fields.combat.readings[0]!.choices![0]!.effects[0] as Record<string, unknown>, {
    wounds: 1,
    regainWounds: { dice: 1, sides: 3, bonus: 0 },
    rolls: { hitModifier: 1, saveReroll: "ones", singleRerolls: ["save"] },
    mortalWounds: { timing: "outside-attacks", rolls: 3, max: 3, outcomes: [{ min: 4, max: 6, damage: { dice: 0, sides: 6, bonus: 1 } }] },
  });
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = more)), []);
});

test("mortal wounds can roll one die per point of a model's Toughness", () => {
  const more = structuredClone(EFFECTS);
  Object.assign(more.fields.combat.readings[0]!.choices![0]!.effects[0] as Record<string, unknown>, {
    mortalWounds: { timing: "before", rolls: 1, perToughness: true, max: 6, outcomes: [{ min: 5, max: 6, damage: { dice: 0, sides: 6, bonus: 1 } }] },
  });
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = more)), []);
});

test("an allowance for a kind of option names exactly one way it widens it", () => {
  const options = (allowance: object) => ({ format: "vs-data-facts", version: "1", fields: { options: { offered: ["Orders"], allowances: [allowance] } } });
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = options({ options: "Orders", limit: 2, whileLeading: true }))), []);
  assert.deepEqual(
    errors((_, recs) => (data(recs, "ability", OATH.id).facts = options({ options: "Orders", limit: 2, extra: 1 }))),
    [`ability:${OATH.id} facts/options/allowances/0 must match exactly one schema in oneOf`, `ability:${OATH.id} facts/options must match "else" schema`],
  );
});

const PICKED = { kind: "ability", id: "synthetic.core.flare-up" };

test("building a catalogue requires one link for each cross-rule option label", () => {
  const dir = mkdtempSync(join(tmpdir(), "option-links-"));
  test.after(() => rmSync(dir, { recursive: true, force: true }));
  cpSync(fixtures, dir, { recursive: true });
  const recordFile = (id: string) => join(dir, "records", "rules-reference", `ability.${id}.json`);
  const source = JSON.parse(readFileSync(recordFile(OATH.id), "utf8"));
  const menu = JSON.parse(readFileSync(recordFile(PICKED.id), "utf8"));
  const link = { label: "Blaze", id: "blaze" };
  menu.data.facts = {
    format: "vs-data-facts", version: "1",
    fields: { options: { offered: ["Flames"] }, optionIdentity: { choices: [link] } },
  };
  source.data.facts = {
    format: "vs-data-facts", version: "1",
    fields: {
      options: { allowances: [{ options: "Flames", also: "Blaze" }] },
      optionIdentity: { links: [{ rule: PICKED, category: "Flames", options: [link] }] },
    },
  };
  writeFileSync(recordFile(PICKED.id), JSON.stringify(menu));
  const buildWith = () => {
    writeFileSync(recordFile(OATH.id), JSON.stringify(source));
    return buildCatalogueRelease(dir, { release: "0.1.0", commit: "0".repeat(40) });
  };
  assert.equal(buildWith().ok, true);

  const allowance = source.data.facts.fields.options.allowances[0];
  allowance.also = "Flare";
  const renamed = buildWith();
  assert.equal(renamed.ok, false);
  if (!renamed.ok) assert.deepEqual(renamed.errors, [
    `option links: ability:${OATH.id} facts/optionIdentity/links/options: Blaze is unused for ability:${PICKED.id}`,
    `option links: ability:${OATH.id} facts/options/allowances/0: Flare needs exactly one optionIdentity link to ability:${PICKED.id} (found 0)`,
  ]);
});

// Smouldering Oath gives a unit its own pick of Flare Up's options, which Flare Up's combat choices name.
function picksErrors(to: string, change: (identity: Release, records: CatalogueRecord[]) => void = () => {}) {
  return errors((id, recs) => {
    id.entries.find((e) => e.kind === OATH.kind && e.id === OATH.id)!.references!.push(PICKED);
    const offered = structuredClone(EFFECTS);
    offered.fields.combat.readings[0]!.choices = ["Blaze", "Smoulder"].map((option) => ({ option, conditions: [{ kind: "option" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] }));
    data(recs, PICKED.kind, PICKED.id).facts = { format: "vs-data-facts", version: "1", fields: { combat: offered.fields.combat } };
    data(recs, OATH.kind, OATH.id).facts = { format: "vs-data-facts", version: "1", fields: { options: { picks: [{ rule: PICKED, to }] } } };
    change(id, recs);
  });
}

test("a rule can give its unit, or one friendly unit it selects, a pick of another rule's options", () => {
  assert.deepEqual(picksErrors("unit"), []);
  assert.deepEqual(picksErrors("selected-friendly"), []);
  assert.ok(picksErrors("enemy").includes(`ability:${OATH.id} facts/options/picks/0/to must be equal to one of the allowed values`), picksErrors("enemy").join("\n"));
});

test("option identity resolves against the menu while the old pick label still validates", () => {
  const withIdentity = (change: (source: any, menu: any) => void = () => {}) =>
    picksErrors("unit", (_, recs) => {
      const source = data(recs, OATH.kind, OATH.id).facts.fields;
      const menu = data(recs, PICKED.kind, PICKED.id).facts.fields;
      source.options.picks[0].options = ["Blaze"];
      source.optionIdentity = {
        links: [{ rule: PICKED, options: [{ label: "Blaze", id: "blaze" }] }],
        alert: { rule: PICKED, id: "blaze" },
        requiresOption: { rule: PICKED, id: "smoulder" },
      };
      menu.optionIdentity = {
        choices: [{ label: "Blaze", id: "blaze", aliases: ["Flare"] }, { label: "Smoulder", id: "smoulder" }],
      };
      change(source, menu);
    });
  const refuses = (change: Parameters<typeof withIdentity>[0], message: string) => {
    const found = withIdentity(change);
    assert.ok(found.some((error) => error.includes(message)), found.join("\n"));
  };
  assert.deepEqual(withIdentity(), []);
  refuses((source) => {
    source.options.picks[0].options = ["Flare"];
    source.optionIdentity.links[0].options[0].label = "Flare";
  }, "whose combat choices name no option Flare");
  refuses((_, menu) => (menu.optionIdentity.choices[0].label = "Missing"), "no option in this rule's facts");
  refuses((_, menu) => (menu.optionIdentity.choices[1].aliases = ["Flare"]), "gives Flare to both");
  refuses((source) => (source.optionIdentity.alert.id = "missing"), "missing, which is no option in");
  refuses((source) => (source.optionIdentity.requiresOption.id = "missing"), "missing, which is no option in");
  refuses((source) => (source.optionIdentity.links[0].category = "Unknown"), "which ability:synthetic.core.flare-up does not offer");
  refuses((source) => (source.optionIdentity.links[0].options[0].label = "Unused"), "which this rule does not use there");
  refuses((source) => source.optionIdentity.links[0].options.push({ label: "Blaze", id: "smoulder" }), "gives Blaze both blaze and smoulder");
  assert.deepEqual(withIdentity((_, menu) => {
    menu.combatMetadata = [{ reading: 0, choice: 0, optionRef: { rule: PICKED, id: "blaze" } }];
  }), []);
  refuses((_, menu) => {
    menu.combatMetadata = [{ reading: 0, choice: 0, optionRef: { rule: PICKED, id: "smoulder" } }];
  }, "does not identify this combat option");
  refuses((_, menu) => {
    menu.combatMetadata = [{ reading: 0, choice: 100, optionRef: { rule: PICKED, id: "blaze" } }];
  }, "names a combat choice that does not exist");
});

test("a pick names a rule its record references", () => {
  const unreferenced = picksErrors("unit", (id) => {
    id.entries.find((e) => e.kind === OATH.kind && e.id === OATH.id)!.references!.pop();
  });
  assert.deepEqual(unreferenced, [`ability:${OATH.id} facts/options/picks/0/rule names ability:${PICKED.id} but its identity entry does not reference it`]);
  const retired = picksErrors("unit", (id, recs) => {
    for (const e of id.entries) e.references = e.references?.filter((r) => r.kind !== PICKED.kind || r.id !== PICKED.id);
    id.entries.find((e) => e.kind === PICKED.kind && e.id === PICKED.id)!.retired = { replacedBy: [], sources: [{ title: "Synthetic Faction Pack: Version 1.2", page: "5" }] };
    recs.splice(recs.findIndex((r) => r.kind === PICKED.kind && r.id === PICKED.id), 1);
  });
  assert.ok(retired.includes(`ability:${OATH.id} facts/options/picks/0/rule names ability:${PICKED.id}, which is not current in the identity release`), retired.join("\n"));
  const absent = picksErrors("unit", (_, recs) => {
    data(recs, OATH.kind, OATH.id).facts!.fields.options = { picks: [{ rule: { kind: "ability", id: "synthetic.core.nowhere" }, to: "unit" }] };
  });
  assert.deepEqual(absent, [`ability:${OATH.id} facts/options/picks/0/rule names ability:synthetic.core.nowhere, which is not current in the identity release`]);
});

test("a pick names a rule whose combat choices name its options", () => {
  const unnamed = picksErrors("unit", (_, recs) => {
    delete data(recs, PICKED.kind, PICKED.id).facts;
  });
  const noOptions = `ability:${OATH.id} facts/options/picks/0/rule names ability:${PICKED.id}, whose combat choices name no options`;
  assert.deepEqual(unnamed, [noOptions]);
  const unresolved = picksErrors("unit", (_, recs) => {
    data(recs, PICKED.kind, PICKED.id).facts = { format: "vs-data-facts", version: "1", fields: { combat: { unresolved: "Not read yet." } } };
  });
  assert.deepEqual(unresolved, [noOptions]);
  // Facts that fail the schema are reported as such, and the pick that names them is refused, not read.
  const malformed = picksErrors("unit", (_, recs) => {
    data(recs, PICKED.kind, PICKED.id).facts = { format: "vs-data-facts", version: "1", fields: { combat: {} } };
  });
  assert.ok(malformed.includes(noOptions) && malformed.some((e) => e.startsWith(`ability:${PICKED.id} facts/combat`)), malformed.join("\n"));
  // A second record of the target with malformed facts is the one read, so it too is refused, not read.
  const duplicate = picksErrors("unit", (_, recs) => {
    const copy = structuredClone(recs.find((r) => r.kind === PICKED.kind && r.id === PICKED.id)!);
    (copy.data as any).facts = { format: "vs-data-facts", version: "1", fields: { combat: {} } };
    recs.push(copy);
  });
  assert.ok(duplicate.includes(noOptions) && duplicate.includes(`ability:${PICKED.id} has more than one record`), duplicate.join("\n"));
  const optionless = picksErrors("unit", (_, recs) => {
    data(recs, PICKED.kind, PICKED.id).facts = { format: "vs-data-facts", version: "1", fields: { combat: structuredClone(EFFECTS).fields.combat } };
  });
  assert.deepEqual(optionless, [noOptions]);
});

// Flare Up offers Blaze and Smoulder and says how the army picks them; Smouldering Oath and the Ember Volley Stratagem
// give extra uses, picks, an override and a restriction of them.
const SELECTION = { choose: 1, roll: { count: 2, spends: true, duplicates: "rerolled" }, at: [{ at: "round-start", rounds: [1, 2, 4] }, { at: "battle-start" }], repeat: "once-per-battle", lasts: "battle", stacks: true, starts: ["Smoulder"] };
const OATH_LIMITS = {
  extraUses: [{ rule: PICKED, options: ["Blaze"], count: 1, whileArmyHas: ["EMBER LORD"] }],
  picks: [
    { rule: PICKED, to: "unit", with: "replaces", copies: { ability: "Smouldering Oath", keywords: ["CAPTAIN"] }, limit: "once-per-turn", lasts: "next-own-command-phase" },
    { rule: PICKED, to: "units", recipientKeywords: ["INFANTRY"], with: "adds", options: ["Blaze"], all: true, lasts: "phase" },
    { rule: PICKED, to: "army", with: "adds", notArmyPick: true },
  ],
  overrides: [{ rule: PICKED, selection: { choose: 1, at: [{ at: "phase-end", phase: "command", turn: "own" }], repeat: "free", lasts: "until-completed", starts: ["Blaze"] } }],
  restricts: [{ rule: PICKED, only: ["Smoulder"], units: ["VEILED"] }],
};
function limitsErrors(change: (oath: any, picked: any, volley: any) => void = () => {}) {
  return errors((id, recs) => {
    for (const at of [OATH.id, VOLLEY]) id.entries.find((e) => e.kind === "ability" && e.id === at)!.references!.push(PICKED);
    const offered = structuredClone(EFFECTS);
    offered.fields.combat.readings[0]!.choices = ["Blaze", "Smoulder"].map((option) => ({ option, conditions: [{ kind: "option" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] }));
    const picked = { selection: structuredClone(SELECTION) };
    const oath = structuredClone(OATH_LIMITS);
    const volley = { picks: [{ rule: PICKED, to: "target", with: "replaces", rolled: true }] };
    data(recs, PICKED.kind, PICKED.id).facts = { format: "vs-data-facts", version: "1", fields: { combat: offered.fields.combat, options: picked } };
    data(recs, OATH.kind, OATH.id).facts = { format: "vs-data-facts", version: "1", fields: { options: oath } };
    data(recs, "ability", VOLLEY).facts = { format: "vs-data-facts", version: "1", fields: { options: volley } };
    change(oath, picked, volley);
  });
}

test("a rule's options carry how the army picks them, and other rules' extra uses, picks, overrides and restrictions", () => {
  assert.deepEqual(limitsErrors(), []);
});

test("the schema refuses a malformed pick limit", () => {
  const refused = (change: (oath: any, picked: any) => void, error: string) => {
    const found = limitsErrors(change);
    assert.ok(found.includes(error), `${error}\n  not in\n${found.join("\n")}`);
  };
  const oath = `ability:${OATH.id} facts/options`;
  const picked = `ability:${PICKED.id} facts/options/selection`;
  refused((o) => delete o.picks[1].recipientKeywords, `${oath}/picks/1 must have required property 'recipientKeywords'`);
  refused((o) => (o.picks[0].recipientKeywords = ["INFANTRY"]), `${oath}/picks/0 must NOT be valid`);
  refused((o) => (o.picks[2].rolled = true), `${oath}/picks/2 must NOT be valid`);
  refused((o) => (o.picks[0].with = "joins"), `${oath}/picks/0/with must be equal to one of the allowed values`);
  refused((_, p) => delete p.selection.lasts, `${picked} must have required property 'lasts'`);
  refused((_, p) => (p.selection.at[0].firstRoundOnly = true), `${picked}/at/0 must match exactly one schema in oneOf`);
  refused((_, p) => (p.selection.at[1].phase = "command"), `${picked}/at/1 must match exactly one schema in oneOf`);
  refused((_, p) => (p.selection.roll.duplicates = "kept"), `${picked}/roll/duplicates must be equal to one of the allowed values`);
  // Praetorium's reader refuses each of these too, and drops the whole options block it finds them in.
  refused((o) => (o.extraUses = []), `${oath}/extraUses must NOT have fewer than 1 items`);
  refused((_, p) => (p.selection.at = []), `${picked}/at must NOT have fewer than 1 items`);
  refused((_, p) => (p.selection.choose = 0), `${picked}/choose must be >= 1`);
  refused((o) => (o.extraUses[0].count = 1.5), `${oath}/extraUses/0/count must be integer`);
  refused((_, p) => (p.selection.roll.count = 0), `${picked}/roll/count must be >= 1`);
  refused((_, p) => (p.selection.at[0].rounds = [0]), `${picked}/at/0 must match exactly one schema in oneOf`);
  refused((o) => (o.picks[0].reach = 1), `${oath}/picks/0 must NOT have additional properties`);
  refused((_, p) => (p.selection.roll.reroll = true), `${picked}/roll must NOT have additional properties`);
});

test("every option a pick limit names is one its rule offers", () => {
  const oath = `ability:${OATH.id} facts/options`;
  const rule = `rule names ability:${PICKED.id}, whose combat choices name no option Ash`;
  assert.deepEqual(limitsErrors((o) => (o.extraUses[0].options = ["Ash"])), [`${oath}/extraUses/0/${rule}`]);
  assert.deepEqual(limitsErrors((o) => (o.picks[1].options = ["Ash"])), [`${oath}/picks/1/${rule}`]);
  assert.deepEqual(limitsErrors((o) => (o.overrides[0].selection.starts = ["Ash"])), [`${oath}/overrides/0/${rule}`]);
  assert.deepEqual(limitsErrors((o) => (o.restricts[0].only = ["Ash"])), [`${oath}/restricts/0/${rule}`]);
  assert.deepEqual(limitsErrors((_, p) => (p.selection.starts = ["Ash"])), [`ability:${PICKED.id} facts/options/selection/starts names Ash, which is no option of its combat choices`]);
  assert.deepEqual(limitsErrors((o, p) => (o.selection = p.selection)), [`ability:${OATH.id} facts/options/selection is on a rule whose combat choices name no options`]);
});

test("only a Stratagem picks for its target, and a copied pick names a current ability", () => {
  assert.deepEqual(limitsErrors((o) => (o.picks[2].to = "target")), [`ability:${OATH.id} facts/options/picks/2 picks for its target, but the record is not a Stratagem`]);
  assert.deepEqual(limitsErrors((o) => (o.picks[0].copies.ability = "Strategic Acumen")), [`ability:${OATH.id} facts/options/picks/0/copies names Strategic Acumen, which no current ability is named`]);
});

// Flare Up's pick in two parts, each chosen or rolled on its own, set as Read Mission Objectives ends; the Ember part
// stays on for the battle.
const PARTS = [
  { name: "Flame", options: ["Blaze"] },
  { name: "Ember", options: ["Smoulder"], lasts: "battle" },
];
const inParts = (selection: any) => {
  selection.parts = structuredClone(PARTS);
  selection.at = [{ at: "read-mission-objectives" }];
  selection.lasts = "until-completed";
  delete selection.starts;
};

test("a selection splits its rule's options into parts, each picked on its own", () => {
  assert.deepEqual(
    limitsErrors((o, p) => {
      inParts(p.selection);
      inParts(o.overrides[0].selection);
    }),
    [],
  );
});

test("a selection's parts name each option of its rule once, and nothing else", () => {
  const own = `ability:${PICKED.id} facts/options/selection`;
  const override = `ability:${OATH.id} facts/options/overrides/0/selection`;
  const refused = (change: (parts: any[]) => void) => limitsErrors((_, p) => (inParts(p.selection), change(p.selection.parts)));
  assert.deepEqual(
    refused((parts) => parts[1].options.push("Blaze")),
    [`${own}/parts/1 names Blaze, which part Flame names too`],
  );
  assert.deepEqual(
    refused((parts) => (parts[1].options = ["Ash"])),
    [`${own}/parts/1 names Ash, which is no option of its rule's combat choices`, `${own}/parts puts Smoulder, an option of its rule's combat choices, in no part`],
  );
  assert.deepEqual(
    refused((parts) => (parts[1].name = "Flame")),
    [`${own}/parts/1 has the name Flame, which an earlier part has`],
  );
  // An override's parts split the options of the rule it overrides.
  assert.deepEqual(
    limitsErrors((o) => (inParts(o.overrides[0].selection), o.overrides[0].selection.parts[0].options.push("Smoulder"))),
    [`${override}/parts/1 names Smoulder, which part Flame names too`],
  );
  assert.deepEqual(
    limitsErrors((o) => (inParts(o.overrides[0].selection), o.overrides[0].selection.parts.pop(), o.overrides[0].selection.parts.push({ name: "Ash", options: ["Ash"] }))),
    [`${override}/parts/1 names Ash, which is no option of its rule's combat choices`, `${override}/parts puts Smoulder, an option of its rule's combat choices, in no part`],
  );
});

test("the schema refuses a malformed part", () => {
  const picked = `ability:${PICKED.id} facts/options/selection`;
  const refused = (change: (parts: any[]) => void, error: string) => {
    const found = limitsErrors((_, p) => (inParts(p.selection), change(p.selection.parts)));
    assert.ok(found.includes(error), `${error}\n  not in\n${found.join("\n")}`);
  };
  // Ajv's generated code decides the order a duplicate's two items are named in.
  const dup = limitsErrors((_, p) => (inParts(p.selection), (p.selection.parts[0].options = ["Blaze", "Blaze"]))).some((e) => e.includes("(items ## 1 and 0")) ? "1 and 0" : "0 and 1";
  refused((parts) => parts.pop(), `${picked}/parts must NOT have fewer than 2 items`);
  refused((parts) => (parts[0].options = []), `${picked}/parts/0/options must NOT have fewer than 1 items`);
  refused((parts) => (parts[0].options = ["Blaze", "Blaze"]), `${picked}/parts/0/options must NOT have duplicate items (items ## ${dup} are identical)`);
  refused((parts) => delete parts[0].name, `${picked}/parts/0 must have required property 'name'`);
  refused((parts) => (parts[1].lasts = "forever"), `${picked}/parts/1/lasts must be equal to one of the allowed values`);
  refused((parts) => (parts[0].choose = 1), `${picked}/parts/0 must NOT have additional properties`);
});

const effect = (fields: Record<string, unknown>) => {
  const changed = structuredClone(EFFECTS);
  Object.assign(changed.fields.combat.readings[0]!.choices![0]!.effects[0] as Record<string, unknown>, fields);
  return changed;
};
const withEffect = (fields: Record<string, unknown>) => errors((_, recs) => (data(recs, "ability", OATH.id).facts = effect(fields)));

test("an effect can change a weapon's Range", () => {
  assert.deepEqual(withEffect({ attacks: ["ranged"], characteristic: { name: "range", add: 6 } }), []);
});

test("an effect can set a weapon characteristic to dice", () => {
  assert.deepEqual(withEffect({ characteristic: { name: "damage", set: { dice: 1, sides: 3, bonus: 1 } } }), []);
});

test("an effect can multiply a weapon characteristic", () => {
  assert.deepEqual(withEffect({ characteristic: { name: "attacks", multiply: 2 } }), []);
});

test("a weapon characteristic is multiplied by at least 2", () => {
  assert.ok(withEffect({ characteristic: { name: "attacks", multiply: 1 } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic/multiply must be >= 2`));
});

test("a weapon characteristic changes one way at a time", () => {
  assert.ok(withEffect({ characteristic: { name: "attacks", add: 1, multiply: 2 } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic must match exactly one schema in oneOf`));
});

test("an effect can divide a weapon characteristic", () => {
  assert.deepEqual(withEffect({ characteristic: { name: "attacks", divide: 2 } }), []);
});

test("only Attacks and Damage are divided", () => {
  assert.ok(withEffect({ characteristic: { name: "armour-penetration", divide: 2 } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic must NOT be valid`));
});

test("an effect can remove a weapon ability", () => {
  assert.deepEqual(withEffect({ lostWeaponAbility: "HAZARDOUS" }), []);
});

test("an effect does not give and remove the same weapon ability", () => {
  assert.ok(withEffect({ weaponAbility: "HAZARDOUS", lostWeaponAbility: "HAZARDOUS" }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0 gives and removes HAZARDOUS`));
});

test("an effect does not apply to weapons both with and without one weapon ability", () => {
  assert.ok(withEffect({ weaponHas: "PSYCHIC", weaponLacks: "PSYCHIC" }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0 applies to weapons with and without PSYCHIC`));
});

test("only Attacks and Damage take dice", () => {
  assert.ok(withEffect({ attacks: ["ranged"], characteristic: { name: "range", set: { dice: 1, sides: 6, bonus: 0 } } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic/set must be integer`));
});

test("only Attacks and Damage are multiplied", () => {
  assert.ok(withEffect({ characteristic: { name: "armour-penetration", multiply: 2 } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic must NOT be valid`));
});

test("an effect can set a unit characteristic", () => {
  assert.deepEqual(withEffect({ unitStat: { kind: "toughness", set: 11 } }), []);
});

test("Toughness and Wounds are added to by their own effect fields, not unitStat", () => {
  assert.ok(withEffect({ unitStat: { kind: "wounds", add: 1 } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/unitStat must have required property 'set'`));
});

test("a set unit characteristic stays within what a profile prints", () => {
  assert.ok(withEffect({ unitStat: { kind: "toughness", set: 0 } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/unitStat/set must be >= 1`));
});

test("an invulnerable save can hold against ranged or melee attacks only", () => {
  const qualified = { ...EFFECTS, fields: { ...EFFECTS.fields, invulnerableSave: { roll: 5, against: "ranged" } } };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = qualified)), []);
});

const GIVEN_WEAPON = {
  weapon: "Ember Brand",
  profiles: [{ range: "melee", attacks: 6, skill: 2, strength: 7, armourPenetration: -3, damage: "D3+1", keywords: ["Lethal Hits"] }],
};

test("an Enhancement can state the weapon it gives", () => {
  const given = { ...ENHANCEMENT, fields: { ...ENHANCEMENT.fields, upgradesWeapon: true, givenWeapon: GIVEN_WEAPON } };
  assert.deepEqual(errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { ruleType: "enhancement", facts: given })), []);
});

test("a rule that states the weapon it gives says it gives one", () => {
  const given = { ...EFFECTS, fields: { ...EFFECTS.fields, givenWeapon: GIVEN_WEAPON } };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts must have property upgradesWeapon when property givenWeapon is present`));
});

test("a given weapon with several profiles names each one's mode", () => {
  const twice = { ...GIVEN_WEAPON, profiles: [GIVEN_WEAPON.profiles[0]!, GIVEN_WEAPON.profiles[0]!] };
  const given = { ...EFFECTS, fields: { ...EFFECTS.fields, upgradesWeapon: true, givenWeapon: twice } };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/givenWeapon/profiles/0 must have required property 'mode'`));
});

test("a given weapon's profile states every weapon characteristic", () => {
  const { damage: _, ...short } = GIVEN_WEAPON.profiles[0]!;
  const given = { ...EFFECTS, fields: { ...EFFECTS.fields, upgradesWeapon: true, givenWeapon: { ...GIVEN_WEAPON, profiles: [short] } } };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/givenWeapon/profiles/0 must have required property 'damage'`));
});

const withUpgrade = (weaponUpgrade: unknown, ruleType = "enhancement", facts: { fields: object } = ENHANCEMENT) =>
  errors((id, recs) => {
    id.entries.push({ kind: "weapon-profile", id: "synthetic.ember-guard.ember-brand", name: "Ember Brand" } as never);
    Object.assign(data(recs, "ability", OATH.id), { ruleType, facts: { ...facts, fields: { ...facts.fields, weaponUpgrade } } });
  });

test("an Enhancement can state what it adds to one of its bearer's weapons", () => {
  assert.deepEqual(withUpgrade({ weapon: "Ember Brand", add: { strength: 2, "armour-penetration": -1 } }), []);
});

test("a weapon upgrade adds something to a weapon characteristic", () => {
  assert.ok(withUpgrade({ weapon: "Ember Brand", add: {} }).includes(`ability:${OATH.id} facts/weaponUpgrade/add must NOT have fewer than 1 properties`));
  assert.ok(withUpgrade({ weapon: "Ember Brand", add: { strength: 0 } }).includes(`ability:${OATH.id} facts/weaponUpgrade/add/strength must NOT be valid`));
  assert.ok(withUpgrade({ weapon: "Ember Brand", add: { toughness: 1 } }).some((error) => error.includes("facts/weaponUpgrade/add must NOT have additional properties")));
});

test("a weapon upgrade spells its weapon as a weapon profile does", () => {
  assert.deepEqual(withUpgrade({ weapon: "Ember brand", add: { strength: 2 } }), [`ability:${OATH.id} facts/weaponUpgrade names the weapon Ember brand, which no current weapon profile is named`]);
});

test("only an Enhancement upgrades its bearer's weapon", () => {
  assert.ok(withUpgrade({ weapon: "Ember Brand", add: { strength: 2 } }, "army-rule", EFFECTS).some((error) => error.includes("must NOT have additional properties")));
});

const WARGEAR = { kind: "wargear", id: "synthetic.ember-guard.ember-shield" };
const asWargearRule = (id: Release, recs: CatalogueRecord[], referenced = true) => {
  id.entries.push({ kind: "wargear", id: WARGEAR.id, name: "Ember Shield" } as never);
  const entry = id.entries.find((e) => e.id === OATH.id)!;
  if (referenced) entry.references = [...(entry.references ?? []), WARGEAR];
  Object.assign(data(recs, "ability", OATH.id), { ruleType: "unit-ability", wargear: [WARGEAR] });
};

test("a unit ability can name the wargear it is the rule of", () => {
  assert.deepEqual(errors((id, recs) => asWargearRule(id, recs)), []);
});

test("the wargear a rule names is a reference of its identity entry", () => {
  assert.deepEqual(errors((id, recs) => asWargearRule(id, recs, false)), [`ability:${OATH.id} names wargear:${WARGEAR.id} but its identity entry does not reference it`]);
});

test("only a unit ability names wargear", () => {
  assert.ok(
    errors((id, recs) => {
      asWargearRule(id, recs);
      data(recs, "ability", OATH.id).ruleType = "army-rule";
    }).includes(`ability:${OATH.id} names wargear but is not a unit ability`),
  );
});

const GUARD = { kind: "unit", id: "synthetic.ember-guard" };
const RITES = ["synthetic.ember-guard.first-rite", "synthetic.ember-guard.second-rite"].map((id) => ({ kind: "ability", id }));
/** The oath as a unit ability of the Ember Guard's datasheet that offers its two rites, then `change` to the release. */
const offering = (change: (oath: Release["entries"][number], id: Release, recs: CatalogueRecord[]) => void = () => {}) =>
  errors((id, recs) => {
    if (!id.entries.some((e) => e.kind === "unit" && e.id === GUARD.id)) id.entries.push({ ...GUARD, name: "Ember Guard" } as never);
    for (const rite of RITES) {
      id.entries.push({ ...rite, name: rite.id, references: [GUARD] } as never);
      const like = recs.find((r) => r.kind === "ability" && r.id === OATH.id)!;
      const { citations } = structuredClone(like.data) as { citations: unknown };
      recs.push({ ...structuredClone(like), id: rite.id, data: { ruleType: "unit-ability", summary: "The unit gets +1 to its rolls.", citations } } as never);
    }
    const oath = id.entries.find((e) => e.id === OATH.id)!;
    oath.references = [...(oath.references ?? []), GUARD, ...RITES];
    Object.assign(data(recs, "ability", OATH.id), { ruleType: "unit-ability", offers: RITES });
    change(oath, id, recs);
  });
const without = (oath: Release["entries"][number], id: string) => (oath.references = oath.references!.filter((r) => r.id !== id));

test("a unit ability can name the abilities it has the player pick from", () => {
  assert.deepEqual(offering(), []);
});

test("an offered ability is a reference of the identity entry that offers it", () => {
  assert.deepEqual(offering((oath) => without(oath, RITES[1]!.id)), [`ability:${OATH.id} offers ability:${RITES[1]!.id} but its identity entry does not reference it`]);
});

test("an offered ability is current in the identity release", () => {
  const missing = offering((oath, id) => {
    without(oath, RITES[0]!.id);
    id.entries = id.entries.filter((e) => e.id !== RITES[0]!.id);
  });
  assert.ok(missing.includes(`ability:${OATH.id} offers ability:${RITES[0]!.id}, which is not current in the identity release`));
});

test("every datasheet that prints a pick prints the abilities it offers", () => {
  const LANCERS = { kind: "unit", id: "synthetic.ember-lancers" };
  const refused = [`ability:${OATH.id} offers ability:${RITES[0]!.id}, which a datasheet printing it does not print`];
  assert.deepEqual(offering((_, id) => (id.entries.find((e) => e.id === RITES[0]!.id)!.references = [])), refused);
  assert.deepEqual(
    offering((oath, id) => {
      id.entries.push({ ...LANCERS, name: "Ember Lancers" } as never);
      oath.references!.push(LANCERS);
      id.entries.find((e) => e.id === RITES[1]!.id)!.references!.push(LANCERS);
    }),
    refused,
  );
});

test("an ability a unit always has, as an army rule, is never offered", () => {
  assert.deepEqual(offering((_, __, recs) => (data(recs, "ability", RITES[0]!.id).ruleType = "army-rule")), [
    `ability:${OATH.id} offers ability:${RITES[0]!.id}, which has no unit ability record`,
  ]);
});

test("an offered ability has a record, so an app can show its rule", () => {
  const missing = offering((_, __, recs) => recs.splice(recs.findIndex((r) => r.id === RITES[0]!.id), 1));
  assert.deepEqual(missing, [`ability:${OATH.id} offers ability:${RITES[0]!.id}, which has no unit ability record`]);
});

test("an ability never offers itself", () => {
  assert.ok(offering((_, __, recs) => (data(recs, "ability", OATH.id).offers = [RITES[0], { ...OATH }])).includes(`ability:${OATH.id} offers itself`));
});

test("only a unit ability offers abilities, and at least two", () => {
  assert.ok(offering((_, __, recs) => (data(recs, "ability", OATH.id).ruleType = "army-rule")).includes(`ability:${OATH.id} offers abilities but is not a unit ability`));
  assert.ok(offering((_, __, recs) => (data(recs, "ability", OATH.id).offers = [RITES[0]])).some((e) => e.includes("offers must NOT have fewer than 2 items")));
});

test("an effect can leave named weapons out", () => {
  assert.deepEqual(withEffect({ excludedWeapons: ["Thunder Hammer"], characteristic: { name: "damage", add: 1 } }), []);
});

test("an effect leaves out at least one weapon, each named once", () => {
  assert.ok(withEffect({ excludedWeapons: [] }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/excludedWeapons must NOT have fewer than 1 items`));
  assert.ok(withEffect({ excludedWeapons: ["Thunder Hammer", "Thunder Hammer"] }).some((error) => error.includes("excludedWeapons must NOT have duplicate items")));
  assert.ok(withEffect({ excludedWeapons: [" "] }).some((error) => error.includes("excludedWeapons/0 must match pattern")));
});

test("an effect names its one weapon or the weapons it leaves out, never both", () => {
  assert.ok(withEffect({ weapon: "Chainsword", excludedWeapons: ["Thunder Hammer"] }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0 must NOT be valid`));
});

test("an effect can apply only to weapons without a weapon ability", () => {
  assert.deepEqual(withEffect({ weaponLacks: "PSYCHIC" }), []);
});

test("a single given weapon profile has no mode", () => {
  const given = { ...EFFECTS, fields: { ...EFFECTS.fields, upgradesWeapon: true, givenWeapon: { ...GIVEN_WEAPON, profiles: [{ ...GIVEN_WEAPON.profiles[0]!, mode: "strike" }] } } };
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)).includes(`ability:${OATH.id} facts/givenWeapon/profiles/0 must NOT be valid`));
});

test("a given weapon's modes are distinct", () => {
  const twice = { ...GIVEN_WEAPON, profiles: [{ ...GIVEN_WEAPON.profiles[0]!, mode: "strike" }, { ...GIVEN_WEAPON.profiles[0]!, mode: "strike" }] };
  const given = { ...EFFECTS, fields: { ...EFFECTS.fields, upgradesWeapon: true, givenWeapon: twice } };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = given)), [`ability:${OATH.id} facts/givenWeapon names the mode strike twice`]);
});

test("an effect on weapons without a weapon ability does not give or remove it", () => {
  assert.ok(withEffect({ weaponLacks: "HAZARDOUS", lostWeaponAbility: "HAZARDOUS" }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0 changes HAZARDOUS on weapons without it`));
});

test("a Range set is at least 1", () => {
  assert.ok(withEffect({ attacks: ["ranged"], characteristic: { name: "range", set: -6 } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic/set must be >= 1`));
});

test("an addition to a weapon characteristic can scale with the models counted", () => {
  assert.deepEqual(withEffect({ characteristic: { name: "strength", add: 1, per: { models: 5, in: ["unit", "embarked"] } } }), []);
});

test("an addition to a unit characteristic can scale with the models counted", () => {
  assert.deepEqual(withEffect({ unitStat: { kind: "objective-control", add: 1, per: { models: 3, in: ["embarked"] } } }), []);
});

test("only an addition scales with the models counted", () => {
  assert.ok(withEffect({ characteristic: { name: "attacks", set: 2, per: { models: 5, in: ["unit"] } } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic must have property add when property per is present`));
});

test("a scaling addition counts at least 2 models", () => {
  assert.ok(withEffect({ characteristic: { name: "strength", add: 1, per: { models: 1, in: ["unit"] } } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic/per/models must be >= 2`));
});

test("a scaling addition is a whole number, never dice", () => {
  assert.ok(withEffect({ characteristic: { name: "attacks", add: { dice: 1, sides: 3, bonus: 0 }, per: { models: 5, in: ["unit"] } } }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0/characteristic/add must be integer`));
});

test("a defender's effect can hold only against attacks by models of a keyword", () => {
  const defender = structuredClone(EFFECTS);
  defender.fields.combat.readings[0]!.choices![0]!.effects[0] = { role: "defender", attacks: ["ranged", "melee"], attackerKeywords: ["DAEMON"], invulnerable: 4 } as never;
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", OATH.id).facts = defender)), []);
});

test("a duration default links only effects with unresolved card durations to a typed Core Rule", () => {
  const where = `ability:${VOLLEY} facts/combatDurationDefaults`;
  const ref = { kind: "core-rule", id: CLARIFICATION };
  const check = (withDefault: boolean, lasts: unknown, index = 0, linked = true) => errors((identity, recs) => {
    if (linked) identity.entries.find(({ id }) => id === VOLLEY)!.references!.push(ref);
    if (withDefault) data(recs, "core-rule", CLARIFICATION).facts = {
      format: "vs-data-facts", version: "1", fields: { effectDurationDefault: { preferTriggerPeriod: true, otherwise: "phase" } },
    };
    const combat = structuredClone(EFFECTS.fields.combat);
    for (const reading of combat.readings) reading.roles = ["defender"];
    combat.readings[0].choices![0].effects[0] = { role: "defender", attacks: ["melee"], rolls: { hitModifier: -1 } };
    data(recs, "ability", VOLLEY).facts = {
      format: "vs-data-facts", version: "1",
      fields: {
        combat,
        combatMetadata: [{ reading: 0, choice: 0, effects: [{ index: 0, lasts }] }],
        combatDurationDefaults: { rule: ref, effects: [{ reading: 0, choice: 0, index }] },
      },
    };
  });
  const unresolved = { unresolved: "The card gives no endpoint." };
  assert.deepEqual(check(true, unresolved), []);
  assert.deepEqual(check(false, unresolved), [`${where} names core-rule:${CLARIFICATION}, which has no current effect duration default`]);
  assert.deepEqual(check(true, unresolved, 0, false), [`${where} names core-rule:${CLARIFICATION} but its identity entry does not reference it`]);
  const wrongEffect = [`${where}/effects/0 must name a combat effect with an unresolved duration`];
  assert.deepEqual(check(true, "phase"), wrongEffect);
  assert.deepEqual(check(true, unresolved, 1), wrongEffect);
});

test("target remainders address only incomplete target choices", () => {
  const where = `ability:${VOLLEY} facts/stratagemTargetRemainders`;
  const friendly = { count: 1, entity: "unit", side: "friendly" };
  const enemy = { count: 1, entity: "unit", side: "enemy" };
  const target = { oneOf: [friendly, { allOf: [{ ...friendly, more: true }, enemy] }] };
  const entry = { alternative: 1, member: 0, scope: "selection-only" };
  const check = (entries: unknown[]) => errors((_, recs) => {
    data(recs, "ability", VOLLEY).facts = {
      format: "vs-data-facts", version: "1",
      fields: { stratagem: { target, limit: "phase", when: { at: "phase", after: "enemy-selected-targets" } }, stratagemTargetRemainders: entries },
    };
  });
  assert.deepEqual(check([entry]), []);
  assert.ok(check([{ ...entry, member: 1 }]).includes(`${where}/0 must name a target with more: true`));
  assert.ok(check([entry, { ...entry, scope: "can-affect-effects" }]).includes(`${where}/1 repeats a target address`));
});

test("a local grant identity identifies one ability across grant occurrences", () => {
  const where = `ability:${OATH.id} facts/grantIdentities`;
  const entry = { grant: 0, localId: "ember-cant" };
  const check = (entries: unknown[], second = "Ember Cant") => errors((_, recs) => {
    data(recs, "ability", OATH.id).facts = {
      format: "vs-data-facts", version: "1",
      fields: {
        grants: { abilities: [
          { ability: "Ember Cant", to: "unit" },
          { ability: "Stealth", core: { ability: "stealth" }, to: "unit" },
          { ability: second, to: "bearer" },
        ] },
        grantIdentities: entries,
      },
    };
  });
  assert.deepEqual(check([entry]), []);
  assert.ok(check([{ ...entry, grant: 1 }]).includes(`${where}/0 gives a local ID to an already identified ability`));
  assert.ok(check([{ ...entry, grant: 3 }]).includes(`${where}/0 names no grant at abilities/3`));
  assert.ok(check([entry, entry]).includes(`${where}/1 repeats grant abilities/0`));
  assert.deepEqual(check([entry, { ...entry, grant: 2 }]), []);
  assert.ok(check([entry, { ...entry, grant: 2 }], "Separate Cant").includes(`${where}/1 reuses a local ID for a different ability`));
});

test("a normalized grant can identify its counterpart without giving that unit the granting rule", () => {
  const where = `ability:${OATH.id} facts/grantIdentities/0`;
  const unit = { kind: "unit", id: "synthetic.ember-host.wardens" };
  const check = (withUnit: boolean, counterpart?: string[]) => errors((identity, records) => {
    if (withUnit) identity.entries.push({ ...unit, name: "Wardens" });
    data(records, "ability", OATH.id).facts = {
      format: "vs-data-facts", version: "1",
      fields: {
        grants: { normalized: { abilities: [{ ability: "Ember Cant", to: "unit", whileAttached: true, ...(counterpart ? { counterpart } : {}) }] } },
        grantIdentities: [{ grant: 0, normalized: true, counterpartUnits: [unit] }],
      },
    };
  });
  assert.deepEqual(check(true, ["WARDENS"]), []);
  assert.ok(check(false, ["WARDENS"]).includes(`${where} names unit:${unit.id}, which is not current in the identity release`));
  assert.ok(check(true).includes(`${where} has no counterpart selector to resolve`));
});

test("a shared army rule needs referenced unit placements", () => {
  const check = (count: number, kind = "army") => errors((id, recs) => {
    data(recs, "ability", OATH.id).sharedBy = { kind };
    const own = id.entries.find(({ kind, id }) => kind === OATH.kind && id === OATH.id)!;
    for (const suffix of ["scouts", "wardens"].slice(0, count)) {
      const ref = { kind: "unit", id: `synthetic.ember-host.${suffix}` };
      id.entries.push({ ...ref, name: suffix });
      own.references = [...(own.references ?? []), ref];
    }
  });
  assert.deepEqual(check(2), []);
  assert.ok(check(1).includes(`ability:${OATH.id} sharedBy needs two or more referenced units`));
  assert.ok(check(2, "datasheet-group").includes(`ability:${OATH.id} sharedBy/datasheet-group does not match its rule type`));
});

test("attacker scope addresses one defensive Stratagem effect independently of duration", () => {
  const where = `ability:${VOLLEY} facts/combatAttackerScopes`;
  const slot = { reading: 0, choice: 0, index: 0, attackerScope: "triggering-enemy" };
  const check = (entries: unknown[], role: "defender" | "attacker" = "defender", alternate = false) => errors((_, recs) => {
    const combat = structuredClone(EFFECTS.fields.combat);
    for (const reading of combat.readings) reading.roles = [role] as typeof reading.roles;
    const choices = combat.readings[0].choices!;
    choices[0].effects[0] = { role, attacks: ["melee"], rolls: { hitModifier: -1 } } as never;
    if (alternate) choices.push({ ...choices[0], conditions: [{ kind: "enemy-status", status: "BATTLE-SHOCKED" }] } as never);
    data(recs, "ability", VOLLEY).facts = {
      format: "vs-data-facts", version: "1",
      fields: { combat, combatAttackerScopes: entries },
    };
  });
  assert.deepEqual(check([slot]), []);
  assert.deepEqual(check([{ ...slot, attackerScope: { unresolved: "The effect's scope is unclear." } }]), []);
  assert.deepEqual(check([{ ...slot, index: 1 }]), [`${where}/0 must name a defensive combat effect`]);
  assert.deepEqual(check([slot], "attacker"), [`${where}/0 must name a defensive combat effect`]);
  assert.deepEqual(check([{ ...slot, attackerScope: "all-attackers" }], "defender", true), [
    `${where}/0 cannot cover all attackers when the reading chooses by attacker`,
  ]);
  assert.deepEqual(check([slot, { ...slot, attackerScope: "all-attackers" }]), [`${where}/1 repeats effect 0/choices/0/0`]);
});

test("attacker scope can address a Stratagem that lets a destroyed model fight", () => {
  const where = `ability:${VOLLEY} facts/combatAttackerScopes`;
  const check = (extraAttack: number, attack = "fight") => errors((_, recs) => {
    data(recs, "ability", VOLLEY).facts = {
      format: "vs-data-facts", version: "1",
      fields: {
        extraAttacks: [{ kind: "after-destroyed", attack, to: "unit", when: "after-attacker", lasts: "phase" }],
        combatAttackerScopes: [{ extraAttack, attackerScope: "all-attackers" }],
      },
    };
  });
  assert.deepEqual(check(0), []);
  assert.deepEqual(check(1), [`${where}/0 must name a defensive combat effect`]);
  assert.deepEqual(check(0, "shoot"), [`${where}/0 must name a defensive combat effect`]);
});

test("only a defender's effect names the attacking models' keywords", () => {
  assert.ok(withEffect({ attackerKeywords: ["DAEMON"] }).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0 must NOT be valid`));
});

test("a Feel No Pain against Psychic Attacks is stated as psychicFeelNoPain", () => {
  const defender = structuredClone(EFFECTS);
  defender.fields.combat.readings[0]!.choices![0]!.effects[0] = { role: "defender", attacks: ["ranged", "melee"], weaponHas: "PSYCHIC", feelNoPain: 5 } as never;
  assert.ok(errors((_, recs) => (data(recs, "ability", OATH.id).facts = defender)).includes(`ability:${OATH.id} facts/combat/readings/0/choices/0/effects/0 states a Feel No Pain against Psychic Attacks as feelNoPain`));
});

const MOVEMENT = [
  { kind: "roll", to: "unit", roll: "charge", modifier: 1 },
  { kind: "roll", to: "unit", roll: "advance", reroll: true, recipientKeywords: ["EMBER INFANTRY"], withinInches: 6 },
  { kind: "roll", to: "bearer", roll: "advance", fixed: 8 },
  { kind: "allows", to: "unit", move: "fall-back", then: ["shoot", "charge"], conditional: true },
  { kind: "extra-move", to: "unit", move: "normal", distance: { dice: 1, sides: 6, bonus: 0 }, when: "enemy-ended-move-within", enemyWithinInches: 8, turn: "opponent" },
  { kind: "extra-move", to: "unit", move: "surge", distance: 6, when: "after-shooting", turn: "own", noChargeAfter: true, limit: "battle" },
  { kind: "move-over", to: "bearer", ignoresVerticalDistance: true, excludedModels: ["TITANIC"], terrainUpToInches: 4 },
  { kind: "transport", after: ["normal", "advance"], as: "assault", disembarkedCan: ["charge"], recipientKeywords: ["EMBER INFANTRY"] },
];
const moving = (movement: unknown, roster?: unknown) => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).movement = movement;
  if (roster) (given.fields as Record<string, unknown>).roster = roster;
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = given));
};

test("a rule can state each kind of movement effect", () => {
  assert.deepEqual(moving(MOVEMENT), []);
});

test("a movement roll changes the roll in exactly one way", () => {
  assert.ok(moving([{ kind: "roll", to: "unit", roll: "charge", modifier: 1, reroll: true }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("a movement permission names the move it follows", () => {
  assert.ok(moving([{ kind: "allows", to: "unit", then: ["shoot"] }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("an extra move after an enemy move says how close that enemy ended", () => {
  assert.ok(moving([{ kind: "extra-move", to: "unit", move: "normal", when: "enemy-ended-move-within" }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("moving over something names what it moves over", () => {
  assert.ok(moving([{ kind: "move-over", to: "unit" }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("moving over something can name every model and terrain of any height", () => {
  assert.deepEqual(moving([{ kind: "move-over", to: "unit", anyModel: true, anyTerrain: true }]), []);
  assert.deepEqual(moving([{ kind: "move-over", to: "unit", anyModel: true, terrainUpToInches: 4 }]), []);
  assert.deepEqual(moving([{ kind: "move-over", to: "unit", excludedModels: ["TITANIC"], anyTerrain: true }]), []);
});

test("moving over every model or terrain of any height names no models or height beside it", () => {
  for (const entry of [
    { anyModel: true, models: ["INFANTRY"] },
    { anyModel: true, excludedModels: ["TITANIC"] },
    { anyTerrain: true, terrainUpToInches: 4 },
  ]) {
    const found = moving([{ kind: "move-over", to: "unit", ...entry }]);
    assert.ok(found.includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`), JSON.stringify(entry));
  }
});

test("a transport entry names the moves after which units can disembark", () => {
  assert.ok(moving([{ kind: "transport", as: "shock" }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("a movement entry takes only its own kind's fields", () => {
  assert.ok(moving([{ kind: "allows", to: "unit", move: "advance", then: ["charge"], roll: "charge" }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("a rule states advancing and charging once, in roster.movement or as a movement permission", () => {
  assert.ok(moving([{ kind: "allows", to: "unit", move: "advance", then: ["charge"] }], { movement: ["advance-and-charge"] }).includes(`ability:${OATH.id} facts/movement/0 states advance-and-charge, which facts/roster/movement already states`));
});

test("a rule states a surge after enemy shooting once, in roster.movement or as an extra move", () => {
  assert.ok(moving([{ kind: "extra-move", to: "unit", move: "surge", distance: 6, when: "after-enemy-shooting" }], { movement: ["surge-after-enemy-shooting"] }).includes(`ability:${OATH.id} facts/movement/0 states surge-after-enemy-shooting, which facts/roster/movement already states`));
});

test("a movement entry can reach friendly units in range", () => {
  assert.deepEqual(moving([{ kind: "roll", to: "friendly", roll: "charge", modifier: 1, recipientKeywords: ["EMBER INFANTRY"], withinInches: 6 }]), []);
});

test("an extra move can let embarked units disembark", () => {
  assert.deepEqual(moving([{ kind: "extra-move", to: "embarked", move: "disembark", when: "movement-phase-end", turn: "opponent" }]), []);
});

test("only a disembark move goes to embarked units", () => {
  assert.ok(moving([{ kind: "extra-move", to: "embarked", move: "normal", when: "movement-phase-end" }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("embarked units take no distance from the rule's unit", () => {
  assert.ok(moving([{ kind: "extra-move", to: "embarked", move: "disembark", when: "movement-phase-end", withinInches: 6 }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("only an extra move goes to embarked units", () => {
  assert.ok(moving([{ kind: "roll", to: "embarked", roll: "charge", modifier: 1 }]).includes(`ability:${OATH.id} facts/movement/0 must match exactly one schema in oneOf`));
});

test("a move a rule gives friendly units is not one roster.movement states", () => {
  assert.deepEqual(moving([{ kind: "allows", to: "friendly", move: "advance", then: ["charge"], withinInches: 6 }], { movement: ["advance-and-charge"] }), []);
});

const splitting = (splitsUnit: unknown) => {
  const given = structuredClone(EFFECTS);
  (given.fields as Record<string, unknown>).roster = { splitsUnit };
  return errors((_, recs) => (data(recs, "ability", OATH.id).facts = given));
};

test("a rule can split one unit at Declare Battle Formations, so half of it starts embarked", () => {
  assert.deepEqual(splitting({ selectors: ["EMBER WARRIORS", "CINDER SQUAD"], unsplitOnly: true, oneHalfKeeps: ["Ashen Banner"] }), []);
});

test("a unit split names the units it can split", () => {
  assert.ok(splitting({ unsplitOnly: true }).includes(`ability:${OATH.id} facts/roster/splitsUnit must have required property 'selectors'`));
});

test("a unit split states a bar on units already split only as true", () => {
  assert.ok(splitting({ selectors: ["EMBER WARRIORS"], unsplitOnly: false }).includes(`ability:${OATH.id} facts/roster/splitsUnit/unsplitOnly must be equal to constant`));
});

// The effect blocks a rule can state, on a Stratagem or an Enhancement as on any other ability.
const LATER_EFFECTS = { battleShock: BATTLE_SHOCK.fields.battleShock, restores: RESTORES.fields.restores, coreStratagems: CORE_STRATAGEMS.fields.coreStratagems };

test("a Stratagem's facts take the Battle-shock, restores and core Stratagem effect blocks", () => {
  const { battleShock } = BATTLE_SHOCK.fields;
  // A Stratagem's restores and Battle-shock modifiers reach its target, never a unit the rule's model leads.
  const effects = { ...LATER_EFFECTS, battleShock: { ...battleShock, modifiers: battleShock.modifiers.filter((m) => m.to !== "led-unit") }, restores: STRATAGEM_RESTORES };
  assert.deepEqual(errors((_, recs) => (data(recs, "ability", VOLLEY).facts = { ...STRATAGEM, fields: { ...STRATAGEM.fields, ...effects } })), []);
});

test("an Enhancement's facts take the Battle-shock, restores and core Stratagem effect blocks", () => {
  const facts = { ...ENHANCEMENT, fields: { ...ENHANCEMENT.fields, ...LATER_EFFECTS } };
  assert.deepEqual(errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { ruleType: "enhancement", facts })), []);
});

const ROUND_START_GAIN = { timing: { at: "round-start" }, condition: "on-battlefield" };

test("an Enhancement can gain CP at a moment", () => {
  const facts = { ...ENHANCEMENT, fields: { ...ENHANCEMENT.fields, cpGain: ROUND_START_GAIN } };
  assert.deepEqual(errors((_, recs) => Object.assign(data(recs, "ability", OATH.id), { ruleType: "enhancement", facts })), []);
});

test("a Stratagem never carries a CP gain", () => {
  const found = errors((_, recs) => (data(recs, "ability", VOLLEY).facts = { ...STRATAGEM, fields: { ...STRATAGEM.fields, cpGain: ROUND_START_GAIN } }));
  assert.ok(found.some((error) => error.includes("must NOT have additional properties")), found.join("\n"));
});

// The pick of a unit ability whose options are the abilities it offers, and the facts of the oath that offers its two rites.
const PICK = { choose: 1, at: [{ at: "round-start" }], repeat: "free", lasts: "battle-round" };
const pickOffered = (selection: Record<string, unknown>) =>
  offering((_, __, recs) => (data(recs, "ability", OATH.id).facts = { format: "vs-data-facts", version: "1", fields: { options: { selection } } }));

test("a pick among offered abilities says how many, when and for how long", () => {
  assert.deepEqual(pickOffered(PICK), []);
});

test("a pick among offered abilities starts with none and has no parts", () => {
  const refused = [`ability:${OATH.id} facts/options/selection picks from the abilities the record offers, so it has no starts or parts`];
  assert.deepEqual(pickOffered({ ...PICK, starts: ["First Rite"] }), refused);
  assert.deepEqual(pickOffered({ ...PICK, parts: [{ name: "A", options: ["First Rite"] }, { name: "B", options: ["Second Rite"] }] }), refused);
});

test("a pick among offered abilities takes no more than are offered, and has no options of its own beside them", () => {
  assert.deepEqual(pickOffered({ ...PICK, choose: 2 }), []);
  assert.deepEqual(pickOffered({ ...PICK, choose: 3 }), [`ability:${OATH.id} facts/options/selection chooses 3 of 2 offered abilities`]);
  const twoSets = offering((_, __, recs) => {
    const combat = structuredClone(EFFECTS).fields.combat;
    combat.readings[0]!.choices = [{ option: "Blaze", conditions: [{ kind: "option" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] }] as never;
    data(recs, "ability", OATH.id).facts = { format: "vs-data-facts", version: "1", fields: { combat, options: { selection: PICK } } };
  });
  assert.deepEqual(twoSets, [`ability:${OATH.id} facts/options/selection has two sets of options, the abilities the record offers and its combat choices`]);
});

const ARMY_STATE = {
  orders: { issues: { count: 2, recipientKeywords: ["REGIMENT", "SQUADRON"], only: ["Blaze"] }, withinInches: 24, embarked: true },
  resources: {
    gains: [
      { resource: "Miracle dice", count: 1, after: "rule-used", rule: { kind: "ability", id: VOLLEY }, uses: { count: 2, per: "battle" } },
      { resource: "Miracle dice", count: { dice: 1, sides: 3, bonus: 1 }, when: { phase: "command", turn: "own", end: true }, each: "controlled-objective-in-range", roll: { min: 4, value: true } },
    ],
    spends: [{ resource: "Miracle dice", count: 1, when: { phase: "movement", turn: "own" }, conditional: true }],
  },
  statuses: {
    gives: [
      { status: "KINDLED", to: "friendly", count: 1, withEmbarked: true, withinInches: 6, recipientKeywords: ["EMBER"], when: { phase: "movement", turn: "own" }, lasts: "next-own-turn", ends: ["BATTLE-SHOCKED"], uses: { count: 1, per: "battle-round", army: true }, optional: true, conditional: true },
      { status: "SCORCHED", to: "enemy", count: 1, after: "shooting", lasts: "next-own-turn" },
      { status: "KINDLED", to: "unit" },
    ],
    areas: [{ area: "EMBERGLOW", withinInches: 6 }, { area: "EMBERGLOW", withinInches: 9, recipientKeywords: ["EMBER"] }],
  },
};
type ArmyState = typeof ARMY_STATE;
/** The oath with the army state facts `change` leaves it, beside the army rule whose options its Officer's Orders are. */
const armyStateErrors = (change: (fields: ArmyState) => void = () => {}, referenced = true, offers = "army-rule", patrol = false) => {
  const fields = structuredClone(ARMY_STATE);
  change(fields);
  return errors((id, recs) => {
    const oath = id.entries.find((e) => e.id === OATH.id)!;
    const volley = fields.resources.gains[0]!.rule;
    if (referenced && volley && !oath.references?.some((r) => r.id === volley.id)) oath.references = [...(oath.references ?? []), volley];
    Object.assign(data(recs, "ability", OATH.id), { ruleType: "unit-ability", facts: { format: "vs-data-facts", version: "1", fields } });
    const orders = structuredClone(EFFECTS).fields.combat;
    orders.readings[0]!.choices = [{ option: "Blaze", conditions: [{ kind: "option" }], effects: [{ role: "attacker", attacks: ["melee"], rolls: { hitModifier: 1 } }] }] as never;
    const rule = data(recs, PICKED.kind, PICKED.id);
    for (const field of ["cp", "stratagem", "parts"]) delete rule[field];
    for (const r of recs) if (r.kind === "core-rule") delete (r.data as { stratagem?: unknown }).stratagem;
    Object.assign(rule, { ruleType: offers, facts: { format: "vs-data-facts", version: "1", fields: { combat: orders } } });
    if (!patrol) return;
    const [record, entry] = [recs.find((r) => r.id === PICKED.id)!, id.entries.find((e) => e.kind === PICKED.kind && e.id === PICKED.id)!];
    recs.push({ ...structuredClone(record), kind: "patrol-rule", data: { ...structuredClone(rule), ruleType: "army-rule" } } as never);
    id.entries.push({ ...entry, kind: "patrol-rule" });
  });
};
const refusesArmyState = (at: string, change: (fields: ArmyState) => void) => assert.ok(armyStateErrors(change).some((e) => e.includes(`facts/${at}`)), at);

test("a unit ability can state the Orders it issues, the resources it gains and spends, and the statuses it gives", () => {
  assert.deepEqual(armyStateErrors(), []);
});

test("a resource is gained at one moment or after one event", () => {
  refusesArmyState("resources/gains/0", (f) => Object.assign(f.resources.gains[0]!, { when: { phase: "command", turn: "own" } }));
  refusesArmyState("resources/gains/1", (f) => delete f.resources.gains[1]!.when);
});

test("only a gain after a rule is used names the rule, and the record references it", () => {
  refusesArmyState("resources/gains/0", (f) => delete (f.resources.gains[0] as { rule?: unknown }).rule);
  refusesArmyState("resources/gains/0", (f) => Object.assign(f.resources.gains[0]!, { after: "enemy-unit-destroyed" }));
  const unlisted = armyStateErrors((f) => (f.resources.gains[0]!.rule!.id = "synthetic.unknown"), false);
  assert.deepEqual(unlisted, [`ability:${OATH.id} facts/resources/gains/0/rule names ability:synthetic.unknown, which is not current in the identity release`]);
  assert.deepEqual(armyStateErrors(() => {}, false), [`ability:${OATH.id} facts/resources/gains/0/rule names ability:${VOLLEY} but its identity entry does not reference it`]);
});

test("a status for friendly units gives its range, and one for an enemy unit the attacks that give it", () => {
  refusesArmyState("statuses/gives/0", (f) => delete f.statuses.gives[0]!.withinInches);
  refusesArmyState("statuses/gives/1", (f) => delete f.statuses.gives[1]!.after);
  refusesArmyState("statuses/gives/2", (f) => Object.assign(f.statuses.gives[2]!, { withinInches: 6 }));
});

test("the Orders an Officer is limited to are options of an army rule, spelled as it spells them", () => {
  const refused = (name: string) => [`ability:${OATH.id} facts/orders/issues/only names ${name}, which no army rule offers`];
  assert.deepEqual(armyStateErrors((f) => (f.orders.issues.only = ["blaze"])), refused("blaze"));
  assert.deepEqual(armyStateErrors(() => {}, true, "unit-ability"), refused("Blaze"));
  // A Combat Patrol's army rule is the patrol's own, never one an army's Officer issues from.
  assert.deepEqual(armyStateErrors(() => {}, true, "army-rule", true), []);
  assert.deepEqual(armyStateErrors(() => {}, true, "unit-ability", true), refused("Blaze"));
});

test("a resource has one spelling, and CP is none", () => {
  for (const name of ["Miracle Dice", "CP", "cp", "Command points"]) {
    refusesArmyState("resources/gains/0/resource", (f) => (f.resources.gains[0]!.resource = name));
    refusesArmyState("resources/spends/0/resource", (f) => (f.resources.spends[0]!.resource = name));
  }
});

test("a status the player chooses, or gives to picked friendly units, says when", () => {
  refusesArmyState("statuses/gives/2", (f) => Object.assign(f.statuses.gives[2]!, { optional: true }));
  assert.deepEqual(armyStateErrors((f) => Object.assign(f.statuses.gives[2]!, { optional: true, uses: { count: 1, per: "battle-round" } })), []);
  refusesArmyState("statuses/gives/0", (f) => {
    delete f.statuses.gives[0]!.when;
    delete f.statuses.gives[0]!.lasts;
  });
  // An optional status needs a moment or a limit whoever gets it: nearby units with no pick, or units that disembark.
  for (const to of [{ to: "friendly", withinInches: 6 }, { to: "disembarking" }]) {
    refusesArmyState("statuses/gives/2", (f) => Object.assign(f.statuses.gives[2]!, to, { optional: true }));
    assert.deepEqual(armyStateErrors((f) => Object.assign(f.statuses.gives[2]!, to, { optional: true, when: { phase: "movement", turn: "own" } })), []);
  }
  assert.deepEqual(armyStateErrors((f) => Object.assign(f.statuses.gives[1]!, { optional: true })), []);
});

test("a change to enemy units is not labelled with a status the same rule gives", () => {
  const labelled = (state: string) =>
    armyStateErrors((f) => Object.assign(f, { enemyChanges: [{ units: "hit", after: "shooting", lasts: "phase", changes: { move: -2 } }, { units: "hit", after: "shooting", lasts: "phase", state, changes: { move: -2 } }] }));
  assert.deepEqual(labelled("CHARRED"), []);
  assert.deepEqual(labelled("SCORCHED"), [`ability:${OATH.id} facts/enemyChanges/1/state names SCORCHED, a status facts/statuses gives`]);
});

test("a status a unit always has has no end", () => {
  refusesArmyState("statuses/gives/2", (f) => Object.assign(f.statuses.gives[2]!, { lasts: "battle" }));
});

test("a Stratagem's facts state no Orders, resources or statuses", () => {
  for (const [block, value] of Object.entries(ARMY_STATE)) {
    const found = errors((_, recs) => {
      const stratagem = recs.find((r) => r.kind === "ability" && (r.data as { ruleType?: string }).ruleType === "stratagem")!;
      (stratagem.data as { facts?: unknown }).facts = { format: "vs-data-facts", version: "1", fields: { [block]: value } };
    });
    assert.ok(found.some((e) => e.endsWith("facts must NOT have additional properties")), block);
  }
});
