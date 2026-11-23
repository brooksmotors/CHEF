// SQLite database. On Railway DATA_DIR points at a mounted volume, so recipes
// and photos survive every deploy.
import Database from "better-sqlite3";
import fs from "node:fs";
import path from "node:path";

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
`);

const JSON_FIELDS = ["ingredients", "steps", "tags"];

export function rowToRecipe(row) {
  if (!row) return null;
  const r = { ...row, favorite: !!row.favorite };
  for (const f of JSON_FIELDS) r[f] = JSON.parse(row[f] || "[]");
  r.photo_url = row.photo ? `/photos/${row.photo}.webp` : null;
  r.thumb_url = row.photo ? `/photos/${row.photo}-thumb.webp` : null;
  return r;
}

const AISLES = [
  "Groente & fruit", "Vlees & vis", "Zuivel & eieren", "Brood & bakkerij",
  "Houdbaar", "Kruiden & specerijen", "Diepvries", "Dranken", "Overig",
];
export { AISLES };

// Keep only what the app understands, so a bad request can never store junk.
export function cleanRecipe(input = {}) {
  const str = (v, max = 5000) => String(v ?? "").trim().slice(0, max);
  const int = (v, d) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 ? Math.min(n, 1000) : d; };
  const ingredients = (Array.isArray(input.ingredients) ? input.ingredients : [])
    .map((i) => ({
      qty: Number.isFinite(Number(i?.qty)) && Number(i.qty) > 0 ? Number(i.qty) : null,
      unit: str(i?.unit, 30),
      name: str(i?.name, 200),
      note: str(i?.note, 200),
      aisle: AISLES.includes(i?.aisle) ? i.aisle : "Overig",
    }))
    .filter((i) => i.name);
  const steps = (Array.isArray(input.steps) ? input.steps : []).map((s) => str(s, 2000)).filter(Boolean);
  const tags = (Array.isArray(input.tags) ? input.tags : []).map((s) => str(s, 40).toLowerCase()).filter(Boolean).slice(0, 12);
  return {
    title: str(input.title, 200) || "Naamloos recept",
    kind: input.kind === "drinken" ? "drinken" : "eten",
    category: str(input.category, 60),
    origin: str(input.origin, 120),
    story: str(input.story, 4000),
    servings: int(input.servings, 2) || 1,
    minutes: int(input.minutes, 0),
    ingredients, steps, tags,
  };
}
