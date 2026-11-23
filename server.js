import express from "express";
import multer from "multer";
import path from "node:path";
import { db, rowToRecipe, cleanRecipe, PHOTO_DIR, AISLES } from "./lib/db.js";
import { checkLogin, setSession, clearSession, currentUser, requireUser, tooManyTries, accounts } from "./lib/auth.js";
import { savePhoto, removePhoto, photoForAi } from "./lib/photos.js";
import { parseRecipe, chefReply, aiEnabled } from "./lib/ai.js";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use(express.json({ limit: "1mb" }));
app.use((req, res, next) => {
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Referrer-Policy", "same-origin");
  res.set("X-Frame-Options", "DENY");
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
  res.json({ ...user, ai: aiEnabled(), aisles: AISLES });
}));

// Everything below needs a login.
app.use("/api", requireUser);
app.use("/photos", requireUser, express.static(PHOTO_DIR, { maxAge: "365d", immutable: true, index: false }));

// ---------- recipes ----------
app.get("/api/recipes", (req, res) => {
  const rows = db.prepare("SELECT * FROM recipes ORDER BY favorite DESC, updated_at DESC").all();
  res.json(rows.map(rowToRecipe));
});

app.get("/api/recipes/:id", (req, res) => {
  const r = rowToRecipe(db.prepare("SELECT * FROM recipes WHERE id = ?").get(req.params.id));
  if (!r) return res.status(404).json({ error: "Recept niet gevonden." });
  res.json(r);
});

function writeRecipe(id, data, user) {
  const r = cleanRecipe(data);
  const vals = [r.title, r.kind, r.category, r.origin, r.story, r.servings, r.minutes,
    JSON.stringify(r.ingredients), JSON.stringify(r.steps), JSON.stringify(r.tags)];
  if (id) {
    db.prepare(`UPDATE recipes SET title=?, kind=?, category=?, origin=?, story=?, servings=?, minutes=?,
      ingredients=?, steps=?, tags=?, updated_at=datetime('now') WHERE id=?`).run(...vals, id);
    return id;
  }
  return db.prepare(`INSERT INTO recipes (title, kind, category, origin, story, servings, minutes, ingredients, steps, tags, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`).run(...vals, user.name).lastInsertRowid;
}

app.post("/api/recipes", (req, res) => {
  const id = writeRecipe(null, req.body, req.user);
  res.status(201).json(rowToRecipe(db.prepare("SELECT * FROM recipes WHERE id = ?").get(id)));
});

app.put("/api/recipes/:id", (req, res) => {
  const old = db.prepare("SELECT id FROM recipes WHERE id = ?").get(req.params.id);
  if (!old) return res.status(404).json({ error: "Recept niet gevonden." });
  writeRecipe(old.id, req.body, req.user);
  res.json(rowToRecipe(db.prepare("SELECT * FROM recipes WHERE id = ?").get(old.id)));
});

app.patch("/api/recipes/:id/favorite", (req, res) => {
  db.prepare("UPDATE recipes SET favorite = ? WHERE id = ?").run(req.body?.favorite ? 1 : 0, req.params.id);
  res.json({ ok: true });
});

app.delete("/api/recipes/:id", wrap(async (req, res) => {
  const old = db.prepare("SELECT photo FROM recipes WHERE id = ?").get(req.params.id);
  if (!old) return res.status(404).json({ error: "Recept niet gevonden." });
  db.prepare("DELETE FROM recipes WHERE id = ?").run(req.params.id);
  const used = old.photo && db.prepare("SELECT 1 FROM recipes WHERE photo = ?").get(old.photo);
  await removePhoto(old.photo, used);
  res.json({ ok: true });
}));

app.post("/api/recipes/:id/photo", upload.single("photo"), wrap(async (req, res) => {
  const old = db.prepare("SELECT photo FROM recipes WHERE id = ?").get(req.params.id);
  if (!old) return res.status(404).json({ error: "Recept niet gevonden." });
  if (!req.file) return res.status(400).json({ error: "Kies een foto." });
  let id;
  try { id = await savePhoto(req.file.buffer); }
  catch { return res.status(400).json({ error: "Deze foto kan ik niet lezen. Probeer JPG of PNG." }); }
  db.prepare("UPDATE recipes SET photo = ?, updated_at = datetime('now') WHERE id = ?").run(id, req.params.id);
  if (old.photo && old.photo !== id) {
    const used = db.prepare("SELECT 1 FROM recipes WHERE photo = ?").get(old.photo);
    await removePhoto(old.photo, used);
  }
  res.json(rowToRecipe(db.prepare("SELECT * FROM recipes WHERE id = ?").get(req.params.id)));
}));

// ---------- shopping list ----------
const parseAmount = (s) => {
  const m = String(s || "").trim().replace(",", ".").match(/^(\d+(?:\.\d+)?)\s*(.*)$/);
  return m ? { n: Number(m[1]), unit: m[2].trim() } : null;
};
const fmt = (n) => String(Math.round(n * 100) / 100).replace(".", ",");

function addShopping(items, source) {
  const find = db.prepare("SELECT * FROM shopping WHERE checked = 0 AND lower(name) = lower(?)");
  const ins = db.prepare("INSERT INTO shopping (name, amount, aisle, source) VALUES (?,?,?,?)");
  const upd = db.prepare("UPDATE shopping SET amount = ?, source = ? WHERE id = ?");
  db.transaction(() => {
    for (const it of items) {
      const name = String(it.name || "").trim().slice(0, 200);
      if (!name) continue;
      const amount = String(it.amount || "").trim().slice(0, 60);
      const aisle = AISLES.includes(it.aisle) ? it.aisle : "Overig";
      const have = find.get(name);
      if (!have) { ins.run(name, amount, aisle, source); continue; }
      // Same item already on the list: add the amounts up when the unit matches.
      const a = parseAmount(have.amount), b = parseAmount(amount);
      let merged = have.amount;
      if (a && b && a.unit === b.unit) merged = `${fmt(a.n + b.n)} ${a.unit}`.trim();
      else if (amount) merged = have.amount ? `${have.amount} + ${amount}` : amount;
      const src = [...new Set([...have.source.split(" · "), source].filter(Boolean))].join(" · ");
      upd.run(merged, src, have.id);
    }
  })();
}

app.get("/api/shopping", (_req, res) => {
  res.json(db.prepare("SELECT * FROM shopping ORDER BY checked, aisle, name").all().map((r) => ({ ...r, checked: !!r.checked })));
});

app.post("/api/shopping", (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items : [req.body];
  addShopping(items, String(req.body?.source || "").slice(0, 200));
  res.status(201).json({ ok: true });
});

app.post("/api/recipes/:id/to-shopping", (req, res) => {
  const r = rowToRecipe(db.prepare("SELECT * FROM recipes WHERE id = ?").get(req.params.id));
  if (!r) return res.status(404).json({ error: "Recept niet gevonden." });
  const servings = Math.max(1, Math.min(100, parseInt(req.body?.servings, 10) || r.servings));
  const factor = servings / (r.servings || 1);
  const skip = new Set((req.body?.skip || []).map(Number));
  const items = r.ingredients
    .filter((_, i) => !skip.has(i))
    .map((i) => ({ name: i.name, aisle: i.aisle, amount: i.qty ? `${fmt(i.qty * factor)} ${i.unit}`.trim() : "" }));
  addShopping(items, r.title);
  res.json({ ok: true, count: items.length });
});

app.patch("/api/shopping/:id", (req, res) => {
  db.prepare("UPDATE shopping SET checked = ? WHERE id = ?").run(req.body?.checked ? 1 : 0, req.params.id);
  res.json({ ok: true });
});

app.delete("/api/shopping", (req, res) => {
  if (req.query.all === "1") db.prepare("DELETE FROM shopping").run();
  else db.prepare("DELETE FROM shopping WHERE checked = 1").run();
  res.json({ ok: true });
});

app.delete("/api/shopping/:id", (req, res) => {
  db.prepare("DELETE FROM shopping WHERE id = ?").run(req.params.id);
  res.json({ ok: true });
});

// ---------- AI ----------
const needAi = (_req, res, next) =>
  aiEnabled() ? next() : res.status(503).json({ error: "De AI-chef staat nog uit: de API-sleutel ontbreekt." });

app.post("/api/ai/parse", needAi, upload.single("photo"), wrap(async (req, res) => {
  const text = String(req.body?.text || "").slice(0, 20000);
  const image = req.file ? await photoForAi(req.file.buffer) : null;
  if (!text.trim() && !image) return res.status(400).json({ error: "Plak een recept of kies een foto." });
  res.json(cleanRecipe(await parseRecipe({ text, image })));
}));

app.get("/api/chat", (req, res) => {
  const rows = db.prepare("SELECT * FROM chat WHERE user_email = ? ORDER BY id").all(req.user.email);
  res.json(rows.map((r) => ({ id: r.id, role: r.role, content: r.content, data: r.data ? JSON.parse(r.data) : null })));
});

app.post("/api/chat", needAi, wrap(async (req, res) => {
  const message = String(req.body?.message || "").trim().slice(0, 4000);
  if (!message) return res.status(400).json({ error: "Typ of zeg iets." });
  db.prepare("INSERT INTO chat (user_email, role, content) VALUES (?,?,?)").run(req.user.email, "user", message);
  const history = db.prepare("SELECT role, content FROM chat WHERE user_email = ? ORDER BY id DESC LIMIT 30")
    .all(req.user.email).reverse();
  while (history.length && history[0].role !== "user") history.shift();
  const book = db.prepare("SELECT * FROM recipes ORDER BY updated_at DESC LIMIT 300").all().map(rowToRecipe);
  let answer;
  try {
    answer = await chefReply({ history, book, userName: req.user.name });
  } catch (err) {
    console.error("chef error", err);
    db.prepare("DELETE FROM chat WHERE id = (SELECT max(id) FROM chat WHERE user_email = ?)").run(req.user.email);
    return res.status(502).json({ error: "De chef is even weg. Probeer het zo nog eens." });
  }
  const data = {
    recipe: answer.has_recipe ? cleanRecipe(answer.recipe) : null,
    shopping: (answer.shopping || []).filter((s) => s.name),
  };
  const id = db.prepare("INSERT INTO chat (user_email, role, content, data) VALUES (?,?,?,?)")
    .run(req.user.email, "assistant", answer.reply, JSON.stringify(data)).lastInsertRowid;
  res.json({ id, role: "assistant", content: answer.reply, data });
}));

app.delete("/api/chat", (req, res) => {
  db.prepare("DELETE FROM chat WHERE user_email = ?").run(req.user.email);
  res.json({ ok: true });
});

// ---------- app shell ----------
app.use(express.static(path.resolve("public"), { index: false, maxAge: "1h" }));
app.get(/^\/(?!api|photos).*/, (_req, res) => res.sendFile(path.resolve("public/index.html")));

app.use((err, _req, res, _next) => {
  console.error(err);
  if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "Foto is te groot (max 25 MB)." });
  res.status(500).json({ error: "Er ging iets mis." });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`Receptenboek draait op :${port}`));
