import { resolve, type Release } from "../catalogue-identity/resolve.ts";

/** A choice an option drops on purpose. `since` is the last release that offered it, the one the next release follows. */
export type AcceptedLosses = { formatVersion: 1; losses: { since: string; option: string; choice: string; reason: string }[] };
/** The choices each `roster-option` record offers, by option ID. */
export type Offers = Map<string, string[]>;

export const ACCEPTED_LOSSES = "accepted-losses.json";

/**
 * Every choice release `since` offered in `before` that no reader can still take from `after`: a saved roster holding it
 * is no longer legal. A choice is kept where the option, or one that replaces it, offers it or an entry that stands for it.
 */
export function lostChoiceErrors({ since, before, after, identity, accepted }: { since: string; before: Offers; after: Offers; identity: Release; accepted: AcceptedLosses["losses"] }): string[] {
  // The active entries an ID stands for: itself, the entry it is an alias of, or its successors.
  const standsFor = (kind: string, id: string): string[] => {
    const found = resolve(identity, { kind, id });
    if (found.status === "retired") return found.replacedBy.map((entry) => entry.id);
    return found.status === "current" || found.status === "aliased" ? [found.entry.id] : [];
  };
  const pair = (option: string, choice: string) => `roster-option:${option} wargear:${choice}`;
  const lost = new Set<string>();
  for (const [option, choices] of before) {
    const same = after.get(option);
    // Resolving searches the whole identity, so only what the option no longer offers as it was is resolved.
    const gone = choices.filter((choice) => !same?.includes(choice));
    if (gone.length === 0) continue;
    const offered = new Set(standsFor("roster-option", option).flatMap((id) => after.get(id) ?? []));
    for (const choice of gone) if (!standsFor("wargear", choice).some((id) => offered.has(id))) lost.add(pair(option, choice));
  }
  const allowed = new Set(accepted.filter((loss) => loss.since === since).map(({ option, choice }) => pair(option, choice)));
  return [
    ...[...lost].filter((loss) => !allowed.has(loss)).map((loss) => `previous: ${loss} is no longer offered; restore it, retire it in favour of a choice the option offers, or accept the loss in ${ACCEPTED_LOSSES}`),
    ...[...allowed].filter((loss) => !lost.has(loss)).map((loss) => `${ACCEPTED_LOSSES}: ${loss} is not lost since ${since}`),
  ];
}
