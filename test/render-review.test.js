import test from "node:test";
import assert from "node:assert/strict";
import { renderReviewDoc } from "../src/render-review.js";

test("renderReviewDoc adds category and file filters without changing status counters", () => {
  const html = renderReviewDoc(
    {
      title: "Review filtravel",
      findings: [
        {
          severity: "medium",
          category: "security",
          title: "Input not sanitized",
          file: "app/controllers/users_controller.rb",
          body: "Escape user input.",
        },
        {
          severity: "low",
          category: "performance",
          title: "Cache miss",
          file: "app/services/cache.rb",
          body: "Cache repeated work.",
        },
        {
          severity: "critical",
          category: "security",
          title: "Auth bypass",
          file: "app/controllers/users_controller.rb",
          body: "Require authorization.",
        },
      ],
    },
    { findingStates: { "finding-2-input-not-sanitized": "resolved" } }
  );

  assert.match(html, /data-category-filter="security">security <b>2<\/b>/);
  assert.match(html, /data-category-filter="performance">performance <b>1<\/b>/);
  assert.match(html, /<select class="filter-select" data-file-filter>/);
  assert.match(html, /<option value="app\/controllers\/users_controller\.rb">app\/controllers\/users_controller\.rb \(2\)<\/option>/);
  assert.match(html, /<option value="app\/services\/cache\.rb">app\/services\/cache\.rb \(1\)<\/option>/);
  assert.match(html, /data-category="security"/);
  assert.match(html, /data-file="app\/controllers\/users_controller\.rb"/);
  assert.match(html, /data-status-filter="open">Aberto <b>2<\/b>/);
  assert.match(html, /data-status-filter="resolved">Resolvido <b>1<\/b>/);
  assert.match(html, /<section class="progress" aria-label="Acompanhamento do review">/);
  assert.match(html, /<div class="progress-kicker">Acompanhamento<\/div>/);
  assert.match(html, /<div class="progress-total"><b>3<\/b><span>findings<\/span><\/div>/);
  assert.match(html, /data-progress-status-count="open">2<\/b>/);
  assert.match(html, /data-progress-status-count="resolved">1<\/b>/);
  assert.match(html, /<span>Crítico<\/span><b>1<\/b>/);
  assert.match(html, /<span>security<\/span><b>2<\/b>/);
  assert.match(html, /<span>app\/controllers\/users_controller\.rb<\/span><b>2<\/b>/);
  assert.match(html, /data-progress-status-count/);
  assert.match(html, /c\.getAttribute\('data-category'\)===category/);
  assert.match(html, /c\.getAttribute\('data-file'\)===file/);
  assert.match(html, /querySelectorAll\('\[data-progress-status-count\]'\)/);
  assert.match(html, /function publicFindingUrl\(id\)/);
});

test("renderReviewDoc renders finding comments and optional comment form", () => {
  const readOnly = renderReviewDoc(
    {
      title: "Review com comentários",
      findings: [
        {
          severity: "high",
          title: "Falha crítica",
          body: "Detalhe.",
        },
      ],
    },
    {
      findingComments: [
        {
          findingId: "finding-1-falha-critica",
          body: "<script>não</script>\nResponder aqui.",
          userEmail: "viewer@example.com",
          userRole: "viewer",
          createdAt: 1,
        },
      ],
    }
  );

  assert.match(readOnly, /Discussão/);
  assert.match(readOnly, /viewer@example\.com/);
  assert.match(readOnly, /&lt;script&gt;não&lt;\/script&gt;/);
  assert.match(readOnly, /Responder aqui\./);
  assert.match(readOnly, /Sem categoria informada/);
  assert.match(readOnly, /Sem arquivo informado/);
  assert.doesNotMatch(readOnly, /<form class="comment-form" data-comment-form=/);

  const editable = renderReviewDoc(
    {
      title: "Review com comentários",
      findings: [{ severity: "high", title: "Falha crítica", body: "Detalhe." }],
    },
    { canComment: true }
  );

  assert.match(editable, /<form class="comment-form" data-comment-form="finding-1-falha-critica"/);
  assert.match(editable, /name="body"/);
});
