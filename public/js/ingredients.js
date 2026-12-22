// Shared by the browser and the server: ingredient lines <-> objects, aisles, timers.

export const AISLES = [
  "Groente & fruit", "Vlees & vis", "Zuivel & eieren", "Brood & bakkerij",
  "Houdbaar", "Kruiden & specerijen", "Diepvries", "Dranken", "Overig",
];

const FRACTIONS = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

export const fmtNum = (n) => {
  const r = n >= 20 ? Math.round(n) : Math.round(n * 100) / 100; // nobody weighs 333,33 g
  const whole = Math.floor(r), rest = r - whole;
  if (r < 10) for (const [sign, v] of Object.entries(FRACTIONS)) if (Math.abs(rest - v) < 0.02) return (whole || "") + sign;
  return String(r).replace(".", ",");
};

// One stengel, two stengels: the word follows the number. Units without a pair (g, el, blik) stay as they are.
const PAIRS = { teen: "tenen", teentje: "teentjes", stengel: "stengels", takje: "takjes", plak: "plakken", plakje: "plakjes", sneetje: "sneetjes", blaadje: "blaadjes", druppel: "druppels", eetlepel: "eetlepels", theelepel: "theelepels", blokje: "blokjes", stronk: "stronken", krop: "kroppen", bol: "bollen", schijfje: "schijfjes", snufje: "snufjes", scheutje: "scheutjes", handje: "handjes" };
const ONE = Object.fromEntries(Object.entries(PAIRS).map(([one, many]) => [many, one]));
export const unitOne = (u) => ONE[u] || u;
/** The one way an amount is written, in a recipe and on the list: "½", "1 stengel", "2 tenen", "400 g". */
export const amountText = (n, unit = "") => `${fmtNum(n)} ${n > 1 ? PAIRS[unitOne(unit)] || unit : unitOne(unit)}`.trim();

/** For other numbers of people: 1,17 worst is 1¼ worst. Grams, litres and kilos are weighed, so those stay exact. */
export const spoonable = (n, unit = "") => {
  if (n >= 10 || /^(k?g|gr|gram|kilo|mg|[mcd]?l|liter|cm)$/i.test(unit)) return n;
  const near = [0, 0.25, 1 / 3, 0.5, 2 / 3, 0.75, 1].reduce((a, b) => (Math.abs(n % 1 - b) < Math.abs(n % 1 - a) ? b : a));
  return Math.max(0.25, Math.floor(n) + near);
};

/** In the shop there is no half cucumber: a bare number, grams and millilitres go up to whole ones. "1½ el" stays. */
export const toBuy = (amount) => (amount || "").replace(/^(\d*[½¼¾⅓⅔]|\d+[.,]\d+)(?= (?:g|ml)$|$)/, (n) => String(Math.ceil(fracVal(n))));

const UNITS = `${Object.entries(PAIRS).flat().join("|")}|g|gr|gram|kg|kilo|mg|ml|cl|dl|l|liter|el|tl|eetlepel|eetlepels|theelepel|theelepels|stuk|stuks|teen|tenen|teentje|teentjes|snufje|blik|blikje|pot|potje|pak|pakje|zak|zakje|bos|bosje|takje|takjes|plak|plakken|plakjes|sneetje|sneetjes|sneetjes|kop|kopje|mespunt|scheut|scheutje|handje|handvol|blaadjes|fles|flesje|druppel|druppels|cup|cups|tbsp|tsp|oz`;
const lineRe = new RegExp(`^([\\d.,/\\s½¼¾⅓⅔]*[\\d½¼¾⅓⅔])?\\s*(?:(${UNITS})\\.?(?=\\s|$)\\s*)?(.*)$`, "i");

export const fracVal = (s) => {
  if (!s) return null;
  let n = 0;
  for (const [sign, v] of Object.entries(FRACTIONS)) if (s.includes(sign)) { n += v; s = s.replace(sign, " "); }
  for (const part of s.trim().split(/\s+/).filter(Boolean)) {
    if (part.includes("/")) { const [a, b] = part.split("/").map(Number); n += b ? a / b : 0; }
    else n += Number(part.replace(",", ".")) || 0;
  }
  return n || null;
};

const AISLE_GUESS = [
  ["Houdbaar", /kokosmelk|passata|tomatenpuree|tomatenblokjes|gepelde tomaten|bouillon|\bfond\b|pindakaas|\bblik|saus\b|olie\b|azijn/i], // before the milk, the meat and the vegetables they are named after
  ["Kruiden & specerijen", /\bzout\b|peper\b|komijn|kaneel|paprikapoeder|oregano|tijm|kerrie|curry|nootmuskaat|kurkuma|laurier|vlokken|bitters|kruidnagel|kardemom|ras el hanout|za'?atar|sumak|vanille/i],
  ["Dranken", /pisco|\bgin\b|\brum\b|wodka|vodka|tequila|mezcal|wijn|bier|tonic|whisky|whiskey|likeur|vermout|prosecco|cava|champagne|soda|spuitwater|aperol|campari|espresso|koffie|\bthee\b|\bsap\b|cola/i],
  ["Groente & fruit", /\bui\b|uien|sjalot|knoflook|tomaat|tomaten|paprika|avocado|limoen|citroen|\bsla\b|spinazie|wortel|courgette|aubergine|appel|bana(?:an|nen)|kiwi|druif|druiven|framboos|frambozen|meloen|pruim|abrikoos|abrikozen|nectarine|mandarijn|asperge|andijvie|witlof|pastinaak|gember|koriander|peterselie|basilicum|munt|champignon|paddenstoel|aardappel|prei|komkommer|chili|peper(?:tje)?s?\b|lente-?ui|bes\b|bessen|aardbei|mango|sinaasappel|venkel|biet|broccoli|bloemkool|kool\b|boontjes|sperzie|pompoen|radijs|rucola|bosui|dille|bieslook|selderij|peer|perzik|ananas|granaatappel|taugé|paksoi/i],
  ["Vlees & vis", /kip|gehakt|rund|biefstuk|varken|spek|bacon|\bham\b|worst|zalm|\bvis\b|garnaal|garnalen|tonijn|\blam|chorizo|kabeljauw|mossel|inktvis|ansjovis|kalkoen|eend/i],
  ["Zuivel & eieren", /melk|room|boter|kaas|yoghurt|\bei\b|eieren|eiwit|eidooier|eigeel|kwark|feta|mozzarella|parmez|parmigiano|pecorino|ricotta|mascarpone|crème|burrata|halloumi/i],
  ["Brood & bakkerij", /brood|wrap|pita|tortilla|\bbol\b|bollen|stokbrood|croissant|toast|naan|focaccia|baguette|bagel/i],
  ["Diepvries", /diepvries|bevroren|\bijs\b|ijsblok/i],
  ["Houdbaar", /pasta|spaghetti|penne|rijst|bloem|suiker|olie|azijn|bouillon|\bblik|bonen|linzen|kikkererwten|saus|siroop|honing|noten|amandel|pinda|sesam|meel|couscous|noedels|mie\b|sojasaus|ketjap|mosterd|tomatenpuree|kokosmelk|passata|kappertjes|olijven|chocolade|cacao|gist|bakpoeder|maïzena|panko|paneermeel|tahin|vissaus|sambal|mayonaise|ketchup/i],
];
export const guessAisle = (name) => (AISLE_GUESS.find(([, re]) => re.test(name)) || ["Overig"])[0];

export const ingToLine = (i) =>
  [i.qty ? fmtNum(i.qty) : "", i.unit, i.name].filter(Boolean).join(" ") + (i.note ? `, ${i.note}` : "");

/** "200 g bloem, gezeefd" -> { qty: 200, unit: "g", name: "bloem", note: "gezeefd", aisle } */
export function lineToIng(line, old = []) {
  const clean = String(line || "").replace(/^[-•*]\s*/, "").trim();
  if (!clean) return null;
  const same = old.find((o) => ingToLine(o) === clean); // not touched: exactly what it was
  if (same) return same;
  const m = clean.match(lineRe);
  if (m?.[1] && m[2] && !m[3].trim()) { m[3] = m[2]; m[2] = ""; } // "4 bollen": that is what it is, not what it comes in
  if (m && !m[2]) { const o = old.find((x) => x.unit && m[3].toLowerCase().startsWith(`${x.unit.toLowerCase()} `)); if (o) { m[2] = o.unit; m[3] = m[3].slice(o.unit.length + 1); } } // a word this recipe already counts in
  if (!m || !m[3].trim()) return { qty: null, unit: "", name: clean, note: "", aisle: guessAisle(clean) };
  const [, qty, unit, rest] = m;
  const [name, ...note] = rest.split(",");
  const prev = old.find((o) => o.name.toLowerCase() === name.trim().toLowerCase());
  return {
    qty: fracVal(qty), unit: (unit || "").toLowerCase(), name: name.trim(),
    note: note.join(",").trim(), aisle: prev?.aisle || guessAisle(name),
  };
}

const SAID = { kwartier: 900, "drie kwartier": 2700, "half uur": 1800, "anderhalf uur": 5400 };
const WORDS = Object.fromEntries("een twee drie vier vijf zes zeven acht negen tien elf twaalf dertien veertien vijftien zestien zeventien achttien negentien twintig".split(" ").map((w, i) => [w, i + 1]).concat([["vijfentwintig", 25], ["dertig", 30], ["veertig", 40], ["vijfenveertig", 45], ["vijftig", 50], ["zestig", 60], ["negentig", 90]]));
const WORD_TIME = new RegExp(`(?<![a-zà-ÿ])(${Object.keys(WORDS).join("|")})\\s+(minuten|minuut|uur)(?![a-zà-ÿ])`, "gi");
/** Times named in a step ("kook 8 minuten", "1,5 uur", "2 uur en 30 minuten", "een half uur") -> [{ label, seconds }]. */
export function findTimers(text) {
  const out = [];
  const re = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|tot|à|a)\s*(\d+(?:[.,]\d+)?))?\s*(seconden|seconde|sec|minuten|minuut|min|uur|uren|u)(?![a-zà-ÿ])/gi;
  for (const m of String(text).matchAll(re)) {
    const n = Number(m[1].replace(",", "."));
    const unit = m[3].toLowerCase();
    const mult = unit.startsWith("s") ? 1 : unit.startsWith("m") ? 60 : 3600;
    const seconds = Math.round(n * mult);
    if (seconds >= 5 && seconds <= 12 * 3600) out.push({ label: m[0].trim(), seconds, index: m.index, length: m[0].length, hours: mult === 3600 });
  }
  for (const m of String(text).matchAll(/(?<![a-zà-ÿ])(drie kwartier|kwartier|anderhalf uur|half uur)(?![a-zà-ÿ])/gi)) out.push({ label: m[0], seconds: SAID[m[0].toLowerCase()], index: m.index, length: m[0].length });
  for (const m of String(text).matchAll(WORD_TIME)) { const h = /uur/i.test(m[2]); out.push({ label: m[0], seconds: WORDS[m[1].toLowerCase()] * (h ? 3600 : 60), index: m.index, length: m[0].length, hours: h }); }
  out.sort((a, b) => a.index - b.index);
  // "2 uur en 30 minuten" is one time, not two.
  return out.reduce((all, { hours, ...t }) => {
    const p = all.at(-1), gap = p ? String(text).slice(p.index + p.length, t.index) : "";
    if (p?.whole && !hours && t.seconds < 3600 && /^\s*(en\s+)?(een\s+)?$/i.test(gap)) { all[all.length - 1] = { label: `${p.label}${gap}${t.label}`, seconds: p.seconds + t.seconds, index: p.index, length: t.index + t.length - p.index }; return all; }
    all.push(hours ? { ...t, whole: true } : t); return all;
  }, []).map(({ whole, ...t }) => t);
}

export const fmtClock = (s) => {
  s = Math.max(0, Math.ceil(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

// ---------- which ingredients does this step use? ----------
const PLAIN = new Set("rode groene gele witte zwarte bruine verse vers gedroogde gemalen geraspte grote kleine halve hele extra vierge zoete zoute gerookte gekookte rauwe fijne grove middelgrote rijpe volle magere van met voor uit een het de naar smaak beetje snufje op in te ten ter om aan af als bij door over onder tot zonder en of er dan nog wat zo eventueel".split(" "));
const words = (t) => t.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length > 1 && !PLAIN.has(w));
const stem = (w) => (w === "eieren" ? "ei" : w === "uien" ? "ui" : /^toma(at|ten)$/.test(w) ? "tomat" : w.length > 5 ? w.replace(/(en|s)$/, "") : w);
// "citroen" is in "citroensap", "olie" in "olijfolie"; short words (ui, ei) only match themselves.
// "kip" is kipfilet and kippendijen too, but never the stock made of it.
const STOCK = /bouillon|fond/;
const same = (a, b) => a === b || ((a === "kip" || b === "kip") && a.startsWith("kip") && b.startsWith("kip") && !STOCK.test(a + b)) || (Math.min(a.length, b.length) >= 4 && (a.startsWith(b) || b.startsWith(a) || a.endsWith(b) || b.endsWith(a)));
/** One key for one thing in the shop: "limoen" and "limoenen", "banaan" and "bananen" are the same row. */
const oneOf = (w) => {
  if (w === "eieren") return "ei"; if (w === "uien") return "ui";
  w = w.replace(/['’]s$/, "");
  for (let was; was !== w;) { was = w; w = w.replace(/^(.{3,})en$/, "$1").replace(/^(.{4,})s$/, "$1"); }
  return w.replace(/([aeou])\1/g, "$1").replace(/([^aeiou])\1$/, "$1");
};
export const itemKey = (name) => String(name || "").trim().toLowerCase().split(/\s+/).map(oneOf).join(" ");
/** The ingredients named in a step, so cook mode can show their amounts right there. */
export function ingredientsIn(step, ingredients) {
  const said = words(step).map(stem);
  return ingredients.filter((i) => words(i.name).map(stem).some((n) => said.some((w) => same(w, n))));
}
