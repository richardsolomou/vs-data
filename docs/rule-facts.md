# Rule facts

Typed facts let an app read what a rule does without parsing its wording. They are the optional `facts` of a [rule summary](rule-summaries.md), in the `vs-data-facts` format:

```json
{ "format": "vs-data-facts", "version": "1", "fields": { … } }
```

The contract is [src/rule-summaries/facts.v1.schema.json](../src/rule-summaries/facts.v1.schema.json), which every catalogue release archive includes, and `validateSummaries` in [src/rule-summaries/summaries.ts](../src/rule-summaries/summaries.ts) checks each record's facts against the shape for its kind.

## Shapes

`fields` holds typed blocks and an optional `detail`. Which blocks a record may carry depends on its kind:

| Record | `fields` |
| --- | --- |
| `ability` with `ruleType` `enhancement` | `enhancement`, the [effect blocks](#effect-blocks) but `embarking`, `detail` |
| `ability` with `ruleType` `stratagem` or `core-stratagem` | `stratagem`, `stratagemTargetRemainders`, `combatDurationDefaults`, `combatAttackerScopes`, the effect blocks but `cpGain`, `embarking`, `heals`, `weaponUpgrade`, `weaponUpgradeTargets`, `orders`, `resources` and `statuses`, `detail` |
| any other `ability`, `core-ability`, `weapon-ability` | the effect blocks but `weaponUpgrade`, `weaponUpgradeTargets`, `partOf`, `detail` |
| `mission-award` | `award` (required), `detail` |
| `core-rule` | `coreCp`, `secondaryChoice`, `tacticalSwap`, `tacticalDraw`, `reservesLimit`, `reservesArrival`, `scoutsTransport`, `effectDurationDefault`, `detail` |
| any other summary kind | `detail` |

A Stratagem's CP cost, phases, turns and type are the record's own `cp` and `stratagem` fields, not facts.

A typed value the source leaves open, or that is not typed yet, is `{ "unresolved": "<what is missing>" }`. Show the summary for it and treat it as not calculated.

### Typed blocks

Typed blocks are closed: every field is listed here, and a value the source leaves open is left out rather than guessed. `enhancement`, `stratagem` and `award` come from the typed rows of the official app build the record cites; the [effect blocks](#effect-blocks) are read from the rule as that build prints it.

**`enhancement`** says who may take an Enhancement:

| Field | Meaning |
| --- | --- |
| `type` | `model` for a model's Enhancement, `unit` for one that applies to the whole unit, `upgrade` for a unit upgrade. |
| `points` | Its points cost, as the Enhancement prints it. |
| `perRoster` | How many times one army may include it, when more than once. |
| `outsideLimit` | `true` when it does not count towards the army's Enhancement limit. |
| `eligibility.basis` | Where the eligibility comes from: `app-eligibility-rows`, the app build's typed eligibility rows, or `rule-text`, the Enhancement's own rule text ("… model only"), used where the build has no usable rows for it. |
| `eligibility.anyOf` | The bearer qualifies when it matches any entry. An entry lists `keywords` and `factionKeywords` the bearer must all have, or names one `unit` by catalogue reference, or both. |
| `eligibility.excludedKeywords` | Keywords that disqualify a bearer. |
| `eligibility.requiredWargear` | Wargear the bearer must have, by name. |
| `eligibility.epicHeroes`, `nonCharacters` | `true` when Epic Heroes, or units that are not Characters, may also take it. |
| `eligibility.notWarlord` | `true` when the bearer cannot be the Warlord. |

Keywords are written in upper case, as the rules print them.

**`stratagem`** says how often a Stratagem can be used, when, and on what:

| Field | Meaning |
| --- | --- |
| `limit` | How often a player can use it: once per `phase` (the core rules' limit), `turn`, `battle-round` or `battle`, as its card prints it, or as another rule of the same source prints it where the card leaves it out. |
| `perTarget` | How often the same unit or model can be its target, where the card limits that. |
| `restricted` | `true` when the card states another restriction, which only the summary gives. |
| `when.at` | The moment within its phases and turn: the `phase`, its `phase-start` or `phase-end`, a `turn-start` or `turn-end`, or the `reinforcements-step`. |
| `when.after` | The event it answers, such as `enemy-selected-targets`, `enemy-shot`, `friendly-fell-back` or `friendly-selected-to-fight`. `enemy-set-up` is an enemy unit arriving from Reserves, never one that only disembarks. `enemy-selected-to-fall-back` and `friendly-selected-to-ingress` are the moment before that move, `enemy-selected-charge-targets` the moment after a charge roll, once the charging unit has picked whom it charges, `friendly-selected-targets` the moment a unit has picked what it attacks, before it does, and `friendly-ended-move` the end of any move, with `restricted: true` where the card says a Normal move alone. `friendly-allocated-mortal-wound` is a mortal wound allocated to a model, before the unit suffers it. The schema lists every value. |
| `target.count` | How many units or models it targets, with `target.upTo: true` when the player may pick fewer. `target.triggering` is `true` instead when it targets the unit named in `when.after`. |
| `target.oneOf` | The two alternatives the player chooses between. Each is a single target description or a group of targets. |
| `target.allOf` | A group of targets to select together. Each entry gives its own count and eligibility. Use `oneOf` or `allOf` in place of the other target fields. |
| `target.atLeast` | `true` when `count` is a minimum and the player may pick more. |
| `target.side`, `target.entity` | `friendly` or `enemy`, and `unit` or `model`. An omitted `side` leaves the side unrecorded, including within `oneOf` and `allOf` entries. |
| `target.keywords` | Keywords the target must all have. `target.anyOf` lists alternatives instead, each with its own `keywords`. |
| `target.excludedKeywords` | Keywords that disqualify a target. |
| `target.conditions` | Typed conditions on the target, such as `not-selected-to-shoot` or `targeted-by-the-attacking-unit`. |
| `target.more` | `true` when the target has further conditions that only the summary gives. |
| `extraCp` | The extra `cp` its optional additional effect costs, and `exclusive: true` when that effect replaces the main one. |

`stratagemTargetRemainders` classifies those further conditions for readers that carry a defensive effect to later attacks. Each entry addresses one target with `more: true`. `alternative` is the index in `target.oneOf`, and `member` is the index in the root or alternative's `allOf`. Both indices start at zero. Omit both for a single target. An address occurs once. `scope: "selection-only"` means the further conditions only restrict who can be picked when the Stratagem is used. `scope: "can-affect-effects"` means a further condition may change who the effect reaches or whether it still applies. A missing entry leaves the condition unclassified. Read effect recipient and duration from their own typed facts. Use `selection-only` only where the source establishes the difference.

**`award`** describes how a mission award scores. Its `vp` and `max` are the record's own fields.

| Field | Meaning |
| --- | --- |
| `count` | `once` when the award is claimed or not, `each` when it scores for every occurrence. |
| `scoring` | For a secondary card, `fixed` or `tactical` when the award applies only when the card is played that way, `standard` when it applies however the card is played. |
| `cumulative` | `true` when the award adds to other awards claimed at the same moment. |
| `mutuallyExclusive` | `true` when the award cannot be claimed together with the card's other mutually exclusive awards. |
| `rounds` | The battle rounds it can be scored in, ascending. |
| `endOfBattle` | `true` when it can also be scored at the end of the battle. |

**`coreCp`**, **`secondaryChoice`**, **`tacticalSwap`**, **`tacticalDraw`**, **`reservesLimit`** and **`reservesArrival`** give the numbers of a battle's turn that a core rule prints, on the record that prints them. Each is read from the rule as the source the record cites prints it.

| Block | Field | Meaning |
| --- | --- | --- |
| `coreCp` | `cp` | The CP each player gains in the Gain Core CP step of every Command phase. On `core-rule` `gain-core-cp`. |
| `secondaryChoice` | `fixed` | How many Fixed Missions a player who picks Fixed Secondary Missions notes down. On the pack's Select Secondary Missions rule, as `chapter-approved.select-secondary-missions`. |
| `tacticalSwap` | `cp` | The CP a player pays to discard active Tactical Missions and draw new ones. On the pack's Tactical Secondary Missions rule, as `chapter-approved.tactical-secondary-missions`. |
| | `perBattle` | How many times a player can do it in a battle. |
| | `phase`, `at` | The phase it is done in (`command`), and whether at its `phase-start` or `phase-end`, in the player's own turn. |
| | `discard`, `draw` | How many active cards are discarded, and how many new cards are drawn. |
| `tacticalDraw` | `draw` | How many Secondary Mission cards a player using Tactical Missions draws face up, which become their active missions. On a pack's Tactical Secondary Missions rule, as `chapter-approved.tactical-secondary-missions`. |
| | `phase`, `at` | The phase they are drawn in (`command`), and whether at its `phase-start` or `phase-end`, in the player's own turn. |
| `reservesLimit` | `percent` | The share of the battle size's points limit that a player's Strategic Reserves units can total at most, unless a rule says otherwise. On `core-rule` `placing-units-in-strategic-reserves`. |
| `reservesArrival` | `fromRound` | The first battle round in which Strategic Reserves units can arrive, unless a rule says otherwise. On `core-rule` `arriving-from-strategic-reserves`. |
| | `destroyedAfterRound` | The battle round at whose end Strategic Reserves units that have not arrived are destroyed, unless a rule says otherwise, with the exceptions the rule's summary gives. |

**`scoutsTransport`** gives the transport option on `core-rule:scouts`. The transport must have the `DEDICATED TRANSPORT` keyword and be wholly within the `own-deployment-zone`. The `passengers` value `every-model-has-scouts` applies to every model embarked in that transport, across all embarked units.

`partOf` on a headed rule part is the ID of the ability record that already represents that part in the same rules version. A consumer holding both records can use the whole rule once. The part stays addressable by its own ID for readers holding it alone. A mention, a shared timing or matching datasheet links alone do not establish this relationship.

### Effect blocks

The effect blocks say what an ability, Stratagem, Enhancement, army or detachment rule, or core or weapon ability does to the game. A record carries only the blocks its rule gives; a rule with none of them does nothing these blocks can state. A record without effect blocks has not been read, or its rule states nothing they type: treat what its summary describes as not calculated. An effect block can be `{ "unresolved": "<why>" }` where the rule's reading is known to be wrong or incomplete, except for `references`, `grantIdentities`, `optionIdentity`, `combatMetadata`, `combatDurationDefaults`, `combatAttackerScopes`, `stratagemTargetRemainders` and `weaponUpgradeTargets`. Treat what an unresolved block would cover as not calculated. `combat` can also be `null`: the rule was read and changes no attack.

Keyword values are written in capitals. A **selector** is a keyword, keywords printed together (`ADEPTUS ASTARTES INFANTRY`), or a datasheet's name, and a unit matches it when its keywords include every keyword of it (a keyword also matches its plural). A few selectors name a status a rule treats like a keyword, such as `BATTLE-SHOCKED` or `AFFLICTED`. Where a rule names models of its own unit by their model name, which no keyword holds, the selector is that model's name in capitals (`SISTER REPENTIA`): only models of that name match it, and a unit has it while it contains one. Such a selector appears in an effect's `modelKeywords`, never as a unit target. A rule's `own` contexts read a model its datasheet always includes as present, as the unit starts the battle; a consumer that tracks casualties decides when that model is gone. A model the datasheet may leave out is a `stated` condition the player confirms.

#### A Stratagem's own effects

A Stratagem's effect acts as it is used, at the moment its **When** names, on the unit its **Target** names. So `unit` in its blocks is that unit, and its `movement`, `extraAttacks`, `enemyChanges` and `targeting` say no more about the moment than this:

- `stratagem-used`, the `when` of an `extra-move` and the `after` of a `reaction` or an `enemyChanges` entry, means as the Stratagem is used. Only a Stratagem's entries have it. An `extra-move` with it takes no `turn` or `limit`.
- An `extra-move` with another `when`, and a `hit` entry with another `after`, come later than that, at the moment they name.
- A `hit` entry `after` `stratagem-used` is about the attacks the **When** answers and no others, so its `when.after` must be `friendly-shot` or `friendly-fought`. A `selected` entry, which always has it, is a unit the player picks then.
- A `reaction` always has it, and gives only `kind`, `attack`, `to` and, where the card says so, `onlyTriggering` and `conditional`. `onlyTriggering` means the enemy unit the **When** answers, so `when.after` must name one: an `enemy-` event's unit, or, after `friendly-destroyed`, the one that destroyed it.
- An `after-destroyed` entry always has `lasts: "phase"`: it holds from the Stratagem's use until that phase ends. A `targeting` entry always has `lasts` too: until the `phase` or the `turn` ends. No other rule's entries have either.

#### Limits, picks and durations

Several blocks say how often a rule can be used, how many units the player picks, or how long an effect holds. They spell the same meaning in different ways, so a reader can turn each into one form:

| Meaning | Spellings that mean the same | A new block uses |
| --- | --- | --- |
| Once per turn | `limit: "turn"`; `limit: "once-per-turn"`; `uses: { "count": 1, "per": "turn" }`. A phase, battle round (`battle-round`, `once-per-round`) and battle go the same way. | `uses` |
| Every unit with the rule shares that limit | `armyLimit: true` beside `limit`; `army: true` in `uses`. A block with neither field cannot say it, so there only the summary does. A `stratagem.limit` is the player's own, whatever unit it targets. | `army` in `uses` |
| The player picks one unit | `select: "one"`; `count: 1`. With neither, or with `select: "each"`, the entry reaches every unit it describes, unless its block says it reaches one. | `count` |
| How long an effect holds | `lasts`, whose values mean the same in every block. | `lasts` |

`lasts` ends an effect with the `phase`, `turn`, `battle-round` or `battle` it began in, as the army's own next turn (`next-own-turn`) or its Command, Movement or Shooting phase (`next-own-command-phase` and so on) starts, as the opponent's next turn ends (`next-opponent-turn-end`), or when the player says it is done (`until-completed`). Each block takes only the values its rules need. A rule that states no length for an effect it gives in a phase holds until that phase ends, as core rule 01.02.02 says, so an `enemyChanges` entry for it has `phase`, never `turn`.

`optional: true` marks a rule the player can choose not to use. A block without that field cannot mark one, so its description or the record's summary says where the player chooses. The `limit` of an `options` allowance is no limit on use: it counts the options a unit can have.

**`grants`**: the abilities and keywords the rule gives. `abilities` lists each ability grant, and `keywords` each keyword grant (below); an empty `abilities` list means the rule's text reads as a grant but names nothing the block can type.

| Field | Meaning |
| --- | --- |
| `ability` | The ability or abilities given, by name with any value as printed (`Feel No Pain 5+`, `Scouts 6"`, `Infiltrators and Stealth`). |
| `core` | Where `ability` names one [core ability](roster-definitions.md#core-abilities), that ability as a unit's `coreAbilities` entry states it, with the value the name prints and no `models`: `{ "ability": "feel-no-pain", "threshold": 4 }` for `Feel No Pain 4+`, `{ "ability": "scouts", "inches": 6 }` for `Scouts 6"`, `{ "ability": "deep-strike" }` for `Deep Strike`. Read the ability and its value from here, not from the name. Left out where the name is no core ability. From MFM 1.7 on, every grant whose name is a core ability carries it; rules versions published before the field may leave it out. |
| `record` | The ID of the granted ability's record, where the name is exactly the name of one current ability in the rules version, or else of one current ability of the granting rule's own Detachment once a label in parentheses is set aside (`Distortion Fields` for **Distortion Fields (Aura)**). Left out where no ability, or more than one, has that name, as across books. The granting record's identity entry references it. Join a grant to the ability's record by this ID, not by its name. |
| `statedIn` | Where the granted ability has no record of its own, the ID of the ability record whose summary states it: the granting rule itself, as a Detachment rule that prints the ability it gives, or a rule its summary links. Never given with `record`. The granting record's identity entry references it unless it is the granting record. Read it for the ability's text only: its other facts are that rule's, not the granted ability's. |
| `to` | Who gains it: the `bearer`, the `leader` attached to this unit, the `unit`, or the `models` the `models` selector names. |
| `named` | `true` when the rule names the ability outright, so it applies even where the unit has no such rule of its own. |
| `whileAttached` | `true` when it applies only while the bearer and its unit are attached. |
| `counterpart` | Selectors, any of which the unit on the other side of the attachment must match; an empty list matches no unit. |
| `linked` | `true` when it applies only to a unit that already has the ability, or may use deployment abilities it does not have. |
| `recipientKeywords` | Selectors the receiving unit must match one of; other units the rule reaches do not gain it. |
| `picked` | Present when the player picks the units that gain it: up to `count` units, each matching `recipientKeywords`, and within `withinInches` of the bearer where the rule says so. Without `timing`, the player picks them as the battle begins, at Declare Battle Formations or as pre-battle abilities resolve, and they keep it for the battle. With `timing`, in the form `reminder` gives a moment (`at`, `phase`, `turn`), the player picks them again at each such moment of the battle, and the picked units hold it until the next pick, when the units picked then replace them. A rule has `timing` only where what it gives lasts until it picks again; units it picks for a shorter time, as until the end of the turn, take no `timing`, and the grant stays `conditional`. `count` is left out where the rule sets it another way, as by battle size, which the summary gives. `limited` is `true` where the rule also limits which units may be picked in a way no field types, as to units without the ability. Only the picked units gain it. A picked grant is also `conditional`, so a reader that does not know `picked` leaves it out. |
| `option` | The rule's named option, as printed, that the grant holds under: the rule has the player pick one of its options, and only this one gives the grant. An upgrade bought for a model, as an Enhancement or a C'tan's binding, is no option of the rule: a grant it decides stays `conditional` alone. Where the rule's `combat` choices name its options (their `option`), `option` is one of them. A grant with `option` is also `conditional`, so a reader that does not know `option` leaves it out. |
| `exceptBearer` | `true` when the `models` that gain it leave out the bearer, as the Visarch gives Feel No Pain to the other CHARACTER models of the unit it leads. |
| `beside` | Selectors, one of which a model of the bearer's unit other than the bearer must match for the grant to hold, as Huskarl to the Jarl's needs another CHARACTER model there. The units attached together settle it. |
| `conditional` | `true` when the rule attaches a further condition only the summary gives, such as a distance; apply the grant only once it holds. From MFM 1.7 on, a condition the unit's own datasheet make-up settles is not `conditional`: models sharing a unit with the bearer are `to` the `models`, a unit the bearer leads takes `whileAttached`, and a model its datasheet always includes counts as present, as in a rule's `own` contexts. Rules versions published before may still mark such a grant `conditional`, and a condition on which CHARACTER joins the unit stays `conditional`. A grant with `exceptBearer` or `beside` is also `conditional`, so a reader that does not know them leaves it out. Those fields and `whileAttached` are then its whole condition: a grant that has a further one takes neither. |
| `against` | The attacks a granted Feel No Pain is limited to: `psychic-attacks`, `mortal-wounds` or both. |

`keywords` lists the keywords the rule gives, each as `keyword` (in capitals) and `to`: the `bearer`, the `leader` attached to this unit, or the `unit`. It takes the same `whileAttached`, `counterpart`, `recipientKeywords`, `picked`, `option` and `conditional` as an ability grant. A rule that gives a unit a keyword makes it match every selector that keyword is part of, as MOBILE or DAEMON.

`grants.normalized` is the same statement read from the rule's text with its deployment abilities written out in full, where that reads differently; `null` when it states no grant. It holds `abilities` only, never `keywords`.

A grant that explicitly identifies an existing ability in `references` can name that ability in `record` even if several catalogue records share its name, or if its label omits a parenthetical part of the name. The resolved record still has the same ability name apart from that part.

`grantIdentities` adds optional identity to individual grant entries. `grant` is the zero-based index in `grants.abilities`, or in `grants.normalized.abilities` with `normalized: true`. An address occurs once. `localId` identifies an ability with no record or core identity within the granting rule. Keep it when the label changes. It may name the same ability in more than one grant. `statedIn` still supplies the summary where present. `counterpartUnits` resolves a grant's attachment counterpart to any of the listed unit IDs. These are condition references. They do not add the granting ability to the referenced units.

**`removes`**: the keywords and abilities the rule takes away, as an upgrade that turns an **INFANTRY** model into a **MOUNTED** one does. `keywords` lists each as `keyword` (in capitals) and `to`, and `abilities` each as `ability` (by name with any value as printed), `core` and `to`; `to` is the `bearer`, the `leader` attached to this unit, or the `unit`, as in `grants`. `core` is the [core ability](roster-definitions.md#core-abilities) the name gives, as a grant's `core` states it: `{ "ability": "scouts", "inches": 9 }` for `Scouts 9"`. Where the name leaves out the value a core ability carries, as `Deadly Demise` does, `core` leaves it out too, and the rule takes that ability away whatever its value: `{ "ability": "deadly-demise" }`. Read the ability from `core`, not from the name. It is left out where the name is no core ability, and releases published before the field may leave it out. Removals apply before grants, so a rule that changes an ability's value, as Deadly Demise D3 becoming Deadly Demise D6, removes the one and grants the other, and a record never removes and grants the same keyword or ability to the same recipient.

**`weaponAbilities`**: weapon abilities the rule adds to weapons. Each gives `ability` (a weapon keyword as printed, such as `LETHAL HITS` or `SUSTAINED HITS 1`), the `attacks` it covers (`ranged`, `melee` or both) and `to`: the `bearer`'s own weapons, the bearer's `own-unit`, the unit it is leading (`led-unit`), or units across the `army`, which must match one of `keywords` and none of `excludedKeywords`.

**`embarking`**: models that can embark within a TRANSPORT their [transport profile](datasheet-profiles.md#transport-capacity) would not admit, because another unit can, or because the rule lets them embark as other models. `with` is that unit:

- `attached-unit`: while the rule's model or unit is attached to another unit, as its Leader or joined to it, it can embark within any TRANSPORT that unit can embark within. A unit it is not attached to gives it nothing.
- `own-unit`: the models of the rule's unit that match one of `models`, which only this value takes, can embark within any TRANSPORT the rest of their unit can embark within. Where the source names specific model lines, `modelIds` gives their IDs alongside `models`. Use the IDs when present.

The transport's selectors and exclusions don't refuse those models.

A rule that lets its model embark as if it were another kind of model gives `as` and `within` in place of `with`: the model can embark within a TRANSPORT that matches one of `within` as if it were a model that matches `as`. The transport's profile then reads it that way, so a pool admits it where its selectors admit such a model and an exclusion refuses it where it refuses one. Compact lets its model embark within an **ASTRA MILITARUM** TRANSPORT as an **INFANTRY** model: `{ "as": ["INFANTRY"], "within": ["ASTRA MILITARUM"], "space": 7 }`. A TRANSPORT that matches no selector of `within` gives the model nothing.

`space` is the number of places each of them takes in the transport, where the rule sets it; without it, they take what the transport profile's `space` gives them, else 1. Only abilities carry this block.

**`reserves`**: `exempt: true` when this unit's points do not count towards the Strategic Reserves limit, and `exemptUnits` for the selectors of friendly units whose points do not. `enters` and `arrives` say how the rule moves units into Reserves during the battle, and out of them:

| Field | Meaning |
| --- | --- |
| `enters` | The rule takes units off the battlefield and puts them into Strategic Reserves once the battle has begun. A redeployment before the first turn, a new unit added to the army, and a unit set up again at once are not this. |
| `arrives` | The rule lets units in Reserves arrive when the core rules would not: before battle round 2, or outside their player's own Movement phase. A unit that only returns because the same rule moved it carries `enters.returns` instead. |
| `to` | On both: the rule's own `unit`, with the unit its bearer leads or is attached to, or a Stratagem's target; or `friendly` units of the army, where `recipientKeywords` lists selectors they must match one of. |
| `when` | On both: the moments it happens, each as in `reminder.timings`, or `at: "phase"` with its `phase` and `turn` for a rule used at any time during a phase. `enters` always has it, and `arrives` has it or `fromRound`: without it the units arrive in their player's own Movement phase. A Stratagem never has it: its own `stratagem.when` gives the moment, and must be typed. |
| `enters.returns` | `next-movement` when the unit has to come back in its player's next Movement phase, or can even in their first turn, and `same-phase` when it comes back in the phase it left. Left out where it arrives by the core rules. |
| `enters.offBattlefield` | `true` when the rule takes the unit off the battlefield without naming Strategic Reserves, so nothing about Strategic Reserves holds for it but its return. |
| `arrives.fromRound` | The first battle round the units can arrive in, as really played: a rule that counts the round as one higher lets a unit arrive from round 1. Left out where the rule changes only the moment. |
| `conditional` | On both: `true` when a further condition only the summary gives applies, such as a number of units or uses, a distance, a mode, or a model that must be on the battlefield. Being unengaged alone is not marked. |

**`movement`**: how the rule changes moves, as a list of entries. Each entry's `kind` decides its other fields, and an entry holds only its own kind's fields. Every entry but `transport` names `to`, who it applies to: the rule's `unit` (with the unit its bearer leads), the `bearer`, the `leader` attached to this unit, `friendly` units the rule reaches other than its own, as an aura or a unit it selects does, or `enemy` units it affects. An `extra-move` that lets units disembark at a moment other than just after their transport moves goes `to` the `embarked` units, the units embarked within the rule's TRANSPORT; no other entry goes to them, and they take no `withinInches`. Any entry can add `recipientKeywords`, selectors the units must match one of, `withinInches` for an aura's or an enemy's distance, and `conditional: true` when a further condition only the summary gives applies.

| `kind` | Fields |
| --- | --- |
| `roll` | An `advance`, `charge` or `desperate-escape` `roll`, changed in exactly one way: a `modifier` added to it, `reroll: true`, or `fixed`, the inches that replace an Advance roll the unit no longer makes. `nonCumulative: true` when it does not stack with other modifiers to that roll. |
| `allows` | After its `move` (`advance` or `fall-back`) the unit can still do each of `then` that turn: `shoot`, `charge`, `start-action` or `observe` (act as another unit's Observer). |
| `extra-move` | A move outside the Movement phase's sequence: its `move` (`normal`, `surge`, `fall-back`, `normal-or-fall-back` for a Normal move while unengaged and a Fall Back move while engaged, `embark` or `disembark`), its `distance` (inches, dice, or `move` for the unit's Move characteristic) where the rule limits it, `distanceInstead`, a different `distance` and the `conditions` a `combat` choice gives under which it takes the first one's place, and `when` it can be made: `after-shooting`, `after-enemy-shooting`, `enemy-ended-move-within` (an enemy unit ends a move within `enemyWithinInches`), `fight-phase-end`, `movement-phase-end`, `opponent-turn-end` or, for a [Stratagem](#a-stratagems-own-effects), `stratagem-used`, in the `own`, `opponent` or `any` `turn`. `noChargeAfter: true` when the unit cannot declare a charge after it that turn, and `limit` once per `phase`, `turn` or `battle` where the rule sets one. |
| `move-over` | During its moves the unit `ignoresVerticalDistance`, can move through `models` matching one of the selectors, any model but those matching `excludedModels`, or every model (`anyModel: true`), and over terrain up to `terrainUpToInches` tall, or terrain of any height (`anyTerrain: true`), as though they were absent. `anyModel` is never beside `models` or `excludedModels`, nor `anyTerrain` beside `terrainUpToInches`. At least one field is present. |
| `transport` | On a TRANSPORT's rule, what units embarked within it can do: disembark after the transport made one of the moves in `after` (`normal`, `advance`), as the disembark move `as` gives (`tactical`, `assault` or `shock`) where the rule names one, and `disembarkedCan: ["charge"]` when a unit that disembarks this way can still declare a charge. `recipientKeywords` limits which embarked units can. How many models it carries is its [transport profile](datasheet-profiles.md#transport-capacity), which this entry never repeats. |
| `fight-move` | Pile-in and Consolidation moves, whichever of them `moves` lists (`pile-in`, `consolidate`): the unit's models can move up to `distance` inches in place of the core rules' 3, or `add` inches further than they otherwise could, never both. |
| `fall-back` | What `enemy` units, its only `to`, must do when they Fall Back: `must` is `desperate-escape`, or `remain-stationary` in place of the move. It reaches units engaged with the rule's unit (`engaged: true`) or `withinInches` of it, never both, and none matching `excludedKeywords`. `asBattleShocked: true` when the escaping unit counts as Battle-shocked, and `battleShockedModifier` is added to its Desperate Escape rolls when it is Battle-shocked by other means. `unlessTest: "leadership"`, only with `remain-stationary`, when the unit does so only if it fails a Leadership test. |

A move a datasheet always allows, which an army list needs to know, is `roster.movement`: a rule states advancing and charging, or a surge after enemy shooting, there, and as a `movement` entry only when it is an effect that `roster.movement` does not state (conditional, from an aura, limited to a phase, or given to other units). A record never states the same move in both for the units the rule is on (`to` the `unit` or the `bearer`).

**`invulnerableSave`**: `{ "roll": n }`, an invulnerable save of n+ the rule gives; `against: "ranged"` or `against: "melee"` when it holds only against those attacks (a rule that gives one save against ranged and another against melee attacks, or a better one against Psychic Attacks or attacks by models of a keyword, states them as `combat` effects for each, and its `invulnerableSave` is `unresolved`), `keywords` when only models matching one of those selectors gain it, and `conditional: true` when a further condition only the summary gives applies.

**`upgradesWeapon`**: `true` for an Enhancement whose text ends by naming a weapon, whose profile the bearer gains or has in place of its own.

**`givenWeapon`**: the weapon a rule gives its bearer, where its source prints the weapon's profile, beside `upgradesWeapon`, which a record with it always has: the `weapon` by name as printed, the weapon it `replaces` where the bearer has it in place of one of its own, and its `profiles`, one per mode, each with its own `mode` name where the weapon has several, and none where it has one. A profile states `range`, `attacks`, `skill`, `strength`, `armourPenetration`, `damage` and any `keywords` in the [weapon profile](datasheet-profiles.md#characteristics) forms, so dice are written there as a profile writes them (`D3+1`), not as an effect's dice.

**`weaponUpgrade`**: an Enhancement that improves one of the bearer's own weapons for the whole battle. `weapon` is the name of a current [weapon profile](datasheet-profiles.md), exactly as its identity entry spells it, and `add` gives what each characteristic gains, under the names and signs a `combat` effect's `characteristic` uses, so `"armour-penetration": -1` improves AP by 1. It reaches one copy of the weapon: a bearer with several has one improved and the others as printed, and one with none gains nothing. The copies are alike, so a reader needs no choice from the player. A `combat` effect can't say it reaches one copy, so the record's `combat` stays not calculated; a reader that applies `weaponUpgrade` has calculated the whole rule.

**`reminder`**: when a player acts on the rule. Each of `timings` gives `at` (`phase-start`, `phase-end`, `turn-start`, `turn-end`, `round-start` or `round-end`), the `phase` (`command`, `movement`, `shooting`, `charge`, `fight` or `any`) for a phase moment, the `turn` (`own`, `opponent` or `any`) and `firstRoundOnly`. `whileDestroyed: true` when the rule acts as its unit is destroyed.

For a rule that acts at a game event, `events` gives each stated event or open Command phase window as `at` and the player's `turn` when the rule limits it. Use `timings` for actual phase, turn or round boundaries, including beside `events` when another part of a rule acts at a boundary. The rule's effect fields or summary give the subjects and conditions of each event.

| `at` | Moment |
| --- | --- |
| `battle-shock-step` | During the Battle-shock step of the stated player's Command phase. Always give `turn`. |
| `during-command-phase` | At any time in the stated player's Command phase. Use it where the rule gives no narrower moment, and always give `turn`. |
| `unit-selected-to-move` | As the subject unit is selected to move in the Movement phase. |
| `after-shooting` | After the subject resolves its ranged attacks, including shooting out of turn when the rule allows it. |
| `after-fighting` | When the subject unit finishes its fight in the Fight step. |
| `after-fight-attacks` | When the stated model or unit resolves its Fight attacks. A model can finish its attacks while its unit is still fighting. |
| `after-charge-move`, `after-normal-move`, `after-advance-move`, `after-fall-back-move` | After the named move ends. |
| `pile-in`, `consolidation` | As the subject makes the named move. |
| `set-up-using-deep-strike` | As the subject is set up using Deep Strike. |

Use the event that the source names. Both fight events occur during the Fight step in 11th edition. The later Consolidate step has its own events.

**`cpGain`**: an ability or Enhancement that gains you 1 CP at a moment of the battle or after an event, sometimes on a roll, under the core rules' limit of 1 CP each battle round besides Core CP unless `outsideLimit` says otherwise. Stratagems do not carry it. `timing` is the moment, in `reminder`'s form, or `when` the `phase` and `turn` for a gain at any time in that phase, never both. For `timing`, each moment has one spelling: a phase moment names one phase (never `any`) and its `turn`, a turn moment names its `turn`, and a battle round's moment, which is for both players, leaves `turn` out. `condition` is what must hold at that moment: `on-battlefield` when the model with the ability, or the bearer of the Enhancement, must be deployed on the battlefield and not destroyed (the unit it leads being there is not enough), or `warlord` when your **WARLORD** must have the ability and, as the Core Rules errata on CP generated by a Warlord says, not be destroyed. Without `condition`, the rule gains the CP at every such moment while the model with the ability, or the bearer of the Enhancement, is in your army and not destroyed. A gain after an event gives `event` in place of a moment and takes no `condition`. Each time the event happens the rule gains the CP, if its roll allows:

| `event` | Meaning |
| --- | --- |
| `oath-deed-completed` | You complete the Deed of an Oath. It takes no field but `conditional`, `outsideLimit` and `cpInstead`. |
| `stratagem-target` | You select the `subject` as the target of a Stratagem. |
| `enemy-unit-destroyed` | The `subject` destroys an enemy unit. |
| `enemy-model-destroyed` | The `subject` destroys an enemy model. |

`subject`, which every event but the first has, is the rule's `unit` (for an Enhancement, its bearer's), the `bearer` (the model with the rule), or any `friendly` unit within `withinInches` of it that matches one of `recipientKeywords`, where the rule names any. The destroyed unit or model must match one of `targetKeywords`, where the rule names any.

A gain at a moment or after an event can need a roll: `roll.min` is the result the CP takes, on one D6, or on the sum of two with `roll.dice: 2`. `roll.bonus` is added to the roll while a condition only the summary gives holds, so a reader that does not ask about it applies the roll without it. `conditional: true` when a further condition only the summary gives limits the gain, such as only an extra Oath's Deed; apply it only once that holds. A reader that rolls no dice asks the player for the result.

`outsideLimit: true` when the CP the rule gains does not count towards the core rules' limit of 1 CP each battle round. `cpInstead` is the CP it gains in place of 1 while a condition only the summary gives holds; a reader that does not ask about it gains 1. A gain that follows any other event, needs a passed test, costs something, or depends on any other choice is `unresolved`.

**`battleShock`**: the Battle-shock and Leadership tests a rule forces, changes or ends, outside attacks. A test or clear has at most one trigger: a `timing` as `reminder` gives it, `when` (the `phase` and `turn`, for any time in that phase), `after` the rule's unit has done something (`shooting`, `fighting`, a `charge-move`, or a Normal or Advance `move`), or the `battleShockStep` of the `own` or `opponent`'s Command phase. Any other rule's entry needs one. A Stratagem's entry may leave it out, as its own **When** applies, but only where its `stratagem.when` is typed, and its `when.after` too where it has one; an entry that gives a trigger keeps it. `withinInches`, `recipientKeywords` (one of which a unit must match) and `excludedKeywords` (none of which it may match) narrow the units an entry reaches, as they do in `grants`, and `limit` is `once-per-turn`, `once-per-round` or `once-per-battle`. `visible: true` when a unit within `withinInches` must also be visible, and `conditional: true` when a further condition or limit only the summary gives applies, such as a kill the rule's unit must have made. A Stratagem's `unit` is the unit its Target names, and an Enhancement's is its bearer's.

- `tests`: enemy units that must take a Battle-shock test. `to` is the units: those within Engagement Range of the rule's unit (`engaged`), `within` `withinInches` of it, `hit` by its attacks, `moved-over` by it, `on-objective`, within range of an objective marker within `withinInches` of it, or `triggering`, the unit its Stratagem's `when.after` names, such as the charging unit after `enemy-declared-charge`. A `triggering` test is a Stratagem's alone, which must type its `when.after`; it takes no trigger, `withinInches` or `select` of its own, and it goes to that unit whatever the Stratagem's `target` is. `select: "one"` when the player picks one of those units, rather than `each`. A `hit` test can name the one `weapon` that must have hit. `modifier` is added to the test (`-1` subtracts 1), and `conditions` are the conditions a `combat` choice gives the enemy unit must meet, such as `target-below-starting-strength`.
- `modifiers`: changes to Battle-shock or Leadership `tests` (one or both) taken for the rule's `unit`, the unit its model is leading (`led-unit`, only while it leads one, and never on a Stratagem), or `friendly` or `enemy` units within `withinInches`. Each either has `add`, added to those tests, or `reroll: true` when they can be re-rolled, never both. `conditions` are the conditions a `combat` choice gives under which it applies, such as `on-objective`.
- `clears`: a Battle-shocked unit that is no longer Battle-shocked: the rule's `unit`, or one `friendly` Battle-shocked unit within `withinInches` the player selects. `cost: "one-model-destroyed"` when one of its models is destroyed to do so. A rule that ends Battle-shock as it gives a status states that in the status's `ends` (`statuses`) instead.

A change to a unit's Leadership characteristic is not part of this block: for the rule's own or friendly units it is a `combat` effect's `unitStat`, and for enemy units an `enemyChanges` entry's `leadership`.

**`restores`**: destroyed models a rule brings back, outside attacks, as a list of `entries`. Each entry's `kind` is one of:

- `return`: destroyed models return to a unit.
- `revive`: the rule's own model is set back up after it is destroyed.
- `new-unit`: a new unit identical to the destroyed one is added to the army.

A unit that heals, and a model that regains lost wounds, outside attacks are the `heals` block's, not this block's.

An entry has at most one trigger: `when` (the `phase` and `turn`, with `start: true` for the phase's start rather than any time during it), `after: "kill"` (each time the rule's weapon or attack destroys a model), or `destroyed: true`, which `revive` always has and no other kind does. A Stratagem's entry needs none, as its own **When** applies. `to` is the unit that gets them. A Stratagem's entry goes to:

- its `target`, the unit its Target names, which a `new-unit` always uses;
- one `friendly` unit within `withinInches` (`select: "one"` when the player picks one), measured as its Target says.

Any other rule's entry goes to:

- the rule's `unit`, the unit its model is leading (`led-unit`, only while it leads one) or the rule's model itself (`self`, for `revive`), where an Enhancement's model is its bearer;
- one `friendly` unit within `withinInches` of it (`select: "one"` when the player picks one).

So only a Stratagem returns a `new-unit`, and a Stratagem never has a `revive`.

`recipientKeywords` and `excludedKeywords` narrow that unit as they do in `grants`. A `return` gives `models`, the number or dice of models returned (with `upTo: true` only when the rule says "up to"), or `all: true` when every destroyed model returns, never both. `modelKeywords`, `excludedModelKeywords` and `modelNames` (models named as the rule prints them, such as Geminae Superia) limit which destroyed models can return, and `bodyguard: true` limits them to the Bodyguard models of the unit the rule's model leads. `wounds` is how many wounds a returned or revived model has (`full`, or a number), given only where the rule states it. `conditions` are the conditions a `combat` choice gives under which the entry applies, with one more kind only this block has: `below-starting-strength`, the receiving unit is below its Starting Strength. `roll.min` is the D6 result needed (a `revive` on a 2+), `limit` is `once-per-phase` (a value only this block has), `once-per-turn`, `once-per-round` or `once-per-battle`, and `instead` lists a different count under further `conditions`, such as a larger return for a BATTLELINE unit.

**`heals`**: the wounds a rule heals outside attacks, at a moment of the battle, as a list of `entries`. Each entry's `kind` is one of:

- `unit`: the unit heals `wounds`, one wound at a time, as the core rules heal a unit: each wound goes back to a model of the unit that has lost wounds, and where none has, it returns a destroyed model of the unit with 1 wound remaining.
- `model`: one model of the unit regains up to `wounds` lost wounds. It never returns a destroyed model.
- `additional`: the unit heals `wounds` more each time the rule `activation` references heals it, as an aura that adds to Reanimation Protocols does.

`wounds` is a number or dice (`dice` × D`sides` + `bonus`), with `upTo: true` where the rule says "up to", or `all` for every wound a `model` heal's model has lost. A `unit` or `model` heal has `when`, the `phase` and `turn` it happens in (`any` for either), with `start: true` or `end: true` where it happens as that phase starts or ends rather than at any time during it, or `after` in its place: `enemy-unit-destroyed` or `enemy-model-destroyed`, each time the unit that heals, or the model where `to` is `bearer`, destroys one, which must match one of `targetKeywords` and none of `excludedTargetKeywords` where given; an `additional` heal has neither, as it happens whenever the rule it adds to does. `activation` is a reference (`kind` and `id`) to a rule that activates, as a unit's Reanimation Protocols do. On a `unit` heal, the heal is that rule's activation: every `additional` heal for that rule adds to it, and its own `wounds` replace that rule's own amount for this activation, as the Resurrection Orb heals D6 rather than D3. The rule is the record's own or one its identity entry references.

`to` is the unit that heals: the rule's `unit`, the unit its model is leading (`led-unit`), the `bearer` (a `model` heal of the model with the rule alone; many records give the `unit` for one that is always alone), or a `friendly` unit within `withinInches` of the rule's model or unit. With `select: "one"`, the player picks one such unit (or, for a `model` heal, one such model); without it, every such unit heals, as an aura. `recipientKeywords` and `excludedKeywords` narrow the units it reaches, or the models a `model` heal picks, as they do in `grants`. `limit` is how often the rule heals: `once-per-turn`, `once-per-round` or `once-per-battle`, and `perTarget` how often the same unit or model can be picked (`turn`, `battle-round` or `battle`). `shared` is a limit every rule that makes a unit do the action `name` shares across the army, as only one unit can resurrect each turn, whichever rule makes it. `optional: true` when the player can choose not to use the rule, and `conditional: true` when a further condition only the summary gives applies.

A `combat` effect's `regainWounds` states only an amount; a reader that resolves heals between attacks reads them from this block, and takes a record's heals from `heals` alone where it has one.

**`coreStratagems`**: what a rule changes about using the Fire Overwatch or Heroic Intervention Stratagem, as a list of entries. Each names the `stratagem` (`fire-overwatch` or `heroic-intervention`) and its `target`: the rule's `unit` as the Stratagem's target, a `friendly` unit, a `selected-enemy` unit the rule selects, or, for Fire Overwatch, every `enemy` unit. A `friendly` entry reaches a unit within `withinInches` of the model giving the rule, including the model's unit when eligible. `recipientKeywords` and `excludedKeywords` narrow these recipients as for a selected enemy. An entry holds only the changes its rule makes, and at least one:

| Field | Meaning |
| --- | --- |
| `cp` | The Stratagem's CP cost when used this way: `set` to a value, or changed by `add` (`-1` makes it 1 CP cheaper). |
| `otherUses` | `ignored` when it can be used even though it was already used on another unit this phase or turn; `uncounted` when, as well, this use does not stop it being used on other units. |
| `hitsOn` | Fire Overwatch only: the unmodified Hit roll, from 2 to 5, at or above which its attacks score a hit while it is resolved, in place of 6. `hitsOnInstead` gives a better (lower) `hitsOn` and the `conditions` under which it applies instead. |
| `limit` | How often the rule's change applies: once per `phase`, `turn`, `battle-round` or `battle`. `armyLimit: true` when that limit is shared by every unit with the rule. |
| `sharedLimit` | When `true`, this use counts against the one allowance shared by the entries this rule marks. The entries name at least two different Stratagems and give the same `limit` and `armyLimit` scope. |
| `perTarget` | How often the unit can be the Stratagem's target, where the rule limits it, as in the `stratagem` block. |
| `denied` | Only with `selected-enemy` and `enemy`, which require it. With `enemy`, no enemy unit can use Fire Overwatch to shoot at the rule's unit; the entry takes only `conditions` and `more` beside it, and `lasts: "turn"` when that ends with the turn it began in, not when the rule always holds. A Stratagem's never always holds, so its entry has `lasts`. With `selected-enemy`, the selected unit cannot be the Stratagem's target. `withinInches`, `recipientKeywords` and `excludedKeywords` narrow the units the rule can select, as they do in `battleShock`. A `selected-enemy` entry changes nothing else, but may carry `limit`, `armyLimit`, `conditions`, `optional` and `more`. |
| `conditions` | The conditions a `combat` choice gives under which the entry applies, such as `leading`. |
| `optional` | `true` when the player chooses whether to use the change. |
| `more` | `true` when the rule attaches other terms only the summary gives. |

How often the Stratagem itself can be used, and its CP cost without the rule, are the core Stratagem's own record.

**`orders`**: what a unit ability says about issuing Orders, the options of the army rule that offers them. It holds at least one of:

| Field | Meaning |
| --- | --- |
| `issues` | The Orders the unit's Officer can issue: at most `count`, each to a unit matching one of `recipientKeywords`, and only those `only` names, where the rule limits them, each spelled as an `option` of the army rule's `combat` choices. When Orders are issued, and how often, is the army rule's. |
| `withinInches` | The distance the unit's Officer can issue Orders at, in place of the army rule's own. |
| `embarked` | `true` when one Officer embarked within the rule's unit can issue Orders, with distances measured from that unit. |

**`resources`**: the points, dice or tokens an army rule counts, such as Miracle dice or Pain tokens, that the rule gains or spends. CP is never one: it is [`cpGain`](#effect-blocks)'s. `resource` is one of `Battle Focus token`, `Miracle dice`, `Pain token` and `Yield Point`, spelled so on every record; the schema lists them, and grows when an army rule counts another. A `when` is a `phase` and `turn` (`any` for either), with `start: true` or `end: true` where it is as that phase starts or ends rather than at any time during it. No `when` can say the start or end of the battle round: a `resources` or `statuses` block whose rule acts then is left out or `unresolved`, never given another moment with `conditional`. `uses` is how often the player may use the rule: `count` times per `phase`, `turn`, `battle-round` or `battle`, with `army: true` when every unit with the rule shares them.

Each of `gains` is one gain of `count`, a number or dice (`dice` × D`sides` + `bonus`):

| Field | Meaning |
| --- | --- |
| `when` | The moment of the gain. An entry has `when` or `after`, never both. |
| `after` | The event it follows, each time it happens: `enemy-unit-destroyed`, by the rule's unit; `rule-used`, when the rule's unit uses the rule that `rule` references; or `resource-spent`, when the player spends one of the same `resource`. |
| `each` | The gain is made once for each: `controlled-objective-in-range`, an objective marker the army controls with a unit with this rule in range. |
| `roll` | It is gained on a D6 result of `min` or more, rolled for each gain. `value: true` when the gained dice shows that result. |
| `uses`, `optional` | How often, and `true` when the player chooses whether to use it. |
| `conditional` | `true` when a condition only the summary gives limits it. |

Each of `spends` is a use the rule gives the resource: the player may spend `count` of it at `when`, with `conditional: true` where only a further moment or condition the summary gives allows it, as when the unit is selected to Advance. What that buys is in the record's other blocks, whose entries are then `conditional`, or hold under an `own-status` the spending gives.

**`statuses`**: the named statuses a rule gives units, and the areas of the battlefield it adds to a named area of the army. Another rule's `own-status` or `enemy-status` condition names the same status, so a reader that knows which units have one can settle those conditions.

Each of `gives` gives a `status`, in capitals:

| Field | Meaning |
| --- | --- |
| `to` | Who gets it: the rule's `unit`; `friendly` units within `withinInches` of it, of `recipientKeywords`, where whether the rule's own unit counts is not recorded; an `enemy` unit its attacks hit; or a unit `disembarking` from it. |
| `count` | For `friendly` and `enemy`, how many units the player picks. Without it, every such unit gets it. |
| `withEmbarked` | `true` when units embarked within the picked unit get it too. |
| `when`, `after` | The moment, as in `resources`, or `after` the unit has shot (`shooting`) in its own Shooting phase, never for attacks it makes out of turn such as Fire Overwatch. An `optional` entry gives at least one of `when`, `after` and `uses`. Of the other entries, one with none of the three that is neither `conditional` nor `to` a `disembarking` unit is a status the unit always has. |
| `lasts` | How long it holds, one of a [`selection`](#effect-blocks)'s values. Absent, the rule states no length. |
| `ends` | Statuses the same units lose as they get this one, such as **BATTLE-SHOCKED**. A rule that only ends Battle-shock is a `battleShock` [clear](#effect-blocks), so a reader that tracks Battle-shock reads both. |
| `uses`, `optional`, `conditional` | As in `resources`. |

Each of `areas` adds to an `area` of the army, in capitals, such as **SHADOW OF CHAOS**: the battlefield within `withinInches` of the rule's model, or, with `recipientKeywords`, only friendly units matching one of them within that distance count as in it. Whether the rule's own unit counts is then not recorded.

**`extraAttacks`**: attacks a rule lets models make outside their unit's own turn to shoot or fight, as a list of entries. `attack` is `fight` or `shoot`, `phase` the only phase an entry holds in, where the rule names one, and `conditional: true` when a further condition only the summary gives applies. A [Stratagem's](#a-stratagems-own-effects) entries have a moment and a length of their own. Each entry's `kind` is one of:

- `after-destroyed`: a destroyed model stays in play to attack, and is removed once it has. `to` is whose models: the rule's `unit`, the `bearer`, the unit its model is leading (`led-unit`), or a `friendly` unit `withinInches` (`select: "one"` when the player picks one). `recipientKeywords` narrows those units and `modelKeywords` the models. `when` is `after-attacker` when the model attacks once the unit that destroyed it has finished, and `with-unit` when it fights as its unit does, or not at all if its unit is not selected by the end of the phase. An entry whose `attack` is `fight` never holds for a model that has already fought in the phase. `destroyedBy` limits it to models destroyed by `melee` or `ranged` attacks, and `roll.min` is the D6 result needed; without `roll`, the model always stays. `rollInstead` gives another `min` and the `conditions` a `combat` choice gives under which it applies instead, so a 4+ with 1 added to the roll for a **KHORNE** unit has `min: 3` for those units. `optional: true` when the player chooses whether to use the rule.
- `reaction`: a unit attacks in answer to an enemy unit. `to` is the rule's `unit` or its `bearer`. `after` is `enemy-attacked`, once an enemy unit has finished its attacks, or `enemy-set-up`, when one arrives from Reserves and is set up `enemyWithinInches`; a unit that disembarks, or is set up in any other way, is not such an event. `attacked` says whom those attacks targeted: the rule's own `unit`, or a `friendly` unit `withinInches` that matches `recipientKeywords`, which can be the rule's own; with `destroyed: true`, only where they destroyed it, which is never the unit that reacts. `enemyKeywords` are selectors the enemy unit must match one of, and `onlyTriggering: true` when that enemy unit is the only one that can be attacked. The player always chooses whether to use a reaction, so it has no `optional`; a rule that makes a unit react is not one of these. `turn` is whose turn it happens in, `limit` how often it can be used (once per `phase`, `turn`, `battle-round` or `battle`), and `armyLimit: true` when every unit with the rule shares that limit.

**`enemyChanges`**: what a rule changes about enemy units outside attacks, as a list of entries. `units` says which: every enemy unit `within` `withinInches` of the rule's unit or `engaged` with it, for as long as it is; a unit `hit` by its attacks; or one unit `selected` `withinInches`. `visible: true` when a selected unit must be visible. A `hit` entry has `after`: `shooting`, once the rule's unit has shot in your Shooting phase and at no other time, such as after Fire Overwatch, or `fighting`, once it has fought. It may name the one `weapon` that must have hit, and reaches every unit hit unless `select` is `one`. A `selected` entry has `when`, the `phase` and `turn` the player picks in, and the player may pick none. A [Stratagem's](#a-stratagems-own-effects) entries have `after: "stratagem-used"` in place of either. `recipientKeywords` and `excludedKeywords` narrow the units as they do in `battleShock`, `roll.min` is the D6 result needed, and `conditional: true` says a further condition applies that only the summary gives.

`lasts` is how long a `hit` or `selected` unit is changed: until the end of the `phase` or `turn`, until your next turn (`next-own-turn`), Movement phase or Shooting phase starts, or until your opponent's next turn ends (`next-opponent-turn-end`). `state` is what the rule calls the change, in capitals, such as `PINNED`. It is a label for this entry alone, and `changes` holds all the entry says it does. Never match it to an `own-status` or `enemy-status` condition or to another entry's `state`: two rules can use one word for different effects, as two do with `STUNNED`. A status other rules read is a [`statuses`](#effect-blocks) entry, and a record never gives the same name in both.

`changes` holds at least one of:

| Field | Meaning |
| --- | --- |
| `move` | Inches added to the Move characteristic. |
| `advance`, `charge` | Added to Advance or Charge rolls. A rule that changes these rolls alone for units in range is a `movement` entry instead. |
| `leadership` | Added to the Leadership characteristic, which is a roll, so `1` worsens it by 1. |
| `tests` | Added to Battle-shock and Leadership tests, for a `hit` or `selected` unit. For units in range, it is a `battleShock` modifier instead. |
| `objectiveControl` | Added to the Objective Control characteristic, never below `objectiveControlMin` where the rule gives one. |
| `objectiveControlDivisor` | What the Objective Control characteristic is divided by, instead of a number added. |
| `detectionRange` | Inches added to the unit's detection range, so `3` lets it be detected from 3" further away. |

A change to the attacks an enemy unit makes or takes is a `combat` effect, not part of this block.

**`targeting`**: limits on which enemy models can target the units of a rule, as a list of entries. `to` is the rule's `unit`, the unit its model is leading (`led-unit`), or `friendly` units `withinInches` that match `recipientKeywords`, the rule's own unit among them where it matches. An entry gives `onlyWithinInches`, how close an attacking model must be to target the unit with the `attacks` listed, or `detectionRange`, inches added to the unit's own detection range (`-3` makes it harder to detect), or both. `lasts` is on a [Stratagem's](#a-stratagems-own-effects) entry alone. `conditional: true` when a further condition only the summary gives applies. The Lone Operative ability is a `grants` entry, not one of these.

**`roster`**: what the rule adds to an army list's capabilities. `addsUnits` lists units it adds to the army during the battle: the `unit` by name, the `trigger` (`shooting` for a unit that makes one instead of shooting, `kill` for one made when it destroys a model) and whether one unit with the ability may use it per turn (`shared`). `movement` lists moves it always allows the units it is on, not ones it allows only under one of its options or for some of them: `advance-and-charge`, or `surge-after-enemy-shooting` for a surge move after an enemy unit's attacks destroy one of its models. Other moves a rule changes are its [`movement`](#effect-blocks) entries. `splitsUnit` is a split of one of the army's units at the start of the Declare Battle Formations step, as a Transport's rule allows: the player may pick one unit matching any of its `selectors` and split it into two units of as equal a number of models as possible, noting which models form each. One of them must start the battle embarked within the rule's unit; the other may start embarked within another TRANSPORT or be deployed on its own. `unsplitOnly` is `true` where the rule bars a unit already split. `oneHalfKeeps` names abilities only one of the two units may use during the battle, as the player notes.

**`options`**: the named options a rule has a player pick, and how many a unit can have at once. `offered` lists the kinds of option the rule offers, by their plural as printed (`Orders`, `Plagues`); the options themselves are the `option` choices of its `combat` block. `allowances` lists what the rule lets a unit have beyond the core rules' limit for a kind of option (`options`, as printed): be affected by up to `limit` different ones at once, gain `extra` more in addition to any others, or also be affected by the option named `also` whenever it is given one of that kind. `whileLeading: true` when an allowance holds only while the bearer is leading a unit. The other members say how the options are picked, and each is optional: an absent one is not recorded, and a reader limits nothing for it. Where a member names another `rule`, it names it by reference (`kind` and `id`): that rule's `combat` choices name its options, and the record's identity entry references it. Every option a member names is spelled as an `option` of that rule's `combat` choices, such as `2 - Doom`.

`selection` is on the rule that offers the options, and says how the army picks them. On a unit ability with [`offers`](rule-summaries.md), the options are the abilities it offers, which the bearer has only while they are picked: `choose` counts them, never more than it offers, the record's own `combat` choices name no options, the pick is that unit's own, and `starts` and `parts` are never given. Elsewhere the options are those of the record's own `combat` choices:

| Field | Meaning |
| --- | --- |
| `choose` | The most options the army picks at one moment. |
| `roll` | The dice alternative: `count` dice, each giving an option. `spends: true` when a rolled option is used up, as a picked one is. `duplicates` is what a double does: `rerolled`, or `no-effect` when the army keeps one option. |
| `at` | The moments a new pick opens, each a moment in `reminder`'s form with, where `firstRoundOnly` can't say it, `rounds`: the battle rounds it opens in. `read-mission-objectives` (as the Read Mission Objectives step ends), `battle-formations` and `battle-start` are moments before the first battle round. A moment opens a pick and ends an earlier one; it is never a reason to refuse a pick recorded late. |
| `repeat` | `once-per-battle` when each option can be picked once per battle, else `free`. |
| `lasts` | How long a pick holds: the `phase`, the `battle-round`, until the army's next turn (`next-own-turn`) or Command phase (`next-own-command-phase`), the `battle`, or `until-completed`, when the player says it is done. |
| `stacks` | `true` when each new pick joins the earlier ones. Absent, it takes their place. |
| `starts` | Options active from the start of the battle, before any pick. |
| `parts` | The parts a pick is made of, where a rule's options fall into separate tables, each with its own pick: the part's `name` as printed, its `options`, and how long a pick of it `lasts` where that differs from the selection's own. `choose` and `roll` apply to each part, which is chosen or rolled on its own, and a new pick of a part joins or takes the place of earlier picks of that part alone, as `stacks` says. Every option of the rule is in exactly one part. Absent, the rule's options are one part. A reader that doesn't read `parts` takes the whole `selection` as not recorded, since `choose` read over every option would refuse a legal pick. |

`extraUses` is on a rule that lets the army pick options of another `rule` again after they are used up: `count` more picks of the `options` it names, or of any of them when `options` is absent. Each entry is one shared pool for the battle. `whileArmyHas` holds selectors one of the army's units must match for the entry to count, as the army is fielded.

`picks` lists the rules whose options the rule picks outside the army's own pick:

| Field | Meaning |
| --- | --- |
| `rule` | The rule whose options it picks. |
| `to` | Who has the pick: `unit`, the rule's unit with the unit its bearer leads (for an Enhancement, the bearer's unit); `selected-friendly`, one friendly unit the rule selects; `target`, the Stratagem's own target; `units`, every unit matching `recipientKeywords`, which `units` requires and only it takes; or `army`, an army pick at the rule's own moment. Only an `army` pick uses up an option. |
| `with` | `adds` when the pick joins what the unit already has, `replaces` when it takes the place of the army's pick for that unit. Absent, none is recorded. |
| `options` | The only options it may pick. |
| `all` | `true` when it has all of `options`, or every option, with nothing to choose. |
| `notArmyPick` | `true` when it may pick any option but the one the army picked. |
| `rolled` | `true` when dice give the option. |
| `copies` | The option another unit's ability just picked: the `ability` by name, with `keywords` that unit must match. |
| `limit` | `once-per-turn`, `once-per-round` or `once-per-battle`. Absent on a Stratagem, its own `stratagem.limit` holds. |
| `lasts` | As in `selection`. Absent, none is recorded, and a reader ends the pick at no moment: records released before `lasts` existed carry picks without it whatever their text says. |

`all`, `notArmyPick`, `rolled` and `copies` exclude each other. `overrides` lists rules whose `selection` the rule replaces with its own. `restricts` lists the `only` options the `units` matching its selectors can ever have of a `rule`.

Options a rule keeps active for a unit, with no pick, are `combat` effects that `activates` them. A rule that makes every option active for a time keeps its `activates` effect, and also has a `picks` entry with `all` for who has them, for how long and how often.

**`weaponUpgradeTargets`**: references to the current wargear whose profiles the accompanying `weaponUpgrade` changes on the bearer. This block requires a typed `weaponUpgrade`; its `add` still gives the changes. Match the targets by wargear ID. Keep these links in the fact block. Package readers use an ability's identity references to wargear to tell which equipment grants the ability, so an upgrade's targets must stay out of those references.

**`combatMetadata`**: information about individual choices and effects in a record's `combat` block. `reading` and `choice` are zero-based indices into `combat.readings` and the reading's `choices`. If `branch` is `shown` or `fallback`, use the choices of that branch. Each choice address occurs at most once.

- `optionRef` names that choice in the `optionIdentity.choices` of its rule or of a menu it picks from. It gives the `rule` reference and either a local `id` or an option `record` reference, as `optionIdentity.alert` does.
- `effects` addresses the choice's effects by zero-based `index`, at most once per effect. Its `activatesOptions` identifies all options the effect activates, using the same reference shape as `optionRef`.
- An effect's `lasts` gives the endpoint of a defensive Stratagem effect, using the [shared duration vocabulary](#effect-blocks). `attacks` ends when the triggering unit finishes its attacks, `next-command-phase` at the start of either player's next Command phase, and `attack` when the specified attack ends. `{ "unresolved": "…" }` records an endpoint the card does not state or the vocabulary cannot express. The Core Rules give the usual duration for effects whose cards give none.

Readers can apply this block alongside `combat`. Older readers can still calculate the original combat choices and effects from their existing blocks.

**`effectDurationDefault`**: a Core Rule's rule for an effect whose source gives no endpoint. With `preferTriggerPeriod: true`, the effect lasts for the stated trigger period if the rule names one. A trigger moment within a phase marks when the effect begins. The `otherwise: "phase"` fallback uses the phase in which the effect was given, read from the recorded use. Which phases permit a Stratagem's use is a separate timing fact. The rule's effect conditions still determine what it applies to.

**`combatDurationDefaults`**: a Stratagem's companion fact that links to a Core Rule's `effectDurationDefault`. The block's `rule` references the Core Rule in the Stratagem's identity entry. Its `effects` lists the `reading`, optional `branch`, `choice` and `index` of each `combatMetadata` effect marked unresolved because its card gives no endpoint. Use any explicit `lasts` directly. Apply the default only to the listed effects and only with a resolved Core Rule. A reader that skips this companion block continues to see the unresolved `lasts` values.

**`combatAttackerScopes`** records whose attacks a defensive Stratagem effect can change. Each entry addresses one `combat` effect by its zero-based `reading`, optional `branch`, `choice` and `index`, as in `combatDurationDefaults`. An effect that lets a destroyed model fight uses `extraAttack`, its zero-based index in `extraAttacks`. Its scope covers the base and any alternate rolls together. Use each address once.

| `attackerScope` | Attacks covered |
| --- | --- |
| `all-attackers` | Every attacker against the defender, subject to the effect's attack filters and other terms. |
| `triggering-enemy` | The enemy unit whose action triggered the Stratagem. |
| `selected-enemy` | An enemy unit the rule has the player select. |
| `one-attack` | One attack. |
| `attacker-condition` | Attacks by units that each meet a condition, such as failing their own test. |
| `model-condition` | Attacks by models that each meet a condition, such as splitting their attacks. |
| `attack-condition` | Attacks that each meet a condition the combat reading does not test on its own. |

Use the narrowest scope. One attack takes precedence over a specific enemy unit, and a specific enemy unit takes precedence over a condition. An attacker-dependent choice in the same reading also affects its other choices: use the appropriate condition scope when a different attacker could change which choice applies. This includes alternate rolls in `extraAttacks`. Attack filters the calculator checks separately for every attack stay part of `combat`.

A missing entry or an `attackerScope` of `{ "unresolved": "…" }` leaves the scope unrecorded. Carry to another attacker only if every applicable defensive effect is `all-attackers`, the target is known to be friendly, and the same use lasts through the next step. Every applicable target branch must be complete or have a `selection-only` remainder. This companion keeps the shape of `combatMetadata` usable by earlier readers.

**`optionIdentity`**: optional identities for an ability, Enhancement or Stratagem's option facts. The fields below are independent. The existing `options` and `combat` blocks keep their labels and shapes so readers can keep reading them without this block.

- `choices` lists the menu's options as `{ "label": "…", "id": "…" }`. An option that has a catalogue record of its own uses `record: { "kind": "ability", "id": "…" }` instead of `id`. Local IDs are scoped to this menu's record. Keep an ID when its label changes, and retain earlier labels in `aliases` for saved picks. Use each option identity and each display label only once per menu. Repeated readings of the same option share its identity. The current label is the one the combat choices print unless the option is an ability the menu lists in `offers`.
- `links` lists how this rule refers to a menu. Each entry gives the menu's `rule` as a catalogue reference. `category` identifies that menu for any allowance that uses this printed category. `options` binds source labels to the menu's option IDs or records for allowances' companion options, picks, extra uses, restrictions and selection overrides. An opening option or selection part on the menu itself can use the labels in `choices` directly. `activates` binds the labels in combat effects' `activates` to that menu's option identities. Both arrays use `{ "label": "…", "id": "…" }` or `{ "label": "…", "record": { … } }`. Each label spells the source field. Keep the legacy option relations valid when labels change. A combat activation may spell its source label differently from the menu.
- `alert` gives the menu's `rule` and the option `id` or `record` that must be active on the unit for its alert. The rule's `reminder` and effect facts still give its timing and effect.
- `requiresOption` gives the menu's `rule` and the option `id` or `record` required for this record's effects. Keep a marker for the prerequisite in the existing effect block so older readers leave the effect conditional. Use `conditional: true` where the block supports it, or a `stated` combat condition with the choice off by default. Keep any other conditions beside that marker.

**`attachment`**: the units a rule lets its bearer join, as their Leader or as a support unit (`units`, by name as printed), `requiresLeader` when only a unit that already has a Leader can take it, and `substitutes`: units a Leader that can join them may join this unit instead. `role`, only beside `units`, is the role the bearer joins those units in, as an [attachment profile's](datasheet-profiles.md#conditional-attachments) roles are named: `leads`, as their Leader, which it is when `role` is left out, or `supports`, as a support unit under the [attachment rules](datasheet-profiles.md#attachment-rules). `replaces: true`, only beside `units`, says those units replace the list of units the bearer's own datasheet lets it join, rather than adding to it. `bearerKeywords`, only beside `units`, are selectors the bearer must match one of for those units to be joinable, as an upgrade that lets only an **INFANTRY** bearer join them. A datasheet's own Leader units and attachment rules, its stand-ins among them and the hosts its own wargear options give (`withWargear` and `withoutWargear`), are its [attachment profile](datasheet-profiles.md#conditional-attachments), by ID; this block holds what other rules add, such as an Enhancement, by name.

**`references`**: the rules the rule's text names, as `{ kind, id }`. They are also the record's identity references.

**`combat`**: how the rule changes attacks, in every place a rule can apply from. `null` when the rule was read and has no combat effect of its own: show it as having no effect on attacks, not as not calculated. A rule that confers an ability or aura whose own record states its combat effect leaves that effect out of its own `combat`, so the effect is counted once: the rule keeps any combat effects it has besides the grant, and is `null` only when the grant is all it does. An absent `combat` still means the rule has not been read, or states nothing the blocks type.

| Field | Meaning |
| --- | --- |
| `applies.target` | The units the rule can benefit: those matching all selectors of one of `anyOf` and none of `excluded`, every unit when absent, and none when `none` is `true`; with `attached: true`, only an Attached unit. |
| `applies.leading` | `true` when it applies while its model is leading a unit. |
| `applies.reachesAttached` | `true` when it reaches the unit its bearer is attached to. |
| `applies.selectsOther` | `true` when it selects another friendly unit to benefit. |
| `applies.recipient` | Present when the rule's effect goes to a unit it selects, with that unit's `target`. |
| `applies.orders` | Present for an army rule whose models issue Orders, with the `target` units that gain an Order's benefit. |
| `contexts` | For each context, the index of its tree in `trees`. A context the rule cannot be read in is absent: treat the rule as not calculated there. |
| `trees` | Decision trees. Node 0 is the root; a node is `{ "reading": n }` or `{ "ask": question, "yes": i, "no": j }`, which continues at node `i` or `j`. |
| `readings` | What the rule does once the questions are answered (below). |
| `optionSummaries` | Optional: a summary of each named option, by its `option` (below). |

A context is `<use>.<models>.<keywords>`:

- `use`: the rule as a unit's `own` ability; its model `leading` the unit; an `aura` from another unit; an `army` or detachment rule; or a Stratagem used for its unit's attacks in the Shooting phase (`stratagem-shooting`), the Fight phase (`stratagem-fight`) or both (`stratagem-both`).
- `models`: `one` for a lone model, `many` otherwise.
- `keywords`: `known` when the app knows the unit's keywords, `unknown` when it does not; with unknown keywords, questions about them become choices for the player.

A question is about the unit the rule applies to: `unitHas` a selector, `everyModelHas` a selector, has exactly the `keyword`, or whether the rule is a Psychic ability (`psychic`).

A reading gives the player's `choices` and the one that applies by `default`, 1-based, or 0 when none applies until the player picks one. A reading without `choices` is one whose effect cannot be calculated: report the rule as not calculated rather than estimate it. `shown` is the reading a datasheet shows, with the weapon abilities and characteristics that change no roll left in, where it differs from `choices` (`null` when nothing is shown); it can be present where `choices` are not, and is for display only. `fallback` is a coarser reading to offer where `choices` are absent, and `roles` whether the rule takes part in attacking, defending or both. With `picks`, the choices are single options of which a player applies up to `max` together, each at most once and every one's effects at once, whether the rule lets the player pick them or roll for them ("activate up to two", "roll one or two D6"); without it, one choice applies. A rule that limits its options otherwise, by a cost, states as `max` every option it lists. `picks` counts the reading's `choices`, or, where it has none, the choices it is `shown` with; it is never part of `shown` itself.

`optionSummaries` maps a named option, as a choice's `option` prints it, to that option's own summary in the summary Markdown, for a consumer to show beside the option when the player picks it. It may cover some options or all of them, and each key names an `option` a choice of the record's readings names. Its links are the record's references, as the summary's are, and it is held to the same house style. A combination is never a key: a reading with `picks` lists each single option as a choice, and each is summarised once, wherever it repeats across readings.

A choice holds `effects` that apply together while its `conditions` hold. A condition is a `kind`: `option` (the player picked the choice's `option`, a named option of the rule), `leading`, `charged`, `remained-stationary`, `activated` (the player used the rule; with `lasts: "phase"` its effects hold until the end of the phase it was used in, as a rule that states no duration does, so in a run of several phases they apply to one of them), `selected-target`, `selected-visible-attacker`, `set-up-as-reinforcements`, `source-destroyed-unit`, `target-in-engagement-range`, `selected-target-in-engagement-range`, `target-closest`, `target-on-objective`, `on-objective` (the rule's own unit is within range of an objective marker), `target-below-starting-strength`, `target-below-half-strength`, `target-battle-shocked`, an `enemy-status` the opposing unit has or an `own-status` the rule's unit has (`status`, in capitals), `target-tougher` (the target's Toughness is greater than the attack's Strength), a distance in `inches` (`within`, `attacker-within`, `selected-unit-within`, `selected-target-within`, `target-within`, `objective-within`), `wounds-remaining` between `min` and `max`, a `roll` (`attacks`, `roll`), `activated-at-start` of a `turn`, the `keywords` the models (`for-models`) or units (`for-units`) must match, one selector of the list, and any `excludedKeywords` they must not, `carries`: the model with the rule carries every piece of `wargear` the list names, `count` of each where it gives one (2 or more; one when left out), by the ID of a current `wargear` entry the record's identity entry references, in its final loadout, which a reader settles from the unit's loadout as `canAttach` reads it ([datasheet profiles](datasheet-profiles.md#conditional-attachments)), counting with `count` the copies one model holds (its model record's `wargear` quantities after the options it took), and leaves to the player where it does not know the loadout, or `stated`: a condition only the summary gives, with a short `label` where one can be shown. `armyWide` marks an option picked for the whole army rather than per unit, and `selected` the keyword units selected for it gain.

An effect applies to one `role`, `attacker` or `defender`, for the `attacks` it covers. Its other fields, each optional:

| Field | Meaning |
| --- | --- |
| `weaponAbility` | A weapon ability the attacks gain. |
| `weaponHas` | The effect applies only to weapons with this weapon ability. |
| `weaponLacks` | The effect applies only to weapons without this weapon ability, never one the same effect names in `weaponHas`, `weaponAbility` or `lostWeaponAbility`. |
| `lostWeaponAbility` | A weapon ability the attacks lose. With `weaponAbility` in the same effect, the one replaces the other; an effect never gives and removes the same one. |
| `weapon` | The effect applies only to this weapon, by name. |
| `excludedWeapons` | The effect applies to every weapon it otherwise covers except these, by name, as "other melee weapons" leaves out the weapon a rule named before. Never beside `weapon`. |
| `characteristic` | A weapon characteristic (`range`, `attacks`, `ballistic-skill`, `weapon-skill`, `strength`, `armour-penetration`, `damage`) changed by `add`, set to `set`, multiplied by `multiply`, or divided by `divide`, rounding up as the core rules round a halved characteristic, and `range` is in inches, at least 1 when set. For `attacks` and `damage` alone, `add` and `set` can be dice (at least one die: `dice` × D`sides` + `bonus`) and `multiply` and `divide` apply. A divided characteristic that is dice divides the roll's total. `nonCumulative` when it does not stack with other changes. `per` scales a whole-number `add` with the [models counted](#models-counted). |
| `targetKeywords`, `excludedTargetKeywords` | Selectors the attack's target must match one of, or none of. |
| `attackerKeywords` | On a defender's effect only: the attacking models must match one of these selectors ("attacks made by DAEMON models"). |
| `modelKeywords`, `excludedModelKeywords` | Only models matching one of `modelKeywords`, and none of `excludedModelKeywords`, make their attacks (or have attacks allocated to them) with the effect. |
| `condition` | A comparison the attack must meet: `stronger` (Strength above the target's Toughness), `not-stronger`, `double-strength`, or `critical-wound`. |
| `ignoreHitModifiers`, `ignoreWoundModifiers`, `ignoreSkillModifiers` | Modifiers to the roll or skill are ignored. |
| `criticalHit`, `criticalWound` | The unmodified roll that scores a Critical Hit or Wound; with `…RequiresSuccess` only when the roll also succeeds. |
| `allHitsCritical` | Every hit is a Critical Hit. |
| `unmodifiedSix` | One failed `hit` or `wound` roll per phase becomes an unmodified 6. |
| `invulnerable`, `save` | An invulnerable save, or a Save characteristic, of this roll. |
| `improveSave` | The Save characteristic improves `by`, never past `best`. |
| `wounds` | A change to the Wounds characteristic of the models that gain the effect. |
| `regainWounds` | Wounds a model regains: a number or dice (`dice` × D`sides` + `bonus`). When and to which units a heal happens is the [`heals`](#effect-blocks) block's. |
| `toughness`, `targetToughness`, `targetSaveModifier` | Changes to the defender's Toughness, the target's Toughness, or the target's saving throws. |
| `damageDivisor`, `damageReduction` | Damage is divided by, or reduced by, this number. |
| `zeroDamage` | On a defender's effect only: the Damage of up to `attacks` attacks becomes 0, whatever else changes it. The number is counted in each phase, or with `per: "turn"` across every phase of a turn together. `when` is the earliest moment it can happen: `allocated` (the attack is allocated, before its saving throw), `saving-throw` (its saving throw has been made, failed or not) or `failed-save` (its saving throw has failed). An attack that allows no saving throw is covered by `allocated` alone. Where the player chooses whether to use it, the choice has the condition `activated`, with `lasts: "phase"` where its use is limited to less than one in every phase. Without `activated` it happens by itself, to the first attacks that meet `when`, except that a Stratagem covers the attack it is used on. |
| `rolls` | `hitModifier`, `woundModifier` (added to the roll), `hitReroll`, `woundReroll`, `saveReroll` (`ones` or `failed`; `saveReroll` is the defender's saving throws), `cover` (the defender has cover) and `singleRerolls` (one `hit`, `wound`, `damage` or `save` roll may be re-rolled). |
| `coverFrom` | A reference to the current core ability that gives this defender cover from ranged attacks. The record's identity entry references that core ability unless the record is the ability itself. It requires `rolls.cover: true` on that effect. For example, a rule that separately grants Stealth and gives terrain cover puts `{ "kind": "core-ability", "id": "stealth" }` on the Stealth effect alone. |
| `feelNoPain`, `psychicFeelNoPain`, `mortalFeelNoPain` | A Feel No Pain roll against all damage, psychic attacks, or mortal wounds. |
| `mortalWounds` | Mortal wounds inflicted `before` or `after` the attacks, or `outside-attacks` (at another moment, as the rule's reminder says), at most `max` in all: `rolls` dice per unit, per model when `perModel`, or per point of one of the unit's models' Toughness when `perToughness`, to the attack's target, or with `to: "triggering"` to the unit its Stratagem's `when.after` names, whose models `perModel` then counts, such as the charging unit after `enemy-declared-charge` (a Stratagem's alone, `outside-attacks` only, and whatever its `target` is), or with `to: "around-destroyed"` to every unit, friendly or enemy, within `withinInches` of the model whose destruction the Stratagem answers, its `rolls` dice rolled for each unit on its own (a Stratagem's alone, `outside-attacks` only, where its `when.after` is `friendly-destroyed`), or with `to: "each-enemy-within"` to every enemy unit within `withinInches` of the rule's unit (`outside-attacks` only), or with `to: "around-target"` to the attack's target and every other unit, friendly or enemy, within `withinInches` of it (`enemyOnly: true` when other units must be enemies), or with `to: "destroyer"` on a `defender` effect to the enemy unit whose attacks destroyed the rule's model (`outside-attacks` only), the dice of `each-enemy-within` and `around-target` rolled for each unit on its own, each mapping a result from `min` to `max` to `damage` (`dice` × D`sides` + `bonus`); `psychic` when they come from a psychic ability, and `sacrifice` for the attacker's own models destroyed first. |
| `deadlyDemise` | The Deadly Demise of the model whose destruction a Stratagem answers (`when.after` `friendly-destroyed`) is not rolled for: the player picks its result from `results`, as 1 or 6. In any rule, `min` instead is the D6 result, below 6, on which a Deadly Demise goes off: on an `attacker` effect, that of an enemy model its attacks destroy, and on a `defender` effect, that of the rule's own model. |
| `damageReroll` | Damage rolls may be re-rolled: `ones` or `any`. |
| `unitStat` | A unit characteristic (`movement`, `toughness`, `wounds`, `leadership`, `objective-control`) set to `set`, or one no roll reads (`movement`, `leadership`, `objective-control`) changed by `add`; `toughness` and `wounds` change by their own fields. A set value applies before any addition. Movement is in inches, and Leadership is the roll, so `add: -1` improves it by 1. `per` scales an `add` with the [models counted](#models-counted). |
| `ability` | A named ability the unit gains, such as Stealth. |
| `bearerOnly` | The effect is the bearer's alone: only the attacks of the model with the rule, or attacks allocated to it, gain it, not the rest of a unit it leads. |
| `activates` | Named options of the unit's other rules this makes active together. |

On a defender's effect, the weapon fields (`weapon`, `excludedWeapons`, `weaponHas`, `weaponLacks`, `weaponAbility`, `lostWeaponAbility`) describe the attacking weapon: a defender's save with `weaponHas: "PSYCHIC"` applies only against Psychic Attacks. A Feel No Pain against Psychic Attacks is `psychicFeelNoPain`, never `feelNoPain` with `weaponHas: "PSYCHIC"`.

#### Models counted

`per` on a `characteristic` or `unitStat` makes its `add` apply once for every `models` models (rounding down) counted `in` the `unit` the effect's models belong to (an Attached unit's every model), the models `embarked` within it, or their sum when both are listed: `{ "add": 1, "per": { "models": 5, "in": ["unit"] } }` is +1 at 5 to 9 models and +2 at 10 to 14. A flat bonus beside it is its own effect. Counting happens as the effect is applied, so a consumer that tracks casualties or embarked units counts them then; one that does not counts the unit as it starts the battle.

### Detail

`detail` is the drafted structured reading of the rule: its triggers, conditions, targets and effects as objects and lists. It is not a closed vocabulary. Within it, an object's `kind` names what the object is, such as `re-roll` or `grant-ability`, and `operation` only ever names how a value changes (`add`, `subtract`, `improve`, `worsen`, `set`). Values the typed blocks or the record's own fields carry are left out of `detail`, except where a release gave them in `detail` before a block carried them: `detail` keeps those, so a reader that reads them there still finds them.

Use `detail` to show or compare structure. Read game behaviour from the typed blocks, or from the [mechanics release](releases.md) where the rule has a mechanic record, and treat a rule without them as not calculated.

## Versioning

Version `1` grows only by adding optional blocks for a kind, and optional fields and values within a block. A reader that meets a field or value it does not know treats that block as not calculated. So a value or field an existing block gains goes only on a record whose last release had no such block, or held it as `unresolved`, and into a typed block a reader already reads only in the cases below. A `combat` block none of whose readings gives `choices` states nothing to calculate, so it counts as one no reader reads. A value or field may fill a part of a typed block that the last release marked `unresolved`, and correct what the same block says beside that part. Besides that, only the following fields may join typed blocks readers already read without a new version. They are `core` on removals, which types the ability their `ability` already names, `outsideLimit` on Heroes of Legend's CP gain, which corrects a gain the last release placed under the limit, `coverFrom` on a combat effect, and `modelIds` on `embarking` with `with: "own-unit"`. `coverFrom` identifies where one effect's cover comes from. A separate block would have to match its entries to effects by position.

`stratagem.target.side` may also be added with one of its existing values (`friendly` or `enemy`) where the source states it and the target omitted it. This applies to the target itself and to entries inside `oneOf` and `allOf`.

A strict version 1 reader that has not added `coverFrom` treats the affected record's whole `combat` block as not calculated and falls back to the summary. The `embarking` block keeps the original `models` selectors and `space` beside `modelIds`. Strict readers using the v1.15.0 schema treat the whole extended `embarking` block as not calculated and fall back to the summary. Deploy compatible Praetorium readers before publishing records with `coverFrom` or `modelIds`. Document the behavior of older readers in the first release that carries each field. A reader that does not know the value or field treats that block as not calculated and falls back to the summary. A value or field no release has used can still be renamed or removed. Otherwise, a change to the meaning or shape of an existing block, or a closed vocabulary for `detail`, is a new version. Records published before this format carry facts in an earlier, unversioned format, `catalogue-core-facts`, until their rules version's next release. Treat those like `detail`.
