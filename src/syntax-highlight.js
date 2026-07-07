import { escapeHtml } from "./http.js";

const LANGUAGE_ALIASES = {
  rb: "ruby",
  ruby: "ruby",
  js: "javascript",
  jsx: "javascript",
  javascript: "javascript",
  ts: "typescript",
  tsx: "typescript",
  typescript: "typescript",
  json: "json",
  bash: "shell",
  sh: "shell",
  shell: "shell",
  zsh: "shell",
  html: "html",
  xml: "html",
  erb: "html",
  css: "css",
};

const TOKEN_PATTERNS = {
  ruby: /(?<comment>#.*$)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<keyword>\b(?:BEGIN|END|alias|and|begin|break|case|class|def|defined\?|do|else|elsif|end|ensure|false|for|if|in|module|next|nil|not|or|private|protected|public|redo|require|rescue|retry|return|self|super|then|true|undef|unless|until|when|while|yield)\b)|(?<number>\b\d+(?:\.\d+)?\b)/gm,
  javascript: /(?<comment>\/\/.*$|\/\*[\s\S]*?\*\/)|(?<string>`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<keyword>\b(?:async|await|break|case|catch|class|const|continue|default|delete|do|else|export|extends|false|finally|for|from|function|if|import|in|instanceof|let|new|null|return|super|switch|this|throw|true|try|typeof|undefined|var|void|while|yield)\b)|(?<number>\b\d+(?:\.\d+)?\b)/gm,
  typescript: /(?<comment>\/\/.*$|\/\*[\s\S]*?\*\/)|(?<string>`(?:\\.|[^`\\])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<keyword>\b(?:abstract|any|as|async|await|boolean|break|case|catch|class|const|continue|default|delete|do|else|enum|export|extends|false|finally|for|from|function|if|implements|import|in|instanceof|interface|let|module|namespace|new|null|number|private|protected|public|readonly|return|string|super|switch|this|throw|true|try|type|typeof|undefined|var|void|while|yield)\b)|(?<number>\b\d+(?:\.\d+)?\b)/gm,
  json: /(?<string>"(?:\\.|[^"\\])*")|(?<keyword>\b(?:true|false|null)\b)|(?<number>-?\b\d+(?:\.\d+)?\b)/g,
  shell: /(?<comment>#.*$)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<keyword>\b(?:awk|cat|cd|curl|do|done|echo|else|export|fi|for|grep|if|mkdir|node|npm|printf|rg|sed|then|while|zrok)\b)|(?<number>\b\d+(?:\.\d+)?\b)/gm,
  html: /(?<comment><!--[\s\S]*?-->)|(?<keyword><\/?[A-Za-z][^>]*>)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')/g,
  css: /(?<comment>\/\*[\s\S]*?\*\/)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<keyword>\b(?:align-items|background|border|box-shadow|color|display|font|font-family|font-size|gap|grid|height|justify-content|line-height|margin|padding|position|width)\b)|(?<number>-?\b\d+(?:\.\d+)?(?:px|rem|em|%|vh|vw)?\b)/gm,
};

export function normalizeHighlightLanguage(language) {
  const key = String(language || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]/g, "");
  return LANGUAGE_ALIASES[key] || "";
}

function tokenClass(groups = {}) {
  if (groups.comment) return "comment";
  if (groups.string) return "string";
  if (groups.keyword) return "keyword";
  if (groups.number) return "number";
  return "";
}

export function highlightCode(code, language) {
  const source = String(code || "");
  const normalized = normalizeHighlightLanguage(language);
  const pattern = TOKEN_PATTERNS[normalized];
  if (!pattern) return escapeHtml(source);

  pattern.lastIndex = 0;
  let out = "";
  let last = 0;
  for (const match of source.matchAll(pattern)) {
    const index = match.index ?? 0;
    if (index < last) continue;
    out += escapeHtml(source.slice(last, index));
    const cls = tokenClass(match.groups);
    const token = escapeHtml(match[0]);
    out += cls ? `<span class="hl-token hl-${cls}">${token}</span>` : token;
    last = index + match[0].length;
  }
  out += escapeHtml(source.slice(last));
  return out;
}
