const INNERMOST_DETAILS = /<details\b[^>]*>(?:(?!<details\b)[\s\S])*?<\/details>/gi;

/**
 * Text of a review comment, for every reader (classifier, status, preflight,
 * resolve): without hidden HTML comments, badge images or `<details>` blocks
 * (where bots keep agent prompts, committable suggestions and metadata), with
 * whitespace normalized, and cut at `limit` without leaving a code fence open.
 */
export function cleanCommentText(body: string, limit: number): string {
  let text = body.replace(/<!--[\s\S]*?-->/g, "");
  let previous: string;
  do {
    previous = text;
    text = text.replace(INNERMOST_DETAILS, "");
  } while (text !== previous);
  text = text
    .replace(/<picture\b[^>]*>[\s\S]*?<\/picture>[ \t]*/gi, "")
    .replace(/<img\b[^>]*>[ \t]*/gi, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (text.length <= limit) return text;
  const cut = `${text.slice(0, limit)} […]`;
  const fences = cut.match(/^\s*```/gm)?.length ?? 0;
  return fences % 2 === 1 ? `${cut}\n\`\`\`` : cut;
}
