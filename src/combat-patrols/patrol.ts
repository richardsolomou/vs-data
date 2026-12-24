import { Ajv2020 } from "ajv/dist/2020.js";
import schema from "./combat-patrol.v1.schema.json" with { type: "json" };

/** A Combat Patrol: a fixed force a player takes whole. Its record has the ID of the Detachment it belongs to. */
export type CombatPatrol = {
  units: PatrolUnit[];
  /** The Enhancements a player picks one of. */
  enhancements: { name: string; default?: true }[];
  stratagems: string[];
};
export type PatrolUnit = {
  id: string;
  name: string;
  warlord?: true;
  models: { name: string; count: number; wargear: { name: string; count: number }[] }[];
};
export type PatrolValidation = { ok: true; patrol: CombatPatrol } | { ok: false; errors: string[] };

const checkSchema = new Ajv2020({ allErrors: true }).compile<CombatPatrol>(schema);

/** Validates a `combat-patrol` record's data. Each error starts with the JSON pointer of the part it is about. */
export function validatePatrol(value: unknown): PatrolValidation {
  if (!checkSchema(value)) return { ok: false, errors: (checkSchema.errors ?? []).map((e) => `${e.instancePath || "/"} ${e.message}`) };
  const errors: string[] = [];
  const repeats = (path: string, items: string[]) =>
    items.forEach((item, i) => {
      if (items.indexOf(item) < i) errors.push(`${path}/${i} repeats "${item}"`);
    });
  // Two units may share a name, as two Vigilant Squads do, but never an ID.
  repeats("/units", value.units.map((unit) => unit.id));
  value.units.forEach((unit, i) => {
    repeats(`/units/${i}/models`, unit.models.map((model) => model.name));
    unit.models.forEach((model, j) => repeats(`/units/${i}/models/${j}/wargear`, model.wargear.map((item) => item.name)));
  });
  repeats("/enhancements", value.enhancements.map((enhancement) => enhancement.name));
  const warlords = value.units.filter((unit) => unit.warlord).length;
  if (warlords !== 1) errors.push(`/units has ${warlords} Warlord units, not one`);
  if (value.enhancements.filter((enhancement) => enhancement.default).length > 1) errors.push("/enhancements has more than one default");
  return errors.length > 0 ? { ok: false, errors } : { ok: true, patrol: value };
}
