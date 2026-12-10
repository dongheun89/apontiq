import { LINE_BREAKS } from "../domain/comment-text.ts";
import type { Messages } from "../i18n/en.ts";
import { messagesFor, type Language } from "../i18n/language.ts";
import type { ResolveBrief, ResolveItem, ResolveThread } from "./resolve.ts";

type Text = Messages["resolve"]["brief"];

function where(path: string, entry: ResolveThread, t: Text): string {
  const line = entry.line ?? entry.originalLine;
  const place = line === null ? path : `${path}:${line}`;
  return `\`${place}\`${entry.line === null ? t.outdated : ""}`;
}

/** Comment text goes in as the reviewer wrote it, in any language: only quoted, line by line. */
function thread(path: string, entry: ResolveThread, t: Text): string[] {
  const quoted = entry.comment ? entry.comment.split(LINE_BREAKS).map((line) => (line ? `  > ${line}` : "  >")) : [`  > ${t.noText}`];
  const duplicate = entry.duplicateOf === null ? "" : t.duplicateOf(entry.duplicateOf);
  return [`- [${entry.id}](${entry.url}) · ${where(path, entry, t)} · ${entry.reviewer} (${t.kind[entry.reviewerKind]})${duplicate}`, "", ...quoted, ""];
}

function item(index: number, entry: ResolveItem, t: Text): string[] {
  const label = entry.theme === null ? t.noTheme : `\`${entry.theme}\``;
  const severity = entry.severity ? t.severity(entry.severity) : "";
  const out = [`${t.item(index, entry.grave, label)}${severity}`, "", t.ids(entry.ids.length, entry.ids.map((id) => `\`${id}\``).join(", "))];
  if (entry.threads.length > 1) out.push(t.duplicateGroup(entry.threads.length));
  out.push("");
  for (const entryThread of entry.threads) out.push(...thread(entry.path, entryThread, t));
  return out;
}

function nothingToResolve(state: ResolveBrief["pullRequest"]["state"], t: Text): string | undefined {
  if (state === "MERGED") return t.merged;
  if (state === "CLOSED") return t.closed;
  return undefined;
}

/** The resolve brief in markdown, written to the dev's agent (Claude Code, Codex) that will fix the findings. */
export function renderResolveMarkdown(brief: ResolveBrief, language: Language): string {
  const t = messagesFor(language).resolve.brief;
  const { pullRequest: pr, summary } = brief;
  const out: string[] = [t.title(pr.number, pr.title), ""];
  out.push(t.byline(pr.url, brief.repo, pr.author), "");

  const note = nothingToResolve(pr.state, t);
  if (note) return [...out, note, ""].join("\n");
  if (summary.items === 0) return [...out, t.nothingPending, ""].join("\n");

  out.push(t.intro(summary.items, summary.files, summary.graves), "");
  if (brief.classifiers.length > 0) out.push(t.classifiers(brief.classifiers.join(", ")), "");

  out.push(t.whatToDo, "");
  t.instructions.forEach((text, index) => out.push(`${index + 1}. ${text}`));
  out.push("");

  let number = 0;
  let current: string | null = null;
  for (const entry of brief.items) {
    if (entry.path !== current) {
      current = entry.path;
      out.push(`## \`${entry.path}\``, "");
    }
    number += 1;
    out.push(...item(number, entry, t));
  }
  return out.join("\n").replace(/\n+$/, "\n");
}
