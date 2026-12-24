# Combat Patrols

A Combat Patrol is a fixed force: a player picks one whole and changes nothing in it but its Enhancement. Each is one record of kind `combat-patrol` in the `combat-patrols` category of a [catalogue release](catalogue-releases.md). The contract is [combat-patrol.v1.schema.json](../src/combat-patrols/combat-patrol.v1.schema.json) plus the rules below, and [patrol.ts](../src/combat-patrols/patrol.ts) validates both.

A patrol's ID is the ID of the Detachment it belongs to, and its identity entry references that `detachment`. The [roster definition](roster-definitions.md) of the Detachment gives its faction, and the primary in the Combat Patrol [mission pack](mission-packs.md) that names the Detachment is the patrol's mission.

| Field | Meaning |
| --- | --- |
| `units` | Every unit the patrol fields, each once. Two units may share a `name`, as two squads of one kind do, but not an `id`. |
| `units[].warlord` | `true` on the one unit that holds the Warlord. In a unit of several models the source does not say which model it is, so neither does the record. |
| `units[].models` | The unit's models by `name`, with how many it fields and the `wargear` each one of them has. |
| `units[].models[].wargear` | Each item's `name` and `count` as the datasheet's equipment line prints them, gear that is no weapon included. |
| `enhancements` | The Enhancements the player picks one of. `default` marks the one the source selects until the player picks. |
| `stratagems` | The names of the patrol's own Stratagems. |

A patrol has no points and no [battle size](roster-definitions.md#records), so no points snapshot prices one and `checkRoster` does not read one. Its units are not `unit` records: they are fielded only here, and no army's units include them. A saved list or battle names a patrol by the patrol's ID, which the identity history keeps; no release check keeps a unit's ID, so don't store one.

Records hold names and counts. A patrol's datasheet profiles, abilities, and Enhancement and Stratagem summaries are not published yet, and its unit, model and wargear names are in English only.

## Validation

`validatePatrol` checks a record's `data` against the schema and that:

- exactly one unit holds the Warlord
- no two units share an ID, no unit repeats a model name, no model repeats a wargear name, and no two Enhancements share a name
- at most one Enhancement is the default

A release build runs it on every `combat-patrol` record, and refuses one whose identity entry does not reference its Detachment or whose Detachment has no record.
