// Shared by the browser and the server: ingredient lines <-> objects, aisles, timers.

export const AISLES = [
  "Groente & fruit", "Vlees & vis", "Zuivel & eieren", "Brood & bakkerij",
  "Houdbaar", "Kruiden & specerijen", "Diepvries", "Dranken", "Overig",
];

const FRACTIONS = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

export const fmtNum = (n) => {
  const r = Math.round(n * 100) / 100;
  const whole = Math.floor(r), rest = r - whole;
  if (r < 10) for (const [sign, v] of Object.entries(FRACTIONS)) if (Math.abs(rest - v) < 0.02) return (whole || "") + sign;
  return String(r).replace(".", ",");
};

const UNITS = "g|gr|gram|kg|kilo|mg|ml|cl|dl|l|liter|el|tl|eetlepel|eetlepels|theelepel|theelepels|stuk|stuks|teen|tenen|teentje|teentjes|snufje|blik|blikje|pot|potje|pak|pakje|zak|zakje|bos|bosje|takje|takjes|plak|plakken|plakjes|sneetje|sneetjes|sneetjes|kop|kopje|mespunt|scheut|scheutje|handje|handvol|blaadjes|fles|flesje|druppel|druppels|cup|cups|tbsp|tsp|oz";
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
  ["Kruiden & specerijen", /\bzout\b|peper\b|komijn|kaneel|paprikapoeder|oregano|tijm|kerrie|curry|nootmuskaat|kurkuma|laurier|vlokken|bitters|kruidnagel|kardemom|ras el hanout|za'?atar|sumak|vanille/i],
  ["Dranken", /pisco|\bgin\b|\brum\b|wodka|vodka|tequila|mezcal|wijn|bier|tonic|whisky|whiskey|likeur|vermout|prosecco|cava|champagne|soda|spuitwater|aperol|campari|espresso|koffie|\bthee\b|\bsap\b|cola/i],
  ["Groente & fruit", /\bui\b|uien|sjalot|knoflook|tomaat|tomaten|paprika|avocado|limoen|citroen|\bsla\b|spinazie|wortel|courgette|aubergine|appel|banaan|gember|koriander|peterselie|basilicum|munt|champignon|paddenstoel|aardappel|prei|komkommer|chili|peper(?:tje)?s?\b|lente-?ui|bes\b|bessen|aardbei|mango|sinaasappel|venkel|biet|broccoli|bloemkool|kool\b|boontjes|sperzie|pompoen|radijs|rucola|bosui|dille|bieslook|selderij|peer|perzik|ananas|granaatappel|taugé|paksoi/i],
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
  const m = clean.match(lineRe);
  if (!m || !m[3].trim()) return { qty: null, unit: "", name: clean, note: "", aisle: guessAisle(clean) };
  const [, qty, unit, rest] = m;
  const [name, ...note] = rest.split(",");
  const prev = old.find((o) => o.name.toLowerCase() === name.trim().toLowerCase());
  return {
    qty: fracVal(qty), unit: (unit || "").toLowerCase(), name: name.trim(),
    note: note.join(",").trim(), aisle: prev?.aisle || guessAisle(name),
  };
}

/** Times named in a step ("kook 8 minuten", "1,5 uur") -> [{ label, seconds }]. */
export function findTimers(text) {
  const out = [];
  const re = /(\d+(?:[.,]\d+)?)(?:\s*(?:-|–|tot|à|a)\s*(\d+(?:[.,]\d+)?))?\s*(seconden|seconde|sec|minuten|minuut|min|uur|uren|u)(?![a-zà-ÿ])/gi;
  for (const m of String(text).matchAll(re)) {
    const n = Number(m[1].replace(",", "."));
    const unit = m[3].toLowerCase();
    const mult = unit.startsWith("s") ? 1 : unit.startsWith("m") ? 60 : 3600;
    const seconds = Math.round(n * mult);
    if (seconds >= 5 && seconds <= 12 * 3600) out.push({ label: m[0].trim(), seconds, index: m.index, length: m[0].length });
  }
  return out;
}

export const fmtClock = (s) => {
  s = Math.max(0, Math.ceil(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};
