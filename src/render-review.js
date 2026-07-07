// Renderiza um review estruturado (já validado) em um documento HTML completo,
// no tema do app. Esse HTML é servido dentro do <iframe sandbox> — a prosa em
// markdown passa por marked + sanitize-html (defesa contra HTML/JS injetado).
import { marked } from "marked";
import sanitizeHtml from "sanitize-html";
import { escapeHtml } from "./http.js";
import { FINDING_STATUSES, FINDING_STATUS_LABELS, normalizeFindingStatus } from "./finding-status.js";
import { highlightCode, normalizeHighlightLanguage } from "./syntax-highlight.js";
import {
  FINDING_SEVERITIES,
  findingId,
  reviewFindingAggregates,
  reviewFindingIds,
  sortedFindings,
} from "./domain/review-findings.js";

marked.setOptions({ gfm: true, breaks: false });

const MD_SANITIZE = {
  allowedTags: [
    "p", "a", "strong", "em", "b", "i", "code", "pre", "ul", "ol", "li",
    "blockquote", "h3", "h4", "h5", "h6", "hr", "br", "del", "kbd",
    "table", "thead", "tbody", "tr", "th", "td", "span",
  ],
  allowedAttributes: { a: ["href", "title"], code: ["class"], span: ["class"], td: ["align"], th: ["align"] },
  allowedSchemes: ["http", "https", "mailto"],
  transformTags: { a: sanitizeHtml.simpleTransform("a", { rel: "noopener nofollow", target: "_blank" }) },
};

// markdown → HTML seguro (para resumo e corpo dos findings)
function md(text) {
  if (!text) return "";
  return sanitizeHtml(marked.parse(String(text)), MD_SANITIZE);
}

const SEV = {
  critical: { label: "Crítico", rank: 0 },
  high: { label: "Alto", rank: 1 },
  medium: { label: "Médio", rank: 2 },
  low: { label: "Baixo", rank: 3 },
  info: { label: "Info", rank: 4 },
};
const VERDICT = {
  approve: { label: "Aprovado", cls: "v-approve" },
  comment: { label: "Comentários", cls: "v-comment" },
  request_changes: { label: "Requer mudanças", cls: "v-changes" },
};

function fileRef(f) {
  if (!f.file) return "";
  const loc = f.lines?.length ? `${f.file}:${f.lines.join("–")}` : f.file;
  return `<div class="f-file">${escapeHtml(loc)}</div>`;
}

export { findingId, reviewFindingIds };

function suggestionBlock(s) {
  if (!s) return "";
  const normalizedLang = normalizeHighlightLanguage(s.language);
  const lang = s.language ? `<span class="lang">${escapeHtml(s.language)}</span>` : "";
  const codeBlock = (code, extraClass = "") => {
    const classes = ["code", extraClass, normalizedLang ? `language-${normalizedLang}` : ""].filter(Boolean).join(" ");
    return `<pre class="${classes}"><code>${highlightCode(code || "", s.language)}</code></pre>`;
  };
  let inner, copyText;
  if (s.before != null || s.after != null) {
    copyText = s.after || "";
    inner =
      (s.before ? codeBlock(s.before, "del") : "") +
      (s.after ? codeBlock(s.after, "ins") : "");
  } else {
    copyText = s.code || "";
    inner = codeBlock(s.code || "");
  }
  return `<div class="sugg">
    <div class="sugg-head"><span class="sugg-title">💡 Sugestão</span>${lang}<span class="grow"></span>
      <button type="button" class="copy" data-copy="${escapeHtml(copyText)}">Copiar</button></div>
    ${inner}
  </div>`;
}

function statusControl(findingIdValue, status, canEditStatus) {
  const label = FINDING_STATUS_LABELS[status] || FINDING_STATUS_LABELS.open;
  if (!canEditStatus) {
    return `<span class="status-badge status-${status}" data-status-label>${escapeHtml(label)}</span>`;
  }
  const options = FINDING_STATUSES.map(
    (s) => `<option value="${escapeHtml(s)}" ${s === status ? "selected" : ""}>${escapeHtml(FINDING_STATUS_LABELS[s])}</option>`
  ).join("");
  return `<label class="status-edit">
    <span>Status</span>
    <select class="status-select" data-finding-status="${escapeHtml(findingIdValue)}">${options}</select>
  </label>
  <span class="status-msg" data-status-msg aria-live="polite"></span>`;
}

function actorLabel(event) {
  return event?.userRole === "admin" ? "admin" : "usuário";
}

function fmtEventTime(ts) {
  if (!ts) return "";
  try {
    return new Date(Number(ts)).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "";
  }
}

function statusEventLine(event) {
  const from = normalizeFindingStatus(event?.from) || "open";
  const to = normalizeFindingStatus(event?.to) || "open";
  const time = fmtEventTime(event?.createdAt);
  const when = time ? ` · ${escapeHtml(time)}` : "";
  return `<li data-status-event>
    <span><b>${escapeHtml(FINDING_STATUS_LABELS[from])}</b> → <b>${escapeHtml(FINDING_STATUS_LABELS[to])}</b></span>
    <span class="hist-meta">por ${escapeHtml(actorLabel(event))}${when}</span>
  </li>`;
}

function statusHistoryBlock(events) {
  const recent = events.slice(-3).reverse();
  const hidden = recent.length ? "" : " hidden";
  return `<div class="status-history" data-status-history${hidden}>
    <div class="hist-title">Atividade recente</div>
    <ul>${recent.map(statusEventLine).join("")}</ul>
  </div>`;
}

function commentAuthor(comment) {
  if (comment?.userRole === "admin") return "admin";
  if (comment?.userEmail) return comment.userEmail;
  return "viewer";
}

function commentTime(ts) {
  if (!ts) return "";
  try {
    return new Date(Number(ts)).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
  } catch {
    return "";
  }
}

function commentLine(comment) {
  const when = commentTime(comment?.createdAt);
  return `<li data-comment-id="${escapeHtml(comment?.id || "")}">
    <div class="comment-meta">${escapeHtml(commentAuthor(comment))}${when ? ` · ${escapeHtml(when)}` : ""}</div>
    <div class="comment-body">${escapeHtml(comment?.body || "")}</div>
  </li>`;
}

function commentsBlock(findingIdValue, comments, canComment) {
  const emptyHidden = comments.length ? " hidden" : "";
  const form = canComment
    ? `<form class="comment-form" data-comment-form="${escapeHtml(findingIdValue)}">
        <textarea name="body" rows="2" maxlength="2000" placeholder="Adicionar comentário interno..."></textarea>
        <div class="comment-actions">
          <button type="submit" class="copy">Comentar</button>
          <span class="comment-msg" data-comment-msg aria-live="polite"></span>
        </div>
      </form>`
    : "";
  return `<div class="comments" data-comments="${escapeHtml(findingIdValue)}">
    <div class="comments-title">Discussão</div>
    <ul>${comments.map(commentLine).join("")}</ul>
    <div class="comments-empty"${emptyHidden}>Nenhum comentário ainda.</div>
    ${form}
  </div>`;
}

function facetValue(value) {
  return String(value || "").trim();
}

function countPill(label, count, extraClass = "") {
  const cls = ["count-pill", extraClass].filter(Boolean).join(" ");
  return `<span class="${cls}"><span>${escapeHtml(label)}</span><b>${count}</b></span>`;
}

function statusCountPill(status, count) {
  const label = FINDING_STATUS_LABELS[status] || status;
  return `<span class="count-pill status-${status}"><span>${escapeHtml(label)}</span><b data-progress-status-count="${escapeHtml(status)}">${count}</b></span>`;
}

function facetSummary(items, emptyText) {
  if (!items.length) return `<span class="count-empty">${escapeHtml(emptyText)}</span>`;
  return items.map(({ value, count }) => countPill(value, count)).join("");
}

function progressOverview(summary) {
  const severityItems = FINDING_SEVERITIES.map((severity) => countPill(SEV[severity].label, summary.bySeverity[severity] || 0, `sev-text-${severity}`)).join("");
  const statusItems = FINDING_STATUSES.map((status) => statusCountPill(status, summary.byStatus[status] || 0)).join("");
  return `<section class="progress" aria-label="Acompanhamento do review">
    <div class="progress-head">
      <div>
        <div class="progress-kicker">Acompanhamento</div>
        <h2>Resumo do review</h2>
      </div>
      <div class="progress-total"><b>${summary.total}</b><span>findings</span></div>
    </div>
    <div class="progress-grid">
      <div class="progress-group">
        <h3>Status</h3>
        <div class="count-list">${statusItems}</div>
      </div>
      <div class="progress-group">
        <h3>Severidade</h3>
        <div class="count-list">${severityItems}</div>
      </div>
      <div class="progress-group">
        <h3>Categoria</h3>
        <div class="count-list">${facetSummary(summary.byCategory, "Sem categoria informada")}</div>
      </div>
      <div class="progress-group">
        <h3>Arquivo</h3>
        <div class="count-list">${facetSummary(summary.byFile, "Sem arquivo informado")}</div>
      </div>
    </div>
  </section>`;
}

function findingCard(f, i, options) {
  const sev = SEV[f.severity] || SEV.info;
  const category = facetValue(f.category);
  const file = facetValue(f.file);
  const cat = category ? `<span class="cat">${escapeHtml(category)}</span>` : "";
  const search = `${f.title} ${f.category || ""} ${f.file || ""} ${f.body}`.toLowerCase();
  const id = findingId(f, i);
  const status = normalizeFindingStatus(options.findingStates[id]) || "open";
  const history = options.findingStatusHistory.filter((event) => event.findingId === id);
  const comments = options.findingComments.filter((comment) => comment.findingId === id);
  return `<article class="finding" id="${escapeHtml(id)}" data-sev="${f.severity}" data-status="${status}" data-category="${escapeHtml(category)}" data-file="${escapeHtml(file)}" data-search="${escapeHtml(search)}">
    <div class="f-head">
      <span class="sev sev-${f.severity}">${sev.label}</span>${cat}
      <span class="grow"></span>
      ${statusControl(id, status, options.canEditStatus)}
      <button type="button" class="copy link-copy" data-finding-id="${escapeHtml(id)}">Copiar link</button>
      <h2 class="f-title">${escapeHtml(f.title)}</h2>
    </div>
    ${fileRef(f)}
    <div class="f-body">${md(f.body)}</div>
    ${suggestionBlock(f.suggestion)}
    ${statusHistoryBlock(history)}
    ${commentsBlock(id, comments, options.canComment)}
  </article>`;
}

export function renderReviewDoc(data, options = {}) {
  const renderOptions = {
    findingStates: options.findingStates || {},
    findingStatusHistory: Array.isArray(options.findingStatusHistory) ? options.findingStatusHistory : [],
    findingComments: Array.isArray(options.findingComments) ? options.findingComments : [],
    canEditStatus: !!options.canEditStatus,
    canComment: !!options.canComment,
  };
  const findings = sortedFindings(data);
  const aggregates = reviewFindingAggregates(data, renderOptions.findingStates);

  const filterBtns = SEVERITIES_PRESENT(aggregates.bySeverity)
    .map((s) => `<button type="button" class="chip chip-${s}" data-sev-filter="${s}">${SEV[s].label} <b>${aggregates.bySeverity[s]}</b></button>`)
    .join("");
  const statusBtns = FINDING_STATUSES
    .map((s) => `<button type="button" class="chip status-chip status-${s}" data-status-filter="${s}">${escapeHtml(FINDING_STATUS_LABELS[s])} <b>${aggregates.byStatus[s] || 0}</b></button>`)
    .join("");
  const categoryCounts = aggregates.byCategory;
  const categoryBtns = categoryCounts
    .map(({ value, count }) => `<button type="button" class="chip" data-category-filter="${escapeHtml(value)}">${escapeHtml(value)} <b>${count}</b></button>`)
    .join("");
  const categoryRow = categoryCounts.length
    ? `<div class="filter-row" aria-label="Filtro por categoria">
      <span class="filter-label">Categoria</span>
      <div class="filters"><button type="button" class="chip chip-all active" data-category-filter="">Todas <b>${findings.length}</b></button>${categoryBtns}</div>
    </div>`
    : "";
  const fileCounts = aggregates.byFile;
  const fileOptions = fileCounts
    .map(({ value, count }) => `<option value="${escapeHtml(value)}">${escapeHtml(value)} (${count})</option>`)
    .join("");
  const fileRow = fileCounts.length
    ? `<div class="filter-row" aria-label="Filtro por arquivo">
      <span class="filter-label">Arquivo</span>
      <div class="filters"><select class="filter-select" data-file-filter>
        <option value="">Todos os arquivos (${findings.length})</option>${fileOptions}
      </select></div>
    </div>`
    : "";

  const v = data.verdict && VERDICT[data.verdict];
  const metaBits = [
    data.repo ? escapeHtml(data.repo) : "",
    data.pr ? `PR #${escapeHtml(data.pr)}` : "",
    data.author ? `por ${escapeHtml(data.author)}` : "",
  ].filter(Boolean).join(" &middot; ");

  const head = `<header class="head">
    ${v ? `<div class="verdict ${v.cls}">${v.label}</div>` : ""}
    <h1>${escapeHtml(data.title)}</h1>
    ${data.subtitle ? `<p class="subtitle">${escapeHtml(data.subtitle)}</p>` : ""}
    ${metaBits ? `<div class="meta">${metaBits}</div>` : ""}
    ${data.summary ? `<div class="summary">${md(data.summary)}</div>` : ""}
  </header>`;

  const toolbar = `<div class="toolbar">
    <input type="search" id="q" placeholder="Buscar nos ${findings.length} findings…" autocomplete="off">
    <div class="filter-row" aria-label="Filtro por severidade">
      <span class="filter-label">Severidade</span>
      <div class="filters"><button type="button" class="chip chip-all active" data-sev-filter="">Todas <b>${findings.length}</b></button>${filterBtns}</div>
    </div>
    <div class="filter-row" aria-label="Filtro por status">
      <span class="filter-label">Status</span>
      <div class="filters"><button type="button" class="chip chip-all active" data-status-filter="">Todos <b>${findings.length}</b></button>${statusBtns}</div>
    </div>
    ${categoryRow}
    ${fileRow}
  </div>`;

  const body = `<section class="findings" id="findings">${findings.map((f, i) => findingCard(f, i, renderOptions)).join("")}</section>
    <div class="empty" id="empty" hidden>Nenhum finding corresponde ao filtro.</div>`;

  return `<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(data.title)}</title>
<style>${REPORT_CSS}</style></head>
<body><div class="page">${head}${progressOverview(aggregates)}${toolbar}${body}</div>
<script>${CLIENT_JS}</script>
</body></html>`;
}

function SEVERITIES_PRESENT(counts) {
  return ["critical", "high", "medium", "low", "info"].filter((s) => counts[s]);
}

const REPORT_CSS = `
:root{
  --ground:#f6f7f9;--surface:#fff;--surface-2:#f0f2f5;--ink:#1a1f2b;--muted:#5c6675;--faint:#8a94a3;
  --border:#e2e6ec;--border-strong:#cbd2dc;--accent:#38578a;--accent-soft:#eef2f8;
  --serif:ui-serif,"Iowan Old Style",Georgia,serif;--sans:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  --mono:ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace;
  --crit:#b0243c;--crit-bg:#fbe9ec;--high:#c4384f;--high-bg:#fbecef;--med:#b06a12;--med-bg:#fbf1e2;
  --low:#38578a;--low-bg:#eef2f8;--info:#5c6675;--info-bg:#eef0f3;
  --del:#c4384f;--del-bg:#fbecef;--ins:#2f7d5b;--ins-bg:#e7f2ef;
}
@media (prefers-color-scheme:dark){:root{
  --ground:#0e1218;--surface:#161b23;--surface-2:#1d232d;--ink:#e6e9ef;--muted:#9aa4b2;--faint:#6b7686;
  --border:#262d3a;--border-strong:#333c4b;--accent:#82a6dc;--accent-soft:#1a2432;
  --crit:#f0788c;--crit-bg:#2a1519;--high:#e56b7e;--high-bg:#2a1519;--med:#e0a44f;--med-bg:#2a2114;
  --low:#82a6dc;--low-bg:#1a2432;--info:#9aa4b2;--info-bg:#1d232d;
  --del:#e56b7e;--del-bg:#2a1519;--ins:#57b482;--ins-bg:#12241f;
}}
*{box-sizing:border-box}
body{margin:0;background:var(--ground);color:var(--ink);font-family:var(--sans);line-height:1.6;-webkit-font-smoothing:antialiased}
.page{max-width:860px;margin:0 auto;padding:28px 20px 80px}
a{color:var(--accent)}
.head{margin-bottom:24px}
h1{font-family:var(--serif);font-weight:600;font-size:1.9rem;letter-spacing:-.01em;margin:10px 0 4px}
.subtitle{color:var(--muted);font-size:1rem;margin:0 0 8px}
.meta{color:var(--faint);font-size:.85rem;margin-bottom:14px}
.verdict{display:inline-block;font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:4px 11px;border-radius:999px;border:1px solid transparent}
.v-approve{background:var(--ins-bg);color:var(--ins);border-color:var(--ins)}
.v-comment{background:var(--low-bg);color:var(--low);border-color:var(--low)}
.v-changes{background:var(--high-bg);color:var(--high);border-color:var(--high)}
.summary{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:4px 18px;margin-top:8px}
.summary :first-child{margin-top:12px}.summary :last-child{margin-bottom:12px}
.progress{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:14px 16px;margin:0 0 14px}
.progress-head{display:flex;align-items:flex-start;justify-content:space-between;gap:16px;margin-bottom:12px}
.progress-kicker{font-size:.68rem;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--faint);margin-bottom:2px}
.progress h2{font-family:var(--serif);font-size:1.08rem;font-weight:650;margin:0;letter-spacing:0}
.progress-total{display:flex;align-items:baseline;gap:5px;color:var(--muted);white-space:nowrap}
.progress-total b{font-size:1.35rem;color:var(--ink)}
.progress-total span{font-size:.78rem}
.progress-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.progress-group{min-width:0}
.progress-group h3{font-size:.72rem;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--faint);margin:0 0 6px}
.count-list{display:flex;flex-wrap:wrap;gap:6px}
.count-pill{display:inline-flex;align-items:center;gap:6px;min-width:0;max-width:100%;font-size:.76rem;font-weight:650;color:var(--muted);background:var(--surface-2);border:1px solid var(--border);border-radius:999px;padding:3px 9px}
.count-pill span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.count-pill b{font-weight:850;color:var(--ink)}
.count-empty{font-size:.78rem;color:var(--faint)}
.sev-text-critical{color:var(--crit)}.sev-text-high{color:var(--high)}.sev-text-medium{color:var(--med)}.sev-text-low{color:var(--low)}.sev-text-info{color:var(--info)}
.toolbar{position:sticky;top:0;background:var(--ground);padding:12px 0;margin-bottom:8px;z-index:5;border-bottom:1px solid var(--border)}
#q{width:100%;font-family:var(--sans);font-size:.95rem;color:var(--ink);background:var(--surface);border:1px solid var(--border-strong);border-radius:9px;padding:9px 12px;margin-bottom:10px}
#q:focus{outline:2px solid var(--accent);outline-offset:1px}
.filter-row{display:grid;grid-template-columns:78px 1fr;gap:10px;align-items:start;margin-top:7px}
.filter-label{color:var(--faint);font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding-top:5px}
.filters{display:flex;flex-wrap:wrap;gap:7px}
.chip{font-family:var(--sans);font-size:.78rem;font-weight:600;padding:4px 11px;border-radius:999px;border:1px solid var(--border-strong);background:var(--surface);color:var(--muted);cursor:pointer}
.chip b{font-weight:800}
.chip-critical{color:var(--crit)}.chip-high{color:var(--high)}.chip-medium{color:var(--med)}.chip-low{color:var(--low)}.chip-info{color:var(--info)}
.status-open{color:var(--crit)}.status-resolved{color:var(--ins)}.status-ignored{color:var(--faint)}.status-discussing{color:var(--med)}
.chip.active{background:var(--ink);color:var(--ground);border-color:var(--ink)}
.filter-select{width:min(100%,520px);font-family:var(--sans);font-size:.82rem;font-weight:600;color:var(--ink);background:var(--surface);border:1px solid var(--border-strong);border-radius:8px;padding:5px 9px}
.filter-select:focus{outline:2px solid var(--accent);outline-offset:1px}
.finding{background:var(--surface);border:1px solid var(--border);border-left-width:4px;border-radius:12px;padding:16px 18px;margin-bottom:14px}
.finding[data-sev=critical]{border-left-color:var(--crit)}
.finding[data-sev=high]{border-left-color:var(--high)}
.finding[data-sev=medium]{border-left-color:var(--med)}
.finding[data-sev=low]{border-left-color:var(--low)}
.finding[data-sev=info]{border-left-color:var(--info)}
.f-head{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin-bottom:6px}
.f-head .grow{flex:1}
.sev{font-size:.68rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;padding:2px 9px;border-radius:6px}
.sev-critical{background:var(--crit-bg);color:var(--crit)}
.sev-high{background:var(--high-bg);color:var(--high)}
.sev-medium{background:var(--med-bg);color:var(--med)}
.sev-low{background:var(--low-bg);color:var(--low)}
.sev-info{background:var(--info-bg);color:var(--info)}
.cat{font-size:.72rem;font-weight:600;color:var(--faint);text-transform:lowercase}
.f-title{font-family:var(--serif);font-size:1.12rem;font-weight:600;margin:0;flex-basis:100%}
.status-badge{font-size:.7rem;font-weight:700;letter-spacing:.02em;padding:3px 9px;border:1px solid currentColor;border-radius:999px;background:var(--surface)}
.status-edit{display:flex;align-items:center;gap:6px;margin:0;color:var(--faint);font-size:.68rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase}
.status-edit span{white-space:nowrap}
.status-select{font-family:var(--sans);font-size:.76rem;font-weight:650;color:var(--ink);background:var(--surface);border:1px solid var(--border-strong);border-radius:7px;padding:4px 8px;text-transform:none;letter-spacing:0}
.status-select:focus{outline:2px solid var(--accent);outline-offset:1px}
.status-select:disabled{opacity:.65;cursor:progress}
.status-msg{min-width:74px;color:var(--faint);font-size:.72rem}
.f-file{font-family:var(--mono);font-size:.78rem;color:var(--muted);background:var(--surface-2);display:inline-block;padding:2px 8px;border-radius:6px;margin-bottom:8px}
.f-body{font-size:.95rem}
.f-body :first-child{margin-top:0}.f-body :last-child{margin-bottom:0}
.f-body code{font-family:var(--mono);font-size:.85em;background:var(--surface-2);padding:1px 5px;border-radius:4px}
.f-body pre{background:var(--surface-2);border:1px solid var(--border);border-radius:8px;padding:12px;overflow:auto}
.f-body pre code{background:none;padding:0}
.f-body table{border-collapse:collapse;font-size:.88rem}
.f-body th,.f-body td{border:1px solid var(--border);padding:5px 9px;text-align:left}
.sugg{margin-top:12px;border:1px solid var(--border);border-radius:9px;overflow:hidden}
.sugg-head{display:flex;align-items:center;gap:9px;background:var(--surface-2);padding:7px 11px;font-size:.78rem;font-weight:600;color:var(--muted)}
.sugg-head .grow{flex:1}
.sugg-head .lang{font-family:var(--mono);font-size:.72rem;color:var(--faint)}
.copy{font-family:var(--sans);font-size:.74rem;font-weight:600;padding:3px 10px;border-radius:6px;border:1px solid var(--border-strong);background:var(--surface);color:var(--ink);cursor:pointer}
.copy:hover{border-color:var(--accent)}
.link-copy{white-space:nowrap}
.sugg .code{margin:0;font-family:var(--mono);font-size:.8rem;line-height:1.5;padding:11px 13px;overflow:auto;white-space:pre}
.sugg .code+.code{border-top:1px solid var(--border)}
.sugg .del{background:var(--del-bg);color:var(--del)}
.sugg .ins{background:var(--ins-bg);color:var(--ins)}
.hl-comment{color:var(--faint);font-style:italic}
.hl-string{color:var(--ins)}
.hl-keyword{color:var(--accent);font-weight:700}
.hl-number{color:var(--med)}
.del .hl-string{color:var(--del)}
.ins .hl-string{color:var(--ins)}
.status-history{margin-top:12px;border-top:1px solid var(--border);padding-top:10px}
.status-history[hidden]{display:none}
.hist-title{font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--faint);margin-bottom:5px}
.status-history ul{list-style:none;margin:0;padding:0;display:grid;gap:4px}
.status-history li{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;font-size:.78rem;color:var(--muted)}
.status-history b{color:var(--ink);font-weight:650}
.hist-meta{color:var(--faint)}
.comments{margin-top:12px;border-top:1px solid var(--border);padding-top:10px}
.comments-title{font-size:.72rem;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--faint);margin-bottom:7px}
.comments ul{list-style:none;margin:0;padding:0;display:grid;gap:8px}
.comments li{background:var(--surface-2);border:1px solid var(--border);border-radius:8px;padding:8px 10px}
.comment-meta{font-size:.72rem;color:var(--faint);font-weight:650;margin-bottom:3px}
.comment-body{font-size:.86rem;white-space:pre-wrap}
.comments-empty{color:var(--faint);font-size:.82rem;margin:2px 0 8px}
.comments-empty[hidden]{display:none}
.comment-form{display:grid;gap:7px;margin-top:9px}
.comment-form textarea{width:100%;resize:vertical;min-height:58px;font-family:var(--sans);font-size:.86rem;color:var(--ink);background:var(--surface);border:1px solid var(--border-strong);border-radius:8px;padding:8px 10px}
.comment-form textarea:focus{outline:2px solid var(--accent);outline-offset:1px}
.comment-actions{display:flex;align-items:center;gap:8px}
.comment-msg{color:var(--faint);font-size:.72rem}
.empty{color:var(--faint);text-align:center;padding:40px;border:1px dashed var(--border-strong);border-radius:12px}
@media (max-width:640px){.progress-head{align-items:flex-start}.progress-grid{grid-template-columns:1fr}.filter-row{grid-template-columns:1fr}.filter-label{padding-top:0}.status-edit{flex-basis:100%}.status-msg{min-width:0}}
`;

const CLIENT_JS = `
(function(){
  var STATUS_LABELS=${JSON.stringify(FINDING_STATUS_LABELS)};
  var q=document.getElementById('q'),empty=document.getElementById('empty');
  var sevChips=[].slice.call(document.querySelectorAll('[data-sev-filter]'));
  var statusChips=[].slice.call(document.querySelectorAll('[data-status-filter]'));
  var categoryChips=[].slice.call(document.querySelectorAll('[data-category-filter]'));
  var fileSelect=document.querySelector('[data-file-filter]');
  var cards=[].slice.call(document.querySelectorAll('.finding'));
  var sev='',status='',category='',file='';
  function apply(){
    var term=(q.value||'').toLowerCase().trim(),shown=0;
    cards.forEach(function(c){
      var ok=(!sev||c.getAttribute('data-sev')===sev)&&(!status||c.getAttribute('data-status')===status)&&(!category||c.getAttribute('data-category')===category)&&(!file||c.getAttribute('data-file')===file)&&(!term||c.getAttribute('data-search').indexOf(term)>-1);
      c.hidden=!ok; if(ok)shown++;
    });
    empty.hidden=shown>0;
  }
  function updateStatusCounts(){
    statusChips.forEach(function(ch){
      var f=ch.getAttribute('data-status-filter'),b=ch.querySelector('b'),n=0;
      if(!b)return;
      cards.forEach(function(c){if(!f||c.getAttribute('data-status')===f)n++;});
      b.textContent=String(n);
    });
    [].slice.call(document.querySelectorAll('[data-progress-status-count]')).forEach(function(b){
      var f=b.getAttribute('data-progress-status-count'),n=0;
      cards.forEach(function(c){if(c.getAttribute('data-status')===f)n++;});
      b.textContent=String(n);
    });
  }
  function setMsg(card,text,isError){
    var msg=card&&card.querySelector('[data-status-msg]');
    if(!msg)return;
    msg.textContent=text||'';
    msg.style.color=isError?'var(--crit)':'var(--faint)';
  }
  function esc(s){
    var d=document.createElement('div');
    d.textContent=s==null?'':String(s);
    return d.innerHTML;
  }
  function eventTime(ts){
    if(!ts)return '';
    try{return new Date(Number(ts)).toLocaleString('pt-BR',{dateStyle:'short',timeStyle:'short'});}catch(_){return '';}
  }
  function actorLabel(event){
    return event&&event.userRole==='admin'?'admin':'usuário';
  }
  function commentAuthor(comment){
    return comment&&comment.userRole==='admin'?'admin':(comment&&comment.userEmail?comment.userEmail:'viewer');
  }
  function prependHistory(card,event){
    if(!event)return;
    var box=card.querySelector('[data-status-history]');
    if(!box)return;
    var list=box.querySelector('ul');
    if(!list)return;
    var from=STATUS_LABELS[event.from]?event.from:'open';
    var to=STATUS_LABELS[event.to]?event.to:'open';
    var when=eventTime(event.createdAt);
    var li=document.createElement('li');
    li.setAttribute('data-status-event','');
    li.innerHTML='<span><b>'+esc(STATUS_LABELS[from])+'</b> → <b>'+esc(STATUS_LABELS[to])+'</b></span><span class="hist-meta">por '+esc(actorLabel(event))+(when?' · '+esc(when):'')+'</span>';
    list.insertBefore(li,list.firstChild);
    while(list.children.length>3)list.removeChild(list.lastChild);
    box.hidden=false;
  }
  function appendComment(comment){
    if(!comment||!comment.findingId)return;
    var box=document.querySelector('[data-comments="'+comment.findingId+'"]');
    if(!box)return;
    var list=box.querySelector('ul');
    if(!list)return;
    var li=document.createElement('li');
    li.setAttribute('data-comment-id',comment.id||'');
    var when=eventTime(comment.createdAt);
    li.innerHTML='<div class="comment-meta">'+esc(commentAuthor(comment))+(when?' · '+esc(when):'')+'</div><div class="comment-body">'+esc(comment.body||'')+'</div>';
    list.appendChild(li);
    var empty=box.querySelector('.comments-empty');
    if(empty)empty.hidden=true;
  }
  function setCommentMsg(form,text,isError){
    var msg=form&&form.querySelector('[data-comment-msg]');
    if(!msg)return;
    msg.textContent=text||'';
    msg.style.color=isError?'var(--crit)':'var(--faint)';
  }
  function updateStatus(findingId,nextStatus,event){
    if(!STATUS_LABELS[nextStatus])nextStatus='open';
    var card=document.getElementById(findingId);
    if(!card)return;
    card.setAttribute('data-status',nextStatus);
    [].slice.call(card.querySelectorAll('[data-status-label]')).forEach(function(el){
      el.textContent=STATUS_LABELS[nextStatus];
      el.className='status-badge status-'+nextStatus;
    });
    var sel=card.querySelector('[data-finding-status]');
    if(sel){sel.value=nextStatus;sel.disabled=false;sel.removeAttribute('data-prev-status');}
    prependHistory(card,event);
    setMsg(card,'',false);
    updateStatusCounts();
    apply();
  }
  function failStatus(findingId,message){
    var card=document.getElementById(findingId);
    if(!card)return;
    var sel=card.querySelector('[data-finding-status]');
    if(sel){
      sel.value=sel.getAttribute('data-prev-status')||card.getAttribute('data-status')||'open';
      sel.disabled=false;
      sel.removeAttribute('data-prev-status');
    }
    setMsg(card,message||'Falhou',true);
  }
  q.addEventListener('input',apply);
  sevChips.forEach(function(ch){ch.addEventListener('click',function(){
    sevChips.forEach(function(x){x.classList.remove('active')});ch.classList.add('active');
    sev=ch.getAttribute('data-sev-filter');apply();
  });});
  statusChips.forEach(function(ch){ch.addEventListener('click',function(){
    statusChips.forEach(function(x){x.classList.remove('active')});ch.classList.add('active');
    status=ch.getAttribute('data-status-filter');apply();
  });});
  categoryChips.forEach(function(ch){ch.addEventListener('click',function(){
    categoryChips.forEach(function(x){x.classList.remove('active')});ch.classList.add('active');
    category=ch.getAttribute('data-category-filter');apply();
  });});
  if(fileSelect)fileSelect.addEventListener('change',function(){
    file=fileSelect.value;apply();
  });
  document.addEventListener('change',function(e){
    var sel=e.target&&e.target.closest&&e.target.closest('[data-finding-status]');
    if(!sel)return;
    var findingId=sel.getAttribute('data-finding-status'),card=document.getElementById(findingId);
    var prev=card?card.getAttribute('data-status'):'open';
    var next=sel.value;
    sel.setAttribute('data-prev-status',prev);
    sel.disabled=true;
    setMsg(card,'Salvando...',false);
    if(window.parent===window){
      failStatus(findingId,'Abra pelo review');
      return;
    }
    window.parent.postMessage({type:'rh:setFindingStatus',findingId:findingId,status:next},'*');
  });
  window.addEventListener('message',function(e){
    var msg=e.data||{};
    if(msg.type==='rh:findingStatusSaved')updateStatus(String(msg.findingId||''),String(msg.status||''),msg.event||null);
    if(msg.type==='rh:findingStatusError')failStatus(String(msg.findingId||''),msg.error||'Falhou');
    if(msg.type==='rh:findingCommentSaved'){
      var form=document.querySelector('[data-comment-form="'+String(msg.findingId||'')+'"]');
      if(form){form.querySelector('textarea').value='';setCommentMsg(form,'',false);form.querySelector('button').disabled=false;}
      appendComment(msg.comment||null);
    }
    if(msg.type==='rh:findingCommentError'){
      var errForm=document.querySelector('[data-comment-form="'+String(msg.findingId||'')+'"]');
      if(errForm){setCommentMsg(errForm,msg.error||'Falhou',true);errForm.querySelector('button').disabled=false;}
    }
  });
  document.addEventListener('submit',function(e){
    var form=e.target&&e.target.closest&&e.target.closest('[data-comment-form]');
    if(!form)return;
    e.preventDefault();
    var findingId=form.getAttribute('data-comment-form');
    var body=(form.querySelector('textarea')&&form.querySelector('textarea').value)||'';
    if(!body.trim()){setCommentMsg(form,'Escreva um comentário.',true);return;}
    var btn=form.querySelector('button');
    if(btn)btn.disabled=true;
    setCommentMsg(form,'Enviando...',false);
    if(window.parent===window){
      setCommentMsg(form,'Abra pelo review.',true);
      if(btn)btn.disabled=false;
      return;
    }
    window.parent.postMessage({type:'rh:addFindingComment',findingId:findingId,body:body},'*');
  });
  document.addEventListener('click',function(e){
    var b=e.target.closest&&e.target.closest('.copy'); if(!b)return;
    var txt=b.getAttribute('data-copy')||'';
    var findingId=b.getAttribute('data-finding-id');
    if(findingId)txt=publicFindingUrl(findingId);
    function done(){var o=b.textContent;b.textContent='Copiado ✓';setTimeout(function(){b.textContent=o},1200);}
    try{navigator.clipboard.writeText(txt).then(done,fallback);}catch(_){fallback();}
    function fallback(){var t=document.createElement('textarea');t.value=txt;document.body.appendChild(t);t.select();try{document.execCommand('copy')}catch(_){}t.remove();done();}
  });
  function publicFindingUrl(id){
    var u=new URL(window.location.href);
    u.pathname=u.pathname.replace(/\\/raw$/, '');
    u.hash=id;
    return u.href;
  }
})();
`;
