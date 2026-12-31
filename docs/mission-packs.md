# Mission packs

A mission-pack record describes what a player decides and scores in one pack: force dispositions, which primary mission and battlefields a pairing gets, the secondary cards and how they may be played, scoring windows and amounts, caps, and twists. The contract is the JSON Schema in [src/mission-packs/mission-pack.v1.schema.json](../src/mission-packs/mission-pack.v1.schema.json), with types in [pack.ts](../src/mission-packs/pack.ts), reference checks in [validate.ts](../src/mission-packs/validate.ts), and a reference setup and scoring implementation in [play.ts](../src/mission-packs/play.ts), and a comparison against another implementation's behaviour in [compare.ts](../src/mission-packs/compare.ts).

## Format version 1

| Field | Meaning |
| --- | --- |
| `formatVersion`, `kind` | `1` and `"mission-pack"`. A breaking change gets a new version and schema file. |
| `id`, `name`, `rulesVersion`, `source` | Project pack ID, display name, the edition and update it was checked against, and a source `title` with a `page` or `url`. |
| `battleRounds`, `battleReady` | Number of battle rounds and the battle-ready bonus. |
| `caps` | `primary` and `secondary` caps `perRound` and `perBattle`, and `fixedSecondaryPerCard`, the most one Fixed card can score. `perRoundExcludesBattleEnd` on a cap counts what is scored at the battle end against `perBattle` only. |
| `dispositions` | Force dispositions players pick. Empty in a pack that pairs no primary by disposition, such as Combat Patrol. |
| `deployments`, `layouts` | Stable battlefield references. A layout lists the deployments it can be played with. |
| `primaries` | Primary missions. Each `pairing` names a `friendly` and `opposition` disposition and the deployments and layouts the pairing allows. A primary may also name a stable `detachment` ID; one chosen by detachment, as in Combat Patrol, has no pairings, and its battlefield is any layout with a deployment that layout permits. Each pairing or detachment maps to at most one primary in a pack. |
| `secondaries` | Secondary cards, the `modes` (`fixed`, `tactical`) they can be played in, their awards, and an optional `whenDrawn` swap, whose `action` is `redraw` (shuffle the drawn card back into the deck and draw another) or `discard` (discard it and draw another): `required` or optional, limited to rounds up to `untilRound`, to while the card `ifActive` names is active, or to while no enemy model or unit on the battlefield has at least `ifNoEnemy.min` of `ifNoEnemy.characteristic` (`wounds` for a model, `starting-strength` for a unit). |
| `twists` | Optional battle-wide changes, flagged `changesPrimary` when they rewrite primary scoring. A twist that gives the players another primary in place of their own says which in `replacesPrimary`. |
| `actions` | Optional. The actions the pack's cards let units start, each naming its `card`; see below. |
| `aliases` | On dispositions, deployments, layouts, primaries, secondaries, twists and actions: other IDs of the same member, such as those another data source uses. |

An award is `vp` scored `once` or for `each` occurrence, up to an optional `max`, limited to some `modes`, and in an optional `exclusive` group. Awards on one card add up, except that one claim per exclusive group is allowed at a moment: a group holds every tier of an objective a player can score only one of, the lowest included. `criterion` is a short summary in VS Data's own words. Apps show it for players to confirm; it is not machine-checkable.

A window is the end of a named `phase`, the end of a `turn` (`own`, `opponent`, `any`), `battle-end`, or `when-met`, the moment the award's criterion is met, as a rule that scores each time something happens. All but `battle-end` may be limited to `rounds`. A reader takes a window whose `at` it does not know as it takes an `unresolved` one, so a later moment costs it that award and not the pack; one that validates packs against an earlier copy of the schema takes the schema an archive ships first. `orBattleEnd` on an opponent's-turn window also opens it at the battle end when this player took the last turn, because the opponent's next turn never comes. A battle-end moment with `drawnLastTurn: false`, for a card drawn before that last turn, keeps it closed; without the field it opens. A rule that scores in the command phase but at turn end in the final round is two windows with complementary round ranges.

`replacesPrimary` names the `players` it applies to (`both`) and what each of them plays `with`:

- `opponents`: each player takes the other player's primary in place of their own.
- `shared`: both players play the same one of the `candidates`, primary IDs of the pack. Where `choice.agreement` is true and the players agree on a candidate, they play it; otherwise they roll `choice.roll.die`, whose `results` give the primary each face selects, and roll again on a face in `reroll`. Every face of the die has exactly one result or re-roll, and every candidate has a result.

An action is something a card lets a unit do in place of shooting, such as securing or sabotaging an objective. Each gives:

- `starts`: the `phase` and `turn` it is started in, `at: "start"` when only at the start of that phase, and `fromRound` when not before that battle round.
- `units`: which units can start it, a short summary in VS Data's own words.
- `limit`: how often it can be started, once `per` phase, turn or battle, and unlimited when `per` is absent; `apart` when each unit that starts it in the same phase must be at a different `objective` or `terrain-area`.
- `completes`: `immediately`, at the end of a `phase` (`next` for the owner's next one, `orBattleEnd` when the battle's end comes first), or at the end of a `turn`; and `condition`, a short summary in VS Data's own words, when it completes only if something still holds.
- `gives`: what completing it does, a short summary in VS Data's own words. An award that scores it says so in its own `criterion`.
- `restricted: true` when the card limits who may start it further, which only the action's [rule summary](rule-summaries.md) gives.

Any of `battleRounds`, `battleReady`, each cap, an award's `criterion`, each window, `whenDrawn`, a twist's `effect`, and an action's `units`, `condition` and `gives` can be `{ "unresolved": "<what is missing>" }`. The validator lists each gap by JSON pointer. `scoreCard` refuses claims outside every resolved window and reports an unresolved window or cap as unenforced, rather than assuming a value.

`validatePack` also checks that IDs are unique in each section and that pairings, layouts, and redraws name existing dispositions, deployments, layouts, and cards. It checks that each layout in a pairing permits one of the pairing's deployments, that award modes are modes the card can be played in, and that round ranges fit the battle. It checks that each action names a card of the pack and does not start after the last battle round, and that a primary replacement is on a twist flagged `changesPrimary`, that its candidates are the pack's primaries, and that its roll covers every face once and every candidate.

## In catalogue releases

A catalogue release carries each mission pack as one record of kind `mission-pack` in the `mission-packs` category, with the pack as its `data`. Its identity entry references the `mission-card`, `mission-award` and `mission-twist` summaries the pack uses, and the IDs of its cards, awards and twists are those entries' IDs, so an app can show a card's [rule summary](rule-summaries.md) beside its scoring. Each award's `criterion` and each twist's `effect` repeat those summaries.

Each rules version's input holds Chapter Approved 2026-2027 and Combat Patrol, built from the mission tables of the official app build in force at its cutoff. The [MFM 1.6 input](../data/mfm-1-6/rule-summaries/README.md) uses build 981; the earlier versions use 946, 963 or 972, which carry the same Chapter Approved pack and two fewer Combat Patrol primaries. A pack and its members keep one ID in every version. Combat Patrol gives each Combat Patrol detachment its primary, under a detachment ID of the catalogue's `<faction>.<detachment>` form, and has no dispositions, secondaries or twists. From MFM 1.7, each such ID has a `detachment` [roster definition](roster-definitions.md) record that gives the Detachment's name and faction, without its Stratagems or Enhancements. Its [Combat Patrol](combat-patrols.md) record, where the release has one, holds the units, Enhancements and Stratagem names. Its members' `aliases` are the IDs Game Datacards uses, which equal the app's own IDs, in the same dotted form as the catalogue's other Game Datacards aliases (`gdc.mission.deployment.<id>`).

## Joining terrain and saved battles

A mission pack lists which layouts and deployments can be used. Load the [terrain records](terrain.md#joining-mission-packs) with the same layout and deployment IDs for zones, objective positions and terrain shapes.

Chapter Approved marker roles and counts are published as a separate `mission-objective-setup` record in the `mission-objectives` category. Match its ID to the mission pack, then look up the layout ID in [`data.layouts`](../src/mission-packs/objective-setup.v1.schema.json). Each entry in `home` or `expansion` identifies the attacker or defender associated with one marker. `central` counts markers with no player association. All markers start uncontrolled. The record's `source` cites the publication and the layout's `page` points to its diagram.

A layout can give its printed `variant` as a positive integer (A is 1, B is 2 and C is 3). The layout ID in a primary's pairing gives its disposition pair. A pairing's layout array has no variant ordering.

A layout's objective setup can give `markers`, keyed by each `objective.id` on the same-ID terrain layout. A marker shared by several footprints has one entry. Each value has `type` (`home`, `expansion` or `central`) and, for home and expansion, `player` (`attacker` or `defender`). A complete assignment covers every marker and agrees with the role counts. Leave the field absent where only the counts are known.

The release builder checks that each setup record references its mission pack and covers every layout the pack lists.

Chapter Approved and Combat Patrol marker positions come from the [terrain records](terrain.md#joining-mission-packs) of the same layout and deployment IDs: a layout's footprints carry the markers they host as `objective`, and a deployment map carries its own `objectives`. The records are measured from the publisher's maps, which each record's `provenance` names.

Store the rules version with the pack, card, twist, layout and deployment IDs. When importing saved battles from another source, resolve their IDs through the pack's `aliases` and the catalogue identity, and map any other IDs in the consumer. Keep references to retired versions resolvable.

## Fixtures and checks

[fixtures/mission-packs/synthetic-pack.json](../fixtures/mission-packs/synthetic-pack.json) is an invented pack. Its names and numbers are made up, and it uses four battle rounds so tests show the count is read rather than assumed. It exercises disposition pairings, a final-round window change, per-each awards with a maximum, round, battle, and fixed-card caps, mode-limited and exclusive awards, the battle-end fallback with and without draw history, redraws, a shared and an exchanged primary replacement, and four unresolved parts. [synthetic-cases.json](../fixtures/mission-packs/synthetic-cases.json) is a matching set of reference cases, including cap cases. [test/mission-packs.test.ts](../test/mission-packs.test.ts) runs both and the reference errors with `pnpm test`.

## Comparing with another implementation

`compare` runs a pack against reference cases: what another implementation decides for setups, the battlefields a table may play, whether an award can be claimed at a moment, award amounts, exclusive groups, caps, and, optionally, whether a claim passes a cap given what is already banked. Cases use the pack's own IDs. A consumer writes them from its own routines and translates its stored IDs first. One reference moment can stand for several of ours, such as a last turn that is also the battle end; the award is open if any of them opens it.

```sh
node src/mission-packs/cli.ts validate <pack.json>
node src/mission-packs/cli.ts compare <pack.json> <cases.json>
```

Both print counts, gap paths, and differences by ID, award, and moment only, never a note or a compared value, so the report on a private pack can be shared. `compare` exits 1 on any difference.

`battlefieldsFor` gives the deployment and layout pairs for two dispositions. Each side has its own primary, so a battlefield must be allowed by both sides' pairings.

`primaryForDetachment` selects a primary by exact detachment ID, for packs such as Combat Patrol whose battlefield is chosen independently.

## Chapter Approved at the inventory baseline

[Tracking issue](https://github.com/richardsolomou/vs-data/issues/8) · [Archived evidence](https://github.com/richardsolomou/vs-data/blob/80733c1fb93dd338b3078408c7f46c30c4ec422d/docs/mission-packs.md#chapter-approved-at-the-inventory-baseline)
