// Private login: only the accounts named in the ACCOUNTS env var can get in.
// ACCOUNTS="Renk|renk@example.com|wachtwoord1;Imme|imme@example.com|wachtwoord2"
import { SignJWT, jwtVerify } from "jose";
import crypto from "node:crypto";

const COOKIE = "rb_session";
const DAYS = 90;

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s && process.env.NODE_ENV === "production") throw new Error("SESSION_SECRET ontbreekt");
  return new TextEncoder().encode(s || "dev-secret-alleen-lokaal");
}

export function accounts() {
  return (process.env.ACCOUNTS || "")
    .split(";")
    .map((a) => a.split("|").map((s) => s.trim()))
    .filter((a) => a.length === 3 && a[1] && a[2])
    .map(([name, email, password]) => ({ name, email: email.toLowerCase(), password }));
}

function sameText(a, b) {
  const x = crypto.createHash("sha256").update(a).digest();
  const y = crypto.createHash("sha256").update(b).digest();
  return crypto.timingSafeEqual(x, y);
}

// Slow down guessing: at most 10 tries per IP per 15 minutes.
const tries = new Map();
export function tooManyTries(ip) {
  const now = Date.now();
  const list = (tries.get(ip) || []).filter((t) => now - t < 15 * 60_000);
  list.push(now);
  tries.set(ip, list);
  return list.length > 10;
}

export function checkLogin(email, password) {
  const e = String(email || "").trim().toLowerCase();
  const p = String(password || "");
  return accounts().find((a) => a.email === e && sameText(a.password, p)) || null;
}

export async function setSession(res, account) {
  const token = await new SignJWT({ name: account.name })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(account.email)
    .setExpirationTime(`${DAYS}d`)
    .sign(secret());
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: DAYS * 86400_000,
    path: "/",
  });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, { path: "/" });
}

function readCookie(req) {
  const raw = req.headers.cookie || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return decodeURIComponent(v.join("="));
  }
  return null;
}

export async function currentUser(req) {
  const token = readCookie(req);
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    // Removing someone from ACCOUNTS locks them out right away.
    const acc = accounts().find((a) => a.email === payload.sub);
    return acc ? { email: acc.email, name: acc.name } : null;
  } catch {
    return null;
  }
}

export async function requireUser(req, res, next) {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Log eerst in." });
  req.user = user;
  next();
}
