export async function consumeMagicLink({ token, ports }) {
  return ports.magicLinks.consume(token);
}

export async function createMagicLinkForViewer({ viewerId, actor, ports }) {
  const viewer = await ports.viewers.find(viewerId);
  if (!viewer || viewer.role !== "viewer") {
    return { ok: false, reason: "viewer_not_found" };
  }

  const created = await ports.magicLinks.create(viewer.id, actor?.id || "");
  if (!created) return { ok: false, reason: "create_failed", viewer };

  return {
    ok: true,
    viewer,
    token: created.token,
    link: created.link,
  };
}

export async function revokeMagicLink({ linkId, actor, ports }) {
  const link = await ports.magicLinks.revoke(linkId, actor?.id || "");
  return { ok: true, link };
}
