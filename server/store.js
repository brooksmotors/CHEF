// Storage without a database server: one JSON file per household and collection,
// written atomically. Fine for a few households; when Chef grows this file is the
// only thing to swap for Postgres (same four calls: list, get, set, del).
import fs from "node:fs";
import path from "node:path";

const MAX_DOC = 256 * 1024;
const SAFE = /^[A-Za-z0-9_.:-]{1,80}$/;
const cache = new Map();

export class StoreError extends Error { constructor(msg, status = 400, code = "invalid") { super(msg); this.status = status; this.code = code; } }

export function openStore(dir) {
  fs.mkdirSync(dir, { recursive: true });
  const file = (space, coll) => {
    if (!SAFE.test(space) || !SAFE.test(coll)) throw new StoreError("Ongeldige naam.");
    return path.join(dir, `${space}__${coll}.json`);
  };
  const load = (space, coll) => {
    const f = file(space, coll);
    if (!cache.has(f)) {
      let data = { rev: 0, docs: {} };
      try { data = JSON.parse(fs.readFileSync(f, "utf8")); } catch { /* new collection */ }
      cache.set(f, data);
    }
    return { f, data: cache.get(f) };
  };
  const save = ({ f, data }) => {
    data.rev++;
    const tmp = `${f}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, f);
  };
  return {
    rev: (space, coll) => load(space, coll).data.rev,
    list: (space, coll) => { const { data } = load(space, coll); return { rev: data.rev, docs: Object.entries(data.docs).map(([id, d]) => ({ id, data: d })) }; },
    get: (space, coll, id) => load(space, coll).data.docs[id] ?? null,
    set(space, coll, id, doc) {
      if (!SAFE.test(String(id))) throw new StoreError("Ongeldige naam.");
      if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new StoreError("Ongeldig document.");
      if (Buffer.byteLength(JSON.stringify(doc)) > MAX_DOC) throw new StoreError("Dit is te groot om te bewaren.", 413, "quota_exceeded");
      const l = load(space, coll); l.data.docs[id] = doc; save(l);
    },
    /** Removes everything of one space (used when an account is deleted). */
    dropSpace(space) {
      if (!SAFE.test(space)) throw new StoreError("Ongeldige naam.");
      for (const f of fs.readdirSync(dir)) if (f.startsWith(`${space}__`) && f.endsWith(".json")) { cache.delete(path.join(dir, f)); fs.rmSync(path.join(dir, f), { force: true }); }
    },
    del(space, coll, id) { const l = load(space, coll); if (id in l.data.docs) { delete l.data.docs[id]; save(l); } },
  };
}
