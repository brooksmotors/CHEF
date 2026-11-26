// Same calls as store.js, but in Postgres (Railway: add a Postgres database and set DATABASE_URL).
// One row per document; a revision counter per collection lets the app poll for changes.
import { StoreError } from "./store.js";

const MAX_DOC = 256 * 1024;
const SAFE = /^[A-Za-z0-9_.:-]{1,80}$/;
const check = (...names) => { for (const n of names) if (!SAFE.test(String(n))) throw new StoreError("Ongeldige naam."); };

export async function openPgStore(url) {
  const { default: pg } = await import("pg");
  const local = /localhost|127\.0\.0\.1|\.railway\.internal/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 5, ssl: local ? false : { rejectUnauthorized: false } });
  await pool.query(`
    create table if not exists chef_docs (space text not null, coll text not null, id text not null, data jsonb not null, primary key (space, coll, id));
    create table if not exists chef_revs (space text not null, coll text not null, rev bigint not null default 0, primary key (space, coll));`);
  const bump = (c, space, coll) => c.query(
    "insert into chef_revs (space, coll, rev) values ($1,$2,1) on conflict (space, coll) do update set rev = chef_revs.rev + 1", [space, coll]);
  const tx = async (fn) => {
    const c = await pool.connect();
    try { await c.query("begin"); const r = await fn(c); await c.query("commit"); return r; }
    catch (e) { await c.query("rollback").catch(() => {}); throw e; }
    finally { c.release(); }
  };
  const rev = async (space, coll) => Number((await pool.query("select rev from chef_revs where space=$1 and coll=$2", [space, coll])).rows[0]?.rev || 0);
  return {
    kind: "postgres",
    async rev(space, coll) { check(space, coll); return rev(space, coll); },
    async list(space, coll) {
      check(space, coll);
      const r = await pool.query("select id, data from chef_docs where space=$1 and coll=$2", [space, coll]);
      return { rev: await rev(space, coll), docs: r.rows.map((x) => ({ id: x.id, data: x.data })) };
    },
    async get(space, coll, id) {
      check(space, coll);
      return (await pool.query("select data from chef_docs where space=$1 and coll=$2 and id=$3", [space, coll, id])).rows[0]?.data ?? null;
    },
    async set(space, coll, id, doc) {
      check(space, coll, id);
      if (!doc || typeof doc !== "object" || Array.isArray(doc)) throw new StoreError("Ongeldig document.");
      const text = JSON.stringify(doc);
      if (Buffer.byteLength(text) > MAX_DOC) throw new StoreError("Dit is te groot om te bewaren.", 413, "quota_exceeded");
      await tx(async (c) => {
        await c.query("insert into chef_docs (space, coll, id, data) values ($1,$2,$3,$4::jsonb) on conflict (space, coll, id) do update set data = excluded.data", [space, coll, id, text]);
        await bump(c, space, coll);
      });
    },
    async del(space, coll, id) {
      check(space, coll);
      await tx(async (c) => { if ((await c.query("delete from chef_docs where space=$1 and coll=$2 and id=$3", [space, coll, id])).rowCount) await bump(c, space, coll); });
    },
    async dropSpace(space) {
      check(space);
      await tx(async (c) => { await c.query("delete from chef_docs where space=$1", [space]); await c.query("delete from chef_revs where space=$1", [space]); });
    },
    close: () => pool.end(),
  };
}
