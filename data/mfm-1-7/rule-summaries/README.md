# MFM 1.7 rule summaries

Catalogue release input for Warhammer 40,000 11th edition, MFM 1.7: the `rules-reference` and `mission-rules` categories and its mission packs. [Rule summaries](../../../docs/rule-summaries.md) defines the records and [catalogue releases](../../../docs/catalogue-releases.md) explains how to build them.

Every summary is original wording, checked against the official sources it cites. They are pre-release drafts that no person has reviewed yet.

| Category | Active entries | Records | Unresolved |
| --- | --- | --- | --- |
| `rules-reference` | 7,509 | 7,509 | 0 |
| `mission-rules` | 294 | 294 | 0 |

6,773 records cite the signed app build in force at the update's cutoff, Warhammer 40,000: The App 2.9.0, data build 1008, released 2026-12-09; 744 records that no app row carries cite only the dated Games Workshop page that prints it, and 9 records only the official rules site's page. 277 records are provisional: no official source in reach prints the rule (abilities of Crucible datasheets, printed only in the Crucible of Champions book), so they cite nothing and carry `provisional: true` until one does, naming that book as `source`. 1,473 records cite the Games Workshop PDF page that prints the rule, which is then their `source`. 10 records cite the official rules site's `Warhammer 40,000 rules, release 1.7` page, a source of its own, which is their `source` where neither a PDF page nor an app row prints the rule: the release replaces it or prints it alone. 25 records rest on a reading the sources leave open and carry an `interpretation` flag.

Typed facts follow the [rule facts](../../../docs/rule-facts.md) format: 817 Enhancements carry their eligibility and 203 awards their scoring from the app build's rows, and drafted structure is in `detail`. Effect blocks, read from each rule as the app build prints it, or a Warhammer Legends ability's PDF page: `combat` 3437, `grants` 539, `weaponAbilities` 140, `reminder` 2294, `reserves` 1, `invulnerableSave` 137, `upgradesWeapon` 23, `givenWeapon` 8, `roster` 35, `options` 92, `attachment` 133, `movement` 278, `battleShock` 92, `coreStratagems` 57, `restores` 74, `references` 4769 (5,672 records with at least one). 202 Crucible and Warhammer Legends abilities that no app row prints and no Legends page is read for have their blocks too. A record whose rule none of these prints has none; treat what its summary describes as not calculated.

The `rosters`, `profiles` and `points` categories hold the update's datasheets, built from the app build: 1,063 units with roster definitions (1,318 wargear options), 1,125 stat lines and 5,185 weapon profiles, and the `mfm-1-7` points snapshot of 1,062 units, 256 Detachments and 817 Enhancements. Datasheets are modelled once, not once per Space Marine chapter; each unit lists the entry IDs saved rosters hold for it as `aliases`. Each Detachment outside Combat Patrol lists, in `stratagems` and `enhancements`, the rule summary IDs of the cards the app build gives it. The 27 Combat Patrol Detachments that the Combat Patrol pack's primaries name have records with their name and faction only. 30 factions list, in `armyRules`, the rule summary IDs of the army rules the app build prints for them, Strategic Commander on 20 and Super-heavy Walker on 2 among them; the other 8 have no army rule of their own in the app build and list none: Imperial Fists, Iron Hands, Raven Guard, Salamanders, Ultramarines, White Scars, `aeldari-2` and Unaligned Forces. A Space Marine chapter's list can be shorter than another's: Dark Angels lists only Combat Doctrines, as the app build prints. Every chapter also plays the army rules its parent lists. 817 listed Enhancements have an `enhancement` definition of who may take it and how often, from its rule facts. 340 Warhammer Legends datasheets the app does not carry come from Games Workshop's Legends PDFs, with their profiles and, in the `mfm-1-7-legends` snapshot, the costs of 330 of them from the Munitorum Field Manual's Legends section. 328 Legends datasheets have roster definitions typed from the PDF's composition, equipment and wargear options, and their weapon profiles name that wargear. 97 Crucible or promotional datasheets the app does not carry have roster definitions, stat lines, weapon profiles and Leader targets, each naming the publication that prints the datasheet as `source`; 12 Legends datasheets whose PDF states no loadout in typed form have a roster definition; and the `mfm-1-7-extra` and `mfm-1-7-extra-mfm` snapshots price those datasheets and 7 Legends datasheets the Field Manual's Legends section does not. The `mfm-1-7-legends-site` snapshot prices the Grey Knights Servitors, which neither the app nor the Field Manual's Legends section prices, as the official rules site's release 1.7 Legends view prints it. Each of these roster definitions was checked, for each choice together with the choices it changes, to accept exactly the loadouts the datasheet allows, and every weapon profile names wargear it fields.  A characteristic another of these units' choices changes is a gap, except on the Inspiring Devotee, Militant Commander, Kinhost Commander, Living Ancestor, Champion of the Chapter, Librarius Adept, Venerable Battle-Brother, Cohort Commander, Magos, Craftworld Warleader, Plague Lord, Plague Sorcerer, Dynastic Conqueror, Soul Forge Tyrant, Crucible Exalted Champion, Sorcerous Champion, Archtormentor, Flesh Crafter, Champion of Excess, Excruciator, Flawless Champion, Brayherd Chieftain, Brayherd Shaman, Magister, Node Organism, Hyperscientist, Skyrunner, Bloodcult Champion, Butcherlord, Daemonic Herald, Daemonic Charioteer, Immortal Champion and Tri-lobe Vectors, whose stat lines give the printed value while the rule each such choice gives states the change. The Immortal Champion has an Infernal cannon and Hellforged weapons for each Patron Specialism, each with that god's profiles, and each god's options offer only its own.

The `mission-packs` category holds the [mission pack](../../../docs/mission-packs.md) Chapter Approved 2026-2027, built from the app build's mission tables: 5 force dispositions, 6 deployments, 45 layouts, 25 primary missions, 18 secondary cards and 6 twists. Award criteria and twist effects are the summaries above. Each member lists its app ID, in the catalogue's alias form, as `aliases`.

The `mission-packs` category holds the [mission pack](../../../docs/mission-packs.md) Combat Patrol, built from the app build's mission tables: 0 force dispositions, 3 deployments, 3 layouts, 27 primary missions, 0 secondary cards and 0 twists. Award criteria and twist effects are the summaries above. Each member lists its app ID, in the catalogue's alias form, as `aliases`.

The `combat-patrols` category holds the [Combat Patrols](../../../docs/combat-patrols.md) the app build prints: 27 patrols of 118 units, each with its models, loadouts, stat lines, keywords and core abilities, and the names of its Enhancements and Stratagems. 2 values of their datasheets are gaps: `adeptus-custodes.aquilan-talon.aquilan-talon-shield-captain leads: no-target`, `necrons.amonhotekhs-guard.overlord-amonhotekh baseSize: no-source`.

The `terrain` category holds the [terrain records](../../../docs/terrain.md) of 45 layouts of Chapter Approved 2026-2027, each with its deployment map; and 3 layouts of Combat Patrol, each with its deployment map; and King of the Colosseum 1.0 and King of the Colosseum 2.0, a format no mission pack here lists, each naming the deployment map it is played with. Their positions and outlines are measured from the publisher's maps, which each record's `provenance` names.

FAQs also name 26 publications, an identity entry of the retained `publications` category.

## Base sizes

1,091 stat lines take the base size the app build prints and 82 stat lines the one Games Workshop's Base Size Guide (in the Event Companion) prints, cited in `baseSizeSource`: where the app prints none or none the format types, where the guide in force sizes a stat line differently, and for a Warhammer Legends datasheet, whose PDF prints none, from the newest guide dated before the cutoff that lists it. For 12 units the guide says which model takes which of the sizes the app lists. For 1 unit the guide sizes some models apart from the one size the app prints for all, which the guide gives the rest.

Where the app and the guide in force differ, the guide's size is published (22 stat lines):

- `adeptus-custodes.caladius-grav-tank`: app 150x95mm oval, guide 170x109mm oval
- `adeptus-custodes.coronus-grav-carrier`: app 150x95mm oval, guide 170x109mm oval
- `aeldari.yvraine`: app 74x42mm oval, guide 75x42mm oval
- `astra-militarum.attilan-rough-riders`: app 60x35mm oval, guide 60x35.5mm oval
- `astra-militarum.cadian-recon-squad`: app 28mm, guide 28.5mm
- `astra-militarum.krieg-command-squad`: app 25mm, guide 32mm
- `blood-angels.commander-dante`: app 40mm, guide 50mm
- `chaos-space-marines.red-corsairs-raiders`: app 32mm, guide 40mm
- `chaos-space-marines.red-corsairs-reave-captain`: app 40mm, guide 32mm
- `grey-knights.brotherhood-techmarine`: app 40mm, guide 32mm
- `orks.blitza-bommer`: app 120mm, guide 120x92mm oval
- `orks.burna-bommer`: app 120mm, guide 120x92mm oval
- `orks.dakkajet`: app 120mm, guide 120x92mm oval
- `orks.deffkoptas`: app 75mm, guide 75x42mm oval
- `orks.nobz`: app 40mm, guide 32mm
- `orks.rukkatrukk-squigbuggies`: app 150mm, guide 150x95mm oval
- `orks.squighog-boyz`: app 75mm or 90x52.5mm oval, guide 75x42mm oval
- `orks.warboss`: app 50mm, guide 40mm or 50mm
- `orks.weirdboy`: app 50mm, guide 40mm or 50mm
- `space-marines.captain-in-terminator-armour`: app 40mm, guide 50mm
- `space-marines.chaplain-in-terminator-armour`: app 50mm, guide 40mm
- `space-marines.chaplain-with-jump-pack`: app 40mm, guide 32mm or 40mm

### VS Data's own base sizes (366)

No official source in reach prints a base size for these datasheets, so their stat lines take VS Data's own, with no `baseSizeSource`.

- `adepta-sororitas.battle-sanctum`
- `adepta-sororitas.celestian-sacresant-aveline`
- `adepta-sororitas.crusaders`
- `adepta-sororitas.death-cult-assassins`
- `adepta-sororitas.inspiring-devotee`
- `adepta-sororitas.militant-commander`
- `adepta-sororitas.reliquant-knight`
- `adepta-sororitas.repressor`
- `adeptus-mechanicus.cohort-commander`
- `adeptus-mechanicus.ironstrider-alpha`
- `adeptus-mechanicus.magos`
- `adeptus-mechanicus.secutarii-hoplites`
- `adeptus-mechanicus.secutarii-peltasts`
- `aeldari-2.amallyn-shadowguide`
- `aeldari-2.autarch-skyrunner`
- `aeldari-2.bonesinger`
- `aeldari-2.cobra`
- `aeldari-2.corsair-cloud-dancer-band`
- `aeldari-2.corsair-reaver-band`
- `aeldari-2.craftworld-warleader`
- `aeldari-2.firestorm`
- `aeldari-2.ghost-warrior`
- `aeldari-2.hornet`
- `aeldari-2.illic-nightspear`
- `aeldari-2.irillyth`
- `aeldari-2.karandras`
- `aeldari-2.lynx`
- `aeldari-2.nightwing`
- `aeldari-2.phoenix`
- `aeldari-2.scorpion`
- `aeldari-2.shadow-spectres`
- `aeldari-2.skathach-wraithknight`
- `aeldari-2.skyrunner`
- `aeldari-2.vampire-hunter`
- `aeldari-2.vampire-raider`
- `aeldari-2.warp-hunter`
- `aeldari-2.wasp-assault-walker`
- `aeldari-2.webway-gate`
- `aeldari-2.wraithseer`
- `astra-militarum.aquila-lander`
- `astra-militarum.arkurian-stormhammer`
- `astra-militarum.armageddon-pattern-medusa`
- `astra-militarum.arvus-lighter`
- `astra-militarum.atlas-recovery-vehicle`
- `astra-militarum.augmented-bone-ead`
- `astra-militarum.carnodon`
- `astra-militarum.centaur-light-carrier`
- `astra-militarum.ciaphas-cain`
- `astra-militarum.colossus`
- `astra-militarum.crassus`
- `astra-militarum.death-korps-grenadier-squad`
- `astra-militarum.death-rider-commissar`
- `astra-militarum.dominus-armoured-siege-bombard`
- `astra-militarum.earthshaker-carriage-battery`
- `astra-militarum.earthshaker-platform`
- `astra-militarum.elysian-drop-sentinel`
- `astra-militarum.elysian-sniper-squad`
- `astra-militarum.front-line-commander`
- `astra-militarum.gorgon-heavy-transport`
- `astra-militarum.griffon-mortar-carrier`
- `astra-militarum.hades-breaching-drill`
- `astra-militarum.heavy-mortar-team`
- `astra-militarum.heavy-quad-launcher-team`
- `astra-militarum.hells-last`
- `astra-militarum.hydra-platform`
- `astra-militarum.iron-hand-straken`
- `astra-militarum.macharius`
- `astra-militarum.macharius-omega`
- `astra-militarum.macharius-vanquisher`
- `astra-militarum.macharius-vulcan`
- `astra-militarum.malcador`
- `astra-militarum.malcador-annihilator`
- `astra-militarum.malcador-defender`
- `astra-militarum.malcador-infernus`
- `astra-militarum.manticore-platform`
- `astra-militarum.marauder-bomber`
- `astra-militarum.marauder-destroyer`
- `astra-militarum.medusa-carriage-battery`
- `astra-militarum.minotaur`
- `astra-militarum.mukaali-riders`
- `astra-militarum.munitorum-servitors`
- `astra-militarum.praetor`
- `astra-militarum.provisionally-prepared`
- `astra-militarum.quartermaster-cadre-squad`
- `astra-militarum.rapier-laser-destroyer-battery`
- `astra-militarum.regimental-attaches`
- `astra-militarum.rein-and-raus`
- `astra-militarum.sabre-weapons-battery`
- `astra-militarum.salamander-command-vehicle`
- `astra-militarum.salamander-scout-vehicle`
- `astra-militarum.sentinel-commander`
- `astra-militarum.sentinel-powerlifter`
- `astra-militarum.sergeant-harker`
- `astra-militarum.storm-chimera`
- `astra-militarum.stormblade`
- `astra-militarum.stygies-destroyer-tank-hunter`
- `astra-militarum.tarantula-battery`
- `astra-militarum.tauros-assault-vehicle`
- `astra-militarum.tauros-venator`
- `astra-militarum.trojan-support-vehicle`
- `astra-militarum.valdor`
- `astra-militarum.valkyrie-sky-talon`
- `astra-militarum.vendetta-gunship`
- `astra-militarum.voss-pattern-lightning`
- `astra-militarum.vulture-gunship`
- `blood-angels.brother-corbulo`
- `blood-angels.captain-tycho`
- `blood-angels.death-company-dreadnought-with-magna-grapple`
- `blood-angels.death-company-marines-with-boltguns`
- `blood-angels.death-company-marines-with-boltguns-and-jump-packs`
- `blood-angels.furioso-dreadnought`
- `blood-angels.gabriel-seth`
- `blood-angels.librarian-dreadnought`
- `blood-angels.sanguinary-priest-with-jump-pack`
- `blood-angels.tycho-the-lost`
- `chaos-daemons.aetaosraukeres`
- `chaos-daemons.anggrath-the-unbound`
- `chaos-daemons.daemonic-charioteer`
- `chaos-daemons.daemonic-herald`
- `chaos-daemons.exalted-seeker-chariot`
- `chaos-daemons.furies`
- `chaos-daemons.giant-chaos-spawn`
- `chaos-daemons.herald-of-slaanesh-on-steed-of-slaanesh`
- `chaos-daemons.immortal-champion`
- `chaos-daemons.plague-toads`
- `chaos-daemons.pox-riders`
- `chaos-daemons.scabeiathrax-the-bloated`
- `chaos-daemons.seeker-chariot`
- `chaos-daemons.spined-chaos-beast`
- `chaos-daemons.zarakynel`
- `chaos-space-marines.blood-slaughterer`
- `chaos-space-marines.chaos-deimos-predator`
- `chaos-space-marines.chaos-lord-on-bike`
- `chaos-space-marines.chaos-lord-on-disc-of-tzeentch`
- `chaos-space-marines.chaos-lord-on-juggernaut`
- `chaos-space-marines.chaos-lord-on-palanquin-of-nurgle`
- `chaos-space-marines.chaos-lord-on-steed-of-slaanesh`
- `chaos-space-marines.chaos-thunderhawk`
- `chaos-space-marines.cultist-mob-with-firearms`
- `chaos-space-marines.decimator`
- `chaos-space-marines.dreadclaw-drop-pod`
- `chaos-space-marines.exalted-champion`
- `chaos-space-marines.exalted-champion-2`
- `chaos-space-marines.gellerpox-infected`
- `chaos-space-marines.greater-blight-drone`
- `chaos-space-marines.greater-brass-scorpion`
- `chaos-space-marines.hell-blade`
- `chaos-space-marines.hell-talon`
- `chaos-space-marines.kharybdis-assault-claw`
- `chaos-space-marines.kytan-ravager`
- `chaos-space-marines.mutoid-vermin`
- `chaos-space-marines.negavolt-cultists`
- `chaos-space-marines.renegade-enforcer`
- `chaos-space-marines.renegade-heavy-weapons-squad`
- `chaos-space-marines.renegade-ogryn-beast-handler`
- `chaos-space-marines.renegade-ogryn-brutes`
- `chaos-space-marines.renegade-plague-ogryns`
- `chaos-space-marines.rogue-psyker`
- `chaos-space-marines.sorcerer-on-bike`
- `chaos-space-marines.sorcerer-on-disc-of-tzeentch`
- `chaos-space-marines.sorcerer-on-palanquin-of-nurgle`
- `chaos-space-marines.sorcerer-on-steed-of-slaanesh`
- `chaos-space-marines.sorcerous-champion`
- `chaos-space-marines.soul-forge-tyrant`
- `dark-angels.deathwing-command-squad`
- `dark-angels.deathwing-strikemaster`
- `dark-angels.ravenwing-talonmaster`
- `death-guard.death-guard-chaos-lord`
- `death-guard.death-guard-chaos-lord-in-terminator-armour`
- `death-guard.death-guard-cultists`
- `death-guard.death-guard-possessed`
- `death-guard.death-guard-sorcerer-in-terminator-armour`
- `death-guard.plague-lord`
- `death-guard.plague-sorcerer`
- `death-guard.tri-lobe-vectors`
- `drukhari.archtormentor`
- `drukhari.flesh-crafter`
- `drukhari.raven-strike-fighter`
- `drukhari.reaper`
- `drukhari.tantalus`
- `emperors-children.champion-of-excess`
- `emperors-children.excruciator`
- `emperors-children.flawless-champion`
- `genestealer-cults.cult-guerrilla`
- `genestealer-cults.cult-insurrectionist`
- `genestealer-cults.tectonic-fragdrill`
- `genestealer-cults.voice-of-the-patriarch`
- `grey-knights.champion-of-titan`
- `grey-knights.dreadknight-champion`
- `grey-knights.grey-knights-dreadnought`
- `grey-knights.grey-knights-relic-razorback`
- `grey-knights.venerable-daemon-slayer`
- `imperial-agents.daemonhost`
- `imperial-agents.deathwatch-agent`
- `imperial-agents.inquisitor-eisenhorn`
- `imperial-agents.inquisitor-in-terminator-armour`
- `imperial-agents.inquisitor-karamazov`
- `imperial-agents.inquisitor-ostromandeus`
- `imperial-agents.janus-draik`
- `imperial-agents.jokaero-weaponsmith`
- `imperial-agents.kill-team-cassius`
- `imperial-agents.martial-agent`
- `imperial-agents.neyam-shai-murad`
- `imperial-agents.proteus-kill-team`
- `imperial-agents.ur-025`
- `imperial-agents.veteran-bike-squad`
- `leagues-of-votann.kinhost-commander`
- `leagues-of-votann.living-ancestor`
- `leagues-of-votann.steeljack-elder`
- `necrons.anrakyr-the-traveller`
- `necrons.canoptek-acanthrites`
- `necrons.canoptek-tomb-sentinel`
- `necrons.canoptek-tomb-stalker`
- `necrons.dynastic-conqueror`
- `necrons.gauss-pylon`
- `necrons.hyperscientist`
- `necrons.lord`
- `necrons.nemesor-zahndrekh`
- `necrons.night-shroud`
- `necrons.sentry-pylon`
- `necrons.tesseract-ark`
- `necrons.tomb-citadel-walls`
- `necrons.vargard-obyron`
- `orks.da-red-gobbos-a-bomb-inable-snowman`
- `orks.da-red-gobbos-tinboy`
- `orks.hordeboss`
- `orks.mekboy-workshop`
- `orks.upstart-gretchin`
- `orks.warphead`
- `space-marines.ancient-on-bike`
- `space-marines.apothecary-on-bike`
- `space-marines.assault-squad`
- `space-marines.assault-squad-with-jump-packs`
- `space-marines.astartes-servitors`
- `space-marines.attack-bike-squad`
- `space-marines.bike-squad`
- `space-marines.caestus-assault-ram`
- `space-marines.carab-culln-the-risen`
- `space-marines.champion-of-the-chapter`
- `space-marines.chaplain-cassius`
- `space-marines.chaplain-kastiel`
- `space-marines.chaplain-venerable-dreadnought`
- `space-marines.command-squad`
- `space-marines.company-champion-on-bike`
- `space-marines.company-veterans-on-bikes`
- `space-marines.deathstorm-drop-pod`
- `space-marines.deimos-predator`
- `space-marines.deredeo-dreadnought`
- `space-marines.dreadnought-drop-pod`
- `space-marines.fellblade`
- `space-marines.ferren-areios`
- `space-marines.fire-raptor-gunship`
- `space-marines.hunter`
- `space-marines.imperial-space-marine`
- `space-marines.ironclad-dreadnought`
- `space-marines.javelin-attack-speeder`
- `space-marines.judiciar-xacharus`
- `space-marines.land-raider-achilles`
- `space-marines.land-raider-helios`
- `space-marines.land-raider-prometheus`
- `space-marines.land-raider-proteus`
- `space-marines.land-speeder-storm`
- `space-marines.land-speeder-tempest`
- `space-marines.land-speeder-tornado`
- `space-marines.land-speeder-typhoon`
- `space-marines.leviathan-dreadnought`
- `space-marines.librarian-on-bike`
- `space-marines.librarian-with-jump-pack`
- `space-marines.librarius-adept`
- `space-marines.mortis-dreadnought`
- `space-marines.primaris-company-champion`
- `space-marines.relic-contemptor-dreadnought`
- `space-marines.relic-terminator-squad`
- `space-marines.scout-sniper-squad`
- `space-marines.sergeant-chronus`
- `space-marines.sergeant-telion`
- `space-marines.sicaran-arcus`
- `space-marines.sicaran-omega`
- `space-marines.sicaran-punisher`
- `space-marines.sicaran-venator`
- `space-marines.sokar-pattern-stormbird`
- `space-marines.spartan`
- `space-marines.stalker`
- `space-marines.storm-eagle-gunship`
- `space-marines.techmarine-on-bike`
- `space-marines.terminus-ultra`
- `space-marines.thunderfire-cannon`
- `space-marines.thunderhawk-transporter`
- `space-marines.tyrannic-war-veterans`
- `space-marines.venerable-battle-brother`
- `space-marines.vindicator-laser-destroyer`
- `space-marines.whirlwind-scorpius`
- `space-marines.xiphon-interceptor`
- `space-wolves.canis-wolfborn`
- `space-wolves.cyberwolf`
- `space-wolves.harald-deathwolf`
- `space-wolves.hounds-of-morkai`
- `space-wolves.krom-dragongaze`
- `space-wolves.logan-grimnar-on-stormrider`
- `space-wolves.long-fangs`
- `space-wolves.lukas-the-trickster`
- `space-wolves.skyclaws`
- `space-wolves.stormfang-gunship`
- `space-wolves.stormwolf`
- `space-wolves.wolf-guard`
- `space-wolves.wolf-guard-battle-leader-in-terminator-armour`
- `space-wolves.wolf-guard-battle-leader-on-thunderwolf`
- `space-wolves.wolf-guard-pack-leader`
- `space-wolves.wolf-guard-pack-leader-in-terminator-armour`
- `space-wolves.wolf-guard-pack-leader-with-jump-pack`
- `space-wolves.wolf-lord-on-thunderwolf`
- `tau-empire.aunshi`
- `tau-empire.aunva`
- `tau-empire.barracuda`
- `tau-empire.battlesuit-veteran`
- `tau-empire.commander-in-crisis-battlesuit`
- `tau-empire.crisis-battlesuits`
- `tau-empire.drone-sentry-turret`
- `tau-empire.great-knarloc`
- `tau-empire.heavy-gun-drones`
- `tau-empire.kinband-champion`
- `tau-empire.knarloc-riders`
- `tau-empire.longstrike`
- `tau-empire.orca-dropship`
- `tau-empire.remora-stealth-drones`
- `tau-empire.remote-sensor-tower`
- `tau-empire.rvarna-battlesuit`
- `tau-empire.shasnel`
- `tau-empire.shaso-ralai`
- `tau-empire.tactical-drones`
- `tau-empire.tetras`
- `tau-empire.tx42-piranha`
- `tau-empire.xv9-hazard-battlesuits`
- `tau-empire.yvahra-battlesuit`
- `thousand-sons.brayherd-chieftain`
- `thousand-sons.brayherd-shaman`
- `thousand-sons.magister`
- `tyranids.barbed-hierodule`
- `tyranids.dimachaeron`
- `tyranids.malanthrope`
- `tyranids.node-organism`
- `tyranids.scythed-hierodule`
- `tyranids.sky-slasher-swarms`
- `unaligned-forces.aegis-defence-line-with-weapon-emplacement`
- `unaligned-forces.ambull`
- `unaligned-forces.bastion`
- `unaligned-forces.castellum-stronghold`
- `unaligned-forces.firestorm-redoubt`
- `unaligned-forces.fortress-of-redemption`
- `unaligned-forces.guardian-drone`
- `unaligned-forces.imperial-fortress-walls`
- `unaligned-forces.macro-cannon-aquila-strongpoint`
- `unaligned-forces.plasma-obliterator`
- `unaligned-forces.primaris-redoubt`
- `unaligned-forces.skyshield-landing-pad`
- `unaligned-forces.spindle-drones`
- `unaligned-forces.the-archivist`
- `unaligned-forces.vengeance-weapon-battery`
- `unaligned-forces.void-shield-generator`
- `unaligned-forces.vortex-missile-strongpoint`
- `unaligned-forces.wall-of-martyrs-bunker`
- `unaligned-forces.wall-of-martyrs-defence-emplacement`
- `unaligned-forces.wall-of-martyrs-defence-line`
- `world-eaters.bloodcult-champion`
- `world-eaters.butcherlord`
- `world-eaters.eight-blessed-lord`

### No base size: Warhammer Legends datasheets no guide lists (23)

No official source in reach prints their base size, so their stat lines carry a `no-source` gap.

- `adeptus-mechanicus.x-101`
- `chaos-daemons.tormentbringer-on-exalted-seeker-chariot`
- `orks.attack-fighta`
- `orks.big-gunz`
- `orks.big-mek-on-warbike`
- `orks.big-mek-with-kustom-force-field`
- `orks.chinork-warkopta`
- `orks.da-red-gobbo`
- `orks.deff-rolla-battle-fortress`
- `orks.deffkoptas-with-big-shootas`
- `orks.fighta-bommer`
- `orks.grot-bomm-launcha`
- `orks.grotmas-gitz`
- `orks.kannonwagon`
- `orks.kill-krusha`
- `orks.mega-dread`
- `orks.meka-dread`
- `orks.nobz-on-warbikes`
- `orks.painboy-on-warbike`
- `orks.skorchas`
- `orks.squiggoth`
- `orks.ufthak-blackhawk`
- `space-marines.captain-on-bike-legends`

### No base size: datasheets neither the app nor the guide in force sizes (4)

The app build prints no base size and the guide dated before the cutoff does not list them, so their stat lines carry a `no-source` gap.

- `imperial-agents.enthroned-agent`
- `necrons.triarchal-overseer`
- `tyranids.macro-organism`
- `tyranids.prime-organism`

### Guide rows no stat line takes a size from (27)

Each row of the Base Size Guide in force that sizes no stat line of this release, with the reviewed reason. A row that is neither read nor listed here stops the conversion.

- ADEPTUS CUSTODES, Agamatus Custodians (75x42mm Oval Base): Names the Gyrfalcon Jetbike Sodality by its model, the Agamatus Custodians, which the app prints at the same 75x42mm oval.
- ADEPTUS CUSTODES, Aquilon Custodians (50mm): Names both Aquilon Terminators sheets (with Solarite Power Talons, with Solarite Power Gauntlets) by their model; the app prints the same 50mm for each.
- ADEPTUS CUSTODES, Custodian Guard with Adrasite and Pyrithite Spears (40mm): Names both Custodian Guard Sodality loadout sheets (with Adrasite Spears, with Pyrithite Spears) in one row; the app prints the same 40mm for each.
- ADEPTUS CUSTODES, Venatari Custodians (40mm): Names both Venatari sheets (with Kinetic Destroyers, with Verutum Lances) by their model; the app prints the same 40mm for each.
- BLACK TEMPLARS, Land Raider Crusader (Hull): Black Templars field the Space Marines datasheet, which takes the Space Marines section's row of the same size (Hull).
- BLACK TEMPLARS, Sternguard Veteran Squad (32mm): Black Templars field the Space Marines datasheet, which takes the Space Marines section's row of the same size (32mm).
- BLACK TEMPLARS, Terminator Squad (40mm): Black Templars field the Space Marines datasheet, which takes the Space Marines section's row of the same size (40mm).
- BLOOD ANGELS, Death Company Marines with Bolt Rifles (32mm): No datasheet of that name; every Death Company Marines datasheet VS Data publishes takes 32mm, this row's size.
- ORKS, Boomdakka Snazzwagon (150x95mm Oval Base): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- ORKS, Ghazghkull Thraka (80mm): Read with the Makari row below, which names no model of the unit, so the guide's lines give no size; the app prints the same 80mm.
- ORKS, Ghazghkull Thraka: Makari (25mm): Makari is not a model of the app's Ghazghkull Thraka roster, so no stat line stands for him.
- ORKS, Gretchin (25mm): Read with the Runtherd row below, which names no model of the unit, so the guide's lines give no size; the app prints the same 25mm.
- ORKS, Gretchin: Runtherd (32mm): The Runtherd is its own datasheet in the app, not a Gretchin model, and the app prints this row's 32mm for it.
- ORKS, Kustom Boosta-blasta (150x95mm Oval Base): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- ORKS, Megatrakk Scrapjet (150x95mm Oval Base): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- ORKS, Shokkjump Dragsta (150x95mm Oval Base): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- ORKS, Wurrboy (32mm): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- SPACE MARINES, Devastator Squad (32mm): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- SPACE MARINES, Eradicator Squad (40mm): Names the Eradicator Squad with melta rifles, which the app prints at the same 40mm; the heavy bolter sheet takes its own row.
- SPACE MARINES, Lieutenant in Reiver Armour (40mm): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- SPACE MARINES, Marneus Calgar in Armour of Antilochus (50mm): Names VS Data's Marneus Calgar, a single model, by his armour; the app prints the same 50mm.
- SPACE MARINES, Pedro Kantor (32mm): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- SPACE MARINES, Suppressor Squad (40mm): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- SPACE MARINES, Tactical Squad (32mm): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- SPACE MARINES, Uriel Ventris (40mm): No such datasheet: neither the app build nor a Warhammer Legends PDF prints it, so VS Data publishes none.
- T’AU EMPIRE, The Twin Lance: MV15 Gun Drone (32mm): Sizes the MV15 Gun Drone token, not a model: both riders start with the drone, so the riders keep the row above's 60mm and no stat line takes 32mm.
- WORLD EATERS, Terminator Squad (40mm): Names the World Eaters' Chaos Terminators by another name; the app prints the same 40mm.

## Retired

37 FAQs superseded by newer publisher documents before the cutoff:

- `faq` `codex-adepta-sororitas.errata.hallowed-martyrs-detachment-divine-intervention-stratagem-effect`, replaced by Adepta Sororitas Faction Pack: Version 1.4, page 13
- `faq` `codex-adeptus-mechanicus.errata.skitarii-hunter-cohort-detachment`, replaced by no named source
- `faq` `codex-adeptus-mechanicus.errata.onager-dunecrawler`, replaced by Adeptus Mechanicus Faction Pack: Version 1.4, page 18
- `faq` `codex-aeldari.errata.devoted-of-ynnead-detachment-strength-from-death-detachment`, replaced by Aeldari Faction Pack: Version 1.5, page 30
- `faq` `codex-aeldari.errata.wave-serpent-transport`, replaced by Aeldari Faction Pack: Version 1.5, page 32
- `faq` `codex-aeldari.errata.yvraine-herald-of-ynnead-ability`, replaced by no named source
- `faq` `codex-aeldari.errata.ynnari-incubi-melee-weapons-demiklaives-single-blade`, replaced by no named source
- `faq` `codex-astra-militarum.errata.recon-element-detachment-masters-of-camouflage-detachment-rule`, replaced by Astra Militarum Faction Pack: Version 1.4, page 23
- `faq` `codex-chaos-knights.errata.iconoclast-fiefdom-detachment-preserve-the-idols-stratagem-target`, replaced by Chaos Knights Faction Pack: Version 1.2, page 4
- `faq` `codex-chaos-knights.errata.harbingers-of-dread-darkness-dread-ability`, replaced by no named source
- `faq` `codex-chaos-knights.errata.lords-of-dread-detachment-claimed-for-the-dark`, replaced by no named source
- `faq` `codex-chaos-knights.errata.knight-abominant-volkite-combustor-weapon`, replaced by Chaos Knights Faction Pack: Version 1.2, page 25
- `faq` `codex-emperors-children.errata.slaaneshs-chosen-detachment-refusal-to-be-outdone-stratagem`, replaced by Emperor’s Children Faction Pack: Version 1.3, page 9
- `faq` `codex-genestealer-cults.errata.host-of-ascension-detachment-primed-and-readied-stratagem`, replaced by no named source
- `faq` `codex-genestealer-cults.errata.nexos-abilities-battlefield-analysis`, replaced by no named source
- `faq` `codex-necrons.errata.army-rules-reanimation-protocols-army-rule`, replaced by no named source
- `faq` `codex-necrons.errata.ophydian-destroyers-tunnelling-horrors-ability-2`, replaced by Necrons Faction Pack: Version 1.3, page 30
- `faq` `codex-necrons.errata.transcendent-ctan-transdimensional-displacement-ability-2`, replaced by no named source
- `faq` `codex-necrons.faq.reactive-subroutines`, replaced by no named source
- `faq` `codex-tyranids.errata.the-swarmlord-abilities-malign-presence`, replaced by Tyranids Faction Pack: Version 1.3, page 20
- `faq` `codex-tyranids.errata.untrammelled-ferocity-stratagem-effect`, replaced by no named source
- `faq` `codex-tyranids.errata.exocrine-ranged-weapons-bio-plasmic-cannon`, replaced by no named source
- `faq` `codex-tyranids.errata.hive-tyrant-winged-hive-tyrant-will-of-the`, replaced by no named source
- `faq` `codex-tyranids.errata.venomthropes-foul-spores-ability`, replaced by no named source
- `faq` `codex-world-eaters.errata.chaos-rhino-meet-any-challenge-ability`, replaced by no named source
- `faq` `core-rules.errata.18-05-change-to-emergency-disembark-move`, replaced by no named source
- `faq` `imperial-armour-grey-knights.errata.grey-knights-thunderhawk-gunship`, replaced by Grey Knights Faction Pack: Version 1.2, page 7; Grey Knights Faction Pack: Version 1.2, page 8
- `faq` `index-chaos-daemons.errata.feculent-gnarlmaw-screamers-skull-altar-keywords`, replaced by Chaos Daemons Faction Pack: Version 1.2, page 61; Chaos Daemons Faction Pack: Version 1.2, page 87; Chaos Daemons Faction Pack: Version 1.2, page 37
- `faq` `codex-orks.faq.codex-orks-3`, replaced by no named source
- `faq` `codex-chaos-space-marines.faq.soul-link`, replaced by no named source
- `faq` `codex-chaos-space-marines.faq.soul-link-2`, replaced by no named source
- `faq` `codex-chaos-space-marines.faq.soul-link-3`, replaced by no named source
- `faq` `codex-chaos-space-marines.faq.soul-link-4`, replaced by no named source
- `faq` `codex-chaos-space-marines.faq.soul-link-5`, replaced by no named source
- `faq` `codex-chaos-space-marines.faq.when-i-replace-the`, replaced by no named source
- `faq` `codex-chaos-space-marines.errata.abaddon-the-despoiler-dark-destiny-ability`, replaced by no named source
- `faq` `codex-necrons.faq.cryptothralls`, replaced by no named source

61 rule entries replaced by the record that now gives the rule:

- `ability` `adepta-sororitas.canoness.sacred-command`, replaced by `adepta-sororitas.canoness.tactical-leader`
- `ability` `adepta-sororitas.canoness-with-jump-pack.sacred-command`, replaced by `adepta-sororitas.canoness-with-jump-pack.tactical-leader`
- `ability` `adepta-sororitas.junith-eruita.fiery-conviction`, replaced by `adepta-sororitas.junith-eruita.tactical-leader`
- `ability` `adeptus-custodes.aleya.daughter-of-the-abyss`, replaced by `adeptus-custodes.daughters-of-the-abyss`
- `ability` `aeldari.autarch.path-of-command`, replaced by `aeldari.autarch.tactical-leader`
- `ability` `aeldari.autarch-wayleaper.path-of-command`, replaced by `aeldari.autarch-wayleaper.tactical-leader`
- `ability` `aeldari.eldrad-ulthran.diviner-of-futures`, replaced by `aeldari.eldrad-ulthran.tactical-leader`
- `ability` `aeldari.wraithknight.point-blank-devastation`, replaced by `aeldari.wraithknight.relentless-fusillade`
- `ability` `aeldari.ynnari-archon.reborn-mastermind`, replaced by `aeldari.ynnari-archon.tactical-leader`
- `ability` `imperial-agents.inquisitor.power-of-the-rosette`, replaced by `imperial-agents.inquisitor.tactical-leader`
- `ability` `imperial-agents.inquisitor-coteaz.spy-network`, replaced by `imperial-agents.inquisitor-coteaz.tactical-leader`
- `ability` `astra-militarum.commissar-yarrick.hero-of-hades-hive`, replaced by `astra-militarum.commissar-yarrick.counterstrategist`, `astra-militarum.commissar-yarrick.decisive-command`, `astra-militarum.commissar-yarrick.inspiring-hero-aura`
- `ability` `astra-militarum.lord-solar-leontus.the-lord-solar`, replaced by `astra-militarum.lord-solar-leontus.tactical-leader`
- `ability` `astra-militarum.ursula-creed.tactical-genius`, replaced by `astra-militarum.ursula-creed.tactical-leader`
- `ability` `chaos-space-marines.abaddon-the-despoiler.dark-destiny`, replaced by `chaos-space-marines.abaddon-the-despoiler.tactical-leader`
- `ability` `chaos-space-marines.chaos-lord.lord-of-chaos`, replaced by `chaos-space-marines.chaos-lord.tactical-leader`
- `ability` `chaos-space-marines.chaos-lord-in-terminator-armour.lord-of-chaos`, replaced by `chaos-space-marines.chaos-lord-in-terminator-armour.tactical-leader`
- `ability` `chaos-space-marines.chaos-lord-with-jump-pack.lord-of-chaos`, replaced by `chaos-space-marines.chaos-lord-with-jump-pack.tactical-leader`
- `ability` `chaos-daemons.kairos-fateweaver.one-head-looks-forward`, replaced by `chaos-daemons.kairos-fateweaver.tactical-leader`, `thousand-sons.kairos-fateweaver.one-head-looks-forward`
- `ability` `death-guard.daemon-prince-of-nurgle.fevered-strategist`, replaced by `death-guard.daemon-prince-of-nurgle.tactical-leader`
- `ability` `drukhari.tools-of-torment.salting-the-wound`, replaced by `drukhari.tools-of-torment.sacrificial-sloughskin`
- `ability` `drukhari.exhibition-of-slaughter.acrobatic-display`, replaced by `drukhari.exhibition-of-slaughter.archdisruptor-darts`
- `ability` `drukhari.exhibition-of-slaughter.periapt-of-torments`, replaced by `drukhari.exhibition-of-slaughter.prelude-performer`
- `ability` `drukhari.archon.devious-mastermind`, replaced by `drukhari.archon.tactical-leader`
- `ability` `grey-knights.grand-master.warrior-strategist`, replaced by `grey-knights.grand-master.tactical-leader`
- `ability` `grey-knights.grand-master-in-nemesis-dreadknight.warrior-strategist`, replaced by `grey-knights.grand-master-in-nemesis-dreadknight.tactical-leader`
- `ability` `genestealer-cults.nexos.battlefield-analysis`, replaced by `genestealer-cults.nexos.tactical-leader`
- `ability` `imperial-knights.canis-rex.legendary-freeblade`, replaced by `imperial-knights.canis-rex.tactical-leader`
- `ability` `necrons.imotekh-the-stormlord.grand-strategist`, replaced by `necrons.imotekh-the-stormlord.tactical-leader`
- `ability` `necrons.overlord.my-will-be-done`, replaced by `necrons.overlord.tactical-leader`
- `ability` `necrons.overlord-with-translocation-shroud.my-will-be-done`, replaced by `necrons.overlord-with-translocation-shroud.tactical-leader`
- `ability` `tau-empire.commander-farsight.puretides-teachings`, replaced by `tau-empire.commander-farsight.tactical-leader`
- `ability` `tau-empire.kroot-war-shaper.war-leader`, replaced by `tau-empire.kroot-war-shaper.tactical-leader`
- `ability` `tyranids.crusher-stampede.massive-impact`, replaced by `tyranids.crusher-stampede.subdermal-cysts`
- `ability` `tyranids.crusher-stampede.null-nodules`, replaced by `tyranids.crusher-stampede.enhanced-senses`
- `ability` `tyranids.hive-tyrant.will-of-the-hive-mind`, replaced by `tyranids.hive-tyrant.tactical-leader`
- `ability` `tyranids.the-swarmlord.hive-commander`, replaced by `tyranids.the-swarmlord.tactical-leader`
- `ability` `tyranids.winged-hive-tyrant.will-of-the-hive-mind`, replaced by `tyranids.winged-hive-tyrant.tactical-leader`
- `ability` `leagues-of-votann.uthar-the-destined.grim-efficiency`, replaced by `leagues-of-votann.uthar-the-destined.tactical-leader`
- `ability` `world-eaters.daemon-prince-of-khorne.direct-the-slaughter`, replaced by `world-eaters.daemon-prince-of-khorne.tactical-leader`
- `ability` `chaos-space-marines.pactbound-zealots.khorne`, replaced by `chaos-space-marines.pactbound-zealots.marks-of-chaos`
- `ability` `chaos-space-marines.pactbound-zealots.tzeentch`, replaced by `chaos-space-marines.pactbound-zealots.marks-of-chaos`
- `ability` `chaos-space-marines.pactbound-zealots.nurgle`, replaced by `chaos-space-marines.pactbound-zealots.marks-of-chaos`
- `ability` `chaos-space-marines.pactbound-zealots.slaanesh`, replaced by `chaos-space-marines.pactbound-zealots.marks-of-chaos`
- `faq` `codex-adeptus-mechanicus.errata.skitarii-hunter-cohort-detachment`, replaced by `codex-adeptus-mechanicus.errata.skitarii-hunter-cohort-detachment-stealth-optimisation-detachment-rule`
- `faq` `codex-aeldari.errata.yvraine-herald-of-ynnead-ability`, replaced by `codex-aeldari.errata.yvraine-herald-of-ynnead-ability-2`
- `faq` `codex-aeldari.errata.ynnari-incubi-melee-weapons-demiklaives-single-blade`, replaced by `codex-aeldari.errata.ynnari-incubi-weapon-updates`
- `faq` `codex-chaos-knights.errata.harbingers-of-dread-darkness-dread-ability`, replaced by `codex-chaos-knights.errata.harbingers-of-dread-army-rule-dread-abilities`
- `faq` `codex-chaos-knights.errata.lords-of-dread-detachment-claimed-for-the-dark`, replaced by `codex-chaos-knights.errata.lords-of-dread-detachment-claimed-for-the-dark-2`
- `faq` `codex-genestealer-cults.errata.host-of-ascension-detachment-primed-and-readied-stratagem`, replaced by `codex-genestealer-cults.errata.host-of-ascension-detachment-primed-and-readied-stratagem-2`
- `faq` `codex-genestealer-cults.errata.nexos-abilities-battlefield-analysis`, replaced by `codex-genestealer-cults.errata.genestealer-cult-nexos-battlefield-analysis-ability`
- `faq` `codex-necrons.errata.army-rules-reanimation-protocols-army-rule`, replaced by `codex-necrons.errata.reanimation-protocols-army-rule`
- `faq` `codex-necrons.errata.transcendent-ctan-transdimensional-displacement-ability-2`, replaced by `codex-necrons.errata.transcendent-ctan-transdimensional-displacement-ability`
- `faq` `codex-necrons.faq.reactive-subroutines`, replaced by `codex-necrons.faq.codex-necrons-2`
- `faq` `codex-tyranids.errata.untrammelled-ferocity-stratagem-effect`, replaced by `codex-tyranids.errata.crusher-stampede-detachment-untrammelled-ferocity-stratagem`
- `faq` `codex-tyranids.errata.exocrine-ranged-weapons-bio-plasmic-cannon`, replaced by `codex-tyranids.errata.exocrine-weapon-updates`
- `faq` `codex-tyranids.errata.hive-tyrant-winged-hive-tyrant-will-of-the`, replaced by `codex-tyranids.errata.tyranids-hive-tyrant-winged-hive-tyrant-will-of`
- `faq` `codex-tyranids.errata.venomthropes-foul-spores-ability`, replaced by `codex-tyranids.errata.venomthropes-foul-spores-datasheet-ability`
- `faq` `codex-world-eaters.errata.chaos-rhino-meet-any-challenge-ability`, replaced by `codex-world-eaters.errata.meet-any-challenge`
- `faq` `core-rules.errata.18-05-change-to-emergency-disembark-move`, replaced by `core-rules.errata.18-05-emergency-disembark-move-while-moving-update`
- `faq` `codex-orks.faq.codex-orks-3`, replaced by `codex-orks.errata.grot-shields`

## Unresolved

Active entries without a record, by reason. An entry with several reasons is listed under each.

### The Enhancement's rule is not drafted yet (54)

- `patrol-rule` `adepta-sororitas.sanctuary-guardians.divine-miracle`
- `patrol-rule` `adepta-sororitas.sanctuary-guardians.righteous-fervour`
- `patrol-rule` `adeptus-custodes.aquilan-talon.coronal-plate`
- `patrol-rule` `adeptus-custodes.aquilan-talon.goldenwrath-upgrade`
- `patrol-rule` `adeptus-custodes.aquilan-wing.eagles-pinions-upgrade`
- `patrol-rule` `adeptus-custodes.aquilan-wing.will-of-auramite`
- `patrol-rule` `adeptus-custodes.tristraens-gilded-blades.comrades-in-wrath`
- `patrol-rule` `adeptus-custodes.tristraens-gilded-blades.shattering-charge`
- `patrol-rule` `adeptus-mechanicus.purge-corps-deltic-9.empowered-mechanisms`
- `patrol-rule` `adeptus-mechanicus.purge-corps-deltic-9.miniaturised-autosimulacra`
- `patrol-rule` `aeldari.kygharils-protectors.guided-jump`
- `patrol-rule` `aeldari.kygharils-protectors.seers-hand`
- `patrol-rule` `astra-militarum.draydens-lance.call-up-the-reserves`
- `patrol-rule` `astra-militarum.draydens-lance.draydens-drill`
- `patrol-rule` `black-templars.vow-sworn-of-vedrenn.divine-endurance`
- `patrol-rule` `black-templars.vow-sworn-of-vedrenn.divine-protection`
- `patrol-rule` `blood-angels.sanguinary-spearhead.masterful-fighter`
- `patrol-rule` `blood-angels.sanguinary-spearhead.overwhelming-charge`
- `patrol-rule` `chaos-space-marines.zarkans-daemonkin.infernal-infusion`
- `patrol-rule` `chaos-space-marines.zarkans-daemonkin.prey-on-the-weak`
- `patrol-rule` `dark-angels.the-vengeful-brethren.dutiful-defenders`
- `patrol-rule` `dark-angels.the-vengeful-brethren.supreme-combatant`
- `patrol-rule` `death-guard.maggot-lords.bountiful-regeneration`
- `patrol-rule` `death-guard.maggot-lords.noisome-veil`
- `patrol-rule` `drukhari.coven-of-agonies.superior-soulcraft`
- `patrol-rule` `drukhari.coven-of-agonies.toxin-laced-blades`
- `patrol-rule` `emperors-children.callous-blades.invigorating-agonies`
- `patrol-rule` `emperors-children.callous-blades.martial-perfection`
- `patrol-rule` `genestealer-cults.claw-of-ascension.heavy-munitions`
- `patrol-rule` `genestealer-cults.claw-of-ascension.practiced-eye`
- `patrol-rule` `grey-knights.crowes-sanctifiers.purifying-force`
- `patrol-rule` `grey-knights.crowes-sanctifiers.sanctified-auspexes`
- `patrol-rule` `imperial-agents.inquisitors-hand.killer-reflexes`
- `patrol-rule` `imperial-agents.inquisitors-hand.sanctic-slayers`
- `patrol-rule` `leagues-of-votann.bane-slayers-bulwark.brokhyr-barrage`
- `patrol-rule` `leagues-of-votann.bane-slayers-bulwark.indomitable-exemplar`
- `patrol-rule` `necrons.amonhotekhs-guard.metalline-might`
- `patrol-rule` `necrons.amonhotekhs-guard.unblemished-legions`
- `patrol-rule` `orks.ardmob.extra-platin`
- `patrol-rule` `orks.ardmob.rallying-war-cry`
- `patrol-rule` `space-marines.assault-force.battle-line-veterans`
- `patrol-rule` `space-marines.assault-force.blade-masters`
- `patrol-rule` `space-wolves.askars-wolfpack.aggressive-response`
- `patrol-rule` `space-wolves.askars-wolfpack.lone-hunter`
- `patrol-rule` `tau-empire.sudden-dawn-cadre.earth-caste-modifications`
- `patrol-rule` `tau-empire.sudden-dawn-cadre.proximity-scanners`
- `patrol-rule` `thousand-sons.prism-of-zadophon.foresight-of-the-changer`
- `patrol-rule` `thousand-sons.prism-of-zadophon.warp-tainted-shells`
- `patrol-rule` `tyranids.assault-brood.cerebral-parasites`
- `patrol-rule` `tyranids.assault-brood.hive-champions-upgrade`
- `patrol-rule` `tyranids.the-vardenghast-swarm.adapted-organism`
- `patrol-rule` `tyranids.the-vardenghast-swarm.psychoclastic-overload`
- `patrol-rule` `world-eaters.frenzied-reavers.bane-of-the-craven`
- `patrol-rule` `world-eaters.frenzied-reavers.fearsome-presence`

### A wargear named by other records that has no record of its own (1)

- `wargear` `imperial-agents.neural-shredder`

## Wargear options left out

Options a source gives that are not stated: from the app build, structures the roster format cannot express exactly; from a Legends PDF (marked so), option text not of a typed form. `checkRoster` refuses them rather than accept a choice the source forbids.

- chaos-space-marines allies that take the roster's faction keyword in place of their own
