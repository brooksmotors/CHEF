// SQLite database. On Railway DATA_DIR points at a mounted volume, so recipes
// and photos survive every deploy.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";
import { AISLES } from "../public/js/ingredients.js";

export { AISLES };
export const DATA_DIR = process.env.DATA_DIR || path.resolve("data");
export const PHOTO_DIR = path.join(DATA_DIR, "photos");
fs.mkdirSync(PHOTO_DIR, { recursive: true });

export const db = new Database(path.join(DATA_DIR, "receptenboek.db"));
db.pragma("journal_mode = WAL");
db.pragma("foreign_keys = ON");

db.exec(`
CREATE TABLE IF NOT EXISTS recipes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'eten',
  category TEXT NOT NULL DEFAULT '',
  origin TEXT NOT NULL DEFAULT '',
  story TEXT NOT NULL DEFAULT '',
  servings INTEGER NOT NULL DEFAULT 2,
  minutes INTEGER NOT NULL DEFAULT 0,
  ingredients TEXT NOT NULL DEFAULT '[]',
  steps TEXT NOT NULL DEFAULT '[]',
  tags TEXT NOT NULL DEFAULT '[]',
  photo TEXT,
  favorite INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS shopping (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  amount TEXT NOT NULL DEFAULT '',
  aisle TEXT NOT NULL DEFAULT 'Overig',
  source TEXT NOT NULL DEFAULT '',
  checked INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_email TEXT NOT NULL,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  data TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Every time a recipe was cooked: who, when, how it was, what to change next time.
CREATE TABLE IF NOT EXISTS cook_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  recipe_id INTEGER NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  user_name TEXT NOT NULL DEFAULT '',
  rating INTEGER,
  note TEXT NOT NULL DEFAULT '',
  cooked_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS cook_log_recipe ON cook_log(recipe_id);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);
`);

// Columns added after the first version.
const cols = new Set(db.prepare("PRAGMA table_info(recipes)").all().map((c) => c.name));
if (!cols.has("source_url")) db.exec("ALTER TABLE recipes ADD COLUMN source_url TEXT NOT NULL DEFAULT ''");

const JSON_FIELDS = ["ingredients", "steps", "tags"];

const RECIPE_SELECT = `SELECT r.*,
  (SELECT count(*) FROM cook_log c WHERE c.recipe_id = r.id) AS cooked_count,
  (SELECT max(cooked_at) FROM cook_log c WHERE c.recipe_id = r.id) AS last_cooked,
  (SELECT avg(rating) FROM cook_log c WHERE c.recipe_id = r.id AND rating IS NOT NULL) AS rating
  FROM recipes r`;

export function rowToRecipe(row) {
  if (!row) return null;
  const r = { ...row, favorite: !!row.favorite };
  for (const f of JSON_FIELDS) r[f] = JSON.parse(row[f] || "[]");
  r.photo_url = row.photo ? `/photos/${row.photo}.webp` : null;
  r.thumb_url = row.photo ? `/photos/${row.photo}-thumb.webp` : null;
  r.rating = row.rating == null ? null : Math.round(row.rating * 2) / 2;
  return r;
}

export const listRecipes = (limit = 5000) =>
  db.prepare(`${RECIPE_SELECT} ORDER BY r.updated_at DESC, r.id DESC LIMIT ?`).all(limit).map(rowToRecipe);

export function getRecipe(id, withLog = false) {
  const r = rowToRecipe(db.prepare(`${RECIPE_SELECT} WHERE r.id = ?`).get(id));
  if (r && withLog) r.log = db.prepare("SELECT id, user_name, rating, note, cooked_at FROM cook_log WHERE recipe_id = ? ORDER BY cooked_at DESC, id DESC LIMIT 30").all(id);
  return r;
}

export const getSetting = (key) => db.prepare("SELECT value FROM settings WHERE key = ?").get(key)?.value ?? "";
export const setSetting = (key, value) =>
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);

// Keep only what the app understands, so a bad request can never store junk.
export function cleanRecipe(input = {}) {
  const str = (v, max = 5000) => String(v ?? "").trim().slice(0, max);
  const int = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, 10000) : d; };
  const ingredients = (Array.isArray(input.ingredients) ? input.ingredients : [])
    .map((i) => ({
      qty: Number.isFinite(Number(i?.qty)) && Number(i.qty) > 0 ? Number(i.qty) : null,
      unit: str(i?.unit, 30),
      name: str(i?.name, 200),
      note: str(i?.note, 200),
      aisle: AISLES.includes(i?.aisle) ? i.aisle : "Overig",
    }))
    .filter((i) => i.name)
    .slice(0, 200);
  const steps = (Array.isArray(input.steps) ? input.steps : []).map((s) => str(s, 2000)).filter(Boolean).slice(0, 100);
  const tags = [...new Set((Array.isArray(input.tags) ? input.tags : []).map((s) => str(s, 40).toLowerCase()).filter(Boolean))].slice(0, 12);
  const url = str(input.source_url, 500);
  return {
    title: str(input.title, 200) || "Naamloos recept",
    kind: input.kind === "drinken" ? "drinken" : "eten",
    category: str(input.category, 60).toLowerCase(),
    origin: str(input.origin, 120),
    story: str(input.story, 4000),
    servings: Math.min(int(input.servings, 2) || 1, 100),
    minutes: int(input.minutes, 0),
    ingredients, steps, tags,
    source_url: /^https?:\/\//i.test(url) ? url : "",
  };
}
