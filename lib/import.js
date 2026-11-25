// Import a recipe from a web page. Most recipe sites publish the recipe as
// schema.org JSON-LD; we read that. Without it, the page text goes to the AI.
import dns from "node:dns/promises";
import net from "node:net";
import { lineToIng } from "../public/js/ingredients.js";

const MAX_HTML = 3 * 1024 * 1024;
const MAX_IMAGE = 15 * 1024 * 1024;

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224;
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v === "::" || v === "::1" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb");
}

/** Only public http(s) addresses: the server must never be used to reach its own network. */
export async function assertPublicUrl(raw) {
  let url;
  try { url = new URL(raw); } catch { throw new ImportError("Dit is geen geldige link."); }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password) throw new ImportError("Dit is geen geldige link.");
  if (process.env.IMPORT_ALLOW_PRIVATE === "1") return url; // tests only
  const host = url.hostname.replace(/^\[|\]$/g, "");
  let addrs;
  try { addrs = net.isIP(host) ? [{ address: host }] : await dns.lookup(host, { all: true }); }
  catch { throw new ImportError("Deze website kan ik niet vinden."); }
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) throw new ImportError("Deze link kan ik niet openen.");
  return url;
}

export class ImportError extends Error {}

async function fetchPublic(raw, { accept, max }) {
  let url = await assertPublicUrl(raw);
  for (let hop = 0; hop < 5; hop++) {
    let res;
    try {
      res = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(12_000),
        headers: { "User-Agent": "Mozilla/5.0 (compatible; Receptenboek/2.0)", Accept: accept, "Accept-Language": "nl,en;q=0.8" },
      });
    } catch { throw new ImportError("De website reageert niet. Plak de tekst van het recept."); }
    if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
      url = await assertPublicUrl(new URL(res.headers.get("location"), url).href);
      continue;
    }
    if (!res.ok) throw new ImportError(`De website geeft een fout (${res.status}). Plak de tekst van het recept.`);
    const chunks = []; let size = 0;
    for await (const chunk of res.body) {
      size += chunk.length;
      if (size > max) throw new ImportError("Deze pagina is te groot.");
      chunks.push(chunk);
    }
    return { buffer: Buffer.concat(chunks), type: res.headers.get("content-type") || "", url: url.href };
  }
  throw new ImportError("Deze link verwijst te vaak door.");
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", eacute: "é", egrave: "è", euml: "ë", iuml: "ï", ouml: "ö", uuml: "ü", agrave: "à", ccedil: "ç", deg: "°", frac12: "½", frac14: "¼", frac34: "¾", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", hellip: "…" };
export const plain = (s) => String(s ?? "")
  .replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|li|div|h\d)>/gi, "\n").replace(/<[^>]+>/g, "")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&([a-z0-9]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
  .replace(/[ \t ]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();

const typeIs = (node, t) => [].concat(node?.["@type"] || []).some((x) => String(x).toLowerCase() === t);

/** Find the schema.org Recipe object in a page, wherever it is nested. */
export function findJsonLdRecipe(html) {
  const blocks = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const walk = (node, depth = 0) => {
    if (!node || depth > 6) return null;
    if (Array.isArray(node)) { for (const n of node) { const hit = walk(n, depth + 1); if (hit) return hit; } return null; }
    if (typeof node !== "object") return null;
    if (typeIs(node, "recipe")) return node;
    return walk(node["@graph"], depth + 1) || walk(node.mainEntity, depth + 1) || walk(node.mainEntityOfPage, depth + 1);
  };
  for (const [, body] of blocks) {
    try { const hit = walk(JSON.parse(body.trim())); if (hit) return hit; } catch { /* broken block: try the next */ }
  }
  return null;
}

const isoMinutes = (s) => {
  const m = String(s || "").match(/^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:\d+S)?)?$/i);
  return m ? (Number(m[1] || 0) * 1440 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
};

function stepsOf(ins) {
  if (!ins) return [];
  if (typeof ins === "string") return plain(ins).split(/\n+/).map((s) => s.replace(/^\d+[.)]\s*/, "").trim()).filter(Boolean);
  return [].concat(ins).flatMap((s) => {
    if (typeof s === "string") return stepsOf(s);
    if (s?.itemListElement) return stepsOf(s.itemListElement);
    const t = plain(s?.text || s?.name || "");
    return t ? [t.replace(/\n+/g, " ")] : [];
  });
}

const imageOf = (img) => {
  const first = [].concat(img || [])[0];
  const u = typeof first === "string" ? first : first?.url;
  return typeof u === "string" ? u : "";
};

/** schema.org Recipe -> our recipe shape (no AI needed). */
export function jsonLdToRecipe(ld, sourceUrl = "") {
  const list = (v) => [].concat(v || []).flatMap((x) => String(x).split(",")).map((x) => plain(x)).filter(Boolean);
  const category = list(ld.recipeCategory)[0] || "";
  const yieldN = parseInt(String([].concat(ld.recipeYield || [])[0] ?? "").match(/\d+/)?.[0], 10);
  const minutes = isoMinutes(ld.totalTime) || isoMinutes(ld.prepTime) + isoMinutes(ld.cookTime);
  const text = `${ld.name} ${category} ${list(ld.keywords).join(" ")}`;
  return {
    title: plain(ld.name),
    kind: /cocktail|drink|drank|smoothie|limonade|mocktail|beverage/i.test(text) ? "drinken" : "eten",
    category,
    origin: list(ld.recipeCuisine)[0] || "",
    story: "",
    servings: yieldN > 0 ? yieldN : 2,
    minutes,
    ingredients: [].concat(ld.recipeIngredient || ld.ingredients || []).map((l) => lineToIng(plain(l))).filter(Boolean),
    steps: stepsOf(ld.recipeInstructions),
    tags: list(ld.keywords).slice(0, 6),
    source_url: sourceUrl,
    image: imageOf(ld.image),
  };
}

/** Readable text of a page, for the AI when there is no JSON-LD. */
export const pageText = (html) => plain(
  html.replace(/<(script|style|noscript|svg|nav|footer|header|form)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " "),
);

/** Returns { recipe (draft, uncleaned), image (url or ""), text (for the AI) }. */
export async function importFromUrl(raw) {
  const page = await fetchPublic(raw, { accept: "text/html,application/xhtml+xml", max: MAX_HTML });
  const html = page.buffer.toString("utf8");
  const ld = findJsonLdRecipe(html);
  const ogImage = html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] || "";
  if (ld) {
    const recipe = jsonLdToRecipe(ld, page.url);
    const image = recipe.image || ogImage; delete recipe.image;
    return { recipe, image: image ? new URL(plain(image), page.url).href : "", text: "", url: page.url };
  }
  return { recipe: null, image: ogImage ? new URL(plain(ogImage), page.url).href : "", text: pageText(html), url: page.url };
}

export async function fetchImage(url) {
  const img = await fetchPublic(url, { accept: "image/*", max: MAX_IMAGE });
  if (!/^image\//i.test(img.type)) throw new ImportError("Geen afbeelding.");
  return img.buffer;
}
