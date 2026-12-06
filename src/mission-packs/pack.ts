// Mirrors src/mission-packs/mission-pack.v1.schema.json, which is the contract consumers rely on.

import type { OrUnresolved } from "../record.ts";

export type Phase = "command" | "movement" | "shooting" | "charge" | "fight";
export type Turn = "own" | "opponent" | "any";
export type Mode = "fixed" | "tactical";
export type Source = { title: string; page?: string; url?: string };

/** One moment an award can be claimed. `orBattleEnd` also allows it at the end of the battle when no such moment is left. */
export type ScoringWindow =
  | { at: "phase-end"; phase: Phase; turn: Turn; rounds?: RoundRange; orBattleEnd?: true }
  | { at: "turn-end"; turn: Turn; rounds?: RoundRange; orBattleEnd?: true }
  | { at: "battle-end" };
export type RoundRange = { from?: number; to?: number };

/** Awards on one card add up, except that only one award in an `exclusive` group can be claimed at a moment. */
export type Award = {
  id: string;
  vp: number;
  count: "once" | "each";
  max?: number;
  modes?: Mode[];
  exclusive?: string;
  criterion: OrUnresolved<{ summary: string }>;
  windows: OrUnresolved<ScoringWindow>[];
};

export type Pairing = { friendly: string; opposition: string; deployments: string[]; layouts: string[] };
/** `aliases` are other IDs of the same member, such as the IDs another data source uses for it. */
type Aliased = { aliases?: string[] };
export type Primary = Aliased & { id: string; name: string; source: Source; pairings: Pairing[]; detachment?: string; awards: Award[] };
/** `ifNoEnemy`: the card may be swapped only while no enemy model or unit on the battlefield has at least `min` of the characteristic. */
export type NoEnemy = { entity: "model" | "unit"; characteristic: "wounds" | "starting-strength"; min: number };
/** `redraw` shuffles the drawn card back into the deck and draws another; `discard` discards it and draws another. */
export type WhenDrawn = { action: "redraw" | "discard"; required: boolean; untilRound?: number; ifActive?: string; ifNoEnemy?: NoEnemy };
export type Secondary = Aliased & { id: string; name: string; source: Source; modes: Mode[]; awards: Award[]; whenDrawn?: OrUnresolved<WhenDrawn> };
/** Each `results` entry gives the primary a roll of the die selects; a face in `reroll` is rolled again. */
export type PrimaryRoll = { die: string; results: { roll: number; primary: string }[]; reroll: number[] };
/**
 * The primary a twist gives the players in place of their own: one `shared` card from `candidates`, which they pick by
 * `agreement` where they agree and by the `roll` otherwise, or the `opponents` card, each player taking the other's.
 */
export type PrimaryReplacement =
  | { players: "both"; with: "shared"; candidates: string[]; choice: { agreement: boolean; roll: PrimaryRoll } }
  | { players: "both"; with: "opponents" };
export type Twist = Aliased & {
  id: string;
  name: string;
  source: Source;
  changesPrimary: boolean;
  effect: OrUnresolved<{ summary: string }>;
  replacesPrimary?: PrimaryReplacement;
};
/**
 * An action a card lets units start: when (`starts`, at the `start` of the phase or during it, `fromRound` on), which units
 * (`units`), how often (`limit`: once `per` phase, turn or battle, else unlimited, and `apart` when each unit that starts it
 * must be at a different objective or terrain area), when it completes (`immediately`, at a phase's end, `next` for the
 * owner's next one, or at a turn's end) and on what `condition`, and what completing it gives (`gives`). `restricted` when
 * the card limits who may start it further, which only the summary gives.
 */
export type Action = Aliased & {
  id: string;
  name: string;
  source: Source;
  card: string;
  starts: { phase: Phase; turn: Turn; at?: "start"; fromRound?: number };
  units: OrUnresolved<{ summary: string }>;
  limit: { per?: "phase" | "turn" | "battle"; apart?: "objective" | "terrain-area" };
  completes: { at: "immediately" } | { at: "phase-end"; phase: Phase; turn: Turn; next?: true; orBattleEnd?: true } | { at: "turn-end"; turn: Turn };
  condition?: OrUnresolved<{ summary: string }>;
  gives: OrUnresolved<{ summary: string }>;
  restricted?: true;
};
/** `perRoundExcludesBattleEnd`: what is scored at the battle end counts against `perBattle` but not `perRound`. */
export type Cap = OrUnresolved<{ perRound?: number; perBattle?: number; perRoundExcludesBattleEnd?: true }>;

type PlayerRole = "attacker" | "defender";

/** Counts and player associations of the markers on a layout. Each role entry represents one marker. */
export type ObjectiveSetup = { home: PlayerRole[]; expansion: PlayerRole[]; central: number; source: Source };

export type MissionPack = {
  formatVersion: 1;
  kind: "mission-pack";
  id: string;
  name: string;
  rulesVersion: { edition: string; update: string };
  source: Source;
  battleRounds: OrUnresolved<{ count: number }>;
  battleReady: OrUnresolved<{ vp: number }>;
  caps: { primary: Cap; secondary: Cap; fixedSecondaryPerCard: Cap };
  /** Empty in a pack that pairs no primary by disposition, such as Combat Patrol. */
  dispositions: (Aliased & { id: string; name: string })[];
  /** Stable references only; zones, objective markers, and terrain geometry are published separately under the same IDs. */
  deployments: (Aliased & { id: string; name: string })[];
  layouts: (Aliased & { id: string; name: string; deployments: string[]; objectiveSetup?: ObjectiveSetup })[];
  primaries: Primary[];
  secondaries: Secondary[];
  twists: Twist[];
  actions?: Action[];
};
