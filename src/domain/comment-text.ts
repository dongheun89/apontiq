const INNERMOST_DETAILS = /<details\b[^>]*>((?:(?!<details\b)[\s\S])*?)<\/details>/gi;
const AGENT_PROMPT_REGION = /<!--\s*ai-agent-prompt:start\s*-->[\s\S]*?<!--\s*ai-agent-prompt:end\s*-->/gi;
/** Summaries of the `<details>` blocks where bots keep a code suggestion ("Committable suggestion", "Suggested fix"). */
const SUGGESTION_SUMMARY = /committable suggestion|suggested (?:fix|change)|sugest[aã]o/i;
/** Markdown image (`![P1 Badge](https://img.shields.io/...)`), with the blanks after it. */
const MARKDOWN_IMAGE = /!\[[^\]]*\]\([^)]*\)[ \t]*/g;
/** A `<sub>` left with nothing inside once its image is gone; nested ones go in the next pass. */
const EMPTY_SUB = /<sub\b[^>]*>\s*<\/sub>[ \t]*/gi;
const HTML_COMMENT = /<!--[\s\S]*?-->/g;
const SUGGESTION_FENCE = /^[ \t]*```(?:suggestion|diff)[^\n]*\n[\s\S]*?\n[ \t]*```[ \t]*$/gm;

/**
 * `text` without any match of `pattern`, removed until none is left: a single
 * pass turns `<!-<!-- x -->- y -->` into `<!-- y -->`.
 */
export function removeAll(text: string, pattern: RegExp): string {
  let previous: string;
  do {
    previous = text;
    text = text.replace(pattern, "");
  } while (text !== previous);
  return text;
}

export interface CleanOptions {
  /**
   * Keep the fenced `suggestion`/`diff` code of a `<details>` block whose
   * summary names a code suggestion, and nothing else of the block. Agent
   * prompts and metadata blocks are dropped either way.
   */
  keepSuggestions?: boolean;
}

function summaryOf(inner: string): string {
  const match = inner.match(/<summary\b[^>]*>([\s\S]*?)<\/summary>/i);
  return removeAll(match?.[1] ?? "", /<[^>]*>/g).trim();
}

function suggestionsIn(inner: string): string {
  const body = inner.replace(/<summary\b[^>]*>[\s\S]*?<\/summary>/i, "");
  const fences = body.match(SUGGESTION_FENCE) ?? [];
  return fences.length > 0 ? `\n\n${fences.join("\n\n")}\n\n` : "";
}

/**
 * Text of a review comment, for every reader (classifier, status, preflight,
 * resolve): without hidden HTML comments, badge images or `<details>` blocks
 * (where bots keep agent prompts, committable suggestions and metadata), with
 * whitespace normalized, and cut at `limit` without leaving a code fence open.
 * Only `keepSuggestions` lets a code suggestion through.
 */
/**
 * One pass of every removal of `cleanCommentText`. A removal can join the
 * pieces around it into something an earlier removal takes out
 * (`<!-<details>x</details>- y -->`), so the caller repeats it until the
 * text stops changing.
 */
function stripMarkup(text: string, options: CleanOptions): string {
  text = removeAll(text, HTML_COMMENT);
  let previous: string;
  do {
    previous = text;
    text = text.replace(INNERMOST_DETAILS, (_block, inner: string) =>
      options.keepSuggestions && SUGGESTION_SUMMARY.test(summaryOf(inner)) ? suggestionsIn(inner) : "",
    );
  } while (text !== previous);
  text = text
    .replace(/<picture\b[^>]*>[\s\S]*?<\/picture>[ \t]*/gi, "")
    .replace(/<img\b[^>]*>[ \t]*/gi, "")
    .replace(MARKDOWN_IMAGE, "");
  return removeAll(text, EMPTY_SUB);
}

/**
 * Text of a review comment, for every reader (classifier, status, preflight,
 * resolve): without hidden HTML comments, badge images or `<details>` blocks
 * (where bots keep agent prompts, committable suggestions and metadata), with
 * whitespace normalized, and cut at `limit` without leaving a code fence open.
 * Only `keepSuggestions` lets a code suggestion through.
 */
export function cleanCommentText(body: string, limit: number, options: CleanOptions = {}): string {
  let text = body.replace(AGENT_PROMPT_REGION, "");
  let previous: string;
  do {
    previous = text;
    text = stripMarkup(text, options);
  } while (text !== previous);
  text = text
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= limit) return text;
  const cut = `${text.slice(0, limit)} […]`;
  const fences = cut.match(/^\s*```/gm)?.length ?? 0;
  return fences % 2 === 1 ? `${cut}\n\`\`\`` : cut;
}

export const LINE_BREAKS = /\r\n|[\n\r\v\f\u0085\u2028\u2029]/;

/**
 * Comment text laid out for a prompt that is built from line-start markers
 * (`### id:`, `C (…):`, `R (…):`): every line is indented, so no line of a
 * comment can start at column zero and pass for a marker of the prompt.
 */
export function indentCommentText(text: string): string {
  return text
    .split(LINE_BREAKS)
    .map((line) => `    ${line}`.trimEnd())
    .join("\n");
}
