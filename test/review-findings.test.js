import test from "node:test";
import assert from "node:assert/strict";
import { reviewFindingAggregates } from "../src/domain/review-findings.js";

test("reviewFindingAggregates counts status, severity, category and file", () => {
  const data = {
    findings: [
      {
        severity: "low",
        category: "performance",
        file: "app/services/cache.rb",
        title: "Cache miss",
        body: "Cache repeated work.",
      },
      {
        severity: "high",
        category: "security",
        file: "app/controllers/users_controller.rb",
        title: "Auth bypass",
        body: "Require authorization.",
      },
      {
        severity: "medium",
        category: "security",
        file: "app/controllers/users_controller.rb",
        title: "Input not sanitized",
        body: "Escape user input.",
      },
      {
        severity: "info",
        title: "Sem arquivo",
        body: "Apenas nota.",
      },
    ],
  };

  const summary = reviewFindingAggregates(data, {
    "finding-1-auth-bypass": "resolved",
    "finding-3-cache-miss": "discussing",
  });

  assert.equal(summary.total, 4);
  assert.deepEqual(summary.byStatus, {
    open: 2,
    resolved: 1,
    ignored: 0,
    discussing: 1,
  });
  assert.deepEqual(summary.bySeverity, {
    critical: 0,
    high: 1,
    medium: 1,
    low: 1,
    info: 1,
  });
  assert.deepEqual(summary.byCategory, [
    { value: "security", count: 2 },
    { value: "performance", count: 1 },
  ]);
  assert.deepEqual(summary.byFile, [
    { value: "app/controllers/users_controller.rb", count: 2 },
    { value: "app/services/cache.rb", count: 1 },
  ]);
});
