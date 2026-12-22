// What you change waits on this device until the server has it: with no signal in the shop, with a line that hangs,
// or with the app closed right after a tap. Nothing is typed twice, nothing is sent twice.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const rows = (v) => Array.isArray(v) && v.length > 0 && v.every((x) => x && typeof x === "object" && x.id);
const CONTENT = ["title", "kind", "category", "origin", "servings", "minutes", "story", "ingredients", "steps", "tags"];
/** In the basket or not: who tapped last is right, whatever else changed on the row. */
const lastTick = (mine, now) => (Number(mine.tick || 0) === Number(now.tick || 0) ? null : Number(mine.tick || 0) > Number(now.tick || 0) ? mine : now);
/** A row of your own that one of you ticked while the other wrote another amount: that amount is still wanted. Of a dish the list works it out itself. */
const alsoWanted = (base, mine, now) => {
  if (!base || base.checked || !mine.checked === !now.checked || (now.recipe && !now.own && !mine.own)) return "";
  if (lastTick(mine, now)?.checked === false) return ""; // out of the basket again
  const other = mine.checked ? now : mine; return !other.off && other.amount !== base.amount ? other.amount : "";
};
/** For how many people a dish is on the list: the newest number, and what either of you took off stays off. */
function mergeFor(base, mine, now) {
  const skip = (l) => l?.skip || [], newest = Number(now.at || 0) > Number(mine.at || 0) ? now : mine;
  if (same(mine, base)) return now;
  return { ...newest, skip: [...new Set([...skip(now).filter((x) => skip(mine).includes(x) || !skip(base).includes(x)), ...skip(mine).filter((x) => !skip(base).includes(x))])] };
}
/** Which rows of `a` are still there in `b`, in the same order: pairs of places. */
function kept(a, b) {
  const n = a.length, m = b.length, t = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i][j] = same(a[i], b[j]) ? t[i + 1][j + 1] + 1 : Math.max(t[i + 1][j], t[i][j + 1]);
  const out = new Map();
  for (let i = 0, j = 0; i < n && j < m;) { if (same(a[i], b[j])) out.set(i++, j++); else if (t[i + 1][j] >= t[i][j + 1]) i++; else j++; }
  return out;
}
/** You both changed the same list of lines (ingredients, steps): each keeps what you wrote. The same line rewritten by both: `mine` stands. */
export function mergeLines(base, mine, theirs) {
  if (same(mine, base) || same(mine, theirs)) return theirs;
  if (same(theirs, base)) return mine;
  const inMine = kept(base, mine), inTheirs = kept(base, theirs), out = [], has = (l, x) => l.some((y) => same(x, y));
  let b = 0, m = 0, t = 0;
  for (let i = 0; i <= base.length; i++) {
    if (i < base.length && !(inMine.has(i) && inTheirs.has(i))) continue;
    const mi = i < base.length ? inMine.get(i) : mine.length, ti = i < base.length ? inTheirs.get(i) : theirs.length;
    const B = base.slice(b, i), M = mine.slice(m, mi), T = theirs.slice(t, ti);
    if (B.length === M.length && B.length === T.length) out.push(...B.map((x, k) => (same(M[k], x) ? T[k] : M[k]))); // line by line
    else if (same(M, B)) out.push(...T);
    else if (same(T, B)) out.push(...M);
    else out.push(...T.filter((x) => has(M, x) || !has(B, x)), ...M.filter((x) => !has(B, x) && !has(T, x))); // in doubt both lines stay
    if (i < base.length) out.push(base[i]);
    b = i + 1; m = mi + 1; t = ti + 1;
  }
  return out;
}
/** Your late change on top of what the other person did meanwhile: only the fields you touched, and lists with ids row by row. */
export function mergeLate(base, mine, now, touched = []) {
  const later = Number(now.at) > Number(mine.at); // changed after you did, while yours was still waiting
  const tick = lastTick(mine, now), basket = tick ? { checked: !!tick.checked, tick: tick.tick } : {};
  if (!base && later) return { ...now, ...basket }; // you both put the same thing on: the newest stands
  const out = { ...now };
  for (const k of Object.keys(mine)) {
    const b = base?.[k], m = mine[k], n = now[k];
    if ((k === "ingredients" || k === "steps") && [b, m, n].every(Array.isArray)) { out[k] = later ? mergeLines(b, n, m) : mergeLines(b, m, n); continue; }
    if (k === "list" && m && n) { out.list = mergeFor(b, m, n); continue; }
    if ((same(m, b) && !touched.includes(k)) || (later && !same(n, b))) continue;
    if (rows(n) && Array.isArray(m)) {
      const was = new Map((Array.isArray(b) ? b : []).map((x) => [x.id, x])), my = new Map(m.map((x) => [x.id, x])), there = new Set(n.map((x) => x.id));
      out[k] = [...m.filter((x) => !was.has(x.id) && !there.has(x.id)), ...n.filter((x) => my.has(x.id) || !was.has(x.id)).map((x) => (my.has(x.id) && !same(my.get(x.id), was.get(x.id)) ? my.get(x.id) : x))];
    } else out[k] = m;
  }
  // One of you took it off, the other changed it: whoever did so last is right.
  if (mine.off || now.off) { const last = later ? now : mine; out.off = !!last.off; out.gone = !!last.gone; }
  // Taken off, or made into one row, by someone who could not know it was just put in the basket: what lies there stays there.
  const joined = mine.off && mine.into ? [now, mine.into] : now.off && now.into ? [mine, now.into] : null;
  if (joined && base && !base.checked && joined[0].checked && !joined[0].off) Object.assign(out, { off: false, gone: !!joined[0].gone, into: joined[1] });
  Object.assign(out, basket);
  // What lies in the basket keeps the amount it was ticked with, whoever asked for more meanwhile. More is asked in a row of its own.
  if (!("steps" in now) && out.checked && base && !base.checked) out.amount = now.checked ? now.amount : mine.amount;
  // You both rewrote the same part of a recipe: yours shows, theirs is the previous version, one tap away.
  if (base && "steps" in now && ["title", "ingredients", "steps"].some((k) => !same(mine[k], base[k]) && !same(now[k], base[k]) && !same(mine[k], now[k]))) out.prev = Object.fromEntries(CONTENT.map((k) => [k, now[k]]));
  return out;
}

const COLLS = ["shopping", "recipes"];
/** `call(body, ms)` talks to the server; `store` is localStorage; `refused(coll)` when the server says no to something that was already on screen. */
export function outbox({ call, store, key, online = () => navigator.onLine, refused = () => {}, crossed = () => {} }) {
  let memory = {}, stuck = false, both = false, wanted = [], busy = null, count = 0, seq = 0;
  const seen = {}; // what this device shows, per collection
  const load = () => { try { return JSON.parse(store.getItem(key) || "null") || memory; } catch { return memory; } };
  const save = (q) => { memory = q; try { if (Object.keys(q).length) store.setItem(key, JSON.stringify(q)); else store.removeItem(key); return true; } catch { return false; } };
  const edit = (fn) => { const q = load(); fn(q); return save(q); };
  const away = (e) => e?.code === "offline" || e?.status === 401 || e?.status === 429;

  async function send(at) {
    const op = load()[at]; if (!op) return;
    const { coll, id } = op, ms = coll === "shopping" ? 8000 : 20_000;
    if (op.op === "del") await call({ op: "del", coll, id }, ms);
    else {
      let data = op.data;
      if (!op.fresh && (op.late || op.base || coll === "shopping")) { // look first: the other person may just have changed it, online too
        const now = (await call({ op: "get", coll, id }, ms)).data;
        if (op.base ? !same(now, op.base) : now && !same(now, op.data)) both = true;
        const more = coll === "shopping" && now ? alsoWanted(op.base, op.data, now) : ""; if (more) wanted.push({ id, amount: more });
        if (now) data = mergeLate(op.base, op.data, now, op.touched); else if (op.base) data = null; // taken away meanwhile: it stays away
      }
      if (data) await call({ op: "set", coll, id, data }, ms);
    }
    seq++;
    await onSent?.(coll);
    edit((q) => { if (q[at]?.n === op.n) delete q[at]; else if (q[at]) q[at].base = op.data ?? null; }); // changed again meanwhile: that one still has to go
  }
  let onSent = null;
  if (Object.keys(load()).length) edit((q) => { for (const op of Object.values(q)) op.late = true; }); // from last time

  /** Send everything that waits, one by one. A row the server keeps refusing never holds up the rest. */
  function flush() {
    return (busy ||= (async () => {
      const tried = new Set();
      for (;;) {
        const at = Object.entries(load()).filter(([k, op]) => !tried.has(k + op.n)).sort((a, b) => a[1].n - b[1].n)[0]; if (!at) { stuck = false; if (both) { const w = wanted; both = false; wanted = []; crossed(w); } return; }
        tried.add(at[0] + at[1].n);
        try { await send(at[0]); }
        catch (e) {
          edit((q) => { for (const op of Object.values(q)) op.late = true; });
          if (away(e)) { stuck = true; return; }
          if (e?.status < 500) { edit((q) => { if (q[at[0]]?.n === at[1].n) delete q[at[0]]; }); seq++; refused(at[1].coll); }
        }
      }
    })().finally(() => { busy = null; }));
  }

  /** `fresh`: thrown away and started anew under the same name, so nothing of the old row counts. */
  async function write(op, coll, id, data) {
    const at = `${coll}/${id}`, n = `${Date.now()}`.padStart(15, "0") + String(count = (count + 1) % 1e6).padStart(6, "0");
    const base = seen[coll]?.get(id) ?? null, off = stuck || !online();
    const touched = base && data ? Object.keys(data).filter((k) => !same(data[k], base[k])) : []; // ticked and unticked again is also a choice
    const kept = edit((q) => { const had = q[at]; q[at] = { op, coll, id, data, n, touched: [...new Set([...(had?.touched || []), ...touched])], base: had ? had.base : base, fresh: op === "set" && (had?.op === "del" || !!had?.fresh), late: off || !!had?.late }; });
    if (data) (seen[coll] ||= new Map()).set(id, data); else seen[coll]?.delete(id);
    if (off) { if (!kept) throw Object.assign(new Error("Geen verbinding."), { code: "offline" }); if (online()) flush(); return; }
    if (coll === "shopping" && kept) { flush(); return; } // the list never waits for the line
    try { await send(at); if (both) flush(); }
    catch (e) {
      if (away(e) && kept) { stuck = true; edit((q) => { if (q[at]) q[at].late = true; }); return; }
      edit((q) => { if (q[at]?.n === n) delete q[at]; });
      if (base) seen[coll].set(id, base); else seen[coll]?.delete(id);
      throw e;
    }
  }

  return {
    handles: (coll) => COLLS.includes(coll),
    set: (coll, id, data) => write("set", coll, id, data),
    del: (coll, id) => write("del", coll, id, null),
    /** The server's rows with what still waits here on top. */
    over(coll, docs) {
      const m = new Map(docs.map((d) => [d.id, d.data]));
      for (const op of Object.values(load())) if (op.coll === coll) { if (op.op === "del") m.delete(op.id); else if (op.fresh) m.set(op.id, op.data); else if (m.has(op.id)) m.set(op.id, mergeLate(op.base, op.data, m.get(op.id), op.touched)); else if (!op.base || !op.late) m.set(op.id, op.data); }
      seen[coll] = m;
      return [...m].map(([id, data]) => ({ id, data }));
    },
    shown: (coll) => [...(seen[coll] || [])].map(([id, data]) => ({ id, data })),
    waiting: () => Object.keys(load()).length,
    get seq() { return seq; },
    set onSent(fn) { onSent = fn; },
    flush, forget: () => save({}),
  };
}
