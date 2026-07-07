import test from "node:test";
import assert from "node:assert/strict";
import {
  buildMagicLinkInvitation,
  sendMagicLinkInvitation,
} from "../src/application/invitation-use-cases.js";

function fakePorts({
  emailEnabled = true,
  sendEmail,
  subject = "Convite de teste",
  locale = "pt-BR",
  viewer = { id: "viewer-1", role: "viewer", email: "viewer@example.com" },
} = {}) {
  const calls = { create: [], send: [] };
  return {
    calls,
    ports: {
      viewers: {
        find: (id) => (viewer && viewer.id === id ? viewer : null),
      },
      magicLinks: {
        create: (userId, createdBy) => {
          calls.create.push({ userId, createdBy });
          return {
            token: "token-1",
            link: { id: "link-1", userId, createdBy, expiresAt: 1783300000000 },
          };
        },
      },
      email: {
        enabled: () => emailEnabled,
        subject: () => subject,
        send: async (message) => {
          calls.send.push(message);
          if (sendEmail) return sendEmail(message);
          return { ok: true, statusCode: 202 };
        },
      },
      i18n: {
        locale: () => locale,
      },
    },
  };
}

test("buildMagicLinkInvitation creates plain text and escaped HTML", () => {
  const invitation = buildMagicLinkInvitation({
    viewer: { email: "viewer@example.com" },
    magicUrl: "https://review.test/magic/a&b",
    expiresAt: 1783300000000,
    subject: "Assunto",
  });

  assert.equal(invitation.subject, "Assunto");
  assert.match(invitation.text, /https:\/\/review\.test\/magic\/a&b/);
  assert.match(invitation.html, /a&amp;b/);
  assert.doesNotMatch(invitation.html, /href="https:\/\/review\.test\/magic\/a&b"/);
});

test("buildMagicLinkInvitation localizes email copy", () => {
  const invitation = buildMagicLinkInvitation({
    viewer: { email: "viewer@example.com" },
    magicUrl: "https://review.test/magic/token",
    expiresAt: 1783300000000,
    locale: "en",
    productName: "Apontiq",
  });

  assert.equal(invitation.subject, "You received an invitation to Apontiq");
  assert.match(invitation.text, /Hello, viewer@example\.com\./);
  assert.match(invitation.text, /You received access to reviews in Apontiq\./);
  assert.match(invitation.text, /Open the link below to sign in: https:\/\/review\.test\/magic\/token/);
  assert.match(invitation.html, />Open Apontiq<\/a>/);
});

test("sendMagicLinkInvitation does not create a link when email is disabled", async () => {
  const { calls, ports } = fakePorts({ emailEnabled: false });
  const result = await sendMagicLinkInvitation({
    viewerId: "viewer-1",
    actor: { id: "admin-1", role: "admin" },
    ports,
    magicUrlForToken: (token) => `https://review.test/magic/${token}`,
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "email_not_configured");
  assert.deepEqual(calls.create, []);
  assert.deepEqual(calls.send, []);
});

test("sendMagicLinkInvitation creates a magic link and sends invitation email", async () => {
  const { calls, ports } = fakePorts();
  const result = await sendMagicLinkInvitation({
    viewerId: "viewer-1",
    actor: { id: "admin-1", role: "admin" },
    ports,
    magicUrlForToken: (token) => `https://review.test/magic/${token}`,
  });

  assert.equal(result.ok, true);
  assert.equal(result.sent, true);
  assert.equal(result.magicUrl, "https://review.test/magic/token-1");
  assert.deepEqual(calls.create, [{ userId: "viewer-1", createdBy: "admin-1" }]);
  assert.equal(calls.send.length, 1);
  assert.equal(calls.send[0].to, "viewer@example.com");
  assert.equal(calls.send[0].subject, "Convite de teste");
  assert.match(calls.send[0].text, /https:\/\/review\.test\/magic\/token-1/);
  assert.deepEqual(calls.send[0].metadata, {
    kind: "viewer_magic_link",
    viewerId: "viewer-1",
    magicLinkId: "link-1",
    createdBy: "admin-1",
  });
});

test("sendMagicLinkInvitation uses configured locale when subject is not overridden", async () => {
  const { calls, ports } = fakePorts({ subject: "", locale: "en" });
  const result = await sendMagicLinkInvitation({
    viewerId: "viewer-1",
    actor: { id: "admin-1", role: "admin" },
    ports,
    magicUrlForToken: (token) => `https://review.test/magic/${token}`,
  });

  assert.equal(result.ok, true);
  assert.equal(calls.send[0].subject, "You received an invitation to Apontiq");
  assert.match(calls.send[0].text, /Hello, viewer@example\.com\./);
  assert.match(calls.send[0].text, /The link is one-time use/);
});

test("sendMagicLinkInvitation returns manual fallback data when delivery fails", async () => {
  const { calls, ports } = fakePorts({
    sendEmail: async () => {
      throw new Error("provider down");
    },
  });
  const result = await sendMagicLinkInvitation({
    viewerId: "viewer-1",
    actor: { id: "admin-1", role: "admin" },
    ports,
    magicUrlForToken: (token) => `https://review.test/magic/${token}`,
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, "email_send_failed");
  assert.equal(result.error, "provider down");
  assert.equal(result.magicUrl, "https://review.test/magic/token-1");
  assert.equal(result.token, "token-1");
  assert.equal(calls.create.length, 1);
  assert.equal(calls.send.length, 1);
});
