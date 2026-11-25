import express from "express";
import multer from "multer";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { db, cleanRecipe, listRecipes, getRecipe, getSetting, setSetting, PHOTO_DIR, AISLES } from "./lib/db.js";
import { checkLogin, setSession, clearSession, currentUser, requireUser, tooManyTries, accounts } from "./lib/auth.js";
import { savePhoto, removePhoto, photoForAi } from "./lib/photos.js";
import { parseRecipe, chefReply, aiEnabled, aiIsMock } from "./lib/ai.js";
import { importFromUrl, fetchImage, ImportError } from "./lib/import.js";
import { eventsHandler, announceChanges } from "./lib/events.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(here, "public");

export const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "same-origin");
  res.set("X-Frame-Options", "DENY");
  res.set("Content-Security-Policy",
    "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; media-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  next();
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => cb(null, /^image\//.test(file.mimetype)),
});

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// ---------- health + login ----------
app.get("/health", (_req, res) => res.json({ ok: true }));

app.post("/api/login", wrap(async (req, res) => {
  if (tooManyTries(req.ip)) return res.status(429).json({ error: "Te vaak geprobeerd. Wacht een kwartier." });
  const acc = checkLogin(req.body?.email, req.body?.password);
  if (!acc) return res.status(401).json({ error: "E-mail of wachtwoord klopt niet." });
  await setSession(res, acc);
  res.json({ name: acc.name, email: acc.email });
}));

app.post("/api/logout", (_req, res) => { clearSession(res); res.json({ ok: true }); });

app.get("/api/me", wrap(async (req, res) => {
  const user = await currentUser(req);
  if (!user) return res.status(401).json({ error: "Niet ingelogd", setup: accounts().length === 0 });
  res.json({ ...user, ai: aiEnabled(), aisles: AISLES, notes: getSetting("chef_notes"), others: accounts().map((a) => a.name).filter((n) => n !== user.name) });
}));

// Everything below needs a login.
app.use("/api", requireUser, announceChanges);
app.use("/photos", requireUser, express.static(PHOTO_DIR, { maxAge: "365d", immutable: true, index: false }));
app.get("/api/events", eventsHandler);

app.put("/api/settings/notes", (req, res) => {
  setSetting("chef_notes", String(req.body?.notes ?? "").trim().slice(0, 2000));
  res.json({ ok: true });
});

// ---------- recipes ----------
app.get("/api/recipes", (_req, res) => res.json(listRecipes()));

app.get("/api/recipes/:id", (req, res) => {
  const r = getRecipe(req.params.id, true);
  if (!r) return res.status(404).json({ error: "Recept niet gevonden." });
  res.json(r);
});

function writeRecipe(id, data, user) {
  const r = cleanRecipe(data);
  const vals = [r.title, r.kind, r.category, r.origin, r.story, r.servings, r.minutes,
    JSON.stringify(r.ingredients), JSON.stringify(r.steps), JSON.stringify(r.tags), r.source_url];
  if (id) {
    db.prepare(`UPDATE recipes SET title=?, kind=?, category=?, origin=?, story=?, servings=?, minutes=?,
      ingredients=?, steps=?, tags=?, source_url=?, updated_at=datetime('now') WHERE id=?`).run(...vals, id);
    return id;
  }
  return db.prepare(`INSERT INTO recipes (title, kind, category, origin, story, servings, minutes, ingredients, steps, tags, source_url, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(...vals, user.name).lastInsertRowid;
}

app.post("/api/recipes", (req, res) => {
  const id = writeRecipe(null, req.body, req.user);
  res.status(201).json(getRecipe(id, true));
});

app.put("/api/recipes/:id", (req, res) => {
  const old = db.prepare("SELECT id, source_url FROM recipes WHERE id = ?").get(req.params.id);
  if (!old) return res.status(404).json({ error: "Recept niet gevonden." });
  writeRecipe(old.id, { source_url: old.source_url, ...req.body }, req.user);
  res.json(getRecipe(old.id, true));
});

app.patch("/api/recipes/:id/favorite", (req, res) => {
  db.prepare("UPDATE recipes SET favorite = ? WHERE id = ?").run(req.body?.favorite ? 1 : 0, req.params.id);
  res.json({ ok: true });
});

async function dropPhotoIfUnused(photo) {
  if (!photo) return;
  await removePhoto(photo, db.prepare("SELECT 1 FROM recipes WHERE photo = ?").get(photo));
}

app.delete("/api/recipes/:id", wrap(async (req, res) => {
  const old = db.prepare("SELECT photo FROM recipes WHERE id = ?").get(req.params.id);
  if (!old) return res.status(404).json({ error: "Recept niet gevonden." });
  db.prepare("DELETE FROM recipes WHERE id = ?").run(req.params.id);
  await dropPhotoIfUnused(old.photo);
  res.json({ ok: true });
}));

async function setPhoto(recipeId, buffer) {
  const old = db.prepare("SELECT photo FROM recipes WHERE id = ?").get(recipeId);
  const id = await savePhoto(buffer);
  db.prepare("UPDATE recipes SET photo = ?, updated_at = datetime('now') WHERE id = ?").run(id, recipeId);
  if (old?.photo && old.photo !== id) await dropPhotoIfUnused(old.photo);
}

app.post("/api/recipes/:id/photo", upload.single("photo"), wrap(async (req, res) => {
  if (!db.prepare("SELECT 1 FROM recipes WHERE id = ?").get(req.params.id)) return res.status(404).json({ error: "Recept niet gevonden." });
  if (!req.file) return res.status(400).json({ error: "Kies een foto." });
  try { await setPhoto(req.params.id, req.file.buffer); }
  catch { return res.status(400).json({ error: "Deze foto kan ik niet lezen. Probeer JPG of PNG." }); }
  res.json(getRecipe(req.params.id, true));
}));

app.delete("/api/recipes/:id/photo", wrap(async (req, res) => {
  const old = db.prepare("SELECT photo FROM recipes WHERE id = ?").get(req.params.id);
  if (!old) return res.status(404).json({ error: "Recept niet gevonden." });
  db.prepare("UPDATE recipes SET photo = NULL, updated_at = datetime('now') WHERE id = ?").run(req.params.id);
  await dropPhotoIfUnused(old.photo);
  res.json(getRecipe(req.params.id, true));
}));

// ---------- cooking log ----------
app.post("/api/recipes/:id/cooked", (req, res) => {
  if (!db.prepare("SELECT 1 FROM recipes WHERE id = ?").get(req.params.id)) return res.status(404).json({ error: "Recept niet gevonden." });
  const rating = parseInt(req.body?.rating, 10);
  db.prepare("INSERT INTO cook_log (recipe_id, user_name, rating, note) VALUES (?,?,?,?)")
    .run(req.params.id, req.user.name, rating >= 1 && rating <= 5 ? rating : null, String(req.body?.note ?? "").trim().slice(0, 1000));
  res.status(201).json(getRecipe(req.params.id, true));
});

app.delete("/api/cooked/:id", (req, res) => {
  const row = db.prepare("SELECT recipe_id FROM cook_log WHERE id = ?").get(req.params.id);
  if (!row) return res.status(404).json({ error: "Niet gevonden." });
  db.prepare("DELETE FROM cook_log WHERE id = ?").run(req.params.id);
  res.json(getRecipe(row.recipe_id, true));
});

// ---------- shopping list ----------
const parseAmount = (s) => {
  const m = String(s || "").trim().replace(",", ".").match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  return m ? { n: Number(m[1]), unit: m[2].trim().toLowerCase() } : null;
};
const fmt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");

// Same item already on the list: add the amounts up when the unit matches.
export function mergeAmounts(have, add) {
  const a = parseAmount(have), b = parseAmount(add);
  if (a && b && a.unit === b.unit) return `${fmt(a.n + b.n)} ${a.unit}`.trim();
  if (!add) return have;
  return have ? `${have} + ${add}` : add;
}

function addShopping(items, source) {
  const find = db.prepare("SELECT * FROM shopping WHERE checked = 0 AND lower(name) = lower(?)");
  const ins = db.prepare("INSERT INTO shopping (name, amount, aisle, source) VALUES (?,?,?,?)");
  const upd = db.prepare("UPDATE shopping SET amount = ?, source = ? WHERE id = ?");
  let count = 0;
  db.transaction(() => {
    for (const it of items) {
      const name = String(it?.name || "").trim().slice(0, 200);
      if (!name) continue;
      count++;
      const amount = String(it.amount || "").trim().slice(0, 60);
      const aisle = AISLES.includes(it.aisle) ? it.aisle : "Overig";
      const have = find.get(name);
      if (!have) { ins.run(name, amount, aisle, source); continue; }
      const src = [...new Set([...have.source.split(" · "), source].filter(Boolean))].join(" · ");
      upd.run(mergeAmounts(have.amount, amount), src, have.id);
    }
  })();
  return count;
}

const shoppingList = () =>
  db.prepare("SELECT * FROM shopping ORDER BY checked, aisle, name COLLATE NOCASE").all().map((r) => ({ ...r, checked: !!r.checked }));

app.get("/api/shopping", (_req, res) => res.json(shoppingList()));

app.post("/api/shopping", (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, 300) : [req.body];
  addShopping(items, String(req.body?.source || "").slice(0, 200));
  res.status(201).json(shoppingList());
});

app.post("/api/recipes/:id/to-shopping", (req, res) => {
  const r = getRecipe(req.params.id);
  if (!r) return res.status(404).json({ error: "Recept niet gevonden." });
  const servings = Math.max(1, Math.min(100, parseInt(req.body?.servings, 10) || r.servings));
  const factor = servings / (r.servings || 1);
  const skip = new Set((Array.isArray(req.body?.skip) ? req.body.skip : []).map(Number));
  const items = r.ingredients
    .filter((_, i) => !skip.has(i))
    .map((i) => ({ name: i.name, aisle: i.aisle, amount: i.qty ? `${fmt(i.qty * factor)} ${i.unit}`.trim() : "" }));
  const count = addShopping(items, r.title);
  res.json({ ok: true, count, list: shoppingList() });
});

app.patch("/api/shopping/:id", (req, res) => {
  const b = req.body || {};
  if ("checked" in b) db.prepare("UPDATE shopping SET checked = ? WHERE id = ?").run(b.checked ? 1 : 0, req.params.id);
  if (typeof b.name === "string" && b.name.trim()) db.prepare("UPDATE shopping SET name = ? WHERE id = ?").run(b.name.trim().slice(0, 200), req.params.id);
  if (typeof b.amount === "string") db.prepare("UPDATE shopping SET amount = ? WHERE id = ?").run(b.amount.trim().slice(0, 60), req.params.id);
  if (AISLES.includes(b.aisle)) db.prepare("UPDATE shopping SET aisle = ? WHERE id = ?").run(b.aisle, req.params.id);
  res.json({ ok: true });
});

app.delete("/api/shopping", (req, res) => {
  if (req.query.all === "1") db.prepare("DELETE FROM shopping").run();
  else db.prepare("DELETE FROM shopping WHERE checked = 1").run();
  res.json(shoppingList());
});

app.delete("/api/shopping/:id", (req, res) => {
  db.prepare("DELETE FROM shopping WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ---------- AI ----------
const needAi = (_req, res, next) =>
  aiEnabled() ? next() : res.status(503).json({ error: "De AI-chef staat nog uit: de API-sleutel ontbreekt." });

app.post("/api/ai/parse", needAi, upload.single("photo"), wrap(async (req, res) => {
  const text = String(req.body?.text || "");
  if (text.length > 60_000) return res.status(413).json({ error: "Deze tekst is te lang. Plak alleen het recept." });
  const image = req.file ? await photoForAi(req.file.buffer) : null;
  if (!text.trim() && !image) return res.status(400).json({ error: "Plak een recept of kies een foto." });
  res.json(cleanRecipe(await parseRecipe({ text, image })));
}));

// Paste a link: read the recipe off the page, save it, and take its photo along.
app.post("/api/import", wrap(async (req, res) => {
  let page;
  try { page = await importFromUrl(String(req.body?.url || "").trim()); }
  catch (err) { if (err instanceof ImportError) return res.status(400).json({ error: err.message }); throw err; }
  const useAi = aiEnabled() && !aiIsMock();
  let draft = page.recipe;
  if (useAi) {
    // The AI tidies up, translates to Dutch and converts to metric.
    const text = draft
      ? JSON.stringify({ ...draft, ingredients: undefined, ingredient_lines: draft.ingredients.map((i) => [i.qty, i.unit, i.name, i.note].filter(Boolean).join(" ")) })
      : page.text;
    if (text.length > 120_000) return res.status(413).json({ error: "Deze pagina is te lang om te lezen. Plak alleen het recept." });
    try { draft = { ...(await parseRecipe({ text })), source_url: page.url }; }
    catch (err) { console.error("import ai error", err); if (!draft) throw err; }
  }
  if (!draft || (!draft.ingredients?.length && !draft.steps?.length)) {
    return res.status(422).json({ error: "Op deze pagina vond ik geen recept. Plak de tekst van het recept." });
  }
  const id = writeRecipe(null, { ...draft, source_url: page.url }, req.user);
  if (page.image) {
    try { await setPhoto(id, await fetchImage(page.image)); } catch { /* no photo is fine */ }
  }
  res.status(201).json(getRecipe(id, true));
}));

app.get("/api/chat", (req, res) => {
  const rows = db.prepare("SELECT * FROM chat WHERE user_email = ? ORDER BY id").all(req.user.email);
  res.json(rows.map((r) => ({ id: r.id, role: r.role, content: r.content, data: r.data ? JSON.parse(r.data) : null })));
});

// The answer streams back as lines of JSON: {t:"text"} while writing, then {t:"done"} or {t:"error"}.
app.post("/api/chat", needAi, upload.single("photo"), wrap(async (req, res) => {
  const message = String(req.body?.message || "").trim().slice(0, 4000) || (req.file ? "Kijk eens naar deze foto." : "");
  if (!message) return res.status(400).json({ error: "Typ of zeg iets." });
  const image = req.file ? await photoForAi(req.file.buffer).catch(() => null) : null;
  if (req.file && !image) return res.status(400).json({ error: "Deze foto kan ik niet lezen." });
  const mineId = db.prepare("INSERT INTO chat (user_email, role, content, data) VALUES (?,?,?,?)")
    .run(req.user.email, "user", message, image ? JSON.stringify({ photo: true }) : null).lastInsertRowid;
  const history = db.prepare("SELECT role, content FROM chat WHERE user_email = ? ORDER BY id DESC LIMIT 30")
    .all(req.user.email).reverse();
  while (history.length && history[0].role !== "user") history.shift();

  res.set({ "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  const send = (obj) => res.write(JSON.stringify(obj) + "\n");
  try {
    const answer = await chefReply({
      history, book: listRecipes(300), userName: req.user.name, notes: getSetting("chef_notes"),
      recipeId: Number(req.body?.recipe_id) || null, image,
      onText: (text) => send({ t: "text", text }),
    });
    const data = {
      recipe: answer.has_recipe ? cleanRecipe(answer.recipe) : null,
      shopping: (answer.shopping || []).filter((s) => s.name),
    };
    const id = db.prepare("INSERT INTO chat (user_email, role, content, data) VALUES (?,?,?,?)")
      .run(req.user.email, "assistant", answer.reply, JSON.stringify(data)).lastInsertRowid;
    send({ t: "done", message: { id, role: "assistant", content: answer.reply, data } });
  } catch (err) {
    console.error("chef error", err);
    db.prepare("DELETE FROM chat WHERE id = ?").run(mineId);
    send({ t: "error", error: "De chef is even weg. Probeer het zo nog eens." });
  }
  res.end();
}));

app.delete("/api/chat", (req, res) => {
  db.prepare("DELETE FROM chat WHERE user_email = ?").run(req.user.email);
  res.json({ ok: true });
});

app.use("/api", (_req, res) => res.status(404).json({ error: "Niet gevonden." }));

// ---------- app shell ----------
app.get("/sw.js", (_req, res) => res.set("Cache-Control", "no-cache").sendFile(path.join(PUBLIC, "sw.js")));
app.use(express.static(PUBLIC, { index: false, setHeaders: (res) => res.set("Cache-Control", "no-cache") }));
app.get(/^\/(?!api|photos).*/, (_req, res) => res.set("Cache-Control", "no-cache").sendFile(path.join(PUBLIC, "index.html")));

app.use((err, _req, res, _next) => {
  console.error(err);
  if (res.headersSent) return res.end();
  if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "Foto is te groot (max 25 MB)." });
  res.status(500).json({ error: "Er ging iets mis." });
});

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => console.log(`Receptenboek draait op :${port}`));
}
