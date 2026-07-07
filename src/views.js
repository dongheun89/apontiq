import { escapeHtml } from "./http.js";
import { SEVERITIES, VERDICTS } from "./review-format.js";
import { FINDING_STATUSES, FINDING_STATUS_LABELS } from "./finding-status.js";

function fmtDate(ts) {
  try {
    return new Date(ts).toLocaleString("pt-BR", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return "";
  }
}

// Tema compartilhado — mesma linguagem visual do relatório (ink/slate, dossiê).
const SHELL_CSS = `
:root{
  --ground:#f6f7f9; --surface:#fff; --surface-2:#f0f2f5; --ink:#1a1f2b; --muted:#5c6675;
  --faint:#8a94a3; --border:#e2e6ec; --border-strong:#cbd2dc; --accent:#38578a; --accent-soft:#eef2f8;
  --danger:#c4384f; --danger-soft:#fbecef; --good:#2f7d5b; --good-soft:#e7f2ef;
  --shadow:0 1px 2px rgba(20,28,44,.05),0 4px 16px rgba(20,28,44,.04);
  --serif:ui-serif,"Iowan Old Style",Georgia,"Palatino Linotype",serif;
  --sans:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",sans-serif;
  --mono:ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace;
}
@media (prefers-color-scheme:dark){:root{
  --ground:#0e1218; --surface:#161b23; --surface-2:#1d232d; --ink:#e6e9ef; --muted:#9aa4b2;
  --faint:#6b7686; --border:#262d3a; --border-strong:#333c4b; --accent:#82a6dc; --accent-soft:#1a2432;
  --danger:#e56b7e; --danger-soft:#2a1519; --good:#57b482; --good-soft:#12241f;
  --shadow:0 1px 2px rgba(0,0,0,.3),0 6px 20px rgba(0,0,0,.25);
}}
*{box-sizing:border-box}
body{margin:0;background:var(--ground);color:var(--ink);font-family:var(--sans);line-height:1.55;-webkit-font-smoothing:antialiased}
a{color:var(--accent);text-decoration:none}
a:hover{text-decoration:underline}
.mono{font-family:var(--mono);font-size:.85em}
.wrap{max-width:900px;margin:0 auto;padding:0 20px 72px}
.topbar{border-bottom:1px solid var(--border);background:var(--surface)}
.topbar .in{max-width:900px;margin:0 auto;padding:14px 20px;display:flex;align-items:center;gap:14px}
.brand{font-family:var(--serif);font-weight:600;font-size:1.15rem;letter-spacing:-.01em;color:var(--ink)}
.brand:hover{text-decoration:none}
.grow{flex:1}
.who{font-size:.82rem;color:var(--muted)}
.tag{font-size:.66rem;font-weight:700;letter-spacing:.05em;text-transform:uppercase;padding:2px 8px;border-radius:999px;background:var(--accent-soft);color:var(--accent)}
h1{font-family:var(--serif);font-weight:600;font-size:1.7rem;letter-spacing:-.01em;margin:30px 0 4px}
.sub{color:var(--muted);margin:0 0 24px;font-size:.95rem}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;box-shadow:var(--shadow);padding:18px 20px;margin-bottom:16px}
.section-h{display:flex;align-items:baseline;gap:12px;border-bottom:2px solid var(--ink);padding-bottom:8px;margin:36px 0 16px}
.section-h h2{font-family:var(--serif);font-size:1.25rem;margin:0;font-weight:600}
.section-h .grow{flex:1}
.list{display:grid;gap:12px}
.review{display:flex;align-items:center;gap:14px;background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:14px 18px;box-shadow:var(--shadow)}
.review .meta{flex:1;min-width:0}
.review .t{font-weight:650;font-size:1.02rem}
.review .s{color:var(--muted);font-size:.85rem;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.review .d{color:var(--faint);font-size:.76rem;margin-top:4px}
.pill{font-size:.68rem;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--surface-2);color:var(--muted);white-space:nowrap}
.btn{display:inline-block;font-family:var(--sans);font-size:.86rem;font-weight:600;padding:8px 14px;border-radius:9px;border:1px solid var(--border-strong);background:var(--surface);color:var(--ink);cursor:pointer;text-decoration:none}
.btn:hover{border-color:var(--accent);text-decoration:none}
.btn.primary{background:var(--accent);border-color:var(--accent);color:#fff}
.btn.primary:hover{filter:brightness(1.06)}
.btn.danger{color:var(--danger);border-color:var(--danger-soft)}
.btn.danger:hover{border-color:var(--danger)}
.btn.sm{padding:5px 10px;font-size:.78rem}
.row-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
form.inline{display:inline}
label{display:block;font-size:.8rem;font-weight:600;color:var(--muted);margin:0 0 6px;letter-spacing:.01em}
input[type=text],input[type=email],input[type=password],textarea{width:100%;font-family:var(--sans);font-size:.95rem;color:var(--ink);background:var(--surface);border:1px solid var(--border-strong);border-radius:9px;padding:10px 12px}
textarea{font-family:var(--mono);font-size:.8rem;line-height:1.5;min-height:340px;resize:vertical}
input:focus,textarea:focus{outline:2px solid var(--accent);outline-offset:1px;border-color:var(--accent)}
.field{margin-bottom:16px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:16px}
.checks{display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:8px}
.check{display:flex;align-items:center;gap:8px;background:var(--surface-2);border:1px solid var(--border);border-radius:8px;padding:8px 10px;font-size:.88rem}
.check input{width:auto}
.empty{color:var(--faint);font-size:.9rem;padding:22px;text-align:center;border:1px dashed var(--border-strong);border-radius:12px}
.err{background:var(--danger-soft);color:var(--danger);border:1px solid var(--danger);border-radius:9px;padding:10px 14px;font-size:.88rem;margin-bottom:16px}
.ok{background:var(--good-soft);color:var(--good);border:1px solid var(--good);border-radius:9px;padding:10px 14px;font-size:.88rem;margin-bottom:16px}
.offer{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:var(--accent-soft);color:var(--ink);border:1px solid var(--accent);border-radius:9px;padding:12px 14px;font-size:.9rem;margin-bottom:16px}
.offer .btn{margin-left:auto}
.modal{position:fixed;inset:0;background:rgba(10,14,20,.5);display:flex;align-items:center;justify-content:center;z-index:50;padding:20px}
.modal[hidden]{display:none}
.modal-card{background:var(--surface);border:1px solid var(--border);border-radius:12px;max-width:580px;width:100%;padding:20px 22px;box-shadow:var(--shadow);max-height:86vh;overflow:auto}
.modal-card h3{font-family:var(--serif);font-size:1.2rem;margin:0 0 12px}
.modal-config{display:flex;gap:16px;flex-wrap:wrap;background:var(--surface-2);border:1px solid var(--border);border-radius:9px;padding:12px 14px;margin:14px 0}
.modal-config .field{margin:0;flex:1;min-width:160px}
.modal-config input[type=range]{padding:0}
.modal-actions{display:flex;gap:10px;align-items:center;margin-top:14px;flex-wrap:wrap}
.progress{display:flex;align-items:center;gap:10px;color:var(--muted);font-size:.9rem;margin-top:12px}
.spinner{width:16px;height:16px;border:2px solid var(--border-strong);border-top-color:var(--accent);border-radius:50%;animation:rh-spin .7s linear infinite}
@keyframes rh-spin{to{transform:rotate(360deg)}}
.muted{color:var(--muted)}
pre{background:var(--surface-2);border:1px solid var(--border);border-radius:9px;padding:12px 14px;overflow:auto;font-family:var(--mono);font-size:.78rem;line-height:1.5;margin:0}
:not(pre)>code{font-family:var(--mono);font-size:.85em;background:var(--surface-2);padding:1px 5px;border-radius:4px}
table.doc{border-collapse:collapse;width:100%;font-size:.84rem}
table.doc th,table.doc td{border:1px solid var(--border);padding:7px 10px;text-align:left;vertical-align:top}
table.doc th{background:var(--surface-2);font-weight:650}
table.doc td .mono{color:var(--accent)}
.req{color:var(--danger);font-weight:700}
.opt{color:var(--faint)}
.doc-h{font-family:var(--serif);font-weight:600;font-size:1.05rem;margin:2px 0 10px}
@media (max-width:640px){.grid2{grid-template-columns:1fr}}
`;

export function layout({ title, user, body, active }) {
  const nav = user
    ? `<div class="topbar"><div class="in">
        <a class="brand" href="/">Review&nbsp;Hub</a>
        <span class="tag">${user.role === "admin" ? "admin" : "viewer"}</span>
        ${user.role === "admin" ? `<a href="/admin" ${active === "admin" ? 'style="font-weight:700"' : ""}>Painel</a>` : ""}
        ${user.role === "admin" ? `<a href="/admin/docs" ${active === "docs" ? 'style="font-weight:700"' : ""}>Docs</a>` : ""}
        <span class="grow"></span>
        <span class="who">${escapeHtml(user.email)}</span>
        <form class="inline" method="post" action="/logout">
          <input type="hidden" name="_csrf" value="${escapeHtml(user._csrf || "")}">
          <button class="btn sm" type="submit">Sair</button>
        </form>
      </div></div>`
    : "";
  return `<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} · Apontiq</title>
<style>${SHELL_CSS}</style></head>
<body>${nav}<div class="wrap">${body}</div></body></html>`;
}

function clipboardActionsScript() {
  return `<script>
    (function(){
      function copyText(txt, done){
        function fallback(){
          var t=document.createElement('textarea');
          t.value=txt;document.body.appendChild(t);t.select();
          try{document.execCommand('copy')}catch(_){}
          t.remove();done();
        }
        try{navigator.clipboard.writeText(txt).then(done,fallback);}catch(_){fallback();}
      }
      document.addEventListener('click',function(e){
        var b=e.target.closest&&e.target.closest('[data-pr-comment-url],[data-copy-text]');
        if(!b)return;
        var original=b.textContent;
        b.disabled=true;b.textContent='Copiando...';
        function done(){b.textContent='Copiado';setTimeout(function(){b.textContent=original;b.disabled=false;},1400);}
        if(b.hasAttribute('data-copy-text')){
          copyText(b.getAttribute('data-copy-text')||'',done);
          return;
        }
        fetch(b.getAttribute('data-pr-comment-url'),{headers:{Accept:'text/plain'}})
          .then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.text();})
          .then(function(txt){copyText(txt,done);})
          .catch(function(){b.textContent='Falhou';setTimeout(function(){b.textContent=original;b.disabled=false;},1800);});
      });
    })();
  </script>`;
}

export function loginPage({ csrf, error }) {
  const body = `
  <div style="max-width:380px;margin:12vh auto 0">
    <h1 style="text-align:center;margin-bottom:6px">Apontiq</h1>
    <p class="sub" style="text-align:center">Entre para ver os reviews liberados para você.</p>
    <div class="card">
      ${error ? `<div class="err">Email ou senha inválidos.</div>` : ""}
      <form method="post" action="/login">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
        <div class="field"><label>Email</label><input type="email" name="email" autocomplete="username" required autofocus></div>
        <div class="field"><label>Senha</label><input type="password" name="password" autocomplete="current-password" required></div>
        <button class="btn primary" type="submit" style="width:100%">Entrar</button>
      </form>
    </div>
  </div>`;
  return layout({ title: "Entrar", user: null, body });
}

export function viewerHome({ user, reviews, csrf }) {
  user = { ...user, _csrf: csrf };
  const items = reviews.length
    ? `<div class="list">${reviews
        .map(
          (r) => `<a class="review" href="/reviews/${r.id}" style="color:inherit">
            <div class="meta"><div class="t">${escapeHtml(r.title)}</div>
            ${r.subtitle ? `<div class="s">${escapeHtml(r.subtitle)}</div>` : ""}
            <div class="d">Atualizado ${fmtDate(r.updatedAt)}</div></div>
            <span class="btn sm">Abrir →</span></a>`
        )
        .join("")}</div>`
    : `<div class="empty">Nenhum review compartilhado com você ainda.</div>`;
  const body = `<h1>Seus reviews</h1><p class="sub">Reviews que foram liberados para a sua conta.</p>${items}`;
  return layout({ title: "Seus reviews", user, body });
}

export function adminHome({
  user,
  reviews,
  viewers,
  csrf,
  assigneesFor,
  magicLinksFor = () => [],
  settings = {},
  aiEnabled = false,
  llmModel = "",
  emailInvitesEnabled = false,
}) {
  user = { ...user, _csrf: csrf };
  const reviewRows = reviews.length
    ? `<div class="list">${reviews
        .map((r) => {
          const n = assigneesFor(r.id).length;
          return `<div class="review">
            <div class="meta">
              <div class="t"><a href="/reviews/${r.id}" style="color:inherit">${escapeHtml(r.title)}</a></div>
              ${r.subtitle ? `<div class="s">${escapeHtml(r.subtitle)}</div>` : ""}
              <div class="d">Atualizado ${fmtDate(r.updatedAt)}</div>
            </div>
            ${
              r.format === "structured"
                ? `<span class="pill">estruturado · ${r.data?.findings?.length || 0} findings</span>`
                : `<span class="pill">html</span>`
            }
            <span class="pill">${n} viewer${n === 1 ? "" : "s"}</span>
            <div class="row-actions">
              <a class="btn sm" href="/reviews/${r.id}">Ver</a>
              <button class="btn sm" type="button" data-pr-comment-url="/reviews/${r.id}/pr-comment">Comentário PR</button>
              <a class="btn sm" href="/admin/reviews/${r.id}/edit">Editar</a>
              <form class="inline" method="post" action="/admin/reviews/${r.id}/delete" onsubmit="return confirm('Excluir este review?')">
                <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
                <button class="btn sm danger" type="submit">Excluir</button>
              </form>
            </div>
          </div>`;
        })
        .join("")}</div>`
    : `<div class="empty">Nenhum review ainda. Crie o primeiro.</div>`;

  const viewerRows = viewers.length
    ? `<div class="list">${viewers
        .map((v) => {
          const activeLinks = magicLinksFor(v.id);
          const linkBadges = activeLinks.length
            ? activeLinks
                .map(
                  (link) => `<div class="d">Magic link ativo até ${fmtDate(link.expiresAt)}</div>`
                )
                .join("")
            : "";
          const revokeForms = activeLinks
            .map(
              (link) => `<form class="inline" method="post" action="/admin/magic-links/${link.id}/revoke" onsubmit="return confirm('Revogar este magic link?')">
                <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
                <button class="btn sm danger" type="submit">Revogar link</button>
              </form>`
            )
            .join("");
          return `<div class="review">
            <div class="meta"><div class="t">${escapeHtml(v.email)}</div>
            <div class="d">Criado ${fmtDate(v.createdAt)}</div>${linkBadges}</div>
            <div class="row-actions">
              ${
                emailInvitesEnabled
                  ? `<form class="inline" method="post" action="/admin/users/${v.id}/invitations">
                <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
                <button class="btn sm primary" type="submit">Enviar convite</button>
              </form>`
                  : ""
              }
              <form class="inline" method="post" action="/admin/users/${v.id}/magic-links">
                <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
                <button class="btn sm" type="submit">Gerar magic link</button>
              </form>
              ${revokeForms}
              <form class="inline" method="post" action="/admin/users/${v.id}/delete" onsubmit="return confirm('Remover este viewer?')">
                <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
                <button class="btn sm danger" type="submit">Remover</button>
              </form>
            </div>
          </div>`;
        })
        .join("")}</div>`
    : `<div class="empty">Nenhum viewer cadastrado.</div>`;

  const body = `
  <div class="section-h"><h2>Reviews</h2><span class="grow"></span><a class="btn primary" href="/admin/reviews/new">+ Novo review</a></div>
  ${reviewRows}

  <div class="section-h"><h2>Viewers</h2></div>
  <p class="muted" style="font-size:.84rem;margin:-6px 0 14px">${
    emailInvitesEnabled
      ? "Envio de convite por email ativado. O magic link manual continua disponível como fallback."
      : "Envio por email desativado. Configure EMAIL_PROVIDER_URL para habilitar convites; por enquanto use magic link manual."
  }</p>
  ${viewerRows}
  <div class="card" style="margin-top:16px">
    <form method="post" action="/admin/users">
      <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
      <div class="grid2">
        <div class="field"><label>Email do viewer</label><input type="email" name="email" required></div>
        <div class="field"><label>Senha inicial</label><input type="text" name="password" required></div>
      </div>
      <button class="btn primary" type="submit">Adicionar viewer</button>
      <span class="muted" style="font-size:.8rem;margin-left:10px">A pessoa entra com esse email/senha e vê só o que você atribuir.</span>
    </form>
  </div>

  <div class="section-h"><h2>Configurações da IA</h2></div>
  <div class="card">
    <form method="post" action="/admin/settings">
      <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
      <div class="grid2">
        <div class="field">
          <label>Temperatura — esforço criativo (0 = fiel e determinístico · 1 = mais livre)</label>
          <input type="number" name="temperature" min="0" max="1" step="0.05" value="${escapeHtml(String(settings.temperature ?? 0.2))}">
        </div>
        <div class="field">
          <label>Tamanho máximo da resposta (tokens)</label>
          <input type="number" name="max_tokens" min="256" max="32000" step="256" value="${escapeHtml(String(settings.maxTokens ?? 8192))}">
        </div>
      </div>
      <div class="field">
        <label>Modelo (definido no .env)</label>
        <input type="text" value="${escapeHtml(llmModel)}" disabled>
      </div>
      <div class="row-actions">
        <button class="btn primary" type="submit">Salvar</button>
        <span class="muted" style="font-size:.8rem">${
          aiEnabled
            ? "Usada na formatação por IA. 0.2 é um bom padrão para formatar sem inventar."
            : "⚠️ Defina <span class='mono'>LLM_API_KEY</span> no <span class='mono'>.env</span> para ativar a formatação por IA."
        }</span>
      </div>
    </form>
  </div>
  ${clipboardActionsScript()}`;
  return layout({ title: "Painel", user, body, active: "admin" });
}

export function reviewSuccess({ user, review, viewers, csrf, reviewUrl }) {
  user = { ...user, _csrf: csrf };
  const kind =
    review.format === "structured"
      ? `estruturado · ${review.data?.findings?.length || 0} findings`
      : "html";
  const viewerList = viewers.length
    ? `<div class="list">${viewers
        .map(
          (v) => `<div class="review">
            <div class="meta"><div class="t">${escapeHtml(v.email)}</div>
            <div class="d">Criado ${fmtDate(v.createdAt)}</div></div>
          </div>`
        )
        .join("")}</div>`
    : `<div class="empty">Nenhum viewer atribuído. Por enquanto, só o admin acessa este review.</div>`;

  const body = `
  <h1>Review criado</h1>
  <p class="sub">Agora copie o comentário curto para o PR ou abra o review completo para conferir.</p>

  <div class="card">
    <div class="field">
      <label>Link do review</label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <input type="text" readonly value="${escapeHtml(reviewUrl)}" style="flex:1;min-width:260px">
        <button class="btn" type="button" data-copy-text="${escapeHtml(reviewUrl)}">Copiar link</button>
      </div>
    </div>
    <div style="margin:0 0 16px">
      <div style="font-weight:650;font-size:1.02rem">${escapeHtml(review.title)}</div>
      ${review.subtitle ? `<div style="color:var(--muted);font-size:.85rem;margin-top:2px">${escapeHtml(review.subtitle)}</div>` : ""}
      <div style="color:var(--faint);font-size:.76rem;margin-top:4px">Atualizado ${fmtDate(review.updatedAt)}</div>
      <div style="margin-top:8px"><span class="pill">${escapeHtml(kind)}</span></div>
    </div>
    <div class="row-actions">
      <button class="btn primary" type="button" data-pr-comment-url="/reviews/${review.id}/pr-comment">Comentário PR</button>
      <a class="btn" href="/reviews/${review.id}">Abrir review</a>
      <a class="btn" href="/admin">Voltar ao painel</a>
      <a class="btn" href="/admin/reviews/${review.id}/edit">Editar</a>
    </div>
  </div>

  <div class="section-h"><h2>Viewers atribuídos</h2><span class="grow"></span><span class="pill">${viewers.length}</span></div>
  ${viewerList}
  ${clipboardActionsScript()}`;
  return layout({ title: "Review criado", user, body, active: "admin" });
}

export function magicLinkCreated({ user, viewer, csrf, magicUrl, link, delivery = null }) {
  user = { ...user, _csrf: csrf };
  const sentBox = delivery?.sent
    ? `<div class="ok">Convite enviado por email para ${escapeHtml(viewer.email)}. O link também fica abaixo para fallback manual.</div>`
    : delivery?.error
      ? `<div class="err">Não foi possível enviar o email: ${escapeHtml(delivery.error)}. Copie e envie o link manualmente.</div>`
      : "";
  const body = `
  <h1>${delivery?.sent ? "Convite enviado" : "Magic link criado"}</h1>
  <p class="sub">${delivery?.sent ? "O email foi disparado para o viewer. O token aparece aqui como fallback." : "Copie e envie manualmente para o viewer. O token aparece só nesta tela."}</p>

  <div class="card">
    ${sentBox}
    <div class="field">
      <label>Viewer</label>
      <input type="text" readonly value="${escapeHtml(viewer.email)}">
    </div>
    <div class="field">
      <label>Magic link</label>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <input type="text" readonly value="${escapeHtml(magicUrl)}" style="flex:1;min-width:260px">
        <button class="btn" type="button" data-copy-text="${escapeHtml(magicUrl)}">Copiar link</button>
      </div>
    </div>
    <p class="muted" style="font-size:.84rem;margin:0 0 16px">Expira em ${fmtDate(link.expiresAt)}. O link é de uso único e não concede acesso a reviews não atribuídos ao viewer.</p>
    <div class="row-actions">
      <a class="btn primary" href="/admin">Voltar ao painel</a>
      <form class="inline" method="post" action="/admin/magic-links/${link.id}/revoke" onsubmit="return confirm('Revogar este magic link?')">
        <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
        <button class="btn danger" type="submit">Revogar</button>
      </form>
    </div>
  </div>
  ${clipboardActionsScript()}`;
  return layout({ title: "Magic link criado", user, body, active: "admin" });
}

const STRUCTURED_PLACEHOLDER = `---
title: "PR #13256 — Revisão Profunda"   # aspas: títulos com # quebram o YAML sem elas
repo: org/repo
pr: 13256
verdict: request_changes    # approve | comment | request_changes
---

Resumo do review em **markdown** (opcional).

## high · correctness · N+1 no ProdutosController#index
file: app/controllers/produtos_controller.rb:42-48

Explicação do problema em markdown...

\`\`\`suggestion ruby
- @produtos = Produto.all
+ @produtos = Produto.includes(:categoria)
\`\`\``;

// Prompt pronto para colar em qualquer IA (ChatGPT, Claude Code, etc.) e receber
// um review no formato estruturado. Sem API — é só copiar/colar.
const FENCE = "```"; // três crases, sem dor de cabeça de escape
const PROMPT_FOR_AI = [
  "Você é um revisor de código sênior. Revise o material no final e produza a REVISÃO no formato estruturado do Apontiq (Markdown com frontmatter). Responda APENAS com o markdown do review — sem texto antes/depois e sem cercar tudo em crase.",
  "",
  "Regras do formato:",
  "- Frontmatter YAML no topo, entre ---:",
  '  - title (obrigatório). Use ASPAS se o título tiver # (ex.: title: "PR #482 — ...").',
  "  - Opcionais: repo, pr, author, verdict (approve | comment | request_changes).",
  "- Um parágrafo de resumo em markdown após o frontmatter (opcional).",
  '- Cada achado é uma seção "## severidade · categoria · título".',
  "  - Severidade (obrigatória): critical | high | medium | low | info.",
  "  - Categoria é livre (correctness, security, performance, style...).",
  '- Opcional, na 1ª linha da seção: "file: caminho/arquivo.rb:12-18".',
  "- Depois, a explicação do achado em markdown (obrigatória).",
  `- Sugestão (opcional): bloco ${FENCE}suggestion <linguagem> com linhas "- " (remover) e "+ " (adicionar), ou só o código novo para substituição.`,
  "",
  "Exemplo de saída:",
  "---",
  'title: "PR #482 — Cadastro de assinaturas"',
  "repo: org/repo",
  "pr: 482",
  "verdict: request_changes",
  "---",
  "",
  "Resumo em markdown.",
  "",
  "## high · correctness · N+1 ao listar assinaturas",
  "file: app/controllers/subscriptions_controller.rb:18-24",
  "",
  "Explicação do problema...",
  "",
  `${FENCE}suggestion ruby`,
  "- @subscriptions = current_account.subscriptions",
  "+ @subscriptions = current_account.subscriptions.includes(:plan)",
  FENCE,
  "",
  "=== MATERIAL PARA REVISAR (cole o diff, o PR ou o código abaixo) ===",
  "",
].join("\n");

const STRUCTURE_HELP = `Campos obrigatórios: <b>title</b> e ao menos um <b>finding</b> com <b>severity</b>, <b>title</b> e <b>body</b>.
Severidades válidas: <span class="mono">critical | high | medium | low | info</span>.
Aceita <b>Markdown com frontmatter</b> (como o exemplo) <b>ou JSON</b> com a mesma estrutura
(<span class="mono">{ "title": "...", "findings": [ { "severity": "...", "title": "...", "body": "...", "suggestion": { "before": "...", "after": "..." } } ] }</span>).
Se algo faltar ou for inválido, o app recusa e mostra o erro.`;

export function reviewForm({
  user,
  review,
  viewers,
  assigned,
  csrf,
  errors = [],
  notice = "",
  draft = null,
  aiEnabled = false,
  aiSettings = {},
}) {
  user = { ...user, _csrf: csrf };
  const isEdit = !!review;
  const action = isEdit ? `/admin/reviews/${review.id}` : "/admin/reviews";
  const assignedSet = new Set(assigned || []);
  const d = draft || {};
  const fmt = d.format || review?.format || "structured";
  const val = (key) => escapeHtml(d[key] ?? review?.[key] ?? "");
  const checks = viewers.length
    ? `<div class="checks">${viewers
        .map(
          (v) => `<label class="check"><input type="checkbox" name="viewers[]" value="${v.id}" ${
            assignedSet.has(v.id) ? "checked" : ""
          }> ${escapeHtml(v.email)}</label>`
        )
        .join("")}</div>`
    : `<div class="empty">Cadastre viewers no painel para poder atribuir.</div>`;

  const errBox = errors.length
    ? `<div class="err"><b>Não deu para salvar:</b><ul style="margin:6px 0 0;padding-left:18px">${errors
        .map((e) => `<li>${escapeHtml(e)}</li>`)
        .join("")}</ul></div>`
    : "";
  const noticeBox = notice ? `<div class="ok">${escapeHtml(notice)}</div>` : "";
  const hasSource = String(d.source ?? review?.source ?? "").trim().length > 0;
  const aiOffer =
    aiEnabled && fmt === "structured" && errors.length && hasSource
      ? `<div class="offer">
           <span>O texto não está no formato do contrato. Quer que a <b>IA</b> formate para você?</span>
           <button type="submit" class="btn sm primary" id="rh-ai" formaction="/admin/reviews/format" formnovalidate>✨ Formatar com IA</button>
         </div>`
      : "";

  const structuredChecked = fmt === "structured" ? "checked" : "";
  const htmlChecked = fmt === "html" ? "checked" : "";

  const body = `
  <h1>${isEdit ? "Editar review" : "Novo review"}</h1>
  <p class="sub">Envie o review estruturado (Markdown ou JSON) e o app renderiza no tema padrão — visual consistente entre todos. Ou use HTML cru (legado).</p>
  <form method="post" action="${action}" id="rh-form">
    <input type="hidden" name="_csrf" value="${escapeHtml(csrf)}">
    <div id="rh-flash" class="ok" hidden></div>
    ${noticeBox}
    ${errBox}
    ${aiOffer}
    <div class="field">
      <label>Formato</label>
      <div class="checks" style="grid-template-columns:1fr 1fr">
        <label class="check"><input type="radio" name="format" value="structured" ${structuredChecked}> Estruturado (Markdown / JSON)</label>
        <label class="check"><input type="radio" name="format" value="html" ${htmlChecked}> HTML cru (legado)</label>
      </div>
    </div>
    <div class="grid2">
      <div class="field"><label>Título ${fmt === "structured" ? "(opcional — usa o do arquivo)" : ""}</label><input type="text" name="title" value="${val("title")}" placeholder="PR #13256 — Revisão Profunda"></div>
      <div class="field"><label>Subtítulo (opcional)</label><input type="text" name="subtitle" value="${val("subtitle")}" placeholder="Asset como unidade escaneável · épico #13187"></div>
    </div>

    <div class="field" id="rh-structured">
      <label>Review estruturado (Markdown com frontmatter, ou JSON)</label>
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap">
        <button type="button" class="btn sm" data-copy="${escapeHtml(PROMPT_FOR_AI)}">📋 Copiar prompt para IA</button>
        <span class="muted" style="font-size:.8rem">${
          aiEnabled
            ? "Cole o review e clique <b>Criar</b>. Se não estiver no formato, a IA se oferece para formatar."
            : `Ou cole no ChatGPT/Claude com o diff e traga o <span class="mono">.md</span> pronto.`
        }</span>
      </div>
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px;flex-wrap:wrap">
        <input type="file" id="rh-source-file" accept=".md,.markdown,.json,text/markdown,application/json">
        <span class="muted" id="rh-file-status" style="font-size:.8rem">Carregue um <span class="mono">.md</span>, <span class="mono">.markdown</span> ou <span class="mono">.json</span>; o conteúdo preenche o campo abaixo.</span>
      </div>
      <textarea name="source" placeholder="${escapeHtml(STRUCTURED_PLACEHOLDER)}">${escapeHtml(d.source ?? review?.source ?? "")}</textarea>
      <details style="margin-top:8px"><summary class="muted" style="cursor:pointer;font-size:.82rem">Estrutura esperada</summary>
        <p class="muted" style="font-size:.82rem;line-height:1.6;margin:8px 0 0">${STRUCTURE_HELP}</p>
        <p style="font-size:.82rem;margin:8px 0 0"><a href="/admin/docs">Ver documentação completa e a API →</a></p></details>
    </div>

    <div class="field" id="rh-html">
      <label>HTML do review</label>
      <textarea name="bodyHtml" placeholder="&lt;title&gt;...&lt;/title&gt;&lt;style&gt;...&lt;/style&gt; ...ou um documento HTML completo...">${escapeHtml(d.bodyHtml ?? review?.bodyHtml ?? "")}</textarea>
    </div>

    <div class="field"><label>Quem pode ver</label>${checks}</div>
    <div class="row-actions">
      <button class="btn primary" type="submit">${isEdit ? "Salvar" : "Criar review"}</button>
      <a class="btn" href="/admin">Cancelar</a>
    </div>
  </form>

  <div class="modal" id="rh-modal" hidden>
    <div class="modal-card">
      <h3>Formato inválido</h3>
      <div id="rh-modal-err" class="err"></div>
      ${
        aiEnabled
          ? `<p class="muted" style="font-size:.85rem;margin:0 0 4px">Quer que a IA reorganize no contrato? Ajuste se quiser:</p>
      <div class="modal-config">
        <div class="field"><label>Temperatura <span id="rh-temp-v" class="mono"></span></label><input type="range" id="rh-temp" min="0" max="1" step="0.05" value="${escapeHtml(String(aiSettings.temperature ?? 0.2))}"></div>
        <div class="field"><label>Tamanho máx. (tokens)</label><input type="number" id="rh-maxtokens" min="256" max="32000" step="256" value="${escapeHtml(String(aiSettings.maxTokens ?? 8192))}"></div>
      </div>
      <div class="progress" id="rh-progress" hidden><span class="spinner"></span> Formatando com IA… <b id="rh-elapsed">0s</b></div>
      <div class="modal-actions">
        <button type="button" class="btn primary" id="rh-format-btn">✨ Formatar com IA</button>
        <button type="button" class="btn" data-close-modal>Fechar</button>
      </div>
      <p class="muted" style="font-size:.78rem;margin:8px 0 0">Modelos de raciocínio podem levar ~30–60s. Você pode fechar; o texto é preenchido quando terminar.</p>`
          : `<div class="modal-actions"><button type="button" class="btn" data-close-modal>Fechar</button></div>`
      }
    </div>
  </div>

  <script>
    (function(){
      var form=document.getElementById('rh-form');
      function fmtVal(){var s=document.querySelector('input[name=format]:checked');return s?s.value:'structured';}
      function rhFmt(){
        var s=fmtVal();
        document.getElementById('rh-structured').style.display=s==='structured'?'':'none';
        document.getElementById('rh-html').style.display=s==='html'?'':'none';
      }
      rhFmt();
      var radios=document.querySelectorAll('input[name=format]');
      for(var i=0;i<radios.length;i++)radios[i].addEventListener('change',rhFmt);

      document.addEventListener('click',function(e){
        var b=e.target.closest&&e.target.closest('[data-copy]');if(!b)return;
        var txt=b.getAttribute('data-copy')||'',o=b.textContent;
        function done(){b.textContent='Copiado ✓';setTimeout(function(){b.textContent=o},1400);}
        function fb(){var t=document.createElement('textarea');t.value=txt;document.body.appendChild(t);t.select();try{document.execCommand('copy')}catch(_){}t.remove();done();}
        try{navigator.clipboard.writeText(txt).then(done,fb);}catch(_){fb();}
      });

      var modal=document.getElementById('rh-modal');
      var errEl=document.getElementById('rh-modal-err');
      var flash=document.getElementById('rh-flash');
      var fmtBtn=document.getElementById('rh-format-btn');
      var prog=document.getElementById('rh-progress');
      var elapsed=document.getElementById('rh-elapsed');
      var tempEl=document.getElementById('rh-temp');
      var tempV=document.getElementById('rh-temp-v');
      var maxEl=document.getElementById('rh-maxtokens');
      var csrf=form.querySelector('[name=_csrf]').value;
      var srcEl=form.querySelector('[name=source]');
      var fileEl=document.getElementById('rh-source-file');
      var fileStatus=document.getElementById('rh-file-status');
      var validated=false,pollT=null,timerT=null,startedAt=0;

      function esc(s){var d=document.createElement('div');d.textContent=s==null?'':s;return d.innerHTML;}
      function listErrors(title,errs){errEl.innerHTML='<b>'+esc(title)+'</b><ul style="margin:6px 0 0;padding-left:18px">'+errs.map(function(e){return '<li>'+esc(e)+'</li>';}).join('')+'</ul>';}
      function openModal(){modal.hidden=false;}
      function closeModal(){modal.hidden=true;} // não para o polling: o job segue e preenche ao terminar
      function stopTimer(){if(timerT){clearInterval(timerT);timerT=null;}if(pollT){clearTimeout(pollT);pollT=null;}if(prog)prog.hidden=true;if(fmtBtn)fmtBtn.disabled=false;}
      function post(url,data){var b=[];for(var k in data)b.push(encodeURIComponent(k)+'='+encodeURIComponent(data[k]));return fetch(url,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:b.join('&')});}

      if(tempEl&&tempV){tempV.textContent=tempEl.value;tempEl.addEventListener('input',function(){tempV.textContent=tempEl.value;});}
      if(fileEl&&fileStatus)fileEl.addEventListener('change',function(){
        var file=fileEl.files&&fileEl.files[0];
        if(!file)return;
        var name=file.name||'',lower=name.toLowerCase();
        var ok=/\\.(md|markdown|json)$/.test(lower);
        if(!ok){
          fileStatus.innerHTML='Arquivo recusado: use <span class="mono">.md</span>, <span class="mono">.markdown</span> ou <span class="mono">.json</span>.';
          fileStatus.style.color='var(--danger)';
          fileEl.value='';
          return;
        }
        var reader=new FileReader();
        fileStatus.textContent='Lendo '+name+'...';
        fileStatus.style.color='';
        reader.onload=function(){
          srcEl.value=String(reader.result||'');
          validated=false;
          fileStatus.textContent='Arquivo carregado: '+name+'. Revise o conteúdo antes de salvar.';
          fileStatus.style.color='var(--good)';
        };
        reader.onerror=function(){
          fileStatus.textContent='Não foi possível ler o arquivo. Tente novamente ou cole o conteúdo.';
          fileStatus.style.color='var(--danger)';
        };
        reader.readAsText(file);
      });
      var closers=document.querySelectorAll('[data-close-modal]');
      for(var c=0;c<closers.length;c++)closers[c].addEventListener('click',closeModal);
      if(modal)modal.addEventListener('click',function(e){if(e.target===modal)closeModal();});

      form.addEventListener('submit',function(e){
        if(validated)return;
        if(fmtVal()!=='structured')return;
        if(e.submitter&&e.submitter.getAttribute('formaction'))return;
        e.preventDefault();
        if(flash)flash.hidden=true;
        post('/admin/ai/validate',{source:srcEl.value,_csrf:csrf}).then(function(r){return r.json();}).then(function(j){
          if(j.ok){validated=true;form.submit();}
          else{listErrors('Corrija estes pontos:',j.errors||['inválido']);openModal();}
        }).catch(function(){validated=true;form.submit();});
      });

      if(fmtBtn)fmtBtn.addEventListener('click',function(){
        var data={source:srcEl.value,_csrf:csrf};
        if(tempEl)data.temperature=tempEl.value;
        if(maxEl)data.max_tokens=maxEl.value;
        fmtBtn.disabled=true;prog.hidden=false;startedAt=Date.now();tick();timerT=setInterval(tick,1000);
        post('/admin/ai/format',data).then(function(r){return r.json();}).then(function(j){
          if(j.error){stopTimer();errEl.innerHTML='<b>'+esc(j.error)+'</b>';return;}
          if(!j.jobId){stopTimer();errEl.innerHTML='<b>Falha ao iniciar a formatação.</b>';return;}
          pollJob(j.jobId);
        }).catch(function(){stopTimer();errEl.innerHTML='<b>Falha de rede ao iniciar.</b>';});
      });
      function tick(){elapsed.textContent=Math.round((Date.now()-startedAt)/1000)+'s';}
      function pollJob(id){
        fetch('/admin/ai/format/'+id).then(function(r){return r.json();}).then(function(j){
          if(j.status==='pending'){pollT=setTimeout(function(){pollJob(id);},1500);return;}
          stopTimer();
          if(j.status==='error'){openModal();listErrors('Erro na IA:',(j.errors&&j.errors.length)?j.errors:['desconhecido']);return;}
          srcEl.value=j.result||srcEl.value;
          if(j.errors&&j.errors.length){openModal();listErrors('A IA formatou, mas ainda há pendências — ajuste ou edite:',j.errors);}
          else{closeModal();if(flash){flash.textContent='Formatado pela IA e válido ✓ — confira e clique em Criar review.';flash.hidden=false;}}
        }).catch(function(){pollT=setTimeout(function(){pollJob(id);},2000);});
      }
    })();
  </script>`;
  return layout({ title: isEdit ? "Editar review" : "Novo review", user, body, active: "admin" });
}

export function reviewView({ user, review, csrf }) {
  // Página em tela cheia: barra fina + iframe isolado com o HTML do review.
  return `<!doctype html><html lang="pt-br"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(review.title)} · Apontiq</title>
<style>${SHELL_CSS}
  html,body{height:100%}
  .viewbar{display:flex;align-items:center;gap:14px;padding:10px 18px;border-bottom:1px solid var(--border);background:var(--surface)}
  .viewbar .t{font-weight:650;font-size:.95rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .viewbar .s{color:var(--muted);font-size:.8rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .frame{border:0;width:100%;height:calc(100vh - 49px);display:block;background:var(--ground)}
</style></head>
<body>
  <div class="viewbar">
    <a class="btn sm" href="/">← Voltar</a>
    <div style="min-width:0;flex:1">
      <div class="t">${escapeHtml(review.title)}</div>
      ${review.subtitle ? `<div class="s">${escapeHtml(review.subtitle)}</div>` : ""}
    </div>
    <button class="btn sm" type="button" id="rh-copy-pr" data-pr-comment-url="/reviews/${review.id}/pr-comment">Comentário PR</button>
    <a class="btn sm" href="/reviews/${review.id}/raw" target="_blank" rel="noopener">Abrir isolado ↗</a>
  </div>
  <iframe class="frame" id="rh-review-frame" src="/reviews/${review.id}/raw?embedded=1" title="${escapeHtml(review.title)}" sandbox="allow-scripts allow-popups allow-downloads"></iframe>
  ${clipboardActionsScript()}
  <script>
    (function(){
      var frame=document.getElementById('rh-review-frame');
      if(!frame)return;
      var csrf=${JSON.stringify(csrf || "")};
      function reply(payload){
        try{frame.contentWindow.postMessage(payload,'*');}catch(_){}
      }
      function syncHash(){
        var hash=window.location.hash||'';
        var src='/reviews/${review.id}/raw?embedded=1'+hash;
        if(frame.getAttribute('src')!==src)frame.setAttribute('src',src);
      }
      syncHash();
      window.addEventListener('hashchange',syncHash);
      window.addEventListener('message',function(e){
        if(e.source!==frame.contentWindow)return;
        var msg=e.data||{};
        if(msg.type!=='rh:setFindingStatus'&&msg.type!=='rh:addFindingComment')return;
        var findingId=String(msg.findingId||'');
        if(!/^[\\w-]+$/.test(findingId)){
          reply({type:msg.type==='rh:addFindingComment'?'rh:findingCommentError':'rh:findingStatusError',findingId:findingId,error:'Finding inválido.'});
          return;
        }
        if(msg.type==='rh:addFindingComment'){
          var commentBody=new URLSearchParams({body:String(msg.body||''),_csrf:csrf}).toString();
          fetch('/reviews/${review.id}/findings/'+encodeURIComponent(findingId)+'/comments',{
            method:'POST',
            credentials:'same-origin',
            headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},
            body:commentBody
          }).then(function(r){
            return r.json().catch(function(){return {ok:false,error:'Resposta inválida.'};}).then(function(j){
              if(!r.ok||!j.ok)throw new Error(j.error||('HTTP '+r.status));
              reply({type:'rh:findingCommentSaved',findingId:j.findingId,comment:j.comment});
            });
          }).catch(function(err){
            reply({type:'rh:findingCommentError',findingId:findingId,error:err.message||'Não foi possível comentar.'});
          });
          return;
        }
        var status=String(msg.status||'');
        var body=new URLSearchParams({status:status,_csrf:csrf}).toString();
        fetch('/reviews/${review.id}/findings/'+encodeURIComponent(findingId)+'/status',{
          method:'POST',
          credentials:'same-origin',
          headers:{'Content-Type':'application/x-www-form-urlencoded','Accept':'application/json'},
          body:body
        }).then(function(r){
          return r.json().catch(function(){return {ok:false,error:'Resposta inválida.'};}).then(function(j){
            if(!r.ok||!j.ok)throw new Error(j.error||('HTTP '+r.status));
            reply({type:'rh:findingStatusSaved',findingId:j.findingId,status:j.status,changed:!!j.changed,event:j.event||null});
          });
        }).catch(function(err){
          reply({type:'rh:findingStatusError',findingId:findingId,error:err.message||'Não foi possível salvar.'});
        });
      });
    })();
  </script>
</body></html>`;
}

// --- Documentação (admin) ----------------------------------------------------
const DOC_MD_EXAMPLE = `---
title: "PR #482 — Cadastro de assinaturas"   # aspas: título com # quebra o YAML
repo: acme/billing
pr: 482
verdict: request_changes        # approve | comment | request_changes
---

Resumo do review em **markdown** (opcional).

## high · correctness · N+1 ao listar assinaturas
file: app/controllers/subscriptions_controller.rb:18-24

Explicação do problema em markdown...

\`\`\`suggestion ruby
- @subscriptions = current_account.subscriptions
+ @subscriptions = current_account.subscriptions.includes(:plan)
\`\`\``;

const DOC_JSON_EXAMPLE = `{
  "title": "PR #491 — Exportação CSV",
  "verdict": "comment",
  "summary": "Visão geral em markdown.",
  "findings": [
    {
      "severity": "medium",
      "category": "correctness",
      "title": "CSV não escapa vírgulas",
      "file": "app/exporters/report_csv.rb",
      "lines": [12, 20],
      "body": "Explicação em **markdown**.",
      "suggestion": {
        "language": "ruby",
        "before": "[a, b].join(\\",\\")",
        "after": "CSV.generate { |c| c << [a, b] }"
      }
    }
  ]
}`;

const DOC_CURL = `B=http://localhost:4000
J=cookies.txt

# 1) pega o cookie CSRF
curl -s -c $J $B/login -o /dev/null
CSRF=$(awk '$6=="csrf"{print $7}' $J)

# 2) login (guarda o cookie de sessão sid)
curl -s -b $J -c $J $B/login -o /dev/null \\
  --data-urlencode email=admin@admin.com \\
  --data-urlencode password=SUA_SENHA \\
  --data-urlencode _csrf=$CSRF
CSRF=$(awk '$6=="csrf"{print $7}' $J)

# 3) cria um review estruturado a partir de um arquivo .md ou .json
curl -s -b $J $B/admin/reviews \\
  --data-urlencode format=structured \\
  --data-urlencode source@review.md \\
  --data-urlencode _csrf=$CSRF`;

const DOC_JSON_API_CURL = `B=http://localhost:4000
J=cookies.txt

# 1) pega cookie e token CSRF
SESSION=$(curl -s -c $J $B/api/session)
CSRF=$(node -e 'process.stdin.on("data",d=>console.log(JSON.parse(d).csrf))' <<< "$SESSION")

# 2) login JSON
curl -s -b $J -c $J -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF" \\
  -d '{"email":"admin@admin.com","password":"SUA_SENHA"}' \\
  $B/api/session

# 3) cria review estruturado
curl -s -b $J -H "Content-Type: application/json" -H "X-CSRF-Token: $CSRF" \\
  -d '{"format":"structured","source":"---\\ntitle: Demo\\n---\\n\\n## high · correctness · Falha\\n\\nDetalhe.","viewerIds":[]}' \\
  $B/api/reviews`;

function docRow(campo, nivel, obrig, desc) {
  const flag = obrig ? `<span class="req">sim</span>` : `<span class="opt">não</span>`;
  return `<tr><td><span class="mono">${escapeHtml(campo)}</span></td><td>${nivel}</td><td>${flag}</td><td>${desc}</td></tr>`;
}

const pre = (text) => `<pre><code>${escapeHtml(text)}</code></pre>`;

export function docsPage({ user, csrf }) {
  user = { ...user, _csrf: csrf };
  const sevList = `<span class="mono">${SEVERITIES.join(" | ")}</span>`;
  const verdictList = `<span class="mono">${VERDICTS.join(" | ")}</span>`;
  const statusList = `<span class="mono">${FINDING_STATUSES.map((s) => `${s} (${FINDING_STATUS_LABELS[s]})`).join(" | ")}</span>`;

  const fields = [
    docRow("title", "topo", true, "Título do review."),
    docRow("subtitle", "topo", false, "Subtítulo. Se vazio, o app usa o do arquivo."),
    docRow("repo", "topo", false, "Repositório, ex.: <span class='mono'>org/repo</span>."),
    docRow("pr", "topo", false, "Número do PR."),
    docRow("author", "topo", false, "Quem fez o review."),
    docRow("verdict", "topo", false, `Um de ${verdictList}.`),
    docRow("summary", "topo", false, "Markdown com a visão geral. No .md, é o texto antes do primeiro <span class='mono'>##</span>."),
    docRow("findings", "topo", true, "Lista com <b>ao menos 1</b> finding."),
    docRow("findings[].severity", "finding", true, `Um de ${sevList}.`),
    docRow("findings[].title", "finding", true, "Título curto do finding."),
    docRow("findings[].body", "finding", true, "Markdown com a explicação."),
    docRow("findings[].category", "finding", false, "Ex.: correctness, security, performance, style."),
    docRow("findings[].file", "finding", false, "Caminho do arquivo."),
    docRow("findings[].lines", "finding", false, "<span class='mono'>[42]</span> ou <span class='mono'>[42, 48]</span>."),
    docRow("findings[].suggestion", "finding", false, "<span class='mono'>{ before, after }</span> (diff) ou <span class='mono'>{ code }</span> (substituição), com <span class='mono'>language</span> opcional."),
  ].join("");

  const endpoints = [
    ["GET", "/healthz", "pública", "Healthcheck operacional para hospedagem. Retorna JSON sem sessão nem dados sensíveis, incluindo o campo storage."],
    ["POST", "/login", "pública", "<span class='mono'>email</span>, <span class='mono'>password</span>, <span class='mono'>_csrf</span> → cookie de sessão <span class='mono'>sid</span>."],
    ["GET", "/magic/:token", "pública", "Consome magic link válido, cria sessão do viewer e redireciona para <span class='mono'>/</span>. O link é de uso único e não concede reviews extras."],
    ["POST", "/logout", "login", "Encerra a sessão."],
    ["GET", "/reviews/:id", "login + acesso", "Página do review (barra + iframe isolado)."],
    ["GET", "/reviews/:id/pr-comment", "login + acesso", "Comentário curto em Markdown para copiar e colar no PR."],
    ["GET", "/reviews/:id/raw", "login + acesso", "HTML do review renderizado (servido dentro do iframe)."],
    ["POST", "/reviews/:id/findings/:findingId/status", "admin", `Atualiza status de um finding estruturado. Campo: <span class='mono'>status</span> (${statusList}) e <span class='mono'>_csrf</span>.`],
    ["POST", "/reviews/:id/findings/:findingId/comments", "login + acesso", "Adiciona comentário interno ao finding. Campos: <span class='mono'>body</span> e <span class='mono'>_csrf</span>."],
    ["POST", "/admin/reviews", "admin", "Cria review. Campos: <span class='mono'>format</span> (structured|html), <span class='mono'>title</span>, <span class='mono'>subtitle</span>, <span class='mono'>source</span> (md/json) ou <span class='mono'>bodyHtml</span>, <span class='mono'>viewers[]</span>, <span class='mono'>_csrf</span>."],
    ["GET", "/admin/reviews/:id/success", "admin", "Tela pós-criação com link, comentário PR e viewers atribuídos."],
    ["POST", "/admin/reviews/:id", "admin", "Edita review (mesmos campos)."],
    ["POST", "/admin/reviews/:id/delete", "admin", "Exclui review."],
    ["POST", "/admin/users", "admin", "Cria viewer: <span class='mono'>email</span>, <span class='mono'>password</span>."],
    ["POST", "/admin/users/:id/delete", "admin", "Remove viewer."],
    ["POST", "/admin/users/:id/magic-links", "admin", "Gera magic link de uso único para um viewer existente."],
    ["POST", "/admin/users/:id/invitations", "admin", "Gera magic link e envia convite por email se <span class='mono'>EMAIL_PROVIDER_URL</span> estiver configurada."],
    ["POST", "/admin/magic-links/:id/revoke", "admin", "Revoga magic link ativo."],
  ]
    .map(([mth, path, auth, desc]) => `<tr><td><span class="mono">${mth}</span></td><td><span class="mono">${escapeHtml(path)}</span></td><td>${auth}</td><td>${desc}</td></tr>`)
    .join("");

  const jsonEndpoints = [
    ["GET/POST/DELETE", "/api/session", "pública/login", "CSRF, login e logout em JSON."],
    ["GET/POST/PUT/DELETE", "/api/reviews, /api/reviews/:id", "login/admin", "Lista, cria, lê, edita e exclui reviews."],
    ["GET/PUT", "/api/reviews/:id/assignments", "admin", "Lê e atualiza viewers atribuídos."],
    ["GET", "/api/reviews/:id/pr-comment", "login + acesso", "Gera comentário curto para PR."],
    ["PUT", "/api/reviews/:id/findings/:findingId/status", "admin", `Atualiza status (${statusList}).`],
    ["GET", "/api/reviews/:id/comments", "login + acesso", "Lista comentários internos do review."],
    ["POST", "/api/reviews/:id/findings/:findingId/comments", "login + acesso", "Cria comentário interno por finding."],
    ["GET/POST/DELETE", "/api/viewers, /api/viewers/:id", "admin", "Lista, cria e remove viewers."],
    ["GET/POST/DELETE", "/api/viewers/:id/magic-links, /api/viewers/:id/invitations, /api/magic-links/:id", "admin", "Lista, gera, envia convite e revoga magic links."],
    ["POST", "/api/magic-links/consume", "pública", "Consome token e cria sessão do viewer."],
    ["GET/PUT", "/api/settings", "admin", "Lê e salva configurações de IA."],
    ["POST/GET", "/api/ai/validate, /api/ai/format, /api/ai/format/:jobId", "admin", "Valida review e controla jobs de formatação por IA."],
  ]
    .map(([mth, path, auth, desc]) => `<tr><td><span class="mono">${mth}</span></td><td><span class="mono">${escapeHtml(path)}</span></td><td>${auth}</td><td>${desc}</td></tr>`)
    .join("");

  const body = `
  <h1>Documentação</h1>
  <p class="sub">Regras do review estruturado e a API HTTP para criar reviews (por script ou por um gerador).</p>

  <div class="section-h"><h2>Fluxo recomendado</h2></div>
  <div class="card">
    <p style="margin-top:0">Crie ou importe o review colando o conteúdo ou carregando um arquivo <span class="mono">.md</span>, <span class="mono">.markdown</span> ou <span class="mono">.json</span>, e atribua os viewers. Depois de salvar, a tela de sucesso mostra o link do review, quem recebeu acesso e o botão <b>Comentário PR</b> para copiar um resumo curto com link para o Apontiq. Cole esse texto no PR em vez de publicar o review inteiro como comentário.</p>
    <p class="muted" style="font-size:.82rem">Convites por email e rótulos do comentário PR usam <span class="mono">APP_LOCALE</span> (<span class="mono">pt-BR</span> ou <span class="mono">en</span>). O conteúdo do review não é traduzido automaticamente.</p>
    <p class="muted" style="font-size:.82rem">Dentro de reviews estruturados, cada finding tem <b>Copiar link</b> para gerar um permalink direto para aquele achado. Admins também podem alterar status por finding pela página do review; viewers e a rota <span class="mono">/raw</span> isolada apenas visualizam status e atividade recente.</p>
    <p class="muted" style="font-size:.82rem">Admins e viewers atribuídos podem comentar em cada finding pela página do review. Comentários ficam internos ao Apontiq nesta fase, sem sincronizar GitHub/GitLab.</p>
    <p class="muted" style="font-size:.82rem">Reviews estruturados mostram um resumo de acompanhamento com contagens por status, severidade, categoria e arquivo. A toolbar combina busca e filtros para navegar nesses mesmos dados.</p>
    <p class="muted" style="font-size:.82rem;margin-bottom:0">O link respeita o mesmo controle de acesso: colegas precisam estar logados e atribuídos ao review para abrir. Para reduzir fricção, o painel permite gerar magic link de uso único para um viewer existente; ele autentica o viewer, mas não concede reviews extras. Com <span class="mono">EMAIL_PROVIDER_URL</span>, o painel também envia convite por email usando esse mesmo magic link.</p>
  </div>

  <div class="section-h"><h2>Formato estruturado</h2></div>
  <div class="card">
    <p style="margin-top:0">Um review estruturado é enviado como <b>Markdown com frontmatter</b> ou como <b>JSON</b> — mesma estrutura, duas roupas. No formulário, você pode colar o conteúdo ou carregar um arquivo local; o app lê no browser, preenche o textarea e valida ao salvar. O app renderiza no tema padrão, então todos os reviews ficam com o <b>mesmo visual</b>, resumo agregado, permalink por finding, status, atividade recente e comentários internos.</p>
    <p><b>Obrigatório:</b> <span class="mono">title</span> e ao menos <b>1 finding</b> com <span class="mono">severity</span>, <span class="mono">title</span> e <span class="mono">body</span>. Faltou ou veio inválido → o app <b>recusa e mostra o erro</b>.</p>
    <p><b>Severidades:</b> ${sevList} &nbsp;·&nbsp; <b>Verdict:</b> ${verdictList}</p>
    <p><b>Status por finding:</b> ${statusList}. O status não faz parte do arquivo enviado; ele fica salvo em <span class="mono">review.findingStates</span> e começa como <b>Aberto</b>. Mudanças reais geram eventos em <span class="mono">review.findingStatusHistory</span>, exibidos como atividade recente. Comentários ficam em <span class="mono">review.findingComments</span>. O resumo agregado e os filtros de categoria/arquivo usam <span class="mono">findings[].category</span> e <span class="mono">findings[].file</span> sem persistir estado extra.</p>
    <table class="doc"><thead><tr><th>Campo</th><th>Nível</th><th>Obrigatório</th><th>Descrição</th></tr></thead><tbody>${fields}</tbody></table>
    <p class="muted" style="font-size:.82rem;margin-bottom:0">⚠️ No frontmatter YAML, títulos com <span class="mono">#</span> precisam de <b>aspas</b> (<span class="mono">title: "PR #482…"</span>) — sem elas o <span class="mono">#</span> vira comentário e o título é cortado.</p>
  </div>

  <div class="grid2">
    <div>
      <div class="doc-h">Exemplo — Markdown</div>
      ${pre(DOC_MD_EXAMPLE)}
    </div>
    <div>
      <div class="doc-h">Exemplo — JSON</div>
      ${pre(DOC_JSON_EXAMPLE)}
    </div>
  </div>

  <div class="section-h"><h2>Sugestões de código</h2></div>
  <div class="card">
    <p style="margin-top:0">Cada finding pode ter uma <span class="mono">suggestion</span>:</p>
    <ul style="margin:0;padding-left:20px;line-height:1.9">
      <li><b>Diff</b> — <span class="mono">{ before, after }</span> (JSON) ou um bloco <span class="mono">\`\`\`suggestion</span> com linhas <span class="mono">- </span>/<span class="mono">+ </span> (Markdown). Renderiza em vermelho/verde e usa <span class="mono">language</span> para realce simples quando reconhecido.</li>
      <li><b>Substituição</b> — <span class="mono">{ code }</span> (JSON) ou um bloco <span class="mono">\`\`\`suggestion</span> sem <span class="mono">-/+</span> (Markdown). Linguagem desconhecida cai para texto escapado sem realce.</li>
    </ul>
    <p class="muted" style="font-size:.82rem;margin-bottom:0">Um botão “Copiar” aparece em cada sugestão (copia o <span class="mono">after</span>/<span class="mono">code</span>).</p>
  </div>

  <div class="section-h"><h2>API HTTP</h2></div>
  <div class="card">
    <p style="margin-top:0"><b>Autenticação:</b> cookie de sessão <span class="mono">sid</span> (via <span class="mono">/login</span>). <b>CSRF:</b> toda requisição <span class="mono">POST</span> exige o campo <span class="mono">_csrf</span> igual ao cookie <span class="mono">csrf</span> (double-submit). O corpo é <span class="mono">application/x-www-form-urlencoded</span>.</p>
    <table class="doc"><thead><tr><th>Método</th><th>Rota</th><th>Acesso</th><th>O quê</th></tr></thead><tbody>${endpoints}</tbody></table>
  </div>

  <div class="doc-h">Criar um review via <span class="mono">curl</span></div>
  ${pre(DOC_CURL)}
  <p class="muted" style="font-size:.82rem">Troque <span class="mono">source@review.md</span> por <span class="mono">source@review.json</span> para JSON, ou por <span class="mono">--data-urlencode "source=..."</span> para enviar inline. Veja modelos prontos em <span class="mono">examples/</span>.</p>

  <div class="section-h"><h2>API JSON</h2></div>
  <div class="card">
    <p style="margin-top:0">Rotas <span class="mono">/api/*</span> rodam em paralelo à UI atual. Use <span class="mono">Content-Type: application/json</span>; em mutações envie <span class="mono">X-CSRF-Token</span> com o valor retornado por <span class="mono">GET /api/session</span>. O contrato completo fica em <span class="mono">docs/infra/api-contracts.md</span>.</p>
    <table class="doc"><thead><tr><th>Método</th><th>Rota</th><th>Acesso</th><th>O quê</th></tr></thead><tbody>${jsonEndpoints}</tbody></table>
    <p class="muted" style="font-size:.82rem;margin-bottom:0">Convites por email exigem <span class="mono">EMAIL_PROVIDER_URL</span>. O app envia um <span class="mono">POST</span> JSON ao provedor com destinatário, assunto, texto, HTML e metadados; se falhar, o magic link aparece para envio manual. <span class="mono">APP_LOCALE</span> controla o texto do convite; <span class="mono">EMAIL_SUBJECT</span> sobrescreve apenas o assunto.</p>
  </div>

  <div class="doc-h">Criar review pela API JSON</div>
  ${pre(DOC_JSON_API_CURL)}
  `;
  return layout({ title: "Documentação", user, body, active: "docs" });
}

export function errorPage(message, user = null) {
  const body = `<h1>Ops</h1><p class="sub">${escapeHtml(message)}</p><a class="btn" href="/">← Início</a>`;
  return layout({ title: "Erro", user, body });
}
