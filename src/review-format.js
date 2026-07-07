// Ingestão estruturada de reviews.
//
// Aceita duas codificações da MESMA estrutura:
//   - JSON  (objeto com { title, findings: [...] })
//   - Markdown + frontmatter YAML (metadados no topo, findings como seções "## ")
//
// Ambas são normalizadas para um objeto único e validadas. Campos obrigatórios
// ausentes ou enums inválidos viram ReviewValidationError com mensagens em PT.
import matter from "gray-matter";

export const SEVERITIES = ["critical", "high", "medium", "low", "info"];
export const VERDICTS = ["approve", "comment", "request_changes"];

export class ReviewValidationError extends Error {
  constructor(errors) {
    super(`Review inválido (${errors.length} problema(s)).`);
    this.name = "ReviewValidationError";
    this.errors = errors; // string[]
  }
}

const str = (v) => (v == null ? "" : String(v)).trim();

// --- Entrada pública ---------------------------------------------------------
// Devolve { kind: "json"|"markdown", data: <estrutura normalizada> }.
// Lança ReviewValidationError em qualquer problema de parse ou validação.
export function parseReviewSource(sourceRaw) {
  const source = String(sourceRaw || "").trim();
  if (!source) {
    throw new ReviewValidationError(["Conteúdo vazio — cole o JSON ou o Markdown do review."]);
  }
  let obj, kind;
  if (source[0] === "{" || source[0] === "[") {
    kind = "json";
    obj = parseJson(source);
  } else {
    kind = "markdown";
    obj = parseMarkdown(source);
  }
  return { kind, data: validateAndNormalize(obj) };
}

function parseJson(source) {
  try {
    return JSON.parse(source);
  } catch (e) {
    throw new ReviewValidationError([`JSON inválido: ${e.message}`]);
  }
}

// --- Markdown + frontmatter --------------------------------------------------
function parseMarkdown(source) {
  let fm, body;
  try {
    const parsed = matter(source);
    fm = parsed.data || {};
    body = parsed.content || "";
  } catch (e) {
    throw new ReviewValidationError([`Frontmatter YAML inválido: ${e.message}`]);
  }
  const obj = {
    version: fm.version ?? 1,
    title: fm.title,
    subtitle: fm.subtitle,
    repo: fm.repo,
    pr: fm.pr,
    author: fm.author,
    verdict: fm.verdict,
    summary: fm.summary,
    findings: Array.isArray(fm.findings) ? fm.findings : undefined,
  };
  if (obj.findings) {
    // Findings vieram no frontmatter → o corpo (se houver) é o resumo.
    if (!obj.summary && body.trim()) obj.summary = body.trim();
  } else {
    const { summary, findings } = parseFindingsFromBody(body);
    if (summary && !obj.summary) obj.summary = summary;
    obj.findings = findings;
  }
  return obj;
}

// O texto antes do primeiro "## " é o resumo; cada "## " abre um finding.
function parseFindingsFromBody(body) {
  const lines = body.split(/\r?\n/);
  const sections = [];
  const pre = [];
  let cur = null;
  for (const line of lines) {
    const h = /^##\s+(.*)$/.exec(line);
    if (h) {
      if (cur) sections.push(cur);
      cur = { heading: h[1].trim(), lines: [] };
    } else if (cur) {
      cur.lines.push(line);
    } else {
      pre.push(line);
    }
  }
  if (cur) sections.push(cur);
  return { summary: pre.join("\n").trim(), findings: sections.map(parseFindingSection) };
}

// Cabeçalho:  "severidade · categoria · título"  (· ou | como separador).
// Corpo: linhas "chave: valor" no topo (file/severity/category/lines),
// depois a prosa em markdown e um bloco ```suggestion opcional.
function parseFindingSection(section) {
  const f = {};
  const parts = section.heading.split(/\s*[·|]\s*/).map((s) => s.trim()).filter(Boolean);
  const rest = parts.slice();
  if (rest.length && SEVERITIES.includes(rest[0].toLowerCase())) f.severity = rest.shift().toLowerCase();
  if (rest.length >= 2) f.category = rest.shift();
  f.title = rest.join(" · ").trim();

  const bodyLines = [...section.lines];
  while (bodyLines.length && !bodyLines[0].trim()) bodyLines.shift();
  const metaRe = /^(file|arquivo|severity|severidade|category|categoria|lines|linhas|line|linha)\s*:\s*(.+)$/i;
  while (bodyLines.length && metaRe.test(bodyLines[0])) {
    const [, key, val] = metaRe.exec(bodyLines[0]);
    applyMeta(f, key.toLowerCase(), val.trim());
    bodyLines.shift();
  }
  const { prose, suggestion } = extractSuggestion(bodyLines);
  f.body = prose.trim();
  if (suggestion) f.suggestion = suggestion;
  return f;
}

function applyMeta(f, key, val) {
  if (key === "file" || key === "arquivo") {
    const m = /^(.*?):(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(val);
    if (m) {
      f.file = m[1].trim();
      f.lines = m[3] ? [Number(m[2]), Number(m[3])] : [Number(m[2])];
    } else {
      f.file = val;
    }
  } else if (key === "severity" || key === "severidade") {
    f.severity = val.toLowerCase();
  } else if (key === "category" || key === "categoria") {
    f.category = val;
  } else if (key === "lines" || key === "linhas" || key === "line" || key === "linha") {
    const nums = val.split(/[^\d]+/).map(Number).filter((n) => !Number.isNaN(n));
    if (nums.length) f.lines = nums.slice(0, 2);
  }
}

function extractSuggestion(bodyLines) {
  const prose = [];
  let suggestion = null;
  for (let i = 0; i < bodyLines.length; i++) {
    const fence = /^```+\s*suggestion(?:\s+([\w.+-]+))?\s*$/i.exec(bodyLines[i]);
    if (fence) {
      const code = [];
      i++;
      while (i < bodyLines.length && !/^```+\s*$/.test(bodyLines[i])) code.push(bodyLines[i++]);
      suggestion = buildSuggestion(fence[1] || "", code.join("\n"));
    } else {
      prose.push(bodyLines[i]);
    }
  }
  return { prose: prose.join("\n"), suggestion };
}

// Bloco com linhas "- "/"+ " vira before/after; senão é substituição direta.
function buildSuggestion(language, text) {
  const lines = text.split(/\r?\n/);
  const isDiff = lines.some((l) => /^[-+] /.test(l));
  if (isDiff) {
    const before = [], after = [];
    for (const l of lines) {
      if (l.startsWith("- ")) before.push(l.slice(2));
      else if (l.startsWith("+ ")) after.push(l.slice(2));
      else {
        const ctx = l.startsWith("  ") ? l.slice(2) : l;
        before.push(ctx);
        after.push(ctx);
      }
    }
    return { language: language || undefined, before: before.join("\n").trim(), after: after.join("\n").trim() };
  }
  return { language: language || undefined, code: text.trim() };
}

// --- Validação + normalização ------------------------------------------------
function validateAndNormalize(input) {
  const errors = [];
  const o = input && typeof input === "object" ? input : {};

  if ((o.version ?? 1) !== 1) errors.push(`version: esperado 1, veio ${JSON.stringify(o.version)}.`);

  const title = str(o.title);
  if (!title) errors.push("title: obrigatório (o título do review).");

  const verdict = o.verdict != null && o.verdict !== "" ? String(o.verdict).trim() : undefined;
  if (verdict && !VERDICTS.includes(verdict)) {
    errors.push(`verdict: "${verdict}" inválido — use ${VERDICTS.join(" | ")}.`);
  }

  let findings = o.findings;
  if (!Array.isArray(findings) || findings.length === 0) {
    errors.push("findings: obrigatório e precisa de ao menos 1 item.");
    findings = [];
  }

  const normFindings = findings.map((f, i) => {
    const p = `findings[${i}]`;
    const nf = {};
    const sev = f && f.severity != null ? String(f.severity).trim().toLowerCase() : "";
    if (!sev) errors.push(`${p}.severity: obrigatório — use ${SEVERITIES.join(" | ")}.`);
    else if (!SEVERITIES.includes(sev)) errors.push(`${p}.severity: "${sev}" inválido — use ${SEVERITIES.join(" | ")}.`);
    nf.severity = sev;

    nf.title = str(f && f.title);
    if (!nf.title) errors.push(`${p}.title: obrigatório.`);

    nf.body = str(f && f.body);
    if (!nf.body) errors.push(`${p}.body: obrigatório (a explicação do finding).`);

    nf.category = f && f.category ? String(f.category).trim() : undefined;
    nf.file = f && f.file ? String(f.file).trim() : undefined;
    nf.lines = normalizeLines(f && (f.lines ?? f.line));
    nf.suggestion = normalizeSuggestion(f && f.suggestion, errors, p);
    return nf;
  });

  if (errors.length) throw new ReviewValidationError(errors);

  return {
    version: 1,
    title,
    subtitle: str(o.subtitle) || undefined,
    repo: str(o.repo) || undefined,
    pr: o.pr != null && o.pr !== "" ? String(o.pr).trim() : undefined,
    author: str(o.author) || undefined,
    verdict,
    summary: str(o.summary) || undefined,
    findings: normFindings,
  };
}

function normalizeLines(lines) {
  if (lines == null || lines === "") return undefined;
  if (Array.isArray(lines)) {
    const ns = lines.map(Number).filter((n) => !Number.isNaN(n));
    return ns.length ? ns.slice(0, 2) : undefined;
  }
  if (typeof lines === "number") return [lines];
  const ns = String(lines).split(/[^\d]+/).map(Number).filter((n) => !Number.isNaN(n));
  return ns.length ? ns.slice(0, 2) : undefined;
}

function normalizeSuggestion(s, errors, p) {
  if (s == null) return undefined;
  if (typeof s === "string") return buildSuggestion("", s);
  if (typeof s !== "object") {
    errors.push(`${p}.suggestion: formato inválido.`);
    return undefined;
  }
  if (typeof s.diff === "string") return buildSuggestion(s.language || "", s.diff);
  const out = { language: s.language ? String(s.language).trim() : undefined };
  const before = str(s.before);
  const after = str(s.after);
  const code = str(s.code);
  if (before || after) {
    out.before = before;
    out.after = after;
  } else if (code) {
    out.code = code;
  } else {
    errors.push(`${p}.suggestion: precisa de "code" (substituição) ou "before"/"after" (diff).`);
    return undefined;
  }
  return out;
}
