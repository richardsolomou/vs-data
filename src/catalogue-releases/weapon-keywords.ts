const plain = new Set([
  "torrent", "lethal hits", "devastating wounds", "twin-linked", "ignores cover", "indirect fire", "psychic",
  "heavy", "lance", "assault", "close-quarters", "extra attacks", "hazardous", "precision", "one shot",
  "conversion", "harpooned",
]);
const numbered = new Set(["sustained hits", "rapid fire", "melta", "blast", "cleave", "anti"]);

const unsupportedWeaponKeywords = new Map([
  ["supa-hazardous", "The extra risk to the bearer is outside the opponent-damage calculation."],
  ["psychic assassin", "The calculator does not model its attacks conditional on a Psyker target."],
]);

const targets = (value: string) =>
  value.replace(/^non-/, "").split("/").every((part) => /^[a-z][a-z0-9 '-]*$/.test(part.trim()));
const normalize = (text: string) => text.replaceAll(/\p{Pd}/gu, "-").replaceAll(/[[\]]/g, "").trim().toLowerCase();

export const unsupportedWeaponKeywordReason = (text: string) => unsupportedWeaponKeywords.get(normalize(text));

// Keep the acceptance rules aligned with Praetorium's combatKeyword and combatKeywordKind.
export function weaponKeywordStatus(text: string, familyAllowed: boolean): "known" | "unsupported" | "unknown" {
  const normal = normalize(text);
  if (unsupportedWeaponKeywords.has(normal)) return "unsupported";
  const [written, restriction, extra] = normal.split(/\s*:\s*/);
  if (extra !== undefined || (restriction !== undefined && !targets(restriction))) return "unknown";
  const name = written.replace(/^pistol$/, "close-quarters").replace(/^twin ?-? ?linked$/, "twin-linked");
  if (plain.has(name) || name === "blast" || (familyAllowed && restriction === undefined && numbered.has(name))) return "known";
  const anti = /^anti[- ](.+) ([2-6])\+?$/.exec(name);
  if (anti && restriction === undefined && targets(anti[1])) return "known";
  const amount = /^(sustained hits|rapid fire|melta|blast|cleave)\s+(.+)$/.exec(name);
  if (!amount) return "unknown";
  const diceAmount = /^(?:(\d*)d([36])(?:\+(\d+))?|(\d+))$/.exec(amount[2].replaceAll(/\s/g, ""));
  if (!diceAmount) return "unknown";
  const dice = diceAmount[2] ? Number(diceAmount[1] || 1) : 0;
  const bonus = Number(diceAmount[3] ?? diceAmount[4] ?? 0);
  const flat = amount[1] === "blast" || amount[1] === "cleave";
  return dice <= 10 && bonus <= 100 && dice + bonus > 0 && (!flat || (dice === 0 && bonus <= 10)) ? "known" : "unknown";
}
