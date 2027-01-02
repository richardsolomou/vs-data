# Combat Patrols

A Combat Patrol is a fixed force: a player picks one whole and changes nothing in it but its Enhancement. Each is one record of kind `combat-patrol` in the `combat-patrols` category of a [catalogue release](catalogue-releases.md). The contract is [combat-patrol.v1.schema.json](../src/combat-patrols/combat-patrol.v1.schema.json) plus the rules below, and [patrol.ts](../src/combat-patrols/patrol.ts) validates both.

A patrol's ID is the ID of the Detachment it belongs to, and its identity entry references that `detachment`. The [roster definition](roster-definitions.md) of the Detachment gives its faction, and the primary in the Combat Patrol [mission pack](mission-packs.md) that names the Detachment is the patrol's mission.

| Field | Meaning |
| --- | --- |
| `units` | Every unit the patrol fields, each once. Two units may share a `name`, as two squads of one kind do, but not an `id`. |
| `units[].warlord` | `true` on the one unit that holds the Warlord. In a unit of several models the source does not say which model it is, so neither does the record. |
| `units[].models` | The unit's models by `name`, with how many it fields and the `wargear` each one of them has. |
| `units[].keywords`, `units[].factionKeywords` | The keywords every model of the unit holds, faction keywords included, in capitals. |
| `units[].models[].keywords` | The keywords a model holds beyond its unit's, such as the OFFICER of a command squad. |
| `units[].coreAbilities` | The core abilities the datasheet gives the unit, as on a [`unit` record](roster-definitions.md#records). An empty list means it gives none. |
| `units[].abilities` | The [rules](#rules) of the datasheet's other abilities, in the order it prints them. |
| `units[].leads` | The IDs of the patrol's units this one can join as a Leader. |
| `units[].transport` | The `capacity` of a transport, as in a [transport profile](datasheet-profiles.md#transport-capacity). |
| `units[].models[].profile` | The model's stat line. See [datasheets](#datasheets). |
| `units[].weapons` | The stat lines of each weapon the unit's models have, by the `name` in their `wargear`. |
| `units[].gaps` | What the datasheet prints for the unit that the record leaves out. |
| `units[].models[].wargear` | Each item's `name` and `count` as the datasheet's equipment line prints them, gear that is no weapon included. |
| `enhancements` | The Enhancements the player picks one of. `default` marks the one the source selects until the player picks, and `upgrade` one that a unit has rather than a model. `units` lists the IDs of the units that can have it. |
| `enhancements[].id` | The ID of the Enhancement's `patrol-rule` identity entry, which keeps it through a corrected name as any ID does. Store it for the player's choice. |
| `stratagems` | The names of the patrol's own Stratagems. |
| `rules` | The [rules](#rules) of the patrol: its army rules, Detachment rule, Enhancements and Stratagems, in that order. |

A patrol has no points and no [battle size](roster-definitions.md#records), so no points snapshot prices one and `checkRoster` does not read one. Its units are not `unit` records: they are fielded only here, and no army's units include them. A saved list or battle names a patrol by the patrol's ID and its Enhancement by that one's `id`, which the identity history keeps; no release check keeps a unit's ID, so don't store one.

Unit, model, wargear and rule names are in English only.

## Datasheets

A patrol unit has a datasheet of its own, which often differs from the matched-play datasheet of a similar name, so read its values here and never from a `unit`. The fields are optional: a release before they existed has none.

A model's `profile` has the characteristics, `baseSize` and `gaps` of a [unit profile](datasheet-profiles.md#characteristics), with the same values and meaning, and no `unit`, `models` or `baseSizeSource`. A weapon's `profiles` carry the same `keywordRules` and `mechanics` as a weapon profile and omit `unit` and `wargear`. The patrol's identity entry references each weapon ability its profiles use. A weapon with one profile leaves out the profile's `name`. A weapon used both at range and in melee has a line for each, which can share a name, so tell them apart by `range`. An item of a model's `wargear` with no entry in `weapons` has no stat line, such as a Medi-pack.

A [gap](datasheet-profiles.md#gaps) has the same form and reasons as in a profile record. A size the datasheet lists for several models without saying which stands on which is `alternatives` on each of them. In MFM 1.7 two values are gaps: the app prints no base size for Overlord Amonhotekh, and the Aquilan Talon Shield-Captain's Leader ability names a unit of the Aquilan Wing only, which its own patrol does not field.

## Rules

A patrol's `rules` and a unit's `abilities` name each rule's record, as `{ "kind": "patrol-rule" | "ability", "id" }`. An `ability` is a rule of the same name that the [rule summaries](rule-summaries.md) already hold in the same words. Any other is a `patrol-rule`, a kind of its own in this category, so no army's rules or search of them holds it.

A `patrol-rule` record's `data` is that of an [`ability`](rule-summaries.md#records), with no `wargear` or `offers`. Its `ruleType` is `army-rule`, `detachment-rule`, `enhancement`, `stratagem` or `unit-ability`, and its `group` is the patrol's name. A Stratagem has its `cp`, `stratagem` timing and `parts`. An Enhancement's or Stratagem's record has the name that `enhancements` or `stratagems` lists. A patrol often prints an army rule in a form of its own, so read the one it names, not its faction's.

Several of these army rules leave out a value the app shows only as a picture, such as the dice each Blessing of Khorne needs or how many Battle Focus tokens a player gets. Their summaries say what is missing. A patrol rule has no typed `facts` yet.

## Validation

`validatePatrol` checks a record's `data` against the schema and that:

- exactly one unit holds the Warlord
- no two units share an ID, no unit repeats a model name, no model repeats a wargear name, and no two Enhancements share a name
- at most one Enhancement is the default, all have an `id` or none has, and their `units` are units of the patrol
- no unit repeats a core ability or a weapon name, and no model repeats a keyword of its unit
- every model of a unit has a `profile`, or none has
- each stat line passes the checks of a [profile record](datasheet-profiles.md#validation) on its characteristics, gaps, invulnerable saves and `keywordRules`
- each of `weapons` is an item one of the unit's models has, and its profiles, where it has several, are named, no two ranged or two melee ones alike
- `leads` names other units of the patrol, and only `leads` and `transport` can be a gap of the unit itself

`patrolRuleErrors` checks the rules a patrol names against the release: each has a record, of a `ruleType` that belongs there, and with `rules` given, each Enhancement and Stratagem listed has exactly one. [`validateSummaries`](rule-summaries.md#validation) checks each `patrol-rule` as it does an `ability`.

A release build runs both on every `combat-patrol` record, and checks each weapon mechanic against its keyword position. It refuses a patrol whose identity entry omits its Detachment, its rules or a `weapon-ability` named by `keywordRules` or `mechanics`. It also refuses a missing Detachment record, an Enhancement without a current `patrol-rule` entry of its name and a `patrol-rule` no patrol names.
