import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { buildCatalogueRelease, type CatalogueRecord } from "../src/catalogue-releases/catalogue.ts";
import { KINDS as PROFILE_KINDS, validateProfiles } from "../src/datasheet-profiles/profiles.ts";
import { validatePack } from "../src/mission-packs/validate.ts";
import { validateSnapshot } from "../src/points/validate.ts";
import { KINDS as DEFINITION_KINDS, validateDefinitions } from "../src/roster-definitions/definitions.ts";
import { buildRelease } from "../src/releases/release.ts";
import type { TerrainRecord } from "../src/terrain/record.ts";
import { joinBattlefields, verify, verifyDataset, type BattlefieldReferences } from "../src/terrain/verify.ts";
import { links, parseSummary, validateSummaries } from "../src/rule-summaries/summaries.ts";
import { commonmark } from "./commonmark.ts";

const data = fileURLToPath(new URL("../data/", import.meta.url));
const json = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const options = { release: "0.0.0", commit: "0".repeat(40) };
// Inputs build without a previous release, as the first release of a rules version's line does.
// Every record of these categories is a rule summary. Reading them by category, not by a list of kinds, means a kind
// a version's categories.json adds to them is validated, and fails until the summary format registers it.
const SUMMARY_CATEGORIES = ["rules-reference", "mission-rules"];
const versions = readdirSync(data).filter((v) => existsSync(join(data, v, "rule-summaries", "identity.json")));
// The retired lines in docs/catalogue-releases.md keep their structural checks. New lines get the full release checks.
const retiredVersions = new Set([
  "current-rosters", "custodes-11e", "legacy-marine-old", "legacy-profiles", "legacy-rosters",
  "marine-2026-10-13", "marine-main", "marine-points-1013", "mfm-1-6",
]);

test("every rules version with rule summaries is found", () => {
  assert.ok(versions.includes("mfm-1-6"));
});

for (const version of versions) {
  const summaries = join(data, version, "rule-summaries");
  const mechanics = join(data, version, "mechanics");

  const records = (): CatalogueRecord[] =>
    readdirSync(join(summaries, "records")).flatMap((c) => readdirSync(join(summaries, "records", c)).map((f) => json(join(summaries, "records", c, f))));
  const summaryRecords = (): CatalogueRecord[] =>
    SUMMARY_CATEGORIES.filter((c) => existsSync(join(summaries, "records", c))).flatMap((c) =>
      readdirSync(join(summaries, "records", c)).map((f) => json(join(summaries, "records", c, f))),
    ).concat(records().filter((r) => r.kind === "patrol-rule"));

  test(`every ${version} rule summary validates against its identity release`, () => {
    const result = validateSummaries(
      json(join(summaries, "identity.json")),
      summaryRecords(),
    );
    if (!result.ok) assert.fail(result.errors.slice(0, 20).join("\n"));
  });

  // Apps read an Enhancement's effect blocks to price and check a list, such as Praetorium's Strategic Reserves
  // check. An Enhancement whose facts hold only `enhancement`, `detail` and `references` reads as never read, as
  // `references` only names rules. MFM 1.7 gives every Enhancement a block (vs-data-tools#386); add a rules
  // version here once it does too.
  if (version === "mfm-1-7")
    test(`every ${version} Enhancement carries an effect block`, () => {
      const unread = records()
        .filter((r) => r.kind === "ability" && (r.data as { ruleType?: string }).ruleType === "enhancement")
        .filter((r) => {
          const fields = (r.data as { facts?: { fields?: Record<string, unknown> } }).facts?.fields ?? {};
          return Object.keys(fields).every((key) => key === "enhancement" || key === "detail" || key === "references");
        });
      assert.deepEqual(unread.map((r) => r.id), []);
    });

  // The converted reading showed Prototype Weapon System's two options with no effects, so apps reported it as not
  // calculated (#378). The edit is VS Data's own; this keeps a converted update from dropping it.
  if (version === "mfm-1-7")
    test(`${version} Prototype Weapon System offers its two weapon abilities as executable choices`, () => {
      const record = summaryRecords().find((r) => r.id === "tau-empire.retaliation-cadre.prototype-weapon-system");
      const combat = (record?.data as { facts?: { fields?: { combat?: any } } }).facts?.fields?.combat;
      const option = (name: string, weaponAbility: string) => ({
        option: name,
        conditions: [{ kind: "option" }],
        effects: [{ role: "attacker", attacks: ["ranged"], bearerOnly: true, weaponAbility }],
      });
      assert.deepEqual(combat?.readings, [
        {
          choices: [option("LETHAL HITS", "LETHAL HITS"), option("SUSTAINED HITS 1", "SUSTAINED HITS 1")],
          default: 0,
          roles: ["attacker"],
        },
      ]);
    });

  // These grants hold by the unit's own make-up, which a roster settles, so `conditional` would hide them from a
  // reader that honours it (#274). The edit is VS Data's own; this keeps a converted update from marking them again.
  if (version === "mfm-1-7")
    test(`${version} grants the unit's make-up settles are not conditional`, () => {
      const grantOf = (id: string) =>
        (summaryRecords().find((r) => r.id === id)?.data as { facts?: { fields?: { grants?: any } } }).facts?.fields?.grants?.abilities;
      const bodyguard = (models: string) => [
        { ability: "Feel No Pain 4+", core: { ability: "feel-no-pain", threshold: 4 }, to: "models", named: true, models },
      ];
      assert.deepEqual(grantOf("astra-militarum.nork-deddog.ogryn-bodyguard"), bodyguard("OFFICER"));
      assert.deepEqual(grantOf("astra-militarum.ogryn-bodyguard.ogryn-bodyguard"), bodyguard("OFFICER"));
      assert.deepEqual(grantOf("chaos-space-marines.traitor-enforcer.mutated-bodyguard"), bodyguard("CHARACTER"));
      assert.deepEqual(grantOf("aeldari-2.bonesinger.way-of-the-shaper-psychic"), [
        {
          ability: "Feel No Pain 6+",
          core: { ability: "feel-no-pain", threshold: 6 },
          to: "models",
          named: true,
          models: "WRAITH CONSTRUCT",
          whileAttached: true,
        },
      ]);
    });

  test(`CommonMark reads every ${version} summary as the strict parser does`, () => {
    const differ = summaryRecords()
      .filter((r) => (r.data as { text?: string }).text !== "none")
      .filter((r) => {
        const { summary } = r.data as { summary: string };
        const parsed = parseSummary(summary);
        return !parsed.ok || JSON.stringify(parsed.blocks) !== JSON.stringify(commonmark(summary));
      });
    assert.deepEqual(differ.map((r) => `${r.kind}:${r.id}`), []);
  });

  test(`every ${version} mission pack validates as a mission pack under its record's ID`, () => {
    for (const record of records().filter((r) => r.kind === "mission-pack")) {
      const result = validatePack(record.data);
      if (!result.ok) assert.fail(result.errors.slice(0, 20).join("\n"));
      assert.equal((record.data as { id: string }).id, record.id);
    }
  });

  test(`every ${version} mission pack swaps a drawn card the way its card's facts do`, () => {
    const cards = new Map(records().filter((r) => r.kind === "mission-card").map((r) => [r.id, r.data as any]));
    const differ = records()
      .filter((r) => r.kind === "mission-pack")
      .flatMap((r) => (r.data as any).secondaries)
      .filter((secondary) => secondary.whenDrawn?.action)
      .filter((secondary) => {
        const operations = cards.get(secondary.id)?.facts?.fields?.detail?.operations ?? [];
        const discards = operations.some((operation: { kind: string }) => operation.kind === "discard");
        return (secondary.whenDrawn.action === "discard") !== discards;
      });
    assert.deepEqual(differ.map((secondary) => secondary.id), []);
  });

  test(`every ${version} terrain record verifies under its record's ID and joins the version's mission packs`, () => {
    const all = records();
    const entries = new Map(json(join(summaries, "identity.json")).entries.map((e: any) => [`${e.kind}:${e.id}`, e]));
    const terrain = all.filter((r) => r.kind === "terrain-layout" || r.kind === "deployment-map");
    const verified = terrain.map((r): TerrainRecord => {
      const result = verify(r.data);
      if (!result.ok) assert.fail(`${r.kind}:${r.id}: ${result.errors.slice(0, 20).join("\n")}`);
      const record = result.record;
      assert.deepEqual([record.kind, record.id], [r.kind, r.id]);
      if (record.provenance.basis === "measured") assert.deepEqual(r.source, record.provenance.source, `${r.kind}:${r.id} source`);
      const named = ((entries.get(`${r.kind}:${r.id}`) as any)?.references ?? []).filter((x: any) => x.kind === "deployment-map").map((x: any) => x.id);
      assert.deepEqual(named.sort(), [...((record.kind === "terrain-layout" && record.deployments) || [])].sort(), `${r.kind}:${r.id} references`);
      return record;
    });
    assert.deepEqual(verifyDataset(verified), []);
    for (const pack of all.filter((r) => r.kind === "mission-pack")) assert.deepEqual(joinBattlefields(pack.data as BattlefieldReferences, verified).errors, []);
  });

  // A Combat Patrol primary names its Detachment by ID, and a reader takes the Detachment's name and faction from its
  // record, so a primary without one shows no name (vs-data#428). Earlier rules versions predate these records.
  if (version === "mfm-1-7")
    test(`every ${version} Combat Patrol primary names a Detachment with a record`, () => {
      const all = records();
      const detachments = new Set(all.filter((r) => r.kind === "detachment").map((r) => r.id));
      const primaries = (all.find((r) => r.kind === "mission-pack" && r.id === "combat-patrol")?.data as any).primaries;
      const named = primaries.map((p: { detachment?: string }) => p.detachment);
      assert.ok(named.length > 0 && named.every(Boolean));
      assert.deepEqual(named.filter((id: string) => !detachments.has(id)), []);
    });

  test(`every ${version} datasheet profile, roster definition and points snapshot validates`, () => {
    const all = records();
    const identity = json(join(summaries, "identity.json"));
    const profiles = all.filter((r) => (PROFILE_KINDS as string[]).includes(r.kind));
    const definitions = all.filter((r) => (DEFINITION_KINDS as string[]).includes(r.kind));
    const primaries = (all.find((r) => r.kind === "mission-pack" && r.id === "combat-patrol")?.data as any)?.primaries ?? [];
    const combatPatrol = new Set<string>(primaries.flatMap((p: { detachment?: string }) => (p.detachment ? [p.detachment] : [])));
    const results = [
      ...(profiles.length ? [validateProfiles(identity, profiles)] : []),
      ...(definitions.length ? [validateDefinitions(identity, definitions, { combatPatrol })] : []),
      ...all.filter((r) => r.kind === "points-snapshot").map((r) => validateSnapshot(r.data)),
    ];
    for (const result of results) if (!result.ok) assert.fail(result.errors.slice(0, 20).join("\n"));
  });

  const retired = retiredVersions.has(version);
  test(retired ? `the ${version} retired inputs pass structural checks` : `the ${version} rule summaries build as a catalogue release`, () => {
    const result = buildCatalogueRelease(summaries, options);
    if (result.ok) return;
    const errors = retired
      ? result.errors.filter((error) => !error.startsWith("weapon rules: ") && !error.startsWith("option links: "))
      : result.errors;
    if (errors.length) assert.fail(errors.slice(0, 20).join("\n"));
  });

  if (existsSync(mechanics))
    test(`the ${version} mechanics build as a mechanics release`, () => {
      const result = buildRelease(mechanics, options);
      if (!result.ok) assert.fail(result.errors.slice(0, 20).join("\n"));
    });
}

// Proposal validation runs these tests on the regenerated catalogue. Input checks in the converter
// cannot catch a successfully written record that has lost one of these reviewed facts.
const mfm17RuleFields = (file: string) =>
  json(join(data, "mfm-1-7/rule-summaries/records/rules-reference", `${file}.json`)).data.facts.fields;

test("MFM 1.7 Double-cross excludes VEHICLE from the second pick only", () => {
  const { target } = mfm17RuleFields("ability.drukhari.kabalite-cartel.double-cross").stratagem;
  assert.ok(!target.excludedKeywords?.includes("VEHICLE"), "the exclusion must not apply to both picks");
  const excludesVehicle = (pick: { excludedKeywords?: string[] }) => pick.excludedKeywords?.includes("VEHICLE") ?? false;
  assert.deepEqual(target.allOf?.map(excludesVehicle), [false, true]);
});

test("MFM 1.7 Mortal Thralls has a defender reading against shooting", () => {
  const { combat } = mfm17RuleFields("ability.chaos-space-marines.chaos-cult.mortal-thralls");
  for (const context of ["one.known", "one.unknown", "many.known", "many.unknown"]) {
    const [{ reading }] = combat.trees[combat.contexts[`stratagem-shooting.${context}`]];
    assert.deepEqual(combat.readings[reading].roles, ["defender"], context);
  }
});

test("MFM 1.7 Scouts gives the Dedicated Transport and all-passengers condition", () => {
  assert.deepEqual(mfm17RuleFields("core-rule.scouts").scoutsTransport, {
    keyword: "DEDICATED TRANSPORT",
    passengers: "every-model-has-scouts",
    whollyWithin: "own-deployment-zone",
  });
});

// For the Greater Good's conditions are a pairing the battle does not track: which unit is Guided, which enemy unit is
// Spotted, and which Observer marked it. Its reading offers them as choices the player turns on, off by default, so a
// reader calculates the rule rather than reporting it as not calculated (vs-data#382). Each choice adds the one before
// it: the Guided +1 BS, Ignores Cover from a MARKERLIGHT Observer, and Forward Observers' re-rolls of 1 from a STEALTH
// BATTLESUITS Observer, which always has MARKERLIGHT. A reader offers an army rule to every unit of the army, so the
// reading excludes the T'au units whose datasheets lack the ability, by a keyword each one carries: the ability's
// identity entry lists the units that have it, and the Kinband Champion is the one KROOT unit among them.
test("the MFM 1.7 For the Greater Good offers its Guided choices off by default in every context", () => {
  const record = json(join(data, "mfm-1-7/rule-summaries/records/rules-reference/ability.tau-empire.for-the-greater-good.json"));
  const combat = record.data.facts.fields.combat;
  const summaries = join(data, "mfm-1-7/rule-summaries");
  const ability = json(join(summaries, "identity.json")).entries.find((entry: any) => entry.id === "tau-empire.for-the-greater-good");
  const has = new Set(ability.references.filter((reference: any) => reference.kind === "unit").map((reference: any) => reference.id));
  const rosters = join(summaries, "records/rosters");
  const tau = readdirSync(rosters).filter((file) => file.startsWith("unit.tau-empire.")).map((file) => json(join(rosters, file)));
  const excluded = (unit: any) => combat.applies.target.excluded.some((keyword: string) => unit.data.keywords.includes(keyword));
  // Aun'va's datasheet carries no keyword of its own to exclude it by.
  assert.deepEqual(
    tau.filter((unit) => has.has(unit.id) === excluded(unit)).map((unit) => `${unit.id}: ${has.has(unit.id) ? "has the ability, excluded" : "lacks it, offered"}`),
    ["tau-empire.aunva: lacks it, offered"],
  );
  const reached = new Set(Object.values(combat.contexts).flatMap((tree: any) => combat.trees[tree].map((node: any) => node.reading)));
  assert.deepEqual([...reached], [0]);
  const reading = combat.readings[0];
  assert.equal(reading.default, 0);
  // A choice with no condition is one a reader can start on, so each choice names the conditions the player states.
  const offers = (choice: any) => ({
    when: choice.conditions.map((condition: any) => `${condition.kind}: ${condition.label}`),
    gives: choice.effects.map((effect: any) => {
      assert.deepEqual([effect.role, effect.attacks], ["attacker", ["ranged"]]);
      return effect.characteristic?.name === "ballistic-skill" ? `BS ${effect.characteristic.add}` : effect.weaponAbility ?? JSON.stringify(effect.rolls);
    }),
  });
  const guided = "stated: Guided, against its Spotted unit";
  assert.deepEqual(reading.choices?.map(offers), [
    { when: [guided], gives: ["BS -1"] },
    { when: [guided, "stated: Observer has MARKERLIGHT"], gives: ["BS -1", "IGNORES COVER"] },
    {
      when: [guided, "stated: Observer is STEALTH BATTLESUITS (Forward Observers)"],
      gives: ["BS -1", "IGNORES COVER", '{"hitReroll":"ones","woundReroll":"ones"}'],
    },
  ]);
});

const mfm17Record = (file: string) => json(join(data, "mfm-1-7/rule-summaries/records/rules-reference", file));

// Forward Observers' re-rolls go to the Guided unit's attacks, which For the Greater Good's third choice carries, never
// to the Stealth Battlesuits' own attacks. Its `combat` says so, so a reader shows it as no effect on their attacks
// rather than not calculated (vs-data#408).
test("the MFM 1.7 Forward Observers takes no part in the Stealth Battlesuits' own attacks", () => {
  assert.equal(mfm17Record("ability.tau-empire.stealth-battlesuits.forward-observers.json").data.facts.fields.combat, null);
});

// A standalone summary states the rule it leans on: Strategic Commander gives no CP while the WARLORD is destroyed
// (07.01.01, vs-data#381), and Core CP goes to both players in the Command phase of each player's turn (vs-data#380).
test("the MFM 1.7 Strategic Commander and Gain Core CP summaries link the rules they lean on", () => {
  const linked = (file: string) =>
    [...mfm17Record(file).data.summary.matchAll(/\(vsdata:([a-z-]+)\/([^)]+)\)/g)].map(([, kind, id]) => `${kind}:${id}`);
  assert.deepEqual(linked("ability.shared.strategic-commander.json"), ["core-rule:cp-generated-by-a-warlord"]);
  // A core rule's facts hold only `detail`, so an ability alone names the rule in its `references` block too.
  assert.deepEqual(mfm17Record("ability.shared.strategic-commander.json").data.facts.fields.references, [
    { kind: "core-rule", id: "cp-generated-by-a-warlord" },
  ]);
  assert.deepEqual(linked("core-rule.gain-core-cp.json"), ["core-rule:command-phase"]);
  assert.match(mfm17Record("core-rule.gain-core-cp.json").data.summary, /^In \[each player's Command phase\]\(vsdata:core-rule\/command-phase\), both players gain 1CP\.$/);
});

// Praetorium lists the rules a datasheet's texts name from each record's `references` block alone, so a rule a summary
// links, or the MOBILE keyword a summary gives, drops off the datasheet when the block leaves it out (vs-data#417).
// Core rules and FAQs take no block, as their facts hold only `detail`.
// Abilities that give Stealth or Fights First in their own words, which link neither rule.
const UNLINKED: Record<string, string[]> = {
  "aeldari-2.craftworld-warleader.cameleoline-cloak": ["core-ability/stealth"],
  "genestealer-cults.cult-guerrilla.dirtcycle": ["core-ability/stealth"],
  "orks.upstart-gretchin.skulkin-grot": ["core-ability/stealth"],
  "space-marines.champion-of-the-chapter.mk-x-phobos-armour": ["core-ability/stealth"],
  "tau-empire.battlesuit-veteran.broadside-battlesuit": ["core-ability/stealth"],
  "tyranids.node-organism.vanguard-beast": ["core-ability/stealth", "core-ability/fights-first"],
  "space-marines.judiciar-xacharus.tempormortis": ["core-ability/fights-first"],
};
const parsed = (summary: string) => {
  const result = parseSummary(summary);
  if (!result.ok) assert.fail(`summary ${result.error}: ${summary}`);
  return result.blocks;
};

test("every MFM 1.7 ability record's references name each rule its summary links, and MOBILE, Stealth or Fights First where it gives them", () => {
  const dir = join(data, "mfm-1-7/rule-summaries/records/rules-reference");
  const missing = readdirSync(dir)
    .map((file) => json(join(dir, file)))
    .filter((r) => r.kind === "ability" || r.kind === "core-ability" || r.kind === "weapon-ability")
    .flatMap((r) => {
      const fields = r.data.facts?.fields ?? {};
      const texts = [r.data.summary, ...Object.values(fields.combat?.optionSummaries ?? {})] as string[];
      const named = new Set(texts.flatMap((text) => links(parsed(text)).map((ref) => `${ref.kind}/${ref.id}`)));
      if (r.data.summary.includes("**MOBILE**")) named.add("core-keyword/mobile");
      for (const rule of UNLINKED[r.id] ?? []) named.add(rule);
      named.delete(`${r.kind}/${r.id}`);
      const referenced = new Set((fields.references ?? []).map((ref: any) => `${ref.kind}/${ref.id}`));
      return [...named].filter((link) => !referenced.has(link)).map((link) => `${r.kind}:${r.id} -> ${link}`);
    });
  assert.deepEqual(missing, []);
});

// An app reads which units an officer can order, and how many, from `detail.orders`, and finds the Orders rule itself
// through Voice of Command, so an officer's Orders record without either leaves the officer unable to order (vs-data#440).
test("every MFM 1.7 Astra Militarum officer's Orders record types its Orders and references Voice of Command", () => {
  const dir = join(data, "mfm-1-7/rule-summaries/records/rules-reference");
  const entries = json(join(data, "mfm-1-7/rule-summaries/identity.json")).entries;
  const voiceOfCommand = (references: any[] = []) =>
    references.some((r) => r.kind === "ability" && r.id === "astra-militarum.voice-of-command");
  const untyped = readdirSync(dir)
    .filter((file) => file.startsWith("ability.astra-militarum.") && file.endsWith(".orders.json"))
    .map((file) => json(join(dir, file)))
    .flatMap((r) => {
      const fields = r.data.facts?.fields ?? {};
      const orders = fields.detail?.orders;
      const identity = entries.find((e: any) => e.kind === "ability" && e.id === r.id);
      return [
        typeof orders?.issuer === "string" && Number.isInteger(orders.maxOrders) && (orders.recipientKeywordsAll ?? orders.recipientKeywordsAny)?.length
          ? []
          : [`${r.id}: no typed detail.orders`],
        voiceOfCommand(fields.references) ? [] : [`${r.id}: facts don't reference Voice of Command`],
        voiceOfCommand(identity?.references) ? [] : [`${r.id}: identity doesn't reference Voice of Command`],
      ].flat();
    });
  assert.deepEqual(untyped, []);
});

// A Crucible datasheet that prints a rule another datasheet's record already holds joins that record by a `unit`
// reference, as the Dreadknight Champion's Surge of Wrath does, so the Crucible unit's sheet shows it (vs-data#231).
test("the MFM 1.7 Crucible datasheets' shared abilities reference the Crucible units that print them", () => {
  const entries = json(join(data, "mfm-1-7/rule-summaries/identity.json")).entries;
  const units = (id: string) =>
    entries.find((e: any) => e.kind === "ability" && e.id === id).references.filter((r: any) => r.kind === "unit").map((r: any) => r.id);
  const crucible: [string, string][] = [
    ["thousand-sons.tzaangor-shaman.bestial-prophet", "thousand-sons.brayherd-shaman"],
    ["grey-knights.grand-master-in-nemesis-dreadknight.surge-of-wrath", "grey-knights.dreadknight-champion"],
    ["drukhari.haemonculus.pain-adept", "drukhari.flesh-crafter"],
    ["death-guard.lord-of-poxes.gift-of-poxes", "death-guard.plague-lord"],
    ["tau-empire.cadre-fireblade.volley-fire", "tau-empire.shasnel"],
  ];
  assert.deepEqual(
    crucible.filter(([ability, unit]) => !units(ability).includes(unit)).map(([ability, unit]) => `${ability} -> ${unit}`),
    [],
  );
});

// Build 1008 prints these abilities, word for word as the record's own sheet does, on datasheets the record didn't name,
// so those sheets showed none of them (vs-data#432). Cabal of Sorcerers and Shadow in the Warp are army rules the sheet
// names; the two Litanies are the Space Marines Chaplain with Jump Pack's.
test("the MFM 1.7 shared abilities reference the other datasheets build 1008 prints them on", () => {
  const entries = json(join(data, "mfm-1-7/rule-summaries/identity.json")).entries;
  const units = (id: string) =>
    entries.find((e: any) => e.kind === "ability" && e.id === id).references.filter((r: any) => r.kind === "unit").map((r: any) => r.id);
  const printed: [string, string][] = [
    ["space-marines.chaplain-with-jump-pack.litany-of-hate", "blood-angels.blood-angels-chaplain-with-jump-pack"],
    ["space-marines.chaplain-with-jump-pack.exhortation-of-rage", "blood-angels.blood-angels-chaplain-with-jump-pack"],
    ["thousand-sons.cabal-of-sorcerers", "thousand-sons.rubric-marines"],
    ["thousand-sons.cabal-of-sorcerers", "thousand-sons.scarab-occult-terminators"],
    ["tyranids.shadow-in-the-warp", "tyranids.hyperadapted-raveners"],
  ];
  assert.deepEqual(
    printed.filter(([ability, unit]) => !units(ability).includes(unit)).map(([ability, unit]) => `${ability} -> ${unit}`),
    [],
  );
});

// The Thousand Sons Faction Pack's erratum changes the Thousand Sons Kairos Fateweaver's own One Head Looks Back, not the
// Chaos Daemons one, which has a record of its own (vs-data#432).
test("the MFM 1.7 Thousand Sons One Head Looks Back erratum amends the Thousand Sons record", () => {
  const id = "codex-thousand-sons.errata.kairos-fateweaver-one-head-looks-back-ability";
  const record = json(join(data, `mfm-1-7/rule-summaries/records/rules-reference/faq.${id}.json`));
  const identity = json(join(data, "mfm-1-7/rule-summaries/identity.json")).entries.find((e: any) => e.kind === "faq" && e.id === id);
  const abilities = (references: any[]) => references.filter((r) => r.kind === "ability").map((r) => r.id);
  const linked = links(parsed(record.data.summary)).filter((r) => r.kind === "ability").map((r) => r.id);
  const expected = ["thousand-sons.kairos-fateweaver.one-head-looks-back"];
  assert.deepEqual(
    { amends: abilities(record.data.amends), linked, identity: abilities(identity.references) },
    { amends: expected, linked: expected, identity: expected },
  );
});
