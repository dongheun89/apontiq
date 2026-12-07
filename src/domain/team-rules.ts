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
 * root, so nested CLAUDE.md/AGENTS.md files count too.
 */
export const RULE_PATHSPECS: readonly string[] = [
  ":(glob)**/CLAUDE.md",
  ":(glob)**/AGENTS.md",
  ":(glob).claude/skills/**/SKILL.md",
];

/**
 * `git log` arguments whose output `extractRules` parses. Run them at the
 * repository root. The huge context shows each whole file, so a line added
 * inside an existing code fence or paragraph is read in place.
 */
export const RULE_LOG_ARGS: readonly string[] = [
  "log",
  "-p",
  "--reverse",
  "--no-color",
  "--no-ext-diff",
  "--no-renames",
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

function looksLikeRule(kind: "bullet" | "prose", parts: readonly string[]): string | null {
  const text = parts.join(" ").replace(/\s+/g, " ").trim();
  const withoutLinks = text.replace(/\[([^\]]*)\]\([^)]*\)/g, "").replace(/https?:\/\/\S+/g, "");
  if (words(withoutLinks) < 2) return null;
  if (kind === "bullet") return words(text) >= MIN_BULLET_WORDS ? text : null;
  return words(text) >= MIN_PROSE_WORDS && text.length >= MIN_PROSE_CHARS ? text : null;
}

/** Splits a file into bullets and paragraphs, skipping code fences and noise. */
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
  for (const line of lines) {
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
      file = { file: diff[1]!, lines: [], removed: [] };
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
    if (inHeader) continue;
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
  const active = new Map<string, { rule: TeamRule; lines: Set<string> }>();
  const remove = (text: string, commit: CommitDiff) => {
    const entry = active.get(text)!;
    entry.rule.removedAt = commit.date;
    entry.rule.removedSha = commit.sha;
    active.delete(text);
  };

  for (const commit of parseLog(log)) {
    const addedLines = new Set(commit.files.flatMap((file) => file.lines.filter((line) => line.added).map((line) => line.text.trim())));
    for (const file of commit.files) {
      for (const line of file.removed) {
        if (line === "" || addedLines.has(line)) continue;
        for (const [text, entry] of active) {
          if (entry.rule.file === file.file && entry.lines.has(line)) remove(text, commit);
        }
      }
    }
    for (const file of commit.files) {
      for (const unit of unitsOf(file.lines)) {
        if (!unit.added || active.has(unit.text)) continue;
        for (const [text, entry] of active) {
          if (entry.rule.file === file.file && unit.lines.some((line) => entry.lines.has(line))) remove(text, commit);
        }
        const rule: TeamRule = { text: unit.text, file: file.file, sha: commit.sha, addedAt: commit.date, removedAt: null, removedSha: null };
        rules.push(rule);
        active.set(unit.text, { rule, lines: new Set(unit.lines) });
      }
    }
  }
  return rules;
}
