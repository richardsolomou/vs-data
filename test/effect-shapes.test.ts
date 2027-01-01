// The effect blocks for attacks out of sequence, changes to enemy units and targeting limits, and what the movement and
// combat blocks say of enemy units that Fall Back and of mortal wounds outside attacks: what each takes and refuses.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import schema from "../src/rule-summaries/facts.v1.schema.json" with { type: "json" };

const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addSchema(schema);
const checker = (shape: string) => ajv.compile({ $ref: `${schema.$id}#/$defs/${shape}` });
const ability = checker("ability-fields");
const stratagem = checker("stratagem");
const enhancement = checker("enhancement-fields");
const takes = (block: string, entry: object) => assert.ok(ability({ [block]: [entry] }), `${JSON.stringify(entry)} ${ajv.errorsText(ability.errors)}`);
const refuses = (block: string, entry: object) => assert.ok(!ability({ [block]: [entry] }), JSON.stringify(entry));

const STAYS = { kind: "after-destroyed", attack: "fight", to: "unit", when: "after-attacker" };
test("a destroyed model can stay to attack, on a roll, in one phase or near the rule's model", () => {
  takes("extraAttacks", { ...STAYS, destroyedBy: "melee", roll: { min: 4 } });
  takes("extraAttacks", { ...STAYS, when: "with-unit", phase: "fight", roll: { min: 2 }, optional: true });
  takes("extraAttacks", { ...STAYS, to: "friendly", withinInches: 6, select: "one", recipientKeywords: ["GROT"] });
  takes("extraAttacks", { ...STAYS, attack: "shoot", modelKeywords: ["GROT GUNNER"], conditional: true });
});
test("a destroyed model that stays says when it attacks, and only friendly units have a range", () => {
  refuses("extraAttacks", { kind: "after-destroyed", attack: "fight", to: "unit" });
  refuses("extraAttacks", { ...STAYS, to: "friendly" });
  refuses("extraAttacks", { ...STAYS, withinInches: 6 });
  refuses("extraAttacks", { ...STAYS, attack: "shoot", when: "with-unit" });
  refuses("extraAttacks", { ...STAYS, roll: { min: 1 } });
});

const ANSWERS = { kind: "reaction", attack: "shoot", to: "unit", after: "enemy-attacked", attacked: { to: "friendly", withinInches: 6 }, onlyTriggering: true };
test("a unit can shoot at an enemy that attacked a friendly unit, or one set up near it", () => {
  takes("extraAttacks", { ...ANSWERS, turn: "opponent", phase: "shooting", limit: "turn", armyLimit: true });
  takes("extraAttacks", { ...ANSWERS, attacked: { to: "friendly", withinInches: 6, destroyed: true }, enemyKeywords: ["FLY"] });
  takes("extraAttacks", { ...ANSWERS, attack: "fight", attacked: { to: "unit" } });
  takes("extraAttacks", { kind: "reaction", attack: "shoot", to: "unit", after: "enemy-set-up", enemyWithinInches: 18, onlyTriggering: true });
});
test("a reaction gives what its event needs, and an army limit needs a limit", () => {
  refuses("extraAttacks", { ...ANSWERS, attacked: undefined });
  refuses("extraAttacks", { ...ANSWERS, attacked: { to: "friendly" } });
  refuses("extraAttacks", { ...ANSWERS, attacked: { to: "unit", withinInches: 6 } });
  // A destroyed unit does not react, so only another unit can be the one destroyed.
  refuses("extraAttacks", { ...ANSWERS, attacked: { to: "unit", destroyed: true } });
  refuses("extraAttacks", { ...ANSWERS, after: "enemy-set-up" });
  refuses("extraAttacks", { kind: "reaction", attack: "shoot", to: "unit", after: "enemy-set-up" });
  refuses("extraAttacks", { ...ANSWERS, enemyWithinInches: 8 });
  refuses("extraAttacks", { ...ANSWERS, armyLimit: true });
});

test("a rule can change enemy units near it, hit by it or picked by it", () => {
  takes("enemyChanges", { units: "within", withinInches: 6, changes: { leadership: 1 }, excludedKeywords: ["VEHICLE"] });
  takes("enemyChanges", { units: "engaged", changes: { objectiveControlDivisor: 2 } });
  takes("enemyChanges", { units: "hit", after: "shooting", select: "one", weapon: "Synthetic cannon", roll: { min: 4 }, lasts: "next-own-turn", state: "PINNED", changes: { move: -2, charge: -2 } });
  takes("enemyChanges", { units: "selected", withinInches: 18, visible: true, when: { phase: "movement", turn: "own" }, lasts: "turn", changes: { detectionRange: 3 } });
});
test("a change to enemy units has a trigger and an end only where it outlasts its range", () => {
  refuses("enemyChanges", { units: "within", changes: { leadership: 1 } });
  refuses("enemyChanges", { units: "within", withinInches: 6, lasts: "turn", changes: { leadership: 1 } });
  refuses("enemyChanges", { units: "engaged", withinInches: 6, changes: { leadership: 1 } });
  refuses("enemyChanges", { units: "hit", after: "shooting", changes: { move: -2 } });
  refuses("enemyChanges", { units: "hit", lasts: "turn", changes: { move: -2 } });
  refuses("enemyChanges", { units: "selected", withinInches: 18, lasts: "turn", changes: { move: -2 } });
  refuses("enemyChanges", { units: "engaged", changes: {} });
  // For units in range, other blocks hold a change to their tests alone, or to their Advance or Charge rolls alone.
  refuses("enemyChanges", { units: "within", withinInches: 6, changes: { move: -2, tests: -1 } });
  refuses("enemyChanges", { units: "engaged", changes: { advance: -2, charge: -2 } });
  takes("enemyChanges", { units: "engaged", changes: { move: -2, charge: -2 } });
  refuses("enemyChanges", { units: "engaged", changes: { objectiveControl: -1, objectiveControlDivisor: 2 } });
  refuses("enemyChanges", { units: "engaged", changes: { objectiveControlMin: 1 } });
});

test("a unit can only be targeted from close by, or is harder to detect", () => {
  takes("targeting", { to: "unit", onlyWithinInches: 18, attacks: ["ranged"] });
  takes("targeting", { to: "friendly", withinInches: 6, recipientKeywords: ["GROT"], onlyWithinInches: 18, attacks: ["ranged"] });
  takes("targeting", { to: "led-unit", detectionRange: -3 });
  refuses("targeting", { to: "unit" });
  refuses("targeting", { to: "unit", onlyWithinInches: 18 });
  refuses("targeting", { to: "unit", withinInches: 6, detectionRange: -3 });
  refuses("targeting", { to: "friendly", detectionRange: -3 });
});

const ESCAPES = { kind: "fall-back", to: "enemy", must: "desperate-escape", engaged: true };
test("enemy units that Fall Back can be made to escape or to stay", () => {
  takes("movement", { ...ESCAPES, excludedKeywords: ["VEHICLE"], asBattleShocked: true, battleShockedModifier: -1 });
  takes("movement", { kind: "fall-back", to: "enemy", must: "remain-stationary", unlessTest: "leadership", withinInches: 6 });
  refuses("movement", { ...ESCAPES, withinInches: 6 });
  refuses("movement", { ...ESCAPES, engaged: undefined });
  refuses("movement", { ...ESCAPES, to: "unit" });
  refuses("movement", { ...ESCAPES, unlessTest: "leadership" });
  refuses("movement", { ...ESCAPES, must: "remain-stationary", battleShockedModifier: -1 });
});

const mortals = checker("effect");
const wounds = (mortalWounds: { to: string; [field: string]: unknown }, role = mortalWounds.to === "destroyer" ? "defender" : "attacker") => mortals({ role, attacks: ["ranged"], mortalWounds: { rolls: 1, outcomes: [{ min: 5, max: 6, damage: { dice: 1, sides: 3, bonus: 0 } }], ...mortalWounds } });
test("mortal wounds can go to units near the rule's unit or its target, or its destroyer", () => {
  for (const given of [
    { timing: "outside-attacks", to: "each-enemy-within", withinInches: 6 },
    { timing: "after", to: "around-target", withinInches: 3, enemyOnly: true },
    { timing: "outside-attacks", to: "destroyer" },
  ])
    assert.ok(wounds(given), `${JSON.stringify(given)} ${ajv.errorsText(mortals.errors)}`);
});
test("only mortal wounds around units have a range, and only those around the target come with the attacks", () => {
  for (const given of [
    { timing: "outside-attacks", to: "each-enemy-within" },
    { timing: "after", to: "around-target" },
    { timing: "outside-attacks", to: "destroyer", withinInches: 6 },
    { timing: "after", to: "destroyer" },
    { timing: "outside-attacks", to: "destroyer", enemyOnly: true },
  ])
    assert.ok(!wounds(given), JSON.stringify(given));
  // No unit that only attacked the model takes them, so the format has no such recipient.
  assert.ok(!wounds({ timing: "outside-attacks", to: "attacker" }, "defender"));
  // The unit that destroyed the model attacked it, so the effect is a defender's.
  assert.ok(!wounds({ timing: "outside-attacks", to: "destroyer" }, "attacker"));
});

const TURN_END = { at: "turn-end", turn: "opponent" };
test("a rule can put its own unit, or units of the army it names, into Reserves, and say when they return", () => {
  const holds = (enters: object) => ability({ reserves: { enters } });
  assert.ok(holds({ to: "unit", when: [TURN_END] }));
  assert.ok(holds({ to: "friendly", recipientKeywords: ["NECRONS"], when: [TURN_END], returns: "next-movement", conditional: true }));
  assert.ok(holds({ to: "unit", when: [TURN_END], returns: "next-movement", offBattlefield: true }));
  assert.ok(!holds({ when: [TURN_END] }));
  assert.ok(!holds({ to: "unit", when: [] }));
  assert.ok(!holds({ to: "unit" }));
  assert.ok(!holds({ to: "unit", recipientKeywords: ["NECRONS"], when: [TURN_END] }));
  // A unit off the battlefield but in no Reserves returns only as its rule says.
  assert.ok(!holds({ to: "unit", when: [TURN_END], offBattlefield: true }));
});
test("a rule can move units through Reserves at any time during a phase", () => {
  const during = { at: "phase", phase: "movement", turn: "own" };
  assert.ok(ability({ reserves: { enters: { to: "unit", when: [during], returns: "same-phase" } } }), ajv.errorsText(ability.errors));
  assert.ok(ability({ reserves: { arrives: { to: "unit", when: [during] } } }));
  assert.ok(!ability({ reserves: { enters: { to: "unit", when: [{ at: "phase", turn: "own" }] } } }));
  assert.ok(!ability({ reserves: { enters: { to: "unit", when: [{ at: "phase", phase: "movement" }] } } }));
  assert.ok(!ability({ reminder: { timings: [during] } }));
});
test("a rule can let units arrive from Reserves in an earlier round or at another moment", () => {
  const holds = (arrives: object) => ability({ reserves: { arrives } });
  assert.ok(holds({ to: "unit", fromRound: 1 }));
  assert.ok(holds({ to: "friendly", recipientKeywords: ["TRANSPORT"], fromRound: 1, conditional: true }));
  assert.ok(holds({ to: "unit", when: [{ at: "phase-end", phase: "movement", turn: "opponent" }] }));
  assert.ok(!holds({ fromRound: 1 }));
  assert.ok(!holds({ to: "unit" }));
  assert.ok(!holds({ to: "unit", fromRound: 0 }));
  assert.ok(!holds({ to: "unit", recipientKeywords: ["TRANSPORT"], fromRound: 1 }));
});

test("a Stratagem moves units into or out of Reserves at the moment its card is used, which has to be typed", () => {
  const card = { limit: "phase", when: { at: "phase-end" }, target: { count: 1, side: "friendly", entity: "unit" } };
  for (const move of ["enters", "arrives"]) {
    const reserves = { [move]: { to: "unit" } };
    assert.ok(stratagem({ stratagem: card, reserves }), ajv.errorsText(stratagem.errors));
    assert.ok(!stratagem({ stratagem: card, reserves: { [move]: { to: "unit", when: [TURN_END] } } }));
    assert.ok(!stratagem({ reserves }));
    assert.ok(!stratagem({ stratagem: { ...card, when: { unresolved: "the moment" } }, reserves }));
  }
  assert.ok(stratagem({ reserves: { exempt: true } }));
});

test("rule parts refer to the whole ability by record ID", () => {
  assert.ok(ability({ partOf: "example.whole" }));
  assert.ok(!ability({ partOf: "Example Whole" }));
  assert.ok(!ability({ partOf: ["example.whole"] }));
  assert.ok(!stratagem({ partOf: "example.whole" }));
});

test("a model can embark wherever the unit it joined can, or models wherever the rest of their unit can", () => {
  const holds = (embarking: object) => ability({ embarking });
  assert.ok(holds({ with: "attached-unit" }), ajv.errorsText(ability.errors));
  assert.ok(holds({ with: "attached-unit", space: 3 }));
  assert.ok(holds({ with: "own-unit", models: ["GRAVIS VETERAN"], space: 2 }));
  assert.ok(!holds({ space: 3 }));
  // Which models of their own unit is the whole point, and an attached unit's rule is its bearer's.
  assert.ok(!holds({ with: "own-unit" }));
  assert.ok(!holds({ with: "attached-unit", models: ["GRAVIS VETERAN"] }));
  assert.ok(!holds({ with: "attached-unit", space: -1 }));
  assert.ok(!stratagem({ embarking: { with: "attached-unit" } }));
  assert.ok(!enhancement({ embarking: { with: "attached-unit" } }));
  assert.ok(holds({ unresolved: "Which TRANSPORT the rule names is not typed." }));
});

test("a model can embark within some transports as if it were another kind of model", () => {
  const holds = (embarking: object) => ability({ embarking });
  assert.ok(holds({ as: ["INFANTRY"], within: ["ASTRA MILITARUM"], space: 7 }), ajv.errorsText(ability.errors));
  assert.ok(holds({ as: ["INFANTRY"], within: ["ASTRA MILITARUM"] }));
  // The kind of model and the transports go together, and they are a form of their own beside `with`.
  assert.ok(!holds({ as: ["INFANTRY"] }));
  assert.ok(!holds({ within: ["ASTRA MILITARUM"] }));
  assert.ok(!holds({ with: "attached-unit", as: ["INFANTRY"], within: ["ASTRA MILITARUM"] }));
  assert.ok(!holds({ with: "attached-unit", within: ["ASTRA MILITARUM"] }));
  assert.ok(!holds({ as: ["INFANTRY"], within: ["ASTRA MILITARUM"], models: ["GRAVIS VETERAN"] }));
  assert.ok(!holds({ as: [], within: ["ASTRA MILITARUM"] }));
  assert.ok(!holds({ as: ["infantry"], within: ["ASTRA MILITARUM"] }));
  assert.ok(!enhancement({ embarking: { as: ["INFANTRY"], within: ["ASTRA MILITARUM"] } }));
});

test("any rule can hold a block back as unresolved", () => {
  for (const block of ["extraAttacks", "enemyChanges", "targeting"]) {
    for (const shape of [ability, enhancement]) {
      assert.ok(shape({ [block]: { unresolved: "Not read." } }), block);
      assert.ok(!shape({ [block]: { unresolved: "" } }), block);
      assert.ok(!shape({ [block]: [{}] }), block);
      assert.ok(shape({ [block]: [FULL.find(([name]) => name === block)![1]] }), block);
    }
    assert.ok(stratagem({ [block]: { unresolved: "Not read." } }), block);
  }
});

const WHEN = { limit: "phase", when: { at: "phase", after: "enemy-shot" }, target: { count: 1 } };
const SHOT = { ...WHEN, when: { at: "phase", after: "friendly-shot" } };
const played = (block: string, entry: object, facts: object = (entry as { units?: string }).units === "hit" ? SHOT : WHEN) => stratagem({ stratagem: facts, [block]: [entry] });
const USED = { after: "stratagem-used" };
const OWN: [string, object][] = [
  ["movement", { kind: "extra-move", to: "unit", move: "normal", distance: 6, when: "stratagem-used" }],
  ["enemyChanges", { units: "selected", withinInches: 12, visible: true, ...USED, lasts: "phase", changes: { detectionRange: 6 } }],
  ["enemyChanges", { units: "hit", select: "one", ...USED, lasts: "phase", changes: { detectionRange: 6 } }],
  ["extraAttacks", { kind: "reaction", attack: "shoot", to: "unit", ...USED, onlyTriggering: true, conditional: true }],
  ["extraAttacks", { ...STAYS, lasts: "phase", destroyedBy: "melee", modelKeywords: ["GROT"], roll: { min: 4 }, rollInstead: { min: 3, conditions: [{ kind: "for-units", keywords: ["GROT"] }] }, conditional: true }],
  ["targeting", { to: "unit", onlyWithinInches: 18, attacks: ["ranged"], detectionRange: -3, lasts: "phase", conditional: true }],
  ["targeting", { to: "friendly", withinInches: 6, recipientKeywords: ["GROT"], detectionRange: -3, lasts: "turn" }],
];
test("a Stratagem's effects act when it is used, which no other rule's can say", () => {
  for (const [block, entry] of OWN) {
    assert.ok(played(block, entry), `${block} ${ajv.errorsText(stratagem.errors)}`);
    refuses(block, entry);
    assert.ok(!enhancement({ [block]: [entry] }), block);
    for (const bad of spoiled(entry)) assert.ok(!played(block, bad as object), JSON.stringify(bad));
  }
});
test("a Stratagem's effects name their moment and length, and nothing that is the card's to say", () => {
  const [move, picked, hit, reaction, stays, targeting] = OWN.map(([, entry]) => entry) as Record<string, unknown>[];
  assert.ok(played("movement", { ...move, when: "after-shooting" }), "a move made later than the Stratagem is used");
  assert.ok(played("enemyChanges", { ...hit, after: "shooting" }), "a unit hit by attacks made after it is used");
  for (const [block, bad] of [
    ["movement", { ...move, when: undefined }],
    ["movement", { ...move, turn: "own" }],
    ["movement", { ...move, limit: "turn" }],
    ["enemyChanges", { ...picked, after: undefined }],
    ["enemyChanges", { ...picked, after: "shooting" }],
    ["enemyChanges", { ...picked, when: { phase: "shooting", turn: "own" } }],
    ["enemyChanges", { ...picked, after: undefined, when: { phase: "shooting", turn: "own" } }],
    ["enemyChanges", { units: "within", withinInches: 6, changes: { leadership: 1 } }],
    ["enemyChanges", { units: "within", withinInches: 6, ...USED, changes: { leadership: 1 } }],
    ["enemyChanges", { units: "engaged", changes: { leadership: 1 } }],
    ["enemyChanges", { ...hit, after: undefined }],
    ["extraAttacks", { ...reaction, after: "enemy-attacked", attacked: { to: "unit" } }],
    ["extraAttacks", { ...reaction, attacked: { to: "unit" } }],
    ["extraAttacks", { ...reaction, enemyWithinInches: 6 }],
    ["extraAttacks", { ...reaction, to: "bearer" }],
    ["extraAttacks", { ...reaction, phase: "shooting" }],
    ["extraAttacks", { ...reaction, turn: "own" }],
    ["extraAttacks", { ...reaction, limit: "turn" }],
    ["extraAttacks", { ...reaction, enemyKeywords: ["FLY"] }],
    ["extraAttacks", { ...stays, lasts: undefined }],
    ["extraAttacks", { ...stays, optional: true }],
    ["extraAttacks", { ...stays, to: "friendly", withinInches: 6 }],
    ["targeting", { ...targeting, lasts: undefined }],
    ["targeting", { ...targeting, to: "led-unit" }],
  ] as [string, object][])
    assert.ok(!played(block, JSON.parse(JSON.stringify(bad))), `${block} ${JSON.stringify(bad)}`);
});
test("a reaction at one enemy unit needs a When that names it", () => {
  const reaction = OWN[3]![1];
  const after = (event: string | undefined) => played("extraAttacks", reaction, { ...WHEN, when: { at: "phase", ...(event ? { after: event } : {}) } });
  const events = schema.$defs.when.properties.after.else.enum;
  assert.deepEqual(events.filter(after), events.filter((event) => event.startsWith("enemy-") || event === "friendly-destroyed"));
  assert.ok(!after(undefined));
});

test("a unit hit before the card is used needs a When that names the attacks", () => {
  const events = schema.$defs.when.properties.after.else.enum;
  const taken = (entry: object) => events.filter((after) => played("enemyChanges", entry, { ...WHEN, when: { at: "phase", after } }));
  const [, picked, hit] = OWN.map(([, entry]) => entry) as object[];
  assert.deepEqual(taken(hit!), ["friendly-shot", "friendly-fought"]);
  assert.ok(!played("enemyChanges", hit!, { ...WHEN, when: { at: "phase" } }));
  assert.deepEqual(taken(picked!), events, "a unit the player picks");
  assert.deepEqual(taken({ ...hit, after: "shooting" }), events, "a unit hit by later attacks");
});

const KHORNE = [{ kind: "for-units", keywords: ["KHORNE"] }];
test("a condition can change the roll a destroyed model stays on, or how far a unit moves", () => {
  takes("extraAttacks", { ...STAYS, roll: { min: 4 }, rollInstead: { min: 3, conditions: KHORNE } });
  refuses("extraAttacks", { ...STAYS, rollInstead: { min: 3, conditions: KHORNE } });
  refuses("extraAttacks", { ...STAYS, roll: { min: 4 }, rollInstead: { min: 3, conditions: [] } });
  const move = { kind: "extra-move", to: "unit", move: "normal", when: "after-shooting" };
  takes("movement", { ...move, distance: { dice: 1, sides: 6, bonus: 0 }, distanceInstead: { distance: 6, conditions: KHORNE } });
  refuses("movement", { ...move, distanceInstead: { distance: 6, conditions: KHORNE } });
  refuses("movement", { ...move, distance: 3, distanceInstead: { distance: 6 } });
});

test("a Stratagem can answer each event cards print", () => {
  for (const after of ["enemy-selected-to-fall-back", "enemy-selected-charge-targets", "friendly-selected-to-ingress", "friendly-selected-targets", "friendly-ended-move", "friendly-allocated-mortal-wound"])
    assert.ok(stratagem({ stratagem: { ...WHEN, when: { at: "phase", after } } }), after);
});

test("a Stratagem can target one of two choices, or up to a number of units", () => {
  const aims = (target: object) => stratagem({ stratagem: { ...WHEN, target } });
  const conditions = schema.$defs["target-choice"].properties.conditions.items.enum;
  assert.ok(aims({ oneOf: [{ count: 1, conditions }, { count: 1 }] }), "a choice takes what a target does");
  const choices = [{ count: 2, upTo: true, side: "friendly", entity: "unit", keywords: ["GROT"] }, { count: 1, side: "friendly", entity: "unit", keywords: ["ORKS"], more: true }];
  assert.ok(aims({ oneOf: choices }), ajv.errorsText(stratagem.errors));
  assert.ok(aims({ oneOf: [{ triggering: true }, choices[1]] }));
  assert.ok(aims(choices[0]!));
  for (const bad of [{ oneOf: choices, count: 1 }, { oneOf: [choices[0]] }, { oneOf: [{ oneOf: choices }, choices[1]] }, { oneOf: [{ keywords: ["GROT"] }, choices[1]] }, { triggering: true, upTo: true }]) assert.ok(!aims(bad), JSON.stringify(bad));
});

test("a Stratagem can require two groups together and set a minimum count per group", () => {
  const aims = (target: object) => stratagem({ stratagem: { ...WHEN, target } });
  const first = { count: 1, keywords: ["WARDEN"] };
  const followers = { count: 1, atLeast: true, keywords: ["GUARD"] };
  const group = { allOf: [first, followers] };
  assert.ok(aims(group));
  assert.ok(aims({ oneOf: [first, group] }));
  assert.ok(!aims({ allOf: [first] }));
  assert.ok(!aims({ allOf: [first, { ...followers, upTo: true }] }));
  assert.ok(!aims({ ...group, oneOf: [first, followers] }));
});

test("a rule can stop every enemy unit using Fire Overwatch against its unit", () => {
  const shape = (entry: object) => ability({ coreStratagems: [entry] });
  const barred = { stratagem: "fire-overwatch", target: "enemy", denied: true };
  assert.ok(shape(barred), ajv.errorsText(ability.errors));
  assert.ok(shape({ ...barred, lasts: "turn", more: true }));
  // A Stratagem's effect ends, so its entry says when.
  assert.ok(stratagem({ coreStratagems: [{ ...barred, lasts: "turn" }] }));
  assert.ok(!stratagem({ coreStratagems: [barred] }));
  assert.ok(stratagem({ coreStratagems: [{ stratagem: "fire-overwatch", target: "unit", cp: { set: 0 } }] }));
  for (const bad of [{ ...barred, denied: undefined }, { ...barred, stratagem: "heroic-intervention" }, { ...barred, withinInches: 6 }, { ...barred, cp: { add: 1 } }, { ...barred, limit: "turn" }, { ...barred, target: "selected-enemy", lasts: "turn" }]) assert.ok(!shape(bad), JSON.stringify(bad));
});

/** Copies of `value`, each spoiled in one place: a flag that is false, a number that is 0, an empty list or name, or a field no form has. */
function* spoiled(value: unknown): Generator<unknown> {
  if (value === true) yield false;
  else if (typeof value === "number") yield 0;
  else if (typeof value === "string") yield "";
  else if (Array.isArray(value)) {
    yield [];
    for (const [i, item] of value.entries()) for (const bad of spoiled(item)) yield value.with(i, bad);
  } else if (value && typeof value === "object") {
    yield { ...value, unknown: true };
    for (const [field, held] of Object.entries(value)) for (const bad of spoiled(held)) yield { ...value, [field]: bad };
  }
}
// An entry of each form with every field it can hold at once, but what only a Stratagem's has (`OWN`).
const FULL: [string, object][] = [
  ["extraAttacks", { ...STAYS, to: "friendly", withinInches: 6, select: "one", recipientKeywords: ["GROT"], modelKeywords: ["GROT GUNNER"], destroyedBy: "ranged", phase: "shooting", roll: { min: 6 }, rollInstead: { min: 5, conditions: [{ kind: "charged" }] }, optional: true, conditional: true }],
  ["extraAttacks", { ...ANSWERS, attacked: { to: "friendly", withinInches: 6, recipientKeywords: ["GROT"], destroyed: true }, enemyKeywords: ["FLY"], phase: "fight", turn: "any", limit: "battle-round", armyLimit: true, conditional: true }],
  ["extraAttacks", { kind: "reaction", attack: "shoot", to: "bearer", after: "enemy-set-up", enemyWithinInches: 18 }],
  ["enemyChanges", { units: "hit", after: "fighting", select: "one", weapon: "Synthetic cannon", recipientKeywords: ["GROT"], excludedKeywords: ["FLY"], roll: { min: 6 }, lasts: "next-opponent-turn-end", state: "PINNED", changes: { move: -2, advance: -2, charge: -2, leadership: 1, tests: -1, objectiveControl: -1, detectionRange: 3 }, conditional: true }],
  ["enemyChanges", { units: "selected", withinInches: 18, visible: true, when: { phase: "command", turn: "opponent" }, lasts: "next-own-movement-phase", changes: { objectiveControlDivisor: 2 } }],
  ["targeting", { to: "friendly", withinInches: 6, recipientKeywords: ["GROT"], onlyWithinInches: 18, attacks: ["ranged", "melee"], detectionRange: -3, conditional: true }],
  ["movement", { kind: "extra-move", to: "unit", move: "normal", distance: 6, distanceInstead: { distance: 9, conditions: [{ kind: "charged" }] }, when: "enemy-ended-move-within", enemyWithinInches: 9, turn: "opponent", limit: "turn", noChargeAfter: true, conditional: true }],
  ["movement", { ...ESCAPES, recipientKeywords: ["GROT"], excludedKeywords: ["FLY"], asBattleShocked: true, battleShockedModifier: -1, conditional: true }],
  ["movement", { kind: "fall-back", to: "enemy", must: "remain-stationary", unlessTest: "leadership", withinInches: 6 }],
];
test("every field of a form is checked: no unknown field, false flag, zero, or empty list or name", () => {
  for (const [block, entry] of FULL) {
    takes(block, entry);
    for (const bad of spoiled(entry)) refuses(block, bad as object);
    assert.ok(!ability({ [block]: [] }), block);
  }
  const demise = (deadlyDemise: object) => mortals({ role: "attacker", attacks: ["ranged"], deadlyDemise });
  assert.ok(demise({ min: 5 }));
  for (const bad of [{ min: 1 }, { min: 6 }, {}, { min: 5, results: [6] }, { min: 5, unknown: true }]) assert.ok(!demise(bad), JSON.stringify(bad));
  for (const more of [{ enemyOnly: false }, { withinInches: 0 }, { perModel: true }]) assert.ok(!wounds({ timing: "after", to: "around-target", withinInches: 3, ...more }), JSON.stringify(more));
  assert.ok(!wounds({ timing: "outside-attacks", to: "each-enemy-within", withinInches: 3, enemyOnly: true }));
});

test("an entry says what it is about, whose it is and what it does", () => {
  for (const [block, entry] of FULL) for (const field of ["kind", "to", "units", "changes", "attack", "must", "attacks"]) if (field in entry) refuses(block, { ...entry, [field]: undefined });
  refuses("enemyChanges", { units: "selected", withinInches: 6, select: "one", when: { phase: "shooting", turn: "own" }, lasts: "turn", changes: { move: -1 } });
  refuses("enemyChanges", { units: "selected", withinInches: 6, when: { phase: "shooting" }, lasts: "turn", changes: { move: -1 } });
  refuses("enemyChanges", { units: "hit", after: "shooting", when: { phase: "shooting", turn: "own" }, lasts: "turn", changes: { move: -1 } });
});

test("each listed phase, turn, limit and duration is taken", () => {
  for (const phase of ["command", "movement", "shooting", "charge", "fight"]) for (const turn of ["own", "opponent", "any"]) {
    takes("extraAttacks", { ...ANSWERS, phase, turn });
    takes("extraAttacks", { ...STAYS, phase });
    takes("enemyChanges", { units: "selected", withinInches: 6, when: { phase, turn }, lasts: "turn", changes: { move: -1 } });
  }
  for (const limit of ["phase", "turn", "battle-round", "battle"]) takes("extraAttacks", { ...ANSWERS, limit });
  for (const lasts of ["phase", "turn", "next-own-turn", "next-own-movement-phase", "next-own-shooting-phase", "next-opponent-turn-end"]) takes("enemyChanges", { units: "hit", after: "shooting", lasts, changes: { move: -1 } });
  for (const to of ["bearer", "led-unit"]) takes("extraAttacks", { ...STAYS, to });
});

const effect = checker("effect");
const ZEROES = { role: "defender", attacks: ["ranged", "melee"], zeroDamage: { when: "failed-save", attacks: 1 } };
test("a defender can change the Damage of a number of attacks to 0, from one of three moments", () => {
  for (const when of ["allocated", "saving-throw", "failed-save"]) assert.ok(effect({ ...ZEROES, zeroDamage: { when, attacks: 1 } }), when);
  assert.ok(effect({ ...ZEROES, bearerOnly: true, zeroDamage: { when: "allocated", attacks: 2 } }));
  assert.ok(effect({ ...ZEROES, zeroDamage: { when: "failed-save", attacks: 1, per: "turn" } }));
});
test("a Damage changed to 0 names its moment and how many attacks it covers, and is the defender's", () => {
  assert.ok(!effect({ ...ZEROES, role: "attacker" }));
  for (const zeroDamage of [{ when: "failed-save" }, { attacks: 1 }, { when: "failed-save", attacks: 0 }, { when: "wounded", attacks: 1 }, { when: "failed-save", attacks: 1, limit: "battle" }, { when: "failed-save", attacks: 1, per: "battle" }]) assert.ok(!effect({ ...ZEROES, zeroDamage }), JSON.stringify(zeroDamage));
});

test("blocks spell limits, picks and durations in the ways the guide lists, and a new block in the one it names", () => {
  // Every block that says these things, by definition, so a new block with an older spelling fails here.
  const older: Record<string, string[]> = {
    limit: ["stratagem-block", "movement-entry", "options", "battle-shock-test", "battle-shock-clear", "restore-entry", "heal-entry", "core-stratagem", "extra-attack"],
    armyLimit: ["core-stratagem", "extra-attack"],
    select: ["battle-shock-test", "restore-entry", "heal-entry", "extra-attack", "enemy-change"],
  };
  const durations = ["phase", "turn", "battle-round", "battle", "next-own-turn", "next-command-phase", "next-own-command-phase", "next-own-movement-phase", "next-own-shooting-phase", "next-opponent-turn-end", "until-completed", "attacks", "attack"];
  const found: Record<string, Set<string>> = { limit: new Set(), armyLimit: new Set(), select: new Set() };
  const lasting = new Set<string>([...schema.$defs.lasts.enum, ...schema.$defs["combat-effect-lasts"].enum]);
  const read = (value: unknown, name: string): void => {
    if (!value || typeof value !== "object") return;
    const { properties } = value as { properties?: Record<string, { enum?: string[]; const?: string }> };
    for (const field of Object.keys(found)) if (properties && field in properties) found[field]!.add(name);
    for (const lasts of [properties?.lasts?.const ?? [], properties?.lasts?.enum ?? []].flat()) lasting.add(lasts);
    for (const held of Object.values(value)) read(held, name);
  };
  for (const [name, shape] of Object.entries(schema.$defs)) read(shape, name);
  for (const [field, names] of Object.entries(older)) assert.deepEqual([...found[field]!].sort(), names.sort(), field);
  assert.deepEqual([...lasting].filter((lasts) => !durations.includes(lasts)), []);
});

test("a reminder can mark a game event without assigning it a phase boundary", () => {
  const reminder = checker("reminder");
  const fight = { at: "after-fighting" };
  assert.ok(reminder({ events: [fight] }));
  assert.ok(reminder({ events: [fight], timings: [TURN_END] }));
  assert.ok(reminder({ events: [{ at: "battle-shock-step", turn: "opponent" }] }));
  assert.ok(!reminder({ events: [{ at: "battle-shock-step" }] }));
  assert.ok(!reminder({ events: [fight, fight] }));
  assert.ok(!reminder({ events: [{ at: "phase-end", phase: "fight" }] }));
  assert.ok(!reminder({ timings: [], events: [] }));
  assert.ok(reminder({ timings: [], whileDestroyed: true }));
});

test("a cover effect can identify its core ability without relying on a label", () => {
  const cover = { role: "defender", attacks: ["ranged"], rolls: { cover: true } };
  const coverFrom = { kind: "core-ability", id: "synthetic-ability" };
  assert.ok(effect(cover));
  assert.ok(effect({ ...cover, coverFrom }));
  assert.ok(!effect({ ...cover, coverFrom: { ...coverFrom, kind: "weapon-ability" } }));
  assert.ok(!effect({ ...cover, coverFrom, rolls: { cover: false } }));
  assert.ok(!effect({ ...cover, coverFrom, rolls: undefined }));
  assert.ok(!effect({ ...cover, coverFrom, rolls: { hitModifier: -1 } }));
  assert.ok(!effect({ ...cover, coverFrom, role: "attacker" }));
  assert.ok(!effect({ ...cover, coverFrom, attacks: ["ranged", "melee"] }));
});

test("option identities extend v1 without changing combat or options", () => {
  const local = { label: "Advance", id: "advance", aliases: ["Spring"] };
  const existing = { label: "Hold", record: { kind: "ability", id: "test.hold" } };
  const rule = { kind: "ability", id: "test.menu" };
  const fields = {
    options: { offered: ["Postures"] },
    optionIdentity: {
      choices: [local, existing],
      links: [{ rule, category: "Postures", options: [{ label: "Advance", id: "advance" }], activates: [existing] }],
      alert: { rule, id: "advance" },
    },
  };
  assert.ok(ability(fields), ajv.errorsText(ability.errors));
  assert.ok(ability({ options: fields.options }));
  for (const choice of [
    { label: "Unknown" },
    { ...local, record: existing.record },
    { ...local, id: "Invalid ID" },
  ]) assert.equal(ability({ optionIdentity: { choices: [choice] } }), false);
});
