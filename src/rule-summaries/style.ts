import { plain } from "./markdown.ts";
import type { AbilityData, StratagemParts } from "./summaries.ts";

/** The house style (docs/summary-style.md) covers these kinds of rule summary. */
const KINDS = new Set(["ability", "patrol-rule", "weapon-ability"]);
const STRATAGEMS = new Set(["stratagem", "core-stratagem"]);

// Phrasings the phrasebook replaces, checked outside names.
const REPLACED: [string, RegExp][] = [
  ["each-time", /\b(?:each|every) time\b/i],
  ["just-after", /\b(?:just|right|immediately) after\b/i],
  ["as-long-as", /\bas long as\b/i],
  ["may", /\bmay\b/i],
  ["allowed-to", /\bis allowed to\b/i],
  ["choose", /\b(?:choose|chooses|choosing|chose|chosen|nominates?|nominated)\b/i],
  // Being selected to shoot or fight and selecting targets are core terms.
  ["select", /\bselect(?:s|ed|ing)?\b(?! (?:to (?:shoot|fight)|(?:its |their )?targets?)\b)/i],
  ["friendly", /\bfriendly\b/i],
  ["suffers", /\bsuffer(?:s|ed|ing)?\b/i],
  ["gains", /\bgains?\b(?!\s+(?:\d|D\d|CP\b|VP\b))|\bis granted\b/i],
  ["has-the-ability", /\bha(?:s|ve) the\s+(?:\S+\s+){0,4}abilit(?:y|ies)\b/i],
  ["no-more-than", /\bno (?:more|farther|further) than \d+["″]|\d+["″] or closer\b|\bup to \d+["″] away\b/i],
  ["engaged-with", /\bengaged with\b|\bin combat with\b/i],
  ["leader-opening", /\bwhen this model leads\b|\bwhile leading a unit\b/i],
  ["while-down-to", /\bwhile down to\b/i],
  ["roll-modifier", /\broll modifier\b/i],
  ["is-the-target", /\bwhen (?:this|that|the) unit is the target\b/i],
  ["until-phase-end", /\buntil (?:the )?phase end\b/i],
  ["until-the-end-of", /\buntil the end of the (?:phase|turn|battle)\b/i],
  ["limit-in-brackets", /\(once per (?:battle|turn|phase|battle round)\b/i],
  ["inches-word", /\d+ inch(?:es)?\b/i],
  ["is-dealt", /\bis dealt\b/i],
  ["is-added-to", /\bis added to\b/i],
  ["falls-by", /\bfalls by\b/i],
  // A multiple of a value: a multiplier word before what it multiplies, or a value doubled or tripled. A dice result
  // ("a double 6") and "twice" as a count of times stay.
  ["multiple-word", /\b(?:double|triple|quadruple|twice|(?:two|three|four|five|six) times) (?:the|its|their|that|both|as)\b|\b(?:doubled|tripled|quadrupled|thrice)\b/i],
  ["next-command-phase-starts", /\buntil your (?:opponent's )?next Command phase (?:starts|begins)\b/i],
  ["phase-opens", /\bphase opens\b|\bphase is over\b|\bturn finishes\b/i],
  ["inch-sign", /″/],
  ["dash-range", /\d–\d/],
];
// A duration opening a sentence, list item, named part or Stratagem part, or straight after its usage limit, where it
// belongs after the effect.
const DURATION_FIRST =
  /(?:^|[.!?:]\s+|\n(?:- |\d+\. )?)(?:Once per (?:battle|turn|phase), )?(?:For the rest of the (?:phase|turn|battle)|Until (?:your|the end of|the start of))\b/i;
const WHEN = /^(?:(?:Your|Opponent's|Either player's) (?:(?:Command|Movement|Shooting|Charge|Fight) phase|turn)|Any phase)\b/;
// A count word opening a Target part repeats the official text's own opening; "A" and digits do not.
const TARGET_COUNT = /^(?:Up to )?(?:one|two|three|four|five|six|seven|eight|nine|ten)\b/i;
// A phase is named with whose it is in front of it ("your opponent's Fight phase", not "the Fight phase of your
// opponent's turn"), except as a kind of phase ("as if it were the Fight phase"); a phase link's text is the timing, so
// this reads the text with its links.
const PHASE = "(?:Command|Movement|Shooting|Charge|Fight)";
const WHOSE_PHASE = new RegExp(
  `(?<!\\bas\\s+(?:if|though)\\s+(?:it\\s+(?:were|was)\\s+)?(?:in\\s+)?)\\b(?:the|an?|any|either|each|every)\\s+(?:(?:opposing|enemy)\\s+)?` +
    `${PHASE}(?:(?:,\\s*(?:(?:or|and)\\s+)?|\\s+(?:or|and)\\s+)${PHASE})*\\s+phases?\\b`,
  "i",
);
const DAMAGED = /^With \d+-\d+ wounds left, /;
// A Damaged rule's id is `damaged`, or `damaged-N-M-wounds-remaining` where a datasheet has two; an ability such as
// Damaged Armour only shares the word.
const DAMAGED_ID = /^damaged(?:-\d+-\d+-wounds-remaining)?$/;

// A summary's text without its names: bold spans and link text are game terms or names.
const unnamed = (summary: string) => summary.replace(/\[[^\]]*\]\([^)]*\)/g, " ").replace(/\*\*[^*]*\*\*/g, " ");

export type StyleRecord = { kind: string; id: string; data: unknown };

/** The house-style rules a summary breaks, by name; none where it is in style or the style does not cover it. */
export function styleIssues(record: StyleRecord): string[] {
  if (!KINDS.has(record.kind)) return [];
  const data = record.data as AbilityData & { parts?: StratagemParts };
  if (typeof data.summary !== "string") return [];
  const issues: string[] = [];
  const apostrophes = (s: string) => s.replace(/’/g, "'");
  let text: string, when: string | undefined, target: string | undefined;
  try {
    text = apostrophes(plain(data.summary));
    when = data.parts && apostrophes(plain(data.parts.when));
    target = data.parts && plain(data.parts.target) && unnamed(data.parts.target).trim();
  } catch {
    return ["invalid-summary"];
  }
  if (STRATAGEMS.has(data.ruleType)) {
    if (when === undefined) issues.push("stratagem-parts");
    else if (!WHEN.test(when)) issues.push("stratagem-when");
    if (target !== undefined && TARGET_COUNT.test(target)) issues.push("stratagem-target");
  }
  if (data.ruleType === "enhancement" && !text.startsWith("Bearer: ")) issues.push("enhancement-bearer");
  if (data.ruleType === "unit-ability" && DAMAGED_ID.test(record.id.split(".").at(-1)!) && !DAMAGED.test(text)) issues.push("damaged-opening");
  // A reading's option summaries are read as the summary is, each in its own right.
  const options = Object.values((data as { facts?: { fields?: { combat?: { optionSummaries?: Record<string, string> } } } }).facts?.fields?.combat?.optionSummaries ?? {});
  for (const markdown of [data.summary, ...options]) {
    let words: string;
    try {
      words = apostrophes(plain(markdown));
    } catch {
      issues.push("invalid-summary");
      continue;
    }
    if (DURATION_FIRST.test(words)) issues.push("duration-first");
    if (WHOSE_PHASE.test(words)) issues.push("phrasing/whose-phase");
    const prose = unnamed(apostrophes(markdown));
    for (const [name, pattern] of REPLACED) if (pattern.test(prose)) issues.push(`phrasing/${name}`);
  }
  return [...new Set(issues)];
}

export type StyleReport = { checked: number; issues: Record<string, string[]> };

/** The records the style covers, and for each rule the `kind:id` of every record that breaks it. */
export function styleReport(records: StyleRecord[]): StyleReport {
  const report: StyleReport = { checked: 0, issues: {} };
  for (const record of records) {
    if (!KINDS.has(record.kind)) continue;
    report.checked++;
    for (const issue of styleIssues(record)) (report.issues[issue] ??= []).push(`${record.kind}:${record.id}`);
  }
  return report;
}
