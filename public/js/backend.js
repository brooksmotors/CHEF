// The app's "server", inside the page. As a Claude artifact there is no backend
// of our own: recipes and the shopping list live in the artifact's shared database,
// the chef is Claude on the viewer's account, photos are stored as small JPEGs.
// Outside Claude (a plain browser, tests) everything falls back to this device.
import { LOGO_URL } from "./logo.js";
import { AISLES, amountText, fracVal, ingToLine, unitOne } from "./ingredients.js";

export class ApiError extends Error {}
const fail = (msg, status = 400) => Object.assign(new ApiError(msg), { status });

const claude = () => window.claude;
const use = async (name) => { try { return (await claude()?.use?.(name)) ?? null; } catch { return null; } };

const sqlNow = () => new Date().toISOString().slice(0, 19).replace("T", " ");
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- two stores with one shape ----------
function cloudStore(db) {
  const queues = new Map(); // one write at a time per document
  const serial = (key, fn) => { const p = (queues.get(key) || Promise.resolve()).catch(() => {}).then(fn); queues.set(key, p); return p; };
  return {
    cloud: true,
    newId: (coll) => db.collection(coll).doc().id,
    set: (coll, id, data) => serial(`${coll}/${id}`, () => db.collection(coll).doc(id).set(data)),
    del: (coll, id) => serial(`${coll}/${id}`, () => db.collection(coll).doc(id).delete()),
    get: async (coll, id) => { const s = await db.collection(coll).doc(id).get(); return s.exists ? s.data() : null; },
    watch: (coll, cb, onError) => db.collection(coll).onSnapshot(
      (snap) => cb(snap.docs.map((d) => ({ ...d.data(), id: d.id })), !snap.metadata.fromCache), onError),
  };
}

function localStore() {
  const KEY = "rb_local_v1";
  let all = {};
  try { all = JSON.parse(localStorage.getItem(KEY) || "{}"); } catch { all = {}; }
  const watchers = new Map();
  const rows = (coll) => Object.entries(all[coll] || {}).map(([id, d]) => ({ ...d, id }));
  const changed = (coll) => {
    try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* full or private: keep in memory */ }
    for (const cb of watchers.get(coll) || []) cb(rows(coll), true);
  };
  return {
    cloud: false,
    newId: rid,
    set: async (coll, id, data) => { (all[coll] ||= {})[id] = structuredClone(data); changed(coll); },
    del: async (coll, id) => { delete all[coll]?.[id]; changed(coll); },
    get: async (coll, id) => all[coll]?.[id] ?? null,
    watch: (coll, cb) => { (watchers.get(coll) || watchers.set(coll, new Set()).get(coll)).add(cb); queueMicrotask(() => cb(rows(coll), true)); return () => watchers.get(coll).delete(cb); },
  };
}

// ---------- state ----------
let store = localStore(), sample = null, user = null, desktop = null, dictationNs = null;
let uid = null, chatColl = null;
const me = { name: "", ai: false, aisles: AISLES, notes: "", cloud: false, readOnly: false, install: "unavailable" };
const recipes = new Map(), shopping = new Map(), photos = new Map();
let chat = null, sigRecipes = "", sigShopping = "";
const listeners = new Set();
export const onChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = (topic) => { for (const fn of listeners) fn(topic); };
export const status = { fresh: false };

const writeError = (e) => {
  if (e instanceof ApiError) return e;
  if (e?.code === "quota_exceeded") return fail("De opslag is vol. Verwijder eerst iets.", 507);
  if (e?.code === "invalid_argument") { return fail(me.readOnly ? "Je kunt hier alleen meelezen. Vraag de eigenaar om bewerkrechten." : "Bewaren lukte niet. Misschien is dit te groot, of mag je hier niet schrijven.", 403); }
  return Object.assign(fail("Niet bewaard. Probeer het zo opnieuw.", 503), { code: e?.code });
};
const write = async (fn) => { try { return await fn(); } catch (e) { throw writeError(e); } };
/** Change what is on screen at once, then store it; storing failed: as it was, so trying again never counts double. */
async function change(map, id, value, resign, fn) {
  const old = map.get(id), put = (v) => { v ? map.set(id, v) : map.delete(id); resign(); };
  put(value);
  try { await write(fn); } catch (e) { if ((map.get(id) || null) === value) put(old); throw e; } // changed again meanwhile: that newer one stands
}
const resignRecipes = () => { sigRecipes = JSON.stringify(listRecipes().map(docOf)); }, resignShop = () => { sigShopping = shopSig(); };

// ---------- recipes ----------
/** "1" + "l bouillon" is a litre of bouillon. */
const unitOf = (unit, name, amount) => { const m = !unit && amount && name.match(/^(g|gr|gram|kg|ml|cl|dl|l|liter|el|tl)\s+(\S.*)$/i); return m ? { unit: m[1].toLowerCase(), name: m[2] } : { unit, name }; };
// Keep only what the app understands, so nothing odd is ever stored.
const str = (v, max = 5000) => String(v ?? "").trim().slice(0, max);
export function cleanRecipe(input = {}) {
  const int = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, 10000) : d; };
  const ingredients = (Array.isArray(input.ingredients) ? input.ingredients : [])
    .map((i) => ({
      qty: Number.isFinite(Number(i?.qty)) && Number(i.qty) > 0 ? Number(i.qty) : null,
      ...unitOf(str(i?.unit, 30), str(i?.name, 200), Number(i?.qty) > 0), note: str(i?.note, 200),
      aisle: AISLES.includes(i?.aisle) ? i.aisle : "Overig",
    }))
    .filter((i) => i.name).slice(0, 200);
  const steps = (Array.isArray(input.steps) ? input.steps : []).map((s) => str(s, 2000)).filter(Boolean).slice(0, 100);
  const tags = [...new Set((Array.isArray(input.tags) ? input.tags : []).map((s) => str(s, 40).toLowerCase()).filter(Boolean))].slice(0, 12);
  const url = str(input.source_url, 500);
  return {
    title: str(input.title, 200) || "Naamloos recept",
    kind: input.kind === "drinken" ? "drinken" : "eten",
    category: str(input.category, 60).toLowerCase(),
    origin: str(input.origin, 120), story: str(input.story, 4000),
    servings: Math.min(int(input.servings, 2) || 1, 100), minutes: int(input.minutes, 0),
    ingredients, steps, tags,
    source_url: /^https?:\/\//i.test(url) ? url : "",
  };
}

const RECIPE_FIELDS = ["title", "kind", "category", "origin", "story", "servings", "minutes", "ingredients", "steps", "tags", "source_url", "favorite", "thumb", "created_by", "created_at", "updated_at", "log", "list", "prev"];
const VERSION = ["title", "kind", "category", "origin", "servings", "minutes", "story", "ingredients", "steps", "tags"];
const versionOf = (r) => Object.fromEntries(VERSION.map((k) => [k, r[k]]));
const docOf = (r) => Object.fromEntries(RECIPE_FIELDS.map((k) => [k, r[k] ?? null]));

// The book is shared: what another person's phone put in it is text from outside. These go straight into the page, so only their own shape comes in.
export const pictureOf = (v) => (typeof v === "string" && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : null);
const logOf = (l) => ({ id: String(l.id ?? "").replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 80), user_name: str(l.user_name, 80), rating: Number.isInteger(l.rating) && l.rating >= 1 && l.rating <= 5 ? l.rating : null,
  note: str(l.note, 1000), cooked_at: str(l.cooked_at, 40), photo: !!l.photo });

export function toRecipe(id, d) {
  const log = (Array.isArray(d.log) ? d.log : []).filter((l) => l && typeof l === "object").map(logOf), thumb = pictureOf(d.thumb);
  const rated = log.filter((l) => l.rating);
  return {
    ...cleanRecipe(d), id, favorite: !!d.favorite, thumb,
    created_by: str(d.created_by, 80), created_at: str(d.created_at, 40), updated_at: str(d.updated_at, 40),
    prev: d.prev?.title ? versionOf(cleanRecipe(d.prev)) : null, log, list: d.list && d.list.servings ? { servings: Math.max(1, Math.min(parseInt(d.list.servings, 10) || 1, 100)), skip: Array.isArray(d.list.skip) ? d.list.skip.map((n) => String(n).slice(0, 200)) : [], at: Number(d.list.at) || 0, off: !!d.list.off, since: String(d.list.since || "") } : null,
    cooked_count: log.length, last_cooked: log[0]?.cooked_at || null,
    rating: rated.length ? Math.round((rated.reduce((s, l) => s + l.rating, 0) / rated.length) * 2) / 2 : null,
    thumb_url: thumb, photo_url: thumb ? photos.get(id) || thumb : null,
  };
}
const listRecipes = () => [...recipes.values()].sort((a, b) => (b.updated_at || "").localeCompare(a.updated_at || "") || String(b.id).localeCompare(String(a.id)));
const needRecipe = (id) => { const r = recipes.get(String(id)); if (!r) throw fail("Recept niet gevonden.", 404); return r; };

async function saveRecipe(id, doc) {
  const old = recipes.get(id);
  const r = toRecipe(id, doc);
  await change(recipes, id, r, resignRecipes, () => store.set("recipes", id, docOf(r)));
  // The recipe is on the shopping list and its ingredients or servings changed: the list follows.
  if (old && r.list && (JSON.stringify(old.ingredients) !== JSON.stringify(r.ingredients) || old.servings !== r.servings)) await syncList(r);
  return r;
}

// ---------- photos: a small thumbnail inside the recipe, the large one beside it ----------
async function toJpeg(blob, max, quality) {
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(bmp.width * scale)); c.height = Math.max(1, Math.round(bmp.height * scale));
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}
async function setPhoto(id, blob) {
  const r = needRecipe(id);
  let thumb, full;
  try {
    thumb = await toJpeg(blob, 420, 0.68);
    // A document holds at most 256 KiB: step down until the photo fits.
    for (const [max, q] of [[1400, 0.8], [1200, 0.72], [1000, 0.66], [800, 0.6]]) { full = await toJpeg(blob, max, q); if (full.length < 235_000) break; }
  } catch { throw fail("Deze foto kan ik niet lezen. Probeer JPG of PNG."); }
  if (full.length >= 250_000) full = thumb;
  await write(() => store.set("photos", id, { data: full }));
  photos.set(id, full);
  return saveRecipe(id, { ...docOf(r), thumb, updated_at: sqlNow() });
}

// ---------- shopping ----------
const parseAmount = (s) => {
  const m = String(s || "").trim().match(/^([\d.,/\s½¼¾⅓⅔]*[\d½¼¾⅓⅔])\s*(.*)$/);
  return m && fracVal(m[1]) ? { n: fracVal(m[1]), unit: m[2].trim().toLowerCase() } : null;
};
/** Same item already on the list: add the amounts up when the unit matches. */
export function mergeAmounts(have, add) {
  const a = parseAmount(have), b = parseAmount(add);
  if (a && b && unitOne(a.unit) === unitOne(b.unit)) return amountText(a.n + b.n, a.unit);
  if (!add) return have;
  return have ? `${have} + ${add}` : add;
}
// `gone`: bought and tidied away. Not shown, but remembered until the list is done: more people then only ask for the rest.
const shoppingList = () => [...shopping.values()].filter((s) => !s.gone).map((s) => ({ ...s, source: recipes.get(s.recipe)?.title || s.source, loose: !!recipes.get(s.recipe)?.list?.off })).sort((a, b) => a.checked - b.checked || AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || a.name.localeCompare(b.name, "nl", { sensitivity: "base" }));
const SHOP_FIELDS = ["name", "amount", "aisle", "source", "checked", "created_at", "recipe", "own", "gone", "off", "at", "tick", "into"]; // `into`: made into one row with that one
// `off`: taken off by hand. Remembered for a day, so a phone without a line can tell what came last.
const onList = () => [...shopping.values()].filter((s) => !s.off);
const takeOff = async (s) => { if (!s.off) await putItem({ ...s, off: true, gone: true }); };
const shopDoc = (s) => ({ ...Object.fromEntries(SHOP_FIELDS.map((k) => [k, s[k]])), gone: !!s.gone, off: !!s.off, own: s.own || "", tick: s.tick || 0, into: s.into || "" }); // always said out loud: what is left out would keep its old value
const shopSig = () => JSON.stringify([...shopping.values()].sort((a, b) => String(a.id).localeCompare(String(b.id))).map((s) => [s.id, shopDoc(s)]));

async function putItem(row) { const item = { ...row, at: Date.now() }; await change(shopping, item.id, item, resignShop, () => store.set("shopping", item.id, shopDoc(item))); }
/** Put rows back exactly as they were (undo): same dish, same tick. */
async function restoreItems(items) {
  for (const id of new Set(items.map((s) => !s?.loose && s?.recipe).filter(Boolean))) { const r = recipes.get(id); if (r?.list?.off) await saveRecipe(id, { ...docOf(r), list: { ...r.list, off: false, at: Date.now() } }); }
  for (const s of items) if (s?.id && s.name) { await skipOnList(s, false); await putItem({ ...s, off: false, into: "" }); }
}
/** Taken off by hand: also off when the number of people changes. Put back: on again. */
async function skipOnList(s, off) {
  const r = recipes.get(s.recipe), name = s.own || s.name; if (!r?.list || r.list.skip.includes(name) === off) return;
  await saveRecipe(r.id, { ...docOf(r), list: { ...r.list, skip: off ? [...r.list.skip, name] : r.list.skip.filter((n) => n !== name) } });
}

// Ticking must also work in a supermarket without reception: the tick waits here and goes out by itself.
const TICKS = "rb_ticks";
let ticks = {}, tickTimer = null;
try { ticks = JSON.parse(localStorage.getItem(TICKS) || "{}"); } catch { ticks = {}; }
const saveTicks = () => { try { localStorage.setItem(TICKS, JSON.stringify(ticks)); } catch { /* private mode: in memory */ } };
async function sendTicks() {
  clearTimeout(tickTimer); tickTimer = null;
  for (const [id, checked] of Object.entries(ticks)) {
    const s = shopping.get(id);
    try { if (s) await store.set("shopping", id, shopDoc({ ...s, checked, tick: s.tick || Date.now() })); } catch { tickTimer = setTimeout(sendTicks, 5000); return; }
    if (ticks[id] === checked) delete ticks[id];
    saveTicks();
  }
}
addEventListener("online", sendTicks);
async function tickItem(u) {
  try { await putItem(u); delete ticks[u.id]; saveTicks(); }
  catch (e) { if (e.code !== "offline" && navigator.onLine) throw e; shopping.set(u.id, u); resignShop(); ticks[u.id] = u.checked; saveTicks(); tickTimer ??= setTimeout(sendTicks, 5000); }
}

/** Nothing left to see: what was tidied away is forgotten too. */
async function forgetGone() { const empty = !shoppingList().length; for (const s of [...shopping.values()]) if (s.off ? Date.now() - s.at > 86_400_000 : empty) await dropItem(s.id); }
async function dropItem(id) { await change(shopping, id, null, resignShop, () => store.del("shopping", id)); }

/** A dish's row has the same name on every device, so two people who both ask for the rest get one row. */
function rowId(recipe, name) {
  if (!recipe) return store.newId("shopping");
  let h = 5381; for (const c of name.toLowerCase()) h = (h * 33 + c.codePointAt(0)) % 4294967296;
  for (let n = 0; ; n++) { const id = `${String(recipe).slice(0, 50)}.${h.toString(36)}.${n}`; if (!shopping.has(id)) return id; }
}
let lost = null; // a row you typed that seemed not to arrive: sent again it is the same row with the same amount, never double
async function addShopping(items, source, replace = false, recipe = "") {
  let count = 0;
  if (replace) for (const s of onList()) await takeOff(s); // a new recipe starts a fresh list
  for (const it of items) {
    const name = String(it?.name || "").trim().slice(0, 200);
    if (!name) continue;
    count++;
    const amount = String(it.amount || "").trim().slice(0, 60);
    const aisle = AISLES.includes(it.aisle) ? it.aisle : "Overig";
    const have = onList().find((s) => !s.checked && (s.recipe || "") === recipe && s.name.toLowerCase() === name.toLowerCase()); // each dish keeps its own rows
    if (!recipe && !replace) { // always a row of its own, added up only on screen: two people adding the same never lose one
      const text = `${name}|${amount}`;
      if (have && !amount) continue; // it is there already
      if (lost?.text !== text) lost = { text, row: { id: store.newId("shopping"), name, amount, aisle, source: source || "", recipe, checked: false, created_at: sqlNow() } };
      await putItem(lost.row); lost = null; continue;
    }
    if (!have) { await putItem({ id: rowId(recipe, name), name, amount, aisle, source: source || "", recipe, checked: false, created_at: sqlNow() }); continue; }
    const src = [...new Set([...have.source.split(" · "), source].filter(Boolean))].join(" · ");
    await putItem({ ...have, amount: mergeAmounts(have.amount, amount), source: src });
  }
  return count;
}

const listItems = (r, servings, skipNames) => {
  const factor = servings / (r.servings || 1), skip = new Set(skipNames.map((n) => n.toLowerCase()));
  return r.ingredients.filter((i) => !skip.has(i.name.toLowerCase())).map((i) => ({ name: i.name, aisle: i.aisle, amount: i.qty ? amountText(i.qty * factor, i.unit) : "" }));
};
const comparable = (x, y) => { const a = parseAmount(x), b = parseAmount(y); return !!a && !!b && unitOne(small(a).unit) === unitOne(small(b).unit); };
/** Kilos in grams, litres in millilitres: the same thing in another measure. */
const SMALL = { kg: [1000, "g"], kilo: [1000, "g"], gr: [1, "g"], gram: [1, "g"], l: [1000, "ml"], liter: [1000, "ml"], dl: [100, "ml"], cl: [10, "ml"] };
const small = (x) => { const [n, unit] = SMALL[x.unit] || [1, x.unit]; return { n: x.n * n, unit }; };
/** What is still to get, once `got` is in the basket. Amounts that cannot be compared: what you ticked is enough. */
export function stillToGet(need, got) {
  let a = parseAmount(need), b = parseAmount(got);
  if (!a || !b) return "";
  if (unitOne(a.unit) !== unitOne(b.unit)) { a = small(a); b = small(b); if (unitOne(a.unit) !== unitOne(b.unit)) return need; } // cannot be compared: in doubt it is asked
  const whole = (n) => (a.unit ? n : Math.ceil(n - 0.01)), more = whole(a.n) - whole(b.n); // half a pepper is bought as a whole one
  return more > 0.01 ? amountText(more, a.unit) : "";
}
/** Put this recipe's items on the list again for its remembered servings; what you ticked stays as it is, and only what comes on top is asked. */
const behind = new Set(); // lists that could not follow because the line dropped: they do once it is back
addEventListener("online", async () => { for (const id of [...behind]) { const r = recipes.get(id); behind.delete(id); if (r?.list) await syncList(r).catch(() => {}); } });
addEventListener("chef-crossed", async (e) => {
  for (const { id, amount } of e.detail || []) {
    const s = shopping.get(id), got = [...shopping.values()].filter((x) => x.into === id && x.id !== id && x.checked && !x.off).reduce((sum, x) => mergeAmounts(sum, x.amount), s?.amount || "");
    const rest = !s?.checked || s.off ? "" : comparable(amount, got) ? stillToGet(amount, got) : amount; // in doubt both stand on the list
    if (rest && !shopping.has(`${id}.m`)) await putItem({ ...s, id: `${id}.m`, amount: rest, checked: false, tick: 0, gone: false }).catch(() => {});
  }
  for (const id of new Set(onList().map((s) => s.recipe))) { const r = recipes.get(id); if (r?.list) { await stillIn(r); await syncList(r).catch(() => {}); } }
  emit("shopping");
});
/** One took the dish off, the other wanted it after all: what lay in the basket for it still does. `since`: when it was put on. */
async function stillIn(r) {
  if (r.list.off || !r.list.since) return;
  for (const s of [...shopping.values()]) if (s.off && s.checked && s.recipe === r.id && s.created_at >= r.list.since && !r.list.skip.includes(s.own || s.name)) await putItem({ ...s, off: false, gone: false });
}
async function syncList(r) { try { await followRecipe(r); } catch (e) { behind.add(r.id); throw e; } }
async function followRecipe(r) {
  const mine = onList().filter((s) => s.recipe === r.id);
  if (!mine.length) return;
  if (r.list.off) { for (const s of mine) if (!s.checked) await takeOff({ ...s, into: s.id }); return void emit("shopping"); } // the dish was taken off last
  const got = new Map(); // in the basket already
  for (const s of mine) if (s.checked && !s.own) got.set(s.name.toLowerCase(), got.has(s.name.toLowerCase()) ? mergeAmounts(got.get(s.name.toLowerCase()), s.amount) : s.amount);
  const aisles = new Map(mine.map((s) => [s.name.toLowerCase(), s.aisle]));
  // What you changed by hand stays as you wrote it; only the rest follows the number of people.
  const own = mine.filter((s) => s.own).map((s) => s.own);
  const wanted = new Map();
  for (const i of listItems(r, r.list.servings, [...r.list.skip, ...own])) { const key = i.name.toLowerCase(), w = wanted.get(key); wanted.set(key, w ? { ...w, amount: mergeAmounts(w.amount, i.amount) } : i); }
  for (const [key, i] of wanted) if (got.has(key)) { const amount = stillToGet(i.amount, got.get(key)); amount ? wanted.set(key, { ...i, amount }) : wanted.delete(key); }
  // A row stays the same row, so a finger on it or a row just taken off is never surprised by a new one.
  const inRecipe = new Set(r.ingredients.map((i) => i.name.toLowerCase()));
  for (const s of mine) {
    if (s.own && !s.checked && !inRecipe.has(s.own.toLowerCase())) { await takeOff({ ...s, into: s.id }); continue; } // you changed the amount, but the recipe no longer asks for it
    if (s.own || s.checked) continue;
    const key = s.name.toLowerCase(), i = wanted.get(key); wanted.delete(key);
    if (!shopping.has(s.id)) continue; // taken off meanwhile
    if (i) { if (i.amount !== s.amount) await putItem({ ...shopping.get(s.id), amount: i.amount }); } else await takeOff({ ...shopping.get(s.id), into: s.id }); // softly: the other may just have put it in the basket
  }
  await addShopping([...wanted.values()].map((i) => ({ ...i, aisle: aisles.get(i.name.toLowerCase()) || i.aisle })), r.title, false, r.id);
  emit("shopping"); // the screens on this device follow too
}

// ---------- the chef: Claude, on the viewer's own account ----------
const RULES = `Je bent de chef van een privé receptenboek van een stel. Ze bewaren eigen creaties, gerechten en drankjes van reizen over de hele wereld.
Schrijf altijd in het Nederlands, kort en duidelijk, zonder franje. Gebruik metrische eenheden en Nederlandse supermarktnamen voor ingrediënten.
Verzin geen herinneringen of verhalen. Als iets onduidelijk is (aantal personen, allergie, wat ze in huis hebben), stel één korte vraag.
Let op veiligheid: noem het als iets rauw ei, alcohol of een bekend allergeen bevat.`;

const RECIPE_SHAPE = `{"title": string, "kind": "eten" of "drinken", "category": één van "ontbijt", "lunch", "diner", "bijgerecht", "borrelhapje", "snack", "dessert" (eten) of "cocktail", "mocktail", "koffie", "thee", "smoothie", "drankje" (drinken), "origin": string (land of plek, leeg als onbekend), "story": string (alleen als het in de tekst staat, anders leeg), "servings": geheel getal, "minutes": geheel getal (0 als onbekend), "ingredients": [{"qty": getal (0 als het niet telt), "unit": string (g, ml, el, tl, stuk, teen, cl, ... of leeg), "name": string, "note": string (bijv. "fijngehakt", of leeg), "aisle": één van ${JSON.stringify(AISLES)}}], "steps": [string, één handeling per stap, met tijden erin zoals "bak 8 minuten"], "tags": [string, kleine letters; gebruik waar het klopt "vegetarisch", "vegan", "glutenvrij", "lactosevrij"]}`;

const MARK = "###DATA###";
const aiError = (e) => {
  const msg = {
    not_granted: "De chef mag Claude nog niet gebruiken. Sta het toe als de app erom vraagt.",
    sampling_disabled: "Claude is op dit account niet beschikbaar voor de chef.",
    rate_limited: "Je Claude-limiet is even bereikt. Probeer het later nog eens.",
    session_expired: "Log opnieuw in bij Claude en probeer het nog eens.",
    refused: "De chef kan hier niet bij helpen.",
    image_rejected: "Deze foto kan ik niet lezen. Probeer een andere.",
    images_unavailable: "Foto's meesturen kan in dit venster niet.",
    prompt_too_large: "Dit is te lang. Plak alleen het recept.",
    invalid_json: "Dat kon ik niet goed lezen. Probeer het nog eens.",
    cancelled: "Gestopt.",
  }[e?.code];
  return e instanceof ApiError ? e : fail(msg || "De chef is even weg. Probeer het zo nog eens.", 503);
};

function looseJson(text) {
  const t = String(text || "").replace(/```(?:json)?/gi, "");
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(t.slice(a, b + 1)); } catch { return null; }
}
/** The part of a half-written answer that may be shown: everything before the data marker. */
export const visibleReply = (text) => text.split(MARK)[0].replace(/\n?#{1,3}(D(A(T(A(#{0,3})?)?)?)?)?$/, "").trimEnd();

async function imagesFor(photo) {
  if (!photo) return undefined;
  const caps = await sample.limits().catch(() => null);
  if (!caps?.images) throw fail("Foto's meesturen kan in dit venster niet.");
  return photo;
}

async function parseRecipe({ text, photo, source = "" }) {
  if (!sample) throw fail("De AI-chef is hier niet beschikbaar.", 503);
  const task = photo
    ? `Kijk goed wat er op de foto staat.\nIs het een geschreven of gedrukt recept (kookboek, briefje, scherm): neem over wat er staat, vertaal naar het Nederlands, reken om naar metrische eenheden, vul alleen logische dingen aan (gangpad, eenheden) en laat "story" leeg.\nIs het een gerecht: geef het recept zoals het gewoonlijk gemaakt wordt, met de ingrediënten die je op de foto herkent.\nZijn het losse ingrediënten (een koelkast, een boodschappentas): bedenk één lekker gerecht dat je ermee maakt en gebruik vooral wat op de foto staat.\nZet bij een gerecht of losse ingrediënten in "story" één korte zin over wat je op de foto herkende en hoe zeker je bent. Weet je het land van herkomst, vul dan "origin" in.${text ? `\nWensen van de kok, houd je hieraan: ${text}` : ""}`
    : `Zet dit om naar een recept voor ons receptenboek. Neem over wat er staat; vul alleen logische dingen aan (gangpad, eenheden). Vertaal naar het Nederlands en reken om naar metrische eenheden. Is het tekst van een webpagina, negeer dan menu's, reclame, reacties en andere recepten; houd het aantal personen van het recept aan.\n\nHet recept:\n${text}`;
  const prompt = `${RULES}\n\n${task}\n\nAntwoord met alleen één JSON-object in deze vorm, zonder andere tekst:\n${RECIPE_SHAPE}`;
  try { const r = cleanRecipe(await sample.json(prompt, { images: await imagesFor(photo), cache: false })); if (/^https?:\/\//.test(source)) r.source_url = source.slice(0, 500); return r; }
  catch (e) { throw aiError(e); }
}

/** The same dish done differently; the original stays as it is. */
async function variant({ id, wish = "" }) {
  if (!sample) throw fail("De AI-chef is hier niet beschikbaar.", 503);
  const r = needRecipe(id);
  const prompt = `${RULES}\n\nMaak een variant op dit recept uit hun boek. ${wish ? `Dit moet er anders: ${wish}.` : "Kies zelf een verrassende maar logische draai (ander hoofdingrediënt, andere keuken of andere bereiding)."}\nHoud het herkenbaar als familie van het origineel, maar pas ingrediënten, hoeveelheden, stappen en tijd echt aan. Geef de variant een eigen, korte titel waaraan je ziet wat er anders is. Zet in "story" één zin: wat er anders is dan het origineel.${me.notes ? `\nGoed om te weten over dit huishouden: ${me.notes}` : ""}\n\nHet origineel:\n${fullRecipe(r)}\n\nAntwoord met alleen één JSON-object in deze vorm, zonder andere tekst:\n${RECIPE_SHAPE}`;
  let v;
  try { v = cleanRecipe({ kind: r.kind, category: r.category, origin: r.origin, ...(await sample.json(prompt, { cache: false })) }); } catch (e) { throw aiError(e); }
  if (v.title.toLowerCase() === r.title.toLowerCase()) v.title = `${r.title} (variant)`;
  v.tags = [...new Set([...v.tags, "variant"])].slice(0, 12);
  return v;
}

/** The same recipe, changed on request: it replaces the old version but keeps photo, stars and log. */
async function adjust({ id, wish = "" }) {
  if (!sample) throw fail("De AI-chef is hier niet beschikbaar.", 503);
  const r = needRecipe(id);
  if (!String(wish).trim()) throw fail("Zeg wat er anders moet.", 400);
  const prompt = `${RULES}\n\nPas dit recept uit hun boek aan. Dit moet er anders: ${wish}.\nVerander alleen wat daarvoor nodig is en laat de rest zoals het was. Reken hoeveelheden, stappen en tijden mee. Houd de titel gelijk, tenzij de aanpassing de naam van het gerecht verandert. Houd het aantal personen gelijk, tenzij de wens anders zegt. Zet in "story" één zin over wat je hebt aangepast.${me.notes ? `\nGoed om te weten over dit huishouden: ${me.notes}` : ""}\n\nHet recept:\n${fullRecipe(r)}\n\nAntwoord met alleen één JSON-object in deze vorm, zonder andere tekst:\n${RECIPE_SHAPE}`;
  let v;
  try { v = cleanRecipe({ kind: r.kind, category: r.category, origin: r.origin, ...(await sample.json(prompt, { cache: false })) }); } catch (e) { throw aiError(e); }
  return saveRecipe(r.id, { ...docOf(r), ...v, prev: versionOf(r), source_url: r.source_url, updated_at: sqlNow() });
}

/** New dishes to try: a short list of ideas that are not in the book yet. */
async function discover({ country = "", moment = "", wish = "" }) {
  if (!sample) throw fail("De AI-chef is hier niet beschikbaar.", 503);
  const have = listRecipes().map((r) => r.title).slice(0, 300).join(", ") || "(nog niets)";
  const prompt = `${RULES}\n\nDit stel wil nieuwe gerechten ontdekken. Stel 5 gerechten of drankjes voor die echt bij het land horen, van bekend tot verrassend, en die thuis goed te maken zijn.\n${country ? `Land of keuken: ${country}.` : "Kies zelf uit verschillende landen."}${moment ? `\nMoment: ${moment}.` : ""}${wish ? `\nWens: ${wish}.` : ""}${me.notes ? `\nGoed om te weten over dit huishouden: ${me.notes}` : ""}\nDit staat al in hun boek, stel dat niet opnieuw voor: ${have}.\n\nAntwoord met alleen een JSON-array van 5 objecten: {"title": naam van het gerecht, "origin": land, "category": één van "ontbijt", "lunch", "diner", "bijgerecht", "borrelhapje", "snack", "dessert", "cocktail", "mocktail", "drankje", "minutes": geheel getal, "pitch": één zin waarom dit lekker is en wat het is}.`;
  let list;
  try { list = await sample.json(prompt, { cache: false }); } catch (e) { throw aiError(e); }
  return (Array.isArray(list) ? list : []).filter((d) => d?.title).slice(0, 6).map((d) => ({
    title: String(d.title).slice(0, 120), origin: String(d.origin || country || "").slice(0, 80), category: String(d.category || "").toLowerCase().slice(0, 40),
    kind: /cocktail|mocktail|drankje|koffie|thee|smoothie/.test(String(d.category || "").toLowerCase()) ? "drinken" : "eten",
    minutes: parseInt(d.minutes, 10) || 0, pitch: String(d.pitch || "").slice(0, 240), tags: [],
  }));
}
/** The full recipe for one of those ideas. */
async function writeRecipe({ title, origin = "", wish = "" }) {
  if (!sample) throw fail("De AI-chef is hier niet beschikbaar.", 503);
  const prompt = `${RULES}\n\nSchrijf het recept voor "${title}"${origin ? ` (${origin})` : ""} zoals het daar gewoonlijk gemaakt wordt, voor 2 personen, met ingrediënten die in een Nederlandse supermarkt of toko te krijgen zijn. Laat "story" leeg.${wish ? `\nWens van de kok, houd je hieraan: ${wish}` : ""}${me.notes ? `\nGoed om te weten over dit huishouden: ${me.notes}` : ""}\n\nAntwoord met alleen één JSON-object in deze vorm, zonder andere tekst:\n${RECIPE_SHAPE}`;
  try { return cleanRecipe({ origin, ...(await sample.json(prompt, { cache: false })) }); }
  catch (e) { throw aiError(e); }
}

const fullRecipe = (r) =>
  `### ${r.title} (${r.servings} ${r.kind === "drinken" ? "glazen" : "personen"}${r.minutes ? `, ${r.minutes} min` : ""})\n` +
  `Ingrediënten:\n${r.ingredients.map((i) => `- ${ingToLine(i)}`).join("\n")}\nBereiding:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}` +
  (r.story ? `\nVerhaal: ${r.story}` : "");

/** Recipes from the book this question is about: the one they are looking at, plus title matches. */
export function focusRecipes(book, message, recipeId) {
  const words = new Set(message.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 4));
  const hits = book.filter((r) => r.id === recipeId || r.title.toLowerCase().split(/[^\p{L}]+/u).some((w) => words.has(w)));
  return hits.sort((a, b) => (b.id === recipeId) - (a.id === recipeId)).slice(0, 3);
}

const saveChat = async () => {
  chat = chat.slice(-30);
  if (chatColl) await store.set(chatColl, "chat", { messages: chat }).catch(() => {});
};

/** One chef turn. onText gets the reply so far, while it is being written. */
export async function chefTurn({ message, recipeId = null, photo = null, onText = () => {} }) {
  if (!sample) throw fail("De AI-chef is hier niet beschikbaar.", 503);
  const text = String(message || "").trim().slice(0, 4000) || (photo ? "Kijk eens naar deze foto." : "");
  if (!text) throw fail("Typ of zeg iets.");
  const images = await imagesFor(photo);
  const book = listRecipes().slice(0, 300);
  const bookText = book.length ? book.map((r) => `- ${r.title} (${r.kind}${r.origin ? ", " + r.origin : ""}): ${r.ingredients.map((i) => i.name).join(", ")}`).join("\n") : "(nog leeg)";
  const focus = focusRecipes(book, text, recipeId);
  const intro = [
    RULES,
    `Vraagt iemand iets dat al in hun boek staat, gebruik dan HUN versie van het recept en zeg dat.\nGeef bij "ik wil X maken" altijd de bereiding in stappen én een boodschappenlijst.\nStuurt iemand een foto (koelkast, gerecht, menukaart), benoem wat je herkent en maak daar een recept van.\nWillen ze iets nieuws ontdekken, kom dan met één concreet voorstel dat past bij wat ze al lekker vinden, en vraag niet eerst door.\nMaken ze hun eigen variant (iets weglaten, vervangen of toevoegen), pas dan het recept én de boodschappenlijst daarop aan.\nJe kunt niet op internet zoeken; zeg dat alleen als iemand erom vraagt.`,
    `Dit is vaak een doorlopend gesprek, soms gesproken: van idee, via boodschappen, tot aan het fornuis. Houd antwoorden daarom kort, zoals je tegen iemand in de keuken praat, en vraag hooguit één ding terug.\n- Vragen ze hoe snel iets klaar is: noem werktijd en totale tijd.\n- Zeggen ze wat er al in huis is: haal dat van de boodschappenlijst en stel voor wat er nog meer in kan.\n- Elke keer dat de boodschappenlijst verandert, geef je in de JSON de HELE bijgewerkte lijst (alleen wat nog gekocht moet worden) en het bijgewerkte recept.\n- Vragen ze naar een winkel (Nettorama, Albert Heijn, Jumbo, Lidl, toko, markt): je weet niet wat er vandaag ligt, maar zeg eerlijk wat je verwacht: wat elke gewone supermarkt heeft, en welke ingrediënten je eerder bij een grote supermarkt of toko vindt. Noem een vervanger voor wat lastig te krijgen is.\n- Zeggen ze dat alles gekocht is of dat ze gaan beginnen: zeg wat ze nu als eerste doen (oven voorverwarmen, water opzetten, marineren) en loop daarna stap voor stap mee. Geef dan geen JSON meer, tenzij het recept verandert.`,
    `Vorm van je antwoord: schrijf eerst je antwoord als gewone tekst (kort en warm, **vet** en genummerde stappen waar het helpt). Geef je een concreet recept of een boodschappenlijst, sluit dan af met een regel met exact ${MARK} en daarna alleen één JSON-object: {"recipe": het recept of null, "shopping": [{"name": string, "amount": string zoals "2 stuks" of "500 g", "aisle": gangpad}]}. Het recept heeft deze vorm: ${RECIPE_SHAPE}. Schrijf niets na de JSON. Zonder recept of boodschappen laat je de regel met ${MARK} helemaal weg.`,
    `Hun receptenboek:\n${bookText}`,
    me.name ? `Je praat nu met ${me.name}.` : "",
    me.notes ? `Goed om te weten over dit huishouden (door henzelf opgeschreven):\n${me.notes}` : "",
    focus.length ? `Volledige recepten uit hun boek die bij deze vraag horen:\n\n${focus.map(fullRecipe).join("\n\n")}` : "",
  ].filter(Boolean).join("\n\n");

  const history = (chat || []).slice(-24).map((m) => ({ role: m.role, content: m.content }));
  while (history.length && history[0].role !== "user") history.shift();
  const turns = [{ role: "user", content: intro }, ...history, { role: "user", content: text }];

  let raw;
  try {
    ({ text: raw } = await sample(turns, { cache: false, images, onText: ({ text: t }) => { const v = visibleReply(t); if (v) onText(v); } }));
  } catch (e) { throw aiError(e); }
  const [reply, tail] = raw.split(MARK);
  const d = tail ? looseJson(tail) : null;
  const hasRecipe = d?.recipe && (d.recipe.ingredients?.length || d.recipe.steps?.length);
  const answer = {
    id: rid(), role: "assistant", content: reply.trim() || "Kijk hieronder.",
    data: { recipe: hasRecipe ? cleanRecipe(d.recipe) : null, shopping: (Array.isArray(d?.shopping) ? d.shopping : []).filter((s) => s?.name).map((s) => ({ name: String(s.name), amount: String(s.amount || ""), aisle: s.aisle })) },
  };
  chat = [...(chat || []), { id: rid(), role: "user", content: text, data: photo ? { photo: true } : null }, answer];
  saveChat();
  return answer;
}

/** What a proposal changes, worked out here from the two versions (never taken from the chef's own words). */
export function recipeChanges(a, b) {
  const out = [], key = (i) => i.name.trim().toLowerCase();
  const amt = (i) => [ingToLine({ ...i, name: "", note: "" }).trim(), i.note].filter(Boolean).join(", ") || "naar smaak";
  const old = new Map(a.ingredients.map((i) => [key(i), i])), now = new Set(b.ingredients.map(key));
  for (const i of b.ingredients) { const o = old.get(key(i)); if (!o || amt(o) !== amt(i)) out.push({ what: i.name, from: o ? amt(o) : "", to: amt(i) }); }
  for (const i of a.ingredients) if (!now.has(key(i))) out.push({ what: i.name, from: amt(i), to: "" });
  // Steps by their words, so one step added in front does not read as "every step changed".
  const gone = a.steps.map((s, i) => [s, i]).filter(([s]) => !b.steps.includes(s)), fresh = b.steps.map((s, i) => [s, i]).filter(([s]) => !a.steps.includes(s));
  const swap = a.steps.length === b.steps.length;
  for (const [s, i] of fresh) out.push({ what: !swap && fresh.length > gone.length ? `Erbij, als stap ${i + 1}` : `Stap ${i + 1}`, from: swap ? a.steps[i] : "", to: s, step: true });
  if (b.steps.length < a.steps.length) for (const [, i] of gone.slice(fresh.length)) out.push({ what: `Stap ${i + 1}`, from: a.steps[i], to: "", step: true });
  if (!out.some((c) => c.step) && a.steps.join("\n") !== b.steps.join("\n")) {
    const { steps: x } = a, { steps: y } = b, without = (l, s) => l.filter((q) => q !== s).join("\n");
    const one = x.filter((s, i) => y.indexOf(s) !== i).sort((p, q) => Math.abs(y.indexOf(q) - x.indexOf(q)) - Math.abs(y.indexOf(p) - x.indexOf(p))).find((s) => without(x, s) === without(y, s)); // one step moved: name only that one
    for (const [i, s] of x.entries()) if (one ? s === one : y.indexOf(s) !== i) out.push({ what: `Stap ${i + 1} wordt stap ${y.indexOf(s) + 1}`, from: "", to: s, step: true });
  }
  if (b.minutes && a.minutes !== b.minutes) out.push({ what: "Tijd", from: a.minutes ? `${a.minutes} min` : "", to: `${b.minutes} min` });
  if (a.servings !== b.servings) out.push({ what: "Voor", from: String(a.servings), to: String(b.servings) });
  if (a.title !== b.title) out.push({ what: "Naam", from: a.title, to: b.title });
  return out;
}
const cooked = (r) => JSON.stringify([r.title, r.servings, r.minutes, r.ingredients, r.steps]);
/** Nobody changed the recipe in between: only then may a proposal be saved or taken back. */
export const sameVersion = (a, b) => cooked(cleanRecipe(a)) === cooked(cleanRecipe(b));
/** The chef's words, and the changed recipe when there is one. */
export function readCookAnswer(raw, r) {
  const [reply, tail] = raw.split(MARK), d = tail ? looseJson(tail) : null;
  let proposal = null;
  if (d && d.ingredients?.length && d.steps?.length) {
    const next = { ...versionOf(r), ...versionOf(cleanRecipe({ ...versionOf(r), ...d })), kind: r.kind, story: r.story, tags: r.tags, category: r.category, origin: r.origin };
    const changes = recipeChanges(r, next);
    if (changes.length) proposal = { recipe: next, base: versionOf(r), changes, state: "open" };
  }
  return { role: "assistant", content: reply.trim() || (proposal ? "Dit zou ik aanpassen." : "Zeg het nog eens?"), proposal };
}
/**
 * While cooking. A question gets a short answer; a remark about the dish gets a proposal.
 * Nothing is saved here, and this talk stays apart from the chef's own chat.
 */
export async function cookTurn({ recipeId, step = 0, servings = 0, message, history = [], onText = () => {} }) {
  if (!sample) throw fail("De AI-chef is hier niet beschikbaar.", 503);
  const r = needRecipe(recipeId), text = String(message || "").trim().slice(0, 2000);
  if (!text) throw fail("Typ of zeg iets.");
  const intro = [
    RULES,
    `Iemand staat NU te koken met dit recept uit hun eigen boek en zegt of vraagt iets, vaak ingesproken met vieze handen. Antwoord in hooguit drie korte zinnen, zoals je tegen iemand aan het fornuis praat. Geen opsommingen, geen inleiding.\n- Een vraag (iets vervangen, hoe lang nog, hoe zie ik dat het gaar is): geef direct het antwoord voor dit recept en deze stap, zonder JSON.\n- Een opmerking over het recept of de werkwijze (te zout, moet langer, een stap klopt niet of ontbreekt) of iets dat erbij moet: zeg in één zin wat ze nu nog kunnen doen als dat kan, en stel dan voor hoe het recept verandert.\n- Weet je niet zeker wat ze bedoelen: vraag één ding terug, zonder voorstel.\nJe past het recept nooit zelf aan en zegt ook niet dat je dat hebt gedaan; de kok zegt eerst ja op je voorstel.`,
    `Vorm van je antwoord: eerst gewone tekst. Alleen bij een voorstel sluit je af met een regel met exact ${MARK} en daarna alleen één JSON-object: het HELE recept met de wijziging erin, in deze vorm: ${RECIPE_SHAPE}. Verander alleen wat nodig is en laat elke andere regel letterlijk staan (zelfde titel, zelfde aantal personen). Schrijf niets na de JSON. Zonder voorstel laat je de regel met ${MARK} helemaal weg.`,
    me.notes ? `Goed om te weten over dit huishouden (door henzelf opgeschreven):\n${me.notes}` : "",
    `Het recept:\n\n${fullRecipe(r)}`,
    `Ze zijn nu bij ${step >= r.steps.length ? "het einde: het gerecht is klaar" : `stap ${step + 1} van ${r.steps.length}`}${servings && servings !== r.servings ? ` en koken voor ${servings} in plaats van ${r.servings}; hoeveelheden in het recept blijven voor ${r.servings}` : ""}.`,
  ].filter(Boolean).join("\n\n");
  const past = history.slice(-12).map((m) => ({ role: m.role, content: m.content }));
  while (past.length && past[0].role !== "user") past.shift();
  try {
    const { text: raw } = await sample([{ role: "user", content: intro }, ...past, { role: "user", content: text }], { cache: false, onText: ({ text: t }) => { const v = visibleReply(t); if (v) onText(v); } });
    return readCookAnswer(raw, r);
  } catch (e) { throw aiError(e); }
}

// ---------- the calls the screens make (same paths as the hosted version) ----------
export async function api(path, opts = {}) {
  const method = opts.method || (opts.json !== undefined ? "POST" : "GET");
  const body = opts.json ?? {};
  const form = opts.body instanceof FormData ? opts.body : null;
  const [p, query = ""] = path.split("?");
  const m = (re) => p.match(re);
  let x;

  if (p === "/api/me") return { ...me };
  if (p === "/api/settings/notes") {
    me.notes = String(body.notes ?? "").trim().slice(0, 2000);
    await write(() => store.set("settings", "main", { chef_notes: me.notes }));
    return { ok: true };
  }

  if (p === "/api/recipes" && method === "GET") return listRecipes();
  if (p === "/api/recipes" && method === "POST") {
    const now = sqlNow();
    return saveRecipe(store.newId("recipes"), { ...cleanRecipe(body), favorite: false, thumb: null, created_by: me.name, created_at: now, updated_at: now, log: [] });
  }
  if ((x = m(/^\/api\/recipes\/([^/]+)$/))) {
    const r = needRecipe(x[1]);
    if (method === "GET") return r;
    if (method === "PUT") return saveRecipe(r.id, { ...docOf(r), ...cleanRecipe({ ...versionOf(r), source_url: r.source_url, ...body }), ...(body.keep ? { prev: versionOf(r) } : {}), updated_at: sqlNow() });
    if (method === "DELETE") {
      await change(recipes, r.id, null, resignRecipes, () => store.del("recipes", r.id));
      photos.delete(r.id);
      if (r.thumb) store.del("photos", r.id).catch(() => {});
      for (const l of r.log) if (l.photo) store.del("logphotos", l.id).catch(() => {});
      return { ok: true };
    }
  }
  if ((x = m(/^\/api\/recipes\/([^/]+)\/favorite$/))) { const r = needRecipe(x[1]); await saveRecipe(r.id, { ...docOf(r), favorite: !!body.favorite }); return { ok: true }; }
  if ((x = m(/^\/api\/recipes\/([^/]+)\/photo$/))) {
    if (method === "DELETE") {
      const r = needRecipe(x[1]); photos.delete(r.id);
      const u = await saveRecipe(r.id, { ...docOf(r), thumb: null, updated_at: sqlNow() });
      store.del("photos", r.id).catch(() => {});
      return u;
    }
    const file = form?.get("photo");
    if (!file) throw fail("Kies een foto.");
    return setPhoto(x[1], file);
  }
  if ((x = m(/^\/api\/photo\/([^/]+)$/))) {
    const id = x[1];
    if (!photos.has(id)) { const d = await store.get("photos", id).catch(() => null); if (pictureOf(d?.data)) photos.set(id, d.data); }
    const r = recipes.get(id); if (r && photos.has(id)) r.photo_url = photos.get(id);
    return { url: photos.get(id) || null };
  }
  if ((x = m(/^\/api\/logphoto\/([^/]+)$/))) {
    const key = `log:${x[1]}`;
    if (!photos.has(key)) { const d = await store.get("logphotos", x[1]).catch(() => null); if (pictureOf(d?.data)) photos.set(key, d.data); }
    return { url: photos.get(key) || null };
  }
  if ((x = m(/^\/api\/recipes\/([^/]+)\/cooked$/))) {
    const r = needRecipe(x[1]);
    const src = form ? { rating: form.get("rating"), note: form.get("note") } : body;
    const rating = parseInt(src.rating, 10), file = form?.get("photo");
    const entry = { id: rid(), user_name: me.name, rating: rating >= 1 && rating <= 5 ? rating : null, note: String(src.note ?? "").trim().slice(0, 1000), cooked_at: sqlNow(), photo: false };
    if (file) {
      let data;
      try { for (const [max, q] of [[1100, 0.76], [900, 0.68], [700, 0.6]]) { data = await toJpeg(file, max, q); if (data.length < 235_000) break; } }
      catch { throw fail("Deze foto kan ik niet lezen. Probeer JPG of PNG."); }
      await write(() => store.set("logphotos", entry.id, { data, recipe: r.id }));
      photos.set(`log:${entry.id}`, data); entry.photo = true;
    }
    const u = await saveRecipe(r.id, { ...docOf(r), log: [entry, ...r.log].slice(0, 60) });
    // The first photo of a dish also becomes the picture of the recipe.
    return file && !r.thumb ? setPhoto(r.id, file).catch(() => u) : u;
  }
  if ((x = m(/^\/api\/cooked\/([^/]+)$/))) {
    const r = [...recipes.values()].find((y) => y.log.some((l) => l.id === x[1]));
    if (!r) throw fail("Niet gevonden.", 404);
    if (method === "PATCH") {
      const rating = parseInt(body.rating, 10), note = String(body.note ?? "").trim().slice(0, 1000);
      return saveRecipe(r.id, { ...docOf(r), log: r.log.map((l) => (l.id === x[1] ? { ...l, rating: rating >= 1 && rating <= 5 ? rating : null, note } : l)) });
    }
    if (r.log.find((l) => l.id === x[1])?.photo) store.del("logphotos", x[1]).catch(() => {});
    return saveRecipe(r.id, { ...docOf(r), log: r.log.filter((l) => l.id !== x[1]) });
  }
  if ((x = m(/^\/api\/recipes\/([^/]+)\/previous$/))) {
    const r = needRecipe(x[1]); if (!r.prev) throw fail("Er is geen vorige versie.", 404);
    return saveRecipe(r.id, { ...docOf(r), ...r.prev, prev: versionOf(r), updated_at: sqlNow() });
  }
  if (method === "DELETE" && (x = m(/^\/api\/recipes\/([^/]+)\/to-shopping$/))) { // the whole dish off the list; what lies in the basket stays there
    const was = onList().filter((s) => s.recipe === x[1]), r = recipes.get(x[1]);
    if (r) await saveRecipe(r.id, { ...docOf(r), list: { ...(r.list || { servings: r.servings, skip: [] }), off: true, at: Date.now() } });
    for (const s of was) if (!r || !s.checked || s.gone) await takeOff({ ...s, into: s.checked ? "" : s.id });
    return { was, list: shoppingList(), recipe: recipes.get(x[1]) };
  }
  if ((x = m(/^\/api\/recipes\/([^/]+)\/to-shopping$/))) {
    const r = needRecipe(x[1]);
    const servings = Math.max(1, Math.min(100, parseInt(body.servings, 10) || r.servings));
    const idx = new Set((Array.isArray(body.skip) ? body.skip : []).map(Number));
    const skipNames = r.ingredients.filter((_, i) => idx.has(i)).map((i) => i.name);
    // Only the servings changed on a recipe that is on the list: remember and follow, do not start a new list.
    const there = onList().some((s) => s.recipe === r.id);
    // `again`: what lies in the basket was for last time, so the dish is asked whole.
    const old = body.add && body.again ? shoppingList().filter((s) => s.recipe === r.id) : [], again = old.some((s) => s.checked);
    if (again) for (const s of old) await takeOff(s);
    const u = await saveRecipe(r.id, { ...docOf(r), list: { servings, skip: body.sync && r.list ? r.list.skip : skipNames, at: Date.now(), ...(body.sync && r.list?.off ? { off: true } : {}), since: (body.sync || (body.add && !again && shoppingList().some((s) => s.recipe === r.id))) && r.list?.since ? r.list.since : sqlNow() } });
    if (body.sync) { if (there) await syncList(u); return { ok: true, count: 0, list: shoppingList(), recipe: recipes.get(u.id) }; }
    // "add": next to the other dishes (this dish's old rows go); otherwise this dish replaces the list.
    // Already on it: what lies in the basket stays there. What was tidied away was another time, so that is asked again.
    if (body.add) {
      for (const s of onList()) if (s.recipe === u.id && s.gone) await dropItem(s.id);
      const rows = () => shoppingList().filter((s) => s.recipe === u.id);
      if (rows().length) { await syncList(u); return { ok: true, count: rows().length, list: shoppingList(), recipe: u }; }
    }
    const count = await addShopping(listItems(u, servings, skipNames), u.title, !body.add, u.id);
    return { ok: true, count, list: shoppingList(), recipe: u };
  }

  if (p === "/api/shopping" && method === "GET") return shoppingList();
  if (p === "/api/shopping" && method === "POST") {
    if (Array.isArray(body.restore)) { await restoreItems(body.restore.slice(0, 300)); return shoppingList(); }
    await addShopping(Array.isArray(body.items) ? body.items.slice(0, 300) : [body], String(body.source || "").slice(0, 200), body.replace === true);
    return shoppingList();
  }
  if (p === "/api/shopping" && method === "DELETE") {
    for (const s of onList()) { if (query === "all=1" || (s.checked && !s.recipe)) await takeOff(s); else if (s.checked && !s.gone) await putItem({ ...s, gone: true }); }
    await forgetGone();
    return shoppingList();
  }
  if ((x = m(/^\/api\/shopping\/([^/]+)$/))) {
    const s = shopping.get(x[1]);
    if (method === "DELETE") { if (s) { await skipOnList(s, true); await takeOff({ ...s, into: query.startsWith("into=") ? query.slice(5) : s.checked ? "" : s.id }); } await forgetGone(); return { ok: true }; }
    if (!s) throw fail("Niet gevonden.", 404);
    const u = { ...s };
    if (s.recipe && !s.own && ((typeof body.name === "string" && body.name.trim() !== s.name) || (typeof body.amount === "string" && body.amount.trim() !== s.amount))) u.own = s.name;
    if ("checked" in body) { u.checked = !!body.checked; u.tick = Date.now(); } // the last tap decides
    if (typeof body.name === "string" && body.name.trim()) u.name = body.name.trim().slice(0, 200);
    if (typeof body.amount === "string") u.amount = body.amount.trim().slice(0, 60);
    if (s.checked && !u.checked && recipes.get(s.recipe)?.list?.off) Object.assign(u, { recipe: "", own: "" }); // its dish is off the list: from now on it is just a thing to get
    if (AISLES.includes(body.aisle)) u.aisle = body.aisle;
    await (Object.keys(body).join() === "checked" ? tickItem(u) : putItem(u));
    // Out of the basket again: the amount is what the dish asks now, not what it asked when you ticked it.
    const r = s.checked && !u.checked && !u.own && recipes.get(u.recipe);
    if (r?.list) await syncList(r).catch(() => {}); else if (u.recipe !== s.recipe) emit("shopping");
    return { ok: true };
  }

  if (p === "/api/ai/parse") return parseRecipe({ text: String(form?.get("text") || "").slice(0, 60_000), photo: form?.get("photo") || null, source: String(form?.get("source") || "") });
  if (p === "/api/variant") return variant(body);
  if (p === "/api/adjust") return adjust(body);
  if (p === "/api/discover") return discover(body);
  if (p === "/api/discover/recipe") return writeRecipe(body);
  if (p === "/api/chat" && method === "GET") {
    if (!chat) { const d = chatColl ? await store.get(chatColl, "chat").catch(() => null) : null; chat = Array.isArray(d?.messages) ? [...d.messages] : []; }
    return [...chat];
  }
  if (p === "/api/chat/saved") { const said = chat?.find((c) => c.data?.recipe === body.recipe); if (said) { said.data.saved = body.id; await saveChat(); } return { ok: true }; }
  if (p === "/api/chat" && method === "PUT") { chat = Array.isArray(body.messages) ? body.messages : []; await saveChat(); return { ok: true }; }
  if (p === "/api/chat" && method === "DELETE") { chat = []; await saveChat(); return { ok: true }; }
  throw fail("Niet gevonden.", 404);
}

// ---------- start-up ----------
function watchAll() {
  let pending = 2;
  const ready = new Promise((resolve) => {
    const settle = () => { if (--pending === 0) resolve(); };
    let first1 = true, first2 = true;
    store.watch("recipes", (rows, fresh) => {
      recipes.clear(); for (const d of rows) recipes.set(d.id, toRecipe(d.id, d));
      if (fresh && !status.fresh) { status.fresh = true; emit("status"); }
      const sig = JSON.stringify(listRecipes().map(docOf));
      if (first1) { first1 = false; sigRecipes = sig; settle(); emit("recipes"); return; }
      if (sig !== sigRecipes) { sigRecipes = sig; emit("recipes"); }
    }, () => { if (first1) { first1 = false; settle(); } });
    store.watch("shopping", (rows) => {
      shopping.clear(); for (const d of rows) shopping.set(d.id, { id: d.id, name: String(d.name || ""), amount: String(d.amount || ""), aisle: AISLES.includes(d.aisle) ? d.aisle : "Overig", source: String(d.source || ""), recipe: String(d.recipe || ""), own: String(d.own || ""), gone: !!d.gone, off: !!d.off, checked: !!d.checked, created_at: d.created_at || "", at: Number(d.at) || 0, tick: Number(d.tick) || 0, into: String(d.into || "") });
      for (const [id, checked] of Object.entries(ticks)) { const s = shopping.get(id); if (s) s.checked = checked; } // not sent yet
      if (Object.keys(ticks).length) tickTimer ??= setTimeout(sendTicks, 500);
      const sig = shopSig();
      if (first2) { first2 = false; sigShopping = sig; settle(); emit("shopping"); return; }
      if (sig !== sigShopping) { sigShopping = sig; emit("shopping"); }
    }, () => { if (first2) { first2 = false; settle(); } });
    store.watch("settings", (rows) => { const s = rows.find((d) => d.id === "main"); if (s && me.notes !== String(s.chef_notes || "")) { me.notes = String(s.chef_notes || ""); emit("settings"); } }, () => {});
  });
  // Never wait longer than 10 s for the first answer: show what there is.
  return Promise.race([ready, new Promise((r) => setTimeout(r, 10_000))]);
}

export async function start() {
  const [db, u, s, d, dict] = await Promise.all([use("db"), use("user"), use("sample"), use("desktop"), use("dictation")]);
  user = u; sample = s; desktop = d; dictationNs = dict;
  if (db) { store = cloudStore(db); me.cloud = true; } else status.fresh = true;
  me.ai = !!sample;
  if (user) {
    try {
      const [who, canWrite] = await Promise.all([user.me?.(), user.can?.("data.write")]);
      me.name = String(who?.name || "").split(" ")[0];
      uid = who?.id ?? (await user.id?.()) ?? null;
      me.readOnly = canWrite === false;
    } catch { /* anonymous is fine */ }
  }
  if (uid) chatColl = store.cloud ? `data/users/${uid}` : "chat";
  else if (!store.cloud) chatColl = "chat";
  me.install = (await desktop?.install?.state?.().catch(() => null)) || "unavailable";
  setUpDesktop();
  await watchAll();
  return { ...me };
}

// ---------- the Mac app ----------
async function drawIcon() {
  const img = new Image(); img.src = LOGO_URL; await img.decode();
  const c = document.createElement("canvas"); c.width = c.height = 512;
  c.getContext("2d").drawImage(img, 50, 50, 412, 412);
  return c.toDataURL("image/png");
}
function setUpDesktop() {
  if (!desktop?.app) return;
  drawIcon().then((png) => desktop.app.dock.setIcon(png)).catch(() => { /* no icon is fine */ });
  // Always the same options: different ones would rebuild the window.
  desktop.window?.setOptions({ width: 1180, height: 820, minWidth: 380, minHeight: 600 }).catch(() => {});
}
export const installState = () => me.install;
export const chefNotes = () => me.notes;
/** Call straight from a click. */
export const requestInstall = () => desktop?.install?.request?.() ?? Promise.resolve("unavailable");

/** A system notification when a timer is done (only in the installed app). */
export async function notify(text) {
  try { if (desktop?.notification && (await desktop.permissions.state("notifications")) === "granted") await desktop.notification.show({ body: String(text).slice(0, 300) }); } catch { /* quiet */ }
}
/** Ask once, from a click, whether timers may notify. */
export function askNotify() {
  if (!desktop?.notification) return;
  desktop.permissions.state("notifications").then((s) => { if (s === "prompt") return desktop.permissions.request(["notifications"]); }).catch(() => {});
}

export const dictation = () => dictationNs;
export const inClaude = () => !!claude()?.use;
