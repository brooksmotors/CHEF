import fs from "node:fs";
import path from "node:path";
// Who is asking? The rest of the server only calls userFromRequest(req).
//
// Chef shares its accounts with HomeSwipe: the same Google OAuth client, the same
// way of checking the token (Google's public keys, no shared secret), and an account
// key that is equal in both apps: identity = "google:<sub>" (later "apple:<sub>").
//
// Modes, in order: Google (GOOGLE_CLIENT_ID set), a temporary access code
// (CHEF_CODE), or no login at all (local development only).
import crypto from "node:crypto";

const COOKIE = "chef_session";
const DAYS = 60;
const JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";
const b64 = (b) => Buffer.from(b).toString("base64url");
const sign = (secret, body) => crypto.createHmac("sha256", secret).update(body).digest("base64url");
const slug = (s) => String(s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); };
const bad = (msg, status, reason) => Object.assign(new Error(msg), { status, reason });

/** Checks a Google ID token (RS256) against Google's public keys. Returns its claims. */
export async function verifyGoogleToken(token, { clientIds, keys, now = Date.now() }) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) throw bad("Inloggen mislukt.", 401, "token heeft niet 3 delen");
  let header, claims;
  try { header = JSON.parse(Buffer.from(parts[0], "base64url")); claims = JSON.parse(Buffer.from(parts[1], "base64url")); } catch { throw bad("Inloggen mislukt.", 401, "token niet leesbaar"); }
  if (header.alg !== "RS256") throw bad("Inloggen mislukt.", 401, `algoritme ${header.alg}`);
  const jwk = (await keys()).find((k) => k.kid === header.kid);
  if (!jwk) throw bad("Inloggen mislukt.", 401, "geen passende Google-sleutel");
  const ok = crypto.verify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), crypto.createPublicKey({ key: jwk, format: "jwk" }), Buffer.from(parts[2], "base64url"));
  if (!ok) throw bad("Inloggen mislukt.", 401, "handtekening klopt niet");
  if (!["accounts.google.com", "https://accounts.google.com"].includes(claims.iss)) throw bad("Inloggen mislukt.", 401, `iss ${claims.iss}`);
  if (!clientIds.includes(claims.aud)) throw bad("Inloggen mislukt.", 401, `aud ${claims.aud} komt niet overeen met GOOGLE_CLIENT_ID (${clientIds.join(",")})`);
  if (!(claims.exp * 1000 > now)) throw bad("Je login is verlopen. Probeer opnieuw.", 401);
  if (claims.email_verified !== true && claims.email_verified !== "true") throw bad("Dit e-mailadres is niet bevestigd bij Google.", 401);
  return claims;
}

export function makeAuth(env = process.env, { fetchKeys } = {}) {
  const clientIds = String(env.GOOGLE_CLIENT_ID || "").split(",").map((s) => s.trim()).filter(Boolean);
  const allowed = String(env.ALLOWED_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const owners = String(env.OWNER_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  const openSignup = env.CHEF_OPEN_SIGNUP === "1";
  // Approvals: anyone can ask with Google, an owner accepts or rejects on /admin.
  // Kept in memory (one server) and saved in the store (Postgres or the data folder) so a redeploy keeps them.
  let sys = null, ap = {};
  const apFile = path.join(env.DATA_DIR || "data", "_approvals.json");
  try { ap = JSON.parse(fs.readFileSync(apFile, "utf8")); } catch { /* none yet */ }
  const readAp = () => ap;
  const writeAp = async (o) => {
    ap = o;
    if (sys) await sys.set("_sys", "approvals", "all", o);
    else { try { fs.mkdirSync(path.dirname(apFile), { recursive: true }); fs.writeFileSync(apFile, JSON.stringify(o)); } catch { /* memory only */ } }
  };
  const isMember = (email) => allowed.includes(email) || owners.includes(email) || readAp()[email]?.status === "approved";
  /** May this address in right now? Asked again on every request, so a refusal works at once and not after the session ends. */
  const mayIn = (email) => isMember(email) || (openSignup && readAp()[email]?.status !== "rejected");
  const code = env.CHEF_CODE || "";
  // Signs the session. Never something a person could guess: without CHEF_SECRET or a key to derive it from it is random, and a restart signs everyone out.
  const secret = env.CHEF_SECRET || (env.ANTHROPIC_API_KEY ? crypto.createHash("sha256").update(`chef:${clientIds[0] || code}:${env.ANTHROPIC_API_KEY}`).digest("hex") : crypto.randomBytes(32).toString("hex"));
  const shared = slug(env.CHEF_SHARED_HOUSEHOLD || "");
  const prod = env.NODE_ENV === "production" || !!env.RAILWAY_ENVIRONMENT;
  const mode = clientIds.length ? "google" : code ? "code" : prod ? "off" : "open";

  let jwks = { at: 0, keys: [] };
  const keys = async () => {
    if (fetchKeys) return fetchKeys();
    if (Date.now() - jwks.at > 3600_000) { const r = await fetch(JWKS_URL); if (!r.ok) throw bad("Google is even niet bereikbaar.", 503); jwks = { at: Date.now(), keys: (await r.json()).keys || [] }; }
    return jwks.keys;
  };
  const cookies = (req) => Object.fromEntries(String(req.headers.cookie || "").split(/;\s*/).filter(Boolean).map((c) => { const i = c.indexOf("="); return [c.slice(0, i), decodeURIComponent(c.slice(i + 1))]; }));
  const attempts = new Map();
  const throttle = (req) => {
    // Railway puts the caller in X-Real-IP; the first X-Forwarded-For can be written by the caller.
    const ip = String(req.headers["x-real-ip"] || req.socket.remoteAddress || "").trim();
    const now = Date.now();
    if (attempts.size > 5000) for (const [k, v] of attempts) if (now - v.at(-1) >= 60_000) attempts.delete(k);
    const recent = (attempts.get(ip) || []).filter((t) => now - t < 60_000);
    if (recent.length >= 10) throw bad("Te vaak geprobeerd. Wacht even.", 429);
    attempts.set(ip, [...recent, now]);
  };
  // Who shares a recipe book is decided by the owner when accepting someone, and lives in the database
// with the approval. CHEF_SHARED_HOUSEHOLD is only an optional override.
  const household = (identity, email) => {
    if (shared && (mode !== "google" || isMember(email))) return shared;
    const a = ap[email];
    return a?.status === "approved" && a.household ? a.household : `h-${slug(identity)}`;
  };
  const cookie = (req, s) => {
    const body = b64(JSON.stringify({ ...s, exp: Date.now() + DAYS * 864e5 }));
    const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
    return `${COOKIE}=${encodeURIComponent(`${body}.${sign(secret, body)}`)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DAYS * 86400}${secure}`;
  };

  return {
    mode, clientId: clientIds[0] || null,
    userFromRequest(req) {
      if (mode === "off") return null;
      if (mode === "open") return { id: "gast", name: "Gast", email: "", identity: "dev:gast", household: shared || "h-gast" };
      const raw = cookies(req)[COOKIE]; if (!raw) return null;
      const [body, mac] = raw.split(".");
      if (!body || !mac || !same(mac, sign(secret, body))) return null;
      try {
        const s = JSON.parse(Buffer.from(body, "base64url").toString());
        if (mode === "google" && !mayIn(s.email || "")) return null;
        return s.exp > Date.now() ? { id: s.id, name: s.name, email: s.email || "", identity: s.identity, household: household(s.identity, s.email || "") } : null;
      } catch { return null; }
    },
    /** Google: body is { credential }. Code: body is { name, code }. Returns { cookie }. */
    async login(req, body) {
      throttle(req);
      if (mode === "google") {
        const c = await verifyGoogleToken(body?.credential, { clientIds, keys });
        const email = String(c.email || "").toLowerCase();
        const name = String(c.given_name || c.name || email.split("@")[0]).slice(0, 40);
        if (!mayIn(email)) {
          const ap = readAp();
          if (ap[email]?.status === "rejected") throw bad("Dit account heeft geen toegang tot Chef.", 403);
          if (!ap[email]) { ap[email] = { status: "pending", name, at: new Date().toISOString() }; await writeAp(ap); }
          throw Object.assign(bad("Aanvraag verstuurd. Je kunt erin zodra de eigenaar je heeft geaccepteerd.", 403), { code: "pending" });
        }
        return { cookie: cookie(req, { id: `g-${slug(c.sub)}`, name, email, identity: `google:${c.sub}` }) };
      }
      if (mode === "code") {
        const n = String(body?.name || "").trim().slice(0, 40);
        if (!n || !same(String(body?.code || ""), code)) throw bad("Naam of code klopt niet.", 401);
        return { cookie: cookie(req, { id: `u-${slug(n) || "gast"}`, name: n, email: "", identity: `code:${slug(n)}` }) };
      }
      throw bad("Inloggen staat nog niet aan op deze server.", 503);
    },
    isOwner: (user) => !!user && (owners.includes(user.email) || mode !== "google"),
    approvals: () => readAp(),
    /** The book that may go with this person's account: their own, and only when nobody else is in it. Never the one they share. */
    bookToDrop: (user) => { const own = `h-${slug(user.identity)}`; return Object.values(ap).some((a) => a.status === "approved" && a.household === own) ? null : own; },
    async decide(email, status, household) { if (!ap[email] || !["approved", "rejected"].includes(status)) throw bad("Onbekende aanvraag.", 404); ap[email].status = status; if (household) ap[email].household = household; else delete ap[email].household; await writeAp(ap); },
    /** Use the store (Postgres) for approvals; call once at startup. */
    async useStore(store) { sys = store; ap = (await store.get("_sys", "approvals", "all")) || ap; },
    logoutCookie: `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  };
}
