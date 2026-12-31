// Feedback uit de app wordt een GitHub-issue (label `feedback`). De foto van het scherm gaat alleen met FEEDBACK_PHOTOS_TO_GITHUB=1 en naar een PRIVE-repo (branch `feedback-shots`);
// anders blijven foto en naam binnen Chef (te zien in /admin), want op het scherm staan recepten en namen van mensen.
// Geen database en geen betaalde dienst: alleen een GitHub-token in Railway (GITHUB_FEEDBACK_TOKEN, fine-grained: Issues + Contents lezen/schrijven).
// Fouten hier mogen de app nooit stuk maken, en de status ("Werkt" of de fout) staat zichtbaar in /admin.
import { StoreError } from "./store.js";

const SHOT_BRANCH = "feedback-shots";
const MAX_SHOT = 1_500_000;
const PER_DAY = 30;

export function makeFeedback(env, store) {
  const repo = () => env.GITHUB_FEEDBACK_REPO || "brooksmotors/Chef";
  const api = () => env.GITHUB_API_URL || "https://api.github.com";
  const token = () => env.GITHUB_FEEDBACK_TOKEN || "";
  const enabled = () => !!token();
  const last = { ok: null, error: null };

  async function gh(method, path, body) {
    const r = await fetch(`${api()}/repos/${repo()}${path}`, {
      method, signal: AbortSignal.timeout(15000), body: body ? JSON.stringify(body) : undefined,
      headers: { Authorization: `Bearer ${token()}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "chef", "Content-Type": "application/json" },
    });
    const text = await r.text();
    let json = {}; try { json = text ? JSON.parse(text) : {}; } catch { /* geen JSON */ }
    if (r.status >= 300) last.error = { at: new Date().toISOString(), status: r.status, what: `${method} ${path.split("?")[0]}`, message: text.slice(0, 160) };
    else if (method !== "GET") last.ok = new Date().toISOString();
    return { status: r.status, json };
  }

  /** Mag het token bij de repo, en mag het schrijven? Hooguit eens per 10 minuten. */
  let probe = null;
  async function check(force = false) {
    if (!enabled()) return { ok: false, status: 0, why: "GITHUB_FEEDBACK_TOKEN ontbreekt in Railway." };
    if (!force && probe && Date.now() - probe.at < 600000) return probe.result;
    const r = await gh("GET", "").catch((e) => ({ status: 0, json: {}, err: e.message }));
    const push = !!r.json.permissions?.push;
    const result = { ok: r.status === 200 && push, status: r.status, push, issues: r.status === 200 ? !!r.json.has_issues : undefined,
      why: r.status === 200 ? (push ? "" : "Het token mag niet schrijven: geef het Issues en Contents op lezen en schrijven.") : r.status === 401 ? "GitHub weigert het token (verlopen of fout gekopieerd)." : r.status === 404 ? `Het token ziet de repo ${repo()} niet: voeg die toe aan het token.` : `GitHub gaf ${r.status || "geen antwoord"}${r.err ? " (" + r.err + ")" : ""}.` };
    probe = { at: Date.now(), result };
    return result;
  }

  function shotFrom(v) {
    if (typeof v !== "string" || !v) return null;
    const m = v.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/);
    if (!m) throw new StoreError("Screenshot in een onbekend formaat.");
    const buf = Buffer.from(m[2], "base64");
    if (buf.length > MAX_SHOT) throw new StoreError("Screenshot is te groot.", 413);
    const jpeg = buf[0] === 0xff && buf[1] === 0xd8, png = buf[0] === 0x89 && buf[1] === 0x50;
    if (!jpeg && !png) throw new StoreError("Screenshot in een onbekend formaat.");
    return buf;
  }

  async function uploadShot(id, buf) {
    const file = `feedback-shots/${id}.${buf[0] === 0x89 ? "png" : "jpg"}`;
    const b = await gh("GET", `/git/ref/heads/${SHOT_BRANCH}`);
    if (b.status === 404) {
      const rp = await gh("GET", "");
      const head = await gh("GET", `/git/ref/heads/${rp.json.default_branch}`);
      const mk = await gh("POST", "/git/refs", { ref: `refs/heads/${SHOT_BRANCH}`, sha: head.json.object.sha });
      if (mk.status >= 300 && mk.status !== 422) return null;
    } else if (b.status >= 300) return null;
    const put = await gh("PUT", `/contents/${file}`, { message: `Screenshot feedback ${id}`, content: buf.toString("base64"), branch: SHOT_BRANCH });
    return put.status < 300 ? file : null;
  }

  /** Maakt het issue. Gooit een duidelijke fout als GitHub het niet doet, zodat de gebruiker het ziet. */
  async function create(user, b) {
    if (!enabled()) throw new StoreError("Feedback versturen staat nog niet aan. Vraag het de beheerder; je tekst blijft staan.", 503);
    const body = String(b.body || "").trim().slice(0, 4000), shot = shotFrom(b.shot);
    if (!body && !shot) throw new StoreError("Schrijf kort wat er is, of omcirkel het op het scherm.");
    const mine = (await store.list(user.id, "feedback")).docs;
    const since = Date.now() - 86400000;
    if (mine.filter((d) => d.data.at > since).length >= PER_DAY) throw new StoreError("Je hebt vandaag al veel feedback gestuurd. Morgen kan het weer.", 429);
    const id = Date.now().toString(36);
    // Foto en naam gaan alleen naar GitHub als dat bewust is aangezet EN de repo privé is; dat een repo privé wordt, zet het niet vanzelf aan.
    const hidden = env.FEEDBACK_PHOTOS_TO_GITHUB === "1" && (await gh("GET", "").catch(() => ({ json: {} }))).json.private === true; // onbekend telt als openbaar
    const file = shot && hidden ? await uploadShot(id, shot).catch(() => null) : null;
    const page = String(b.page || "").slice(0, 300), section = String(b.section || "").slice(0, 60);
    const text = [body || "(alleen omcirkeld)", "", "---", `Feedback ${id}${hidden ? ` · van ${user.name || "onbekend"}` : ""}`, page && `Pagina: \`${page}\``, section && `Onderdeel: ${section}`,
      file ? `Screenshot: [${file}](https://github.com/${repo()}/blob/${SHOT_BRANCH}/${file}?raw=true) (branch \`${SHOT_BRANCH}\`)` : shot ? "Foto van het scherm: staat in Chef onder /admin." : ""].filter((l, i, a) => l !== "" || a[i - 1] !== "").join("\n");
    const r = await gh("POST", "/issues", { title: "[Feedback] " + (body.replace(/\s+/g, " ").slice(0, 70) || "omcirkeld op scherm"), body: text, labels: ["feedback"] });
    if (r.status !== 201) throw new StoreError("Versturen lukte niet. Probeer het zo nog eens.", 502);
    // Lukt bewaren niet (foto te groot), dan is de feedback zelf al wel verstuurd.
    if (shot && !file) await Promise.resolve().then(() => store.set("feedback", "shots", String(r.json.number), { user: user.id, shot: b.shot })).catch((e) => { last.error = { at: new Date().toISOString(), status: e.status || 0, what: "foto bewaren", message: String(e.message).slice(0, 160) }; });
    await store.set(user.id, "feedback", id, { issue: r.json.number, body: body || "(alleen omcirkeld)", at: Date.now() });
    return { ok: true, id };
  }

  /** Alle feedback-issues, hooguit eens per minuut opgehaald. */
  let cache = null;
  async function issues(force = false) {
    if (!enabled()) return [];
    if (!force && cache && Date.now() - cache.at < 60000) return cache.list;
    const r = await gh("GET", "/issues?labels=feedback&state=all&per_page=100");
    if (r.status !== 200) return cache ? cache.list : [];
    const list = r.json.filter((i) => !i.pull_request).map((i) => ({ number: i.number, title: i.title, state: i.state, labels: i.labels.map((l) => l.name), created_at: i.created_at, url: i.html_url, body: i.body || "" }));
    cache = { at: Date.now(), list }; return list;
  }
  const statusOf = (i) => (i.state === "closed" ? "opgelost" : i.labels.includes("bouwen") || i.labels.includes("opgepakt") ? "opgepakt" : "nieuw");

  async function mine(user) {
    const docs = (await store.list(user.id, "feedback")).docs, all = await issues();
    const items = docs.map((d) => { const i = all.find((x) => x.number === d.data.issue); return { id: d.id, body: d.data.body, created_at: new Date(d.data.at).toISOString(), status: i ? statusOf(i) : "nieuw" }; })
      .sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 50);
    return { items };
  }

  /** Voor /admin: status van de koppeling + alle feedback. */
  async function overview() {
    const github = { ...(await check(true)), repo: repo(), lastOk: last.ok, lastError: last.error };
    const shots = new Set((await store.list("feedback", "shots")).docs.map((d) => d.id));
    const items = (await issues(true)).map((i) => ({ shot: shots.has(String(i.number)), number: i.number, title: i.title, status: statusOf(i), build: i.labels.includes("bouwen"), created_at: i.created_at, url: i.url }));
    return { github, items };
  }

  /** "Bouw dit": label `bouwen`; de bouwronde pakt alles met dat label op. */
  async function build(number) {
    if (!enabled()) throw new StoreError("Kan niet: GITHUB_FEEDBACK_TOKEN ontbreekt in Railway.", 409);
    const n = Number(number); if (!Number.isInteger(n) || n < 1) throw new StoreError("Onbekend issue.");
    const r = await gh("POST", `/issues/${n}/labels`, { labels: ["bouwen"] });
    if (r.status >= 300) throw new StoreError("Label op GitHub zetten lukte niet. Probeer het zo nog eens.", 502);
    await gh("PATCH", `/issues/${n}`, { state: "open" });
    await gh("POST", `/issues/${n}/comments`, { body: "In de bouwrij gezet vanuit /admin. De bouwronde maakt hier een PR van; mergen blijft een ja van de beheerder." });
    cache = null; return { ok: true };
  }

  /** Eén foto, alleen voor /admin. */
  const shotOf = async (number) => ({ shot: (await store.get("feedback", "shots", String(Number(number) || 0)))?.shot || null });
  /** Account weg: de foto's van die persoon ook. */
  async function forget(userId) {
    for (const d of (await store.list("feedback", "shots")).docs) if (d.data.user === userId) await store.del("feedback", "shots", d.id);
  }

  return { enabled, check, create, mine, overview, build, shotOf, forget };
}
