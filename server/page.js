// Opens a link from the internet for the chef: a recipe page becomes plain text
// (or the page's own schema.org recipe data) that the chef then turns into a recipe.
// The server fetches it, so the address is checked first: no private or local addresses.
import dns from "node:dns/promises";
import net from "node:net";

export class PageError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }

const MAX_BYTES = 2_500_000;
const MAX_TEXT = 40_000;

export function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
}

async function checkHost(u) {
  if (!/^https?:$/.test(u.protocol)) throw new PageError("Alleen links die met http of https beginnen.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (u.port && !["80", "443"].includes(u.port)) throw new PageError("Deze link kan ik niet openen.");
  const ips = net.isIP(host) ? [host] : (await dns.lookup(host, { all: true }).catch(() => { throw new PageError("Deze website vind ik niet."); })).map((a) => a.address);
  if (!ips.length || ips.some(isPrivateIp)) throw new PageError("Deze link kan ik niet openen.");
}

const decode = (s) => s.replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)));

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
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1].trim())); } catch { /* not valid JSON, skip */ }
  }
  return out[0] || null;
}

export function htmlToText(html) {
  return decode(html
    .replace(/<(script|style|noscript|svg|nav|footer|header|form|iframe)\b[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|br|section|article)>|<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " "))
    .replace(/[ \t\f\r]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export async function readPage(rawUrl, { fetchImpl = fetch, check = checkHost } = {}) {
  let u;
  try { u = new URL(String(rawUrl).trim()); } catch { throw new PageError("Dit is geen geldige link."); }
  let res;
  for (let hop = 0; hop < 5; hop++) {
    await check(u);
    const ctl = AbortSignal.timeout(12_000);
    try {
      res = await fetchImpl(u, { redirect: "manual", signal: ctl, headers: { "user-agent": "Mozilla/5.0 (compatible; ChefBot/1.0)", accept: "text/html,application/xhtml+xml", "accept-language": "nl,en;q=0.8" } });
    } catch { throw new PageError("Deze website reageert niet.", 502); }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { u = new URL(res.headers.get("location"), u); res = null; continue; }
    break;
  }
  if (!res) throw new PageError("Deze link verwijst te vaak door.");
  if (!res.ok) throw new PageError(`Deze pagina geeft een fout (${res.status}). Kopieer de tekst van het recept en plak die.`, 502);
  const type = res.headers.get("content-type") || "";
  if (!/text\/html|text\/plain|application\/xhtml/.test(type)) throw new PageError("Dit is geen webpagina met een recept.");
  let size = 0; const chunks = [];
  for await (const c of res.body) { size += c.length; if (size > MAX_BYTES) break; chunks.push(c); }
  const html = Buffer.concat(chunks).toString("utf8");
  const ld = findJsonLdRecipe(html);
  const title = decode((/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || "").replace(/\s+/g, " ").trim()).slice(0, 200);
  const text = (ld ? `Receptgegevens van de website (JSON):\n${JSON.stringify(ld).slice(0, 20_000)}\n\nTekst van de pagina:\n` : "") + htmlToText(html).slice(0, ld ? 12_000 : MAX_TEXT);
  if (text.replace(/\s/g, "").length < 80) throw new PageError("Op deze pagina vind ik geen recept. Kopieer de tekst en plak die.");
  return { url: u.href, title, text, structured: !!ld };
}
