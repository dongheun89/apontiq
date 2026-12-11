/** A Regra do time as it entered the history: one bullet, numbered item or paragraph added by a commit. */
export interface TeamRule {
  text: string;
  /** Path of the rules file, relative to the repository root. */
  file: string;
  /** Short SHA of the commit that added the rule. */
  sha: string;
  addedAt: string;
  removedAt: string | null;
  removedSha: string | null;
  /** The removal came from deleting the whole rules file, not from editing the rule. */
  fileDeleted: boolean;
}

export interface ClassifiedTeamRule extends TeamRule {
  /** Theme the rule tries to prevent; null when it is not a rule about code or is still unclassified. */
  theme: string | null;
  newLabel: string | null;
  classified: boolean;
}

/** Rules still in force that are linked to `theme`, oldest first. */
export function rulesForTheme<T extends ClassifiedTeamRule>(rules: readonly T[], theme: string): T[] {
  return rules.filter((rule) => rule.theme === theme && rule.removedAt === null);
}

/** The rule was in force at some point of [since, until]: added before the end and not removed before the start. */
export function activeInWindow(rule: Pick<TeamRule, "addedAt" | "removedAt">, since: Date, until: Date): boolean {
  return Date.parse(rule.addedAt) < until.getTime() && (rule.removedAt === null || Date.parse(rule.removedAt) >= since.getTime());
}

/** A classified thread placed in time: when its opening comment was written. */
export interface DatedTheme {
  at: string;
  theme: string;
}

export interface WindowShare {
  /** Classified threads in the window. */
  threads: number;
  /** Of those, threads with the rule's theme. */
  themeThreads: number;
  share: number;
}

export interface RuleEffect {
  /** Length of each window; both have the same length and stay inside the scan window. */
  windowDays: number;
  before: WindowShare;
  after: WindowShare;
  /** Both windows have at least the minimum number of classified threads. */
  enoughData: boolean;
}

export const EFFECT_WINDOW_DAYS = 60;
export const EFFECT_MIN_THREADS = 20;

const DAY_MS = 24 * 60 * 60 * 1000;

function windowShare(threads: readonly DatedTheme[], theme: string, from: number, to: number): WindowShare {
  const inWindow = threads.filter((thread) => {
    const at = Date.parse(thread.at);
    return at >= from && at < to;
  });
  const themeThreads = inWindow.filter((thread) => thread.theme === theme).length;
  return { threads: inWindow.length, themeThreads, share: inWindow.length > 0 ? themeThreads / inWindow.length : 0 };
}

/**
 * Share of `theme` among classified threads in the days before the rule versus
 * the same number of days after it. Both windows shrink together to fit the scan
 * window, so a rule near either edge is compared over a shorter, equal period.
 */
export function ruleEffect(input: {
  theme: string;
  addedAt: string;
  since: string;
  until: string;
  threads: readonly DatedTheme[];
  windowDays?: number;
  minThreads?: number;
}): RuleEffect {
  const added = Date.parse(input.addedAt);
  const room = Math.min(added - Date.parse(input.since), Date.parse(input.until) - added) / DAY_MS;
  const windowDays = Math.max(0, Math.floor(Math.min(input.windowDays ?? EFFECT_WINDOW_DAYS, room)));
  const span = windowDays * DAY_MS;
  const before = windowShare(input.threads, input.theme, added - span, added);
  const after = windowShare(input.threads, input.theme, added, added + span);
  const minThreads = input.minThreads ?? EFFECT_MIN_THREADS;
  return { windowDays, before, after, enoughData: windowDays > 0 && before.threads >= minThreads && after.threads >= minThreads };
}

/**
 * Rules files read from the history, as git pathspecs. `**` also matches the
 * root, so nested CLAUDE.md/AGENTS.md files count too, and so does a rule file
 * directly in `.claude/rules/`.
 */
export const RULE_PATHSPECS: readonly string[] = [
  ":(glob)**/CLAUDE.md",
  ":(glob)**/AGENTS.md",
  ":(glob).claude/skills/**/SKILL.md",
  ":(glob).claude/rules/**/*.md",
];

/**
 * `git log` arguments whose output `extractRules` parses. Run them at the
 * repository root. The huge context shows each whole file, so a line added
 * inside an existing code fence or paragraph is read in place.
 */
export const RULE_LOG_ARGS: readonly string[] = [
  "-c",
  "core.quotePath=false",
  "log",
  "-p",
  "--reverse",
  "--no-color",
  "--no-ext-diff",
  "--no-renames",
  "--src-prefix=a/",
  "--dst-prefix=b/",
  "--unified=100000",
  "--format=commit %H %cI",
  "--",
  ...RULE_PATHSPECS,
];

const COMMIT = /^commit ([0-9a-f]{7,40}) (\S+)$/;
const DIFF = /^diff --git a\/.* b\/(.*)$/;
const BULLET = /^(?:[-*+]|\d+[.)])\s+(.*)$/;
const FENCE = /^(```|~~~)/;
const YAML_KEY = /^[a-z][\w-]*:(\s|$)/;
const MIN_BULLET_WORDS = 3;
const MIN_PROSE_WORDS = 6;
const MIN_PROSE_CHARS = 40;

/** A line of the file after the commit; `added` when the commit introduced it. */
interface NewLine {
  text: string;
  added: boolean;
}

interface FileDiff {
  file: string;
  lines: NewLine[];
  removed: string[];
  /** The commit deleted the whole file. */
  deleted: boolean;
}

interface CommitDiff {
  sha: string;
  date: string;
  files: FileDiff[];
}

interface Unit {
  text: string;
  lines: string[];
  added: boolean;
}

function words(text: string): number {
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)?.length ?? 0;
}

/** Headings, tables, rules, HTML and front matter keys say nothing on their own. */
function isNoise(trimmed: string): boolean {
  return /^#{1,6}(\s|$)/.test(trimmed) || trimmed.startsWith("|") || trimmed.startsWith("<") || /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed) || YAML_KEY.test(trimmed);
}

const RUNNERS = /^(?:\$\s+)?(?:npm|npx|pnpm|yarn|just|make|cargo|go|bundle|rails|python3?|pip3?|uv|git)\s/;

/**
 * Function words and modal verbs (pt-BR and English) that only appear in prose.
 * A line that starts with a runner but carries one of them is a rule written in
 * lowercase ("make sure the migration is reversible"), not a command.
 */
const PROSE_WORDS = new Set([
  "a", "o", "os", "as", "um", "uma", "de", "da", "do", "das", "dos", "em", "no", "na", "para", "por", "com", "sem", "que", "se",
  "não", "nunca", "sempre", "antes", "depois", "quando", "deve", "devem", "precisa", "precisam", "ser", "é", "são", "e", "ou",
  "the", "an", "to", "of", "for", "with", "without", "never", "always", "before", "after", "must", "should", "sure", "be", "is",
  "are", "when", "if", "and", "or", "not", "don't", "do",
]);

function hasProseWord(text: string): boolean {
  return text.toLowerCase().split(/[\s,.;!?()]+/).some((word) => PROSE_WORDS.has(word));
}

/** Plain text of a line with the markdown emphasis and code ticks around it removed. */
function bare(text: string): string {
  return text.replace(/^[*_`\s]+|[*_`\s]+$/g, "");
}

/**
 * Lines that sit in a rules file without being a rule: an intro ending in a
 * colon, a lone path, a lone shell command. "Rode `npm test` antes de abrir PR"
 * is a rule; "`npm test`" is not.
 */
function isNotARule(text: string): boolean {
  if (/[:：][*_`\s]*$/.test(text)) return true;
  const plain = bare(text);
  if (/^[\w@.~+*/-]+$/.test(plain) && /[/.]/.test(plain)) return true;
  if (/^`[^`]+`$/.test(text.trim())) return true;
  return RUNNERS.test(text.trim()) && !hasProseWord(text);
}

function looksLikeRule(kind: "bullet" | "prose", parts: readonly string[]): string | null {
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  const withoutLinks = text.replace(/\[([^\]]*)\]\([^)]*\)/g, "").replace(/https?:\/\/\S+/g, "");
  if (words(withoutLinks) < 2 || isNotARule(text)) return null;
  if (kind === "bullet") return words(text) >= MIN_BULLET_WORDS ? text : null;
  return words(text) >= MIN_PROSE_WORDS && text.length >= MIN_PROSE_CHARS ? text : null;
}

/**
 * Index of the first line after the front matter: the block between a `---` on
 * the first line and the next `---`. Its `paths` list in `.claude/rules/` is
 * configuration, and without this each quoted path would read as a bullet.
 */
function afterFrontMatter(lines: readonly NewLine[]): number {
  if (lines[0]?.text.trim() !== "---") return 0;
  const end = lines.findIndex((line, index) => index > 0 && line.text.trim() === "---");
  return end === -1 ? 0 : end + 1;
}

/** Splits a file into bullets and paragraphs, skipping the front matter, code fences and noise. */
function unitsOf(lines: readonly NewLine[]): Unit[] {
  const found: Unit[] = [];
  let kind: "bullet" | "prose" = "prose";
  let parts: string[] = [];
  let unitLines: string[] = [];
  let added = false;
  let inFence = false;
  const close = () => {
    const text = parts.length > 0 ? looksLikeRule(kind, parts) : null;
    if (text) found.push({ text, lines: unitLines, added });
    parts = [];
    unitLines = [];
    added = false;
  };
  for (const line of lines.slice(afterFrontMatter(lines))) {
    const trimmed = line.text.trim();
    if (FENCE.test(trimmed)) {
      close();
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (trimmed === "" || isNoise(trimmed)) {
      close();
      continue;
    }
    const content = trimmed.replace(/^>\s?/, "");
    const bullet = BULLET.exec(content);
    if (bullet || parts.length === 0) {
      close();
      kind = bullet ? "bullet" : "prose";
      parts.push(bullet ? bullet[1]! : content);
    } else {
      parts.push(content);
    }
    unitLines.push(trimmed);
    added ||= line.added;
  }
  close();
  return found;
}

function parseLog(log: string): CommitDiff[] {
  const commits: CommitDiff[] = [];
  let commit: CommitDiff | null = null;
  let file: FileDiff | null = null;
  let inHeader = false;

  for (const line of log.split("\n")) {
    const header = COMMIT.exec(line);
    if (header) {
      commit = { sha: header[1]!.slice(0, 7), date: new Date(header[2]!).toISOString(), files: [] };
      commits.push(commit);
      file = null;
      continue;
    }
    const diff = DIFF.exec(line);
    if (diff && commit) {
      file = { file: diff[1]!, lines: [], removed: [], deleted: false };
      commit.files.push(file);
      inHeader = true;
      continue;
    }
    if (!file) continue;
    if (line.startsWith("@@")) {
      // Lines between hunks are unknown; a blank line keeps units from spanning the gap.
      if (!inHeader) file.lines.push({ text: "", added: false });
      inHeader = false;
      continue;
    }
    if (inHeader) {
      if (line.startsWith("deleted file mode")) file.deleted = true;
      continue;
    }
    if (line.startsWith("+")) file.lines.push({ text: line.slice(1), added: true });
    else if (line.startsWith(" ")) file.lines.push({ text: line.slice(1), added: false });
    else if (line.startsWith("-")) file.removed.push(line.slice(1).trim());
  }
  return commits;
}

/**
 * Rules added to the rules files, from `git log` output made with `RULE_LOG_ARGS`.
 * A bullet or paragraph touched by a commit is a new rule dated by that commit,
 * and the version it replaces is marked removed. A line deleted by a later
 * commit also removes its rule; a line deleted and added in the same commit
 * (a move) does not.
 */
export function extractRules(log: string): TeamRule[] {
  const rules: TeamRule[] = [];
  // Keyed by file and text: the same rule in AGENTS.md and CLAUDE.md is two rules.
  const active = new Map<string, { rule: TeamRule; lines: Set<string> }>();
  const keyOf = (file: string, text: string) => `${file}\0${text}`;
  const remove = (key: string, commit: CommitDiff, fileDeleted = false) => {
    const entry = active.get(key)!;
    entry.rule.removedAt = commit.date;
    entry.rule.removedSha = commit.sha;
    entry.rule.fileDeleted = fileDeleted;
    active.delete(key);
  };

  for (const commit of parseLog(log)) {
    const addedLines = new Set(commit.files.flatMap((file) => file.lines.filter((line) => line.added).map((line) => line.text.trim())));
    for (const file of commit.files) {
      for (const line of file.removed) {
        if (line === "" || addedLines.has(line)) continue;
        for (const [key, entry] of active) {
          if (entry.rule.file === file.file && entry.lines.has(line)) remove(key, commit, file.deleted);
        }
      }
    }
    for (const file of commit.files) {
      for (const unit of unitsOf(file.lines)) {
        if (!unit.added || active.has(keyOf(file.file, unit.text))) continue;
        for (const [key, entry] of active) {
          if (entry.rule.file === file.file && unit.lines.some((line) => entry.lines.has(line))) remove(key, commit);
        }
        const rule: TeamRule = { text: unit.text, file: file.file, sha: commit.sha, addedAt: commit.date, removedAt: null, removedSha: null, fileDeleted: false };
        rules.push(rule);
        active.set(keyOf(file.file, unit.text), { rule, lines: new Set(unit.lines) });
      }
    }
  }
  return rules;
}
