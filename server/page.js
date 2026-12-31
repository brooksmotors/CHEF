// Opens a link from the internet for the chef: a recipe page becomes plain text
// (or the page's own schema.org recipe data) that the chef then turns into a recipe.
// The server fetches it, so the address is checked first: no private or local addresses.
import dnsCb from "node:dns";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { pipeline } from "node:stream";
import zlib from "node:zlib";

export class PageError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

const MAX_BYTES = 2_500_000;
const MAX_TEXT = 40_000;

/** The eight groups of an IPv6 address, however it is written. */
function groups(ip) {
  const [head, tail = ""] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
  const h = head ? head.split(":") : [], t = tail ? tail.split(":") : [];
  return [...h, ...Array(8 - h.length - t.length).fill("0"), ...t].map((x) => parseInt(x, 16));
}

/** Everything that is not an ordinary public address counts as private. */
export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b, c] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0 && c === 0) || (a === 198 && (b === 18 || b === 19)) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (!net.isIPv6(ip) || ip.includes("%")) return true;
  const g = groups(ip);
  const v4 = [g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255].join(".");
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return isPrivateIp(v4); // an IPv4 address written as IPv6
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return isPrivateIp(v4); // the same through NAT64
  return g[0] < 0x2000 || g[0] > 0x3fff || g[0] === 0x2002 || (g[0] === 0x2001 && g[1] === 0); // only the public range, without tunnels
}

async function checkHost(u) {
  if (!/^https?:$/.test(u.protocol)) throw new PageError("Alleen links die met http of https beginnen.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (u.port && !["80", "443"].includes(u.port)) throw new PageError("Deze link kan ik niet openen.");
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => { throw new PageError("Deze website vind ik niet."); })).map((a) => a.address);
  if (!ips.length || ips.some(isPrivateIp)) throw new PageError("Deze link kan ik niet openen.");
}

/** Looks the name up and only lets public addresses through, at the moment of connecting: a name cannot change address between the check and the call. */
export function publicLookup(host, opts, cb) {
  dnsCb.lookup(host, { ...opts, all: true }, (err, list) => {
    if (err) return cb(err);
    if (!list.length || list.some((a) => isPrivateIp(a.address))) return cb(Object.assign(new Error("address not allowed"), { code: "EPRIVATE" }));
    return opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
  });
}

/** fetch() for a link somebody typed: one hop, through publicLookup. */
function publicFetch(u, { signal, headers }) {
  return new Promise((ok, no) => {
    const req = (u.protocol === "https:" ? https : http).get(u, { signal, headers: { ...headers, "accept-encoding": "gzip, br" }, lookup: publicLookup }, (res) => {
      const how = String(res.headers["content-encoding"] || "").toLowerCase();
      const un = how === "gzip" || how === "x-gzip" ? zlib.createGunzip({ finishFlush: zlib.constants.Z_SYNC_FLUSH }) : how === "br" ? zlib.createBrotliDecompress({ finishFlush: zlib.constants.BROTLI_OPERATION_FLUSH }) : how === "deflate" ? zlib.createInflate() : null;
      const body = un ? pipeline(res, un, () => {}) : res;
      ok({ status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, headers: { get: (n) => res.headers[n] ?? null }, body });
    });
    req.on("error", no);
  });
}

const point = (n) => (n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : " ");
const decode = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d{1,7});/g, (_, n) => point(Number(n))).replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => point(parseInt(n, 16)));

// The page is written by a stranger. A pattern that looks for the end again from every "<" takes minutes on a page
// full of them, and the whole server waits. So these walk through the page once, from front to back.
/** Every <name …>inside</name>: calls onBlock(tag, inside) and gives back the page without them. */
function takeBlocks(html, names, onBlock) {
  const open = new RegExp(`<(${names.join("|")})\\b`, "gi"), none = new Set();
  let out = "", at = 0, m;
  while ((m = open.exec(html))) {
    const name = m[1].toLowerCase();
    if (none.has(name)) continue;
    const end = html.indexOf(">", open.lastIndex);
    if (end < 0) break;
    const close = new RegExp(`</${name}>`, "gi"); close.lastIndex = end + 1;
    const c = close.exec(html);
    if (!c) { none.add(name); continue; }
    onBlock?.(html.slice(m.index, end + 1), html.slice(end + 1, c.index));
    out += html.slice(at, m.index) + " "; at = open.lastIndex = close.lastIndex;
  }
  return out + html.slice(at);
}
/** Without everything between start and end. */
function cut(html, start, end) {
  let out = "", at = 0, a, b;
  while ((a = html.indexOf(start, at)) >= 0 && (b = html.indexOf(end, a + start.length)) >= 0) { out += html.slice(at, a) + " "; at = b + end.length; }
  return out + html.slice(at);
}

/** The recipe data many sites embed for search engines (schema.org), if present. */
export function findJsonLdRecipe(html) {
  const out = [];
  const walk = (n) => {
    if (!n || typeof n !== "object") return;
    if (Array.isArray(n)) return n.forEach(walk);
    const t = [].concat(n["@type"] || []);
    if (t.includes("Recipe")) out.push(n);
    if (n["@graph"]) walk(n["@graph"]);
  };
  takeBlocks(html, ["script"], (tag, inside) => {
    if (!/type=["']application\/ld\+json["']/i.test(tag)) return;
    try { walk(JSON.parse(inside.trim())); } catch { /* not valid JSON, skip */ }
  });
  return out[0] || null;
}

export function htmlToText(html) {
  const page = cut(takeBlocks(html, ["script", "style", "noscript", "svg", "nav", "footer", "header", "form", "iframe"]), "<!--", "-->");
  return decode(cut(page.replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>|<br\s*\/?>/gi, "\n"), "<", ">"))
    .replace(/[ \t\f\r]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function readPage(rawUrl, { fetchImpl = publicFetch, check = checkHost } = {}) {
  let u;
  try { u = new URL(String(rawUrl).trim()); } catch { throw new PageError("Dit is geen geldige link."); }
  let res;
  for (let hop = 0; hop < 5; hop++) {
    await check(u);
    const ctl = AbortSignal.timeout(12_000);
    try {
      res = await fetchImpl(u, { redirect: "manual", signal: ctl, headers: { "user-agent": "Mozilla/5.0 (compatible; ChefBot/1.0)", accept: "text/html,application/xhtml+xml", "accept-language": "nl,en;q=0.8" } });
    } catch { throw new PageError("Deze website reageert niet.", 502); }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { res.body?.destroy?.(); try { u = new URL(res.headers.get("location"), u); } catch { throw new PageError("Deze link verwijst naar niets.", 502); } res = null; continue; }
    break;
  }
  if (!res) throw new PageError("Deze link verwijst te vaak door.");
  if (!res.ok) throw new PageError(`Deze pagina geeft een fout (${res.status}). Kopieer de tekst van het recept en plak die.`, 502);
  const type = res.headers.get("content-type") || "";
  if (!/text\/html|text\/plain|application\/xhtml/.test(type)) throw new PageError("Dit is geen webpagina met een recept.");
  let size = 0; const chunks = [];
  try {
    for await (const c of res.body) { size += c.length; if (size > MAX_BYTES) break; chunks.push(c); }
  } catch { throw new PageError("Deze website reageert niet.", 502); }
  const html = Buffer.concat(chunks).toString("utf8");
  const ld = findJsonLdRecipe(html);
  let head = null;
  takeBlocks(html.slice(0, 200_000), ["title"], (_, inside) => { head ??= inside; });
  const title = decode((head || "").replace(/\s+/g, " ").trim()).slice(0, 200);
  const text = (ld ? `Receptgegevens van de website (JSON):\n${JSON.stringify(ld).slice(0, 20_000)}\n\nTekst van de pagina:\n` : "") + htmlToText(html).slice(0, ld ? 12_000 : MAX_TEXT);
  if (text.replace(/\s/g, "").length < 80) throw new PageError("Op deze pagina vind ik geen recept. Kopieer de tekst en plak die.");
  return { url: u.href, title, text, structured: !!ld };
}
