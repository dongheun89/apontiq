import test from "node:test";
import assert from "node:assert/strict";
import {
  consumeMagicLink,
  createMagicLinkForViewer,
  revokeMagicLink,
} from "../src/application/magic-link-use-cases.js";

function fakePorts({ viewer = { id: "viewer-1", role: "viewer", email: "viewer@example.com" }, created = null, consumed = null, revoked = null } = {}) {
  const calls = { create: [], consume: [], revoke: [] };
  const createdResult = created || { token: "token-1", link: { id: "link-1", userId: "viewer-1" } };
  const consumedResult = consumed || { ok: true, user: viewer, link: { id: "link-1" } };
  return {
    calls,
    ports: {
      viewers: {
        find: (id) => (viewer && viewer.id === id ? viewer : null),
      },
      magicLinks: {
        create: (userId, createdBy) => {
          calls.create.push({ userId, createdBy });
          return createdResult;
        },
        consume: (token) => {
          calls.consume.push(token);
          return consumedResult;
        },
        revoke: (linkId, revokedBy) => {
          calls.revoke.push({ linkId, revokedBy });
          return revoked;
        },
      },
    },
  };
}

test("consumeMagicLink delegates token consumption to port", async () => {
  const { calls, ports } = fakePorts();
  const result = await consumeMagicLink({ token: "abc", ports });

  assert.equal(result.ok, true);
  assert.deepEqual(calls.consume, ["abc"]);
});

test("createMagicLinkForViewer rejects missing or non-viewer users", async () => {
  const missing = fakePorts({ viewer: null });
  const missingResult = await createMagicLinkForViewer({
    viewerId: "viewer-1",
    actor: { id: "admin-1", role: "admin" },
    ports: missing.ports,
  });

  assert.deepEqual(missingResult, { ok: false, reason: "viewer_not_found" });
  assert.deepEqual(missing.calls.create, []);

  const adminUser = fakePorts({ viewer: { id: "admin-2", role: "admin", email: "admin@example.com" } });
  const adminResult = await createMagicLinkForViewer({
    viewerId: "admin-2",
    actor: { id: "admin-1", role: "admin" },
    ports: adminUser.ports,
  });

  assert.deepEqual(adminResult, { ok: false, reason: "viewer_not_found" });
  assert.deepEqual(adminUser.calls.create, []);
});

test("createMagicLinkForViewer creates a link for an existing viewer", async () => {
  const { calls, ports } = fakePorts();
  const result = await createMagicLinkForViewer({
    viewerId: "viewer-1",
    actor: { id: "admin-1", role: "admin" },
    ports,
  });

  assert.equal(result.ok, true);
  assert.equal(result.viewer.email, "viewer@example.com");
  assert.equal(result.token, "token-1");
  assert.deepEqual(result.link, { id: "link-1", userId: "viewer-1" });
  assert.deepEqual(calls.create, [{ userId: "viewer-1", createdBy: "admin-1" }]);
});

test("createMagicLinkForViewer reports create failure", async () => {
  const { calls, ports } = fakePorts({ created: null });
  ports.magicLinks.create = (userId, createdBy) => {
    calls.create.push({ userId, createdBy });
    return null;
  };

  const result = await createMagicLinkForViewer({
    viewerId: "viewer-1",
    actor: { id: "admin-1", role: "admin" },
    ports,
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "create_failed");
  assert.equal(result.viewer.id, "viewer-1");
  assert.deepEqual(calls.create, [{ userId: "viewer-1", createdBy: "admin-1" }]);
});

test("revokeMagicLink delegates revocation and preserves redirect-friendly success", async () => {
  const { calls, ports } = fakePorts({ revoked: { id: "link-1", revokedAt: 123 } });
  const result = await revokeMagicLink({
    linkId: "link-1",
    actor: { id: "admin-1", role: "admin" },
    ports,
  });

  assert.equal(result.ok, true);
  assert.deepEqual(result.link, { id: "link-1", revokedAt: 123 });
  assert.deepEqual(calls.revoke, [{ linkId: "link-1", revokedBy: "admin-1" }]);
});
