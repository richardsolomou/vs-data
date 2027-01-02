// CP gains and heals after an event, Battle-shock tests under a condition, and longer Pile-in and Consolidation moves: what
// each block takes and refuses.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import schema from "../src/rule-summaries/facts.v1.schema.json" with { type: "json" };

const ajv = new Ajv2020({ allErrors: true, strict: false });
ajv.addSchema(schema);
const checker = (shape: string) => ajv.compile({ $ref: `${schema.$id}#/$defs/${shape}` });
const ability = checker("ability-fields");
const enhancement = checker("enhancement-fields");
const stratagem = checker("stratagem");
const takes = (fields: object, check = ability) => assert.ok(check(fields), `${JSON.stringify(fields)} ${ajv.errorsText(check.errors)}`);
const refuses = (fields: object, check = ability) => assert.ok(!check(fields), JSON.stringify(fields));

const COMMAND = { phase: "command", turn: "own" };

test("a reminder can record an open Command window or a unit's selection to move", () => {
  takes({ reminder: { events: [{ at: "during-command-phase", turn: "own" }] } });
  takes({ reminder: { events: [{ at: "unit-selected-to-move", turn: "own" }] } });
  refuses({ reminder: { events: [{ at: "during-command-phase" }] } });
});
test("a CP gain follows a Stratagem's use or a kill, by a named subject, on a roll", () => {
  takes({ cpGain: { event: "stratagem-target", subject: "unit", roll: { min: 5, bonus: 1 } } });
  takes({ cpGain: { event: "stratagem-target", subject: "friendly", withinInches: 6, recipientKeywords: ["T'AU EMPIRE"], roll: { min: 5 } } });
  takes({ cpGain: { event: "enemy-model-destroyed", subject: "bearer", targetKeywords: ["CHARACTER"] } });
  takes({ cpGain: { event: "enemy-unit-destroyed", subject: "unit", roll: { min: 4 } } }, enhancement);
  refuses({ cpGain: { event: "enemy-unit-destroyed" } });
  refuses({ cpGain: { event: "stratagem-target", subject: "unit", targetKeywords: ["CHARACTER"] } });
  refuses({ cpGain: { event: "stratagem-target", subject: "friendly" } });
  refuses({ cpGain: { event: "enemy-unit-destroyed", subject: "unit", withinInches: 6 } });
  refuses({ cpGain: { event: "oath-deed-completed", subject: "unit" } });
});
test("a CP gain at a moment can need a roll, of one D6 or of several", () => {
  takes({ cpGain: { when: COMMAND, condition: "on-battlefield", roll: { min: 7, dice: 2 } } });
  takes({ cpGain: { timing: { at: "phase-end", ...COMMAND }, condition: "on-battlefield", roll: { min: 4 } } });
  takes({ cpGain: { timing: { at: "phase-end", phase: "fight", turn: "any" }, conditional: true } });
  refuses({ cpGain: { timing: { at: "round-start" }, when: COMMAND } });
  refuses({ cpGain: { when: { phase: "any", turn: "own" } } });
  refuses({ cpGain: { when: COMMAND, roll: { min: 7 } } });
  // Two dice give 2 to 12, and a 2 is no roll that can fail.
  for (const min of [3, 12]) takes({ cpGain: { when: COMMAND, roll: { min, dice: 2 } } });
  for (const min of [2, 13]) refuses({ cpGain: { when: COMMAND, roll: { min, dice: 2 } } });
  refuses({ cpGain: { when: COMMAND, roll: { min: 7, dice: 3 } } });
});
test("a CP gain can fall outside the limit of 1 CP each round, and gain more on a condition only the summary gives", () => {
  takes({ cpGain: { event: "oath-deed-completed", outsideLimit: true, cpInstead: 2, conditional: true } });
  takes({ cpGain: { when: COMMAND, condition: "on-battlefield", outsideLimit: true, cpInstead: 2 } });
  // Inside the limit is what a gain without the field already says, and 1 CP is what every gain gains.
  refuses({ cpGain: { event: "oath-deed-completed", outsideLimit: false } });
  refuses({ cpGain: { event: "oath-deed-completed", cpInstead: 1 } });
  refuses({ cpGain: { when: COMMAND, cpInstead: 1 } });
});
test("a Battle-shock test can name the weapon that hit, a visible unit, any time in a phase and a further condition", () => {
  takes({ battleShock: { tests: [{ after: "shooting", to: "hit", select: "one", weapon: "siege cannon", recipientKeywords: ["INFANTRY"] }] } });
  takes({ battleShock: { tests: [{ when: COMMAND, to: "within", withinInches: 18, visible: true, select: "one" }] } });
  takes({ battleShock: { tests: [{ after: "fighting", to: "engaged", modifier: -1, conditional: true }] } });
  takes({ battleShock: { clears: [{ timing: { at: "phase-start", phase: "any", turn: "any" }, to: "friendly", withinInches: 12, visible: true, limit: "once-per-battle", conditional: true }] } });
  refuses({ battleShock: { tests: [{ when: COMMAND, after: "shooting", to: "hit" }] } });
  refuses({ battleShock: { tests: [{ after: "shooting", to: "engaged", weapon: "siege cannon" }] } });
  refuses({ battleShock: { tests: [{ to: "within", withinInches: 6, visible: true }] } });
  // "Within and visible" is one condition, which needs its distance.
  refuses({ battleShock: { tests: [{ after: "shooting", to: "hit", visible: true }] } });
  refuses({ battleShock: { clears: [{ when: COMMAND, to: "unit", visible: true }] } });
  // A Stratagem's own When is the trigger.
  takes({ stratagem: { limit: "phase", when: { at: "phase-start" }, target: { count: 1, side: "friendly", entity: "unit" } }, battleShock: { tests: [{ to: "within", withinInches: 6, visible: true }] } }, stratagem);
});
test("a heal happens at a moment or after a kill, and can restore every lost wound of a model", () => {
  const D3 = { dice: 1, sides: 3, bonus: 0 };
  takes({ heals: { entries: [{ kind: "model", wounds: D3, upTo: true, after: "enemy-unit-destroyed", targetKeywords: ["CHARACTER"], excludedTargetKeywords: ["PSYKER"], to: "bearer" }] } });
  takes({ heals: { entries: [{ kind: "model", wounds: "all", when: { phase: "any", turn: "any", end: true }, to: "unit" }] } });
  takes({ heals: { entries: [{ kind: "unit", wounds: 3, when: COMMAND, to: "unit", conditional: true }] } });
  refuses({ heals: { entries: [{ kind: "model", wounds: D3, to: "unit" }] } });
  refuses({ heals: { entries: [{ kind: "model", wounds: D3, when: COMMAND, after: "enemy-unit-destroyed", to: "unit" }] } });
  refuses({ heals: { entries: [{ kind: "model", wounds: D3, when: COMMAND, targetKeywords: ["CHARACTER"], to: "unit" }] } });
  refuses({ heals: { entries: [{ kind: "unit", wounds: 3, when: COMMAND, to: "bearer" }] } });
  refuses({ heals: { entries: [{ kind: "unit", wounds: "all", when: COMMAND, to: "unit" }] } });
  refuses({ heals: { entries: [{ kind: "model", wounds: "all", upTo: true, when: COMMAND, to: "unit" }] } });
});
test("a Pile-in or Consolidation move has a distance of its own or more inches, never both", () => {
  takes({ movement: [{ kind: "fight-move", to: "unit", moves: ["pile-in", "consolidate"], distance: 6 }] });
  takes({ movement: [{ kind: "fight-move", to: "unit", moves: ["consolidate"], add: 3, conditional: true }] }, stratagem);
  refuses({ movement: [{ kind: "fight-move", to: "unit", moves: ["pile-in"] }] });
  refuses({ movement: [{ kind: "fight-move", to: "unit", moves: ["pile-in"], distance: 6, add: 3 }] });
  refuses({ movement: [{ kind: "fight-move", to: "unit", moves: [], distance: 6 }] });
});
