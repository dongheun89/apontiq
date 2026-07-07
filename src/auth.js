import { scryptSync, randomBytes, timingSafeEqual, createHmac } from "node:crypto";

// --- Password hashing (scrypt, sem dependências externas) ---------------------
export function hashPassword(pw) {
  const salt = randomBytes(16);
  const hash = scryptSync(String(pw), salt, 64);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

export function verifyPassword(pw, stored) {
  if (!stored || !stored.includes(":")) return false;
  const [saltHex, hashHex] = stored.split(":");
  const salt = Buffer.from(saltHex, "hex");
  const expected = Buffer.from(hashHex, "hex");
  const actual = scryptSync(String(pw), salt, expected.length);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

// --- Sessão: cookie assinado (HMAC-SHA256), sem estado no servidor -----------
function b64url(input) {
  return Buffer.from(input).toString("base64url");
}

export function signSession(uid, secret) {
  const payload = b64url(JSON.stringify({ uid, iat: Date.now() }));
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySession(token, secret) {
  if (!token || !token.includes(".")) return null;
  const [payload, sig] = token.split(".");
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const { uid } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return uid || null;
  } catch {
    return null;
  }
}

// --- CSRF: double-submit token ----------------------------------------------
export function newCsrf() {
  return randomBytes(24).toString("base64url");
}

export function csrfOk(cookieVal, formVal) {
  if (!cookieVal || !formVal) return false;
  const a = Buffer.from(String(cookieVal));
  const b = Buffer.from(String(formVal));
  return a.length === b.length && timingSafeEqual(a, b);
}
