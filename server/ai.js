// The chef: this server calls Anthropic with the server's own key, so the key never
// reaches a phone. Each person gets a daily limit so costs stay predictable.
import fs from "node:fs";
import path from "node:path";

export class AiError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

export function makeAi(env = process.env, dir = "data") {
  const base = (env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/$/, "");
  const model = env.CHEF_MODEL || "claude-sonnet-5-5";
  const MAX_TOKENS = 4000; // the length of an answer is ours to set, never the caller's
  const MAX_ASK = 800_000, MAX_IMAGES = 6; // room for the whole recipe book in one question, not for more
  const limit = Number(env.CHEF_DAILY_LIMIT || 80);
  const usageFile = path.join(dir, "_usage.json");
  let usage = {};
  try { usage = JSON.parse(fs.readFileSync(usageFile, "utf8")); } catch { /* none yet */ }
  let sys = null;
  const today = () => new Date().toISOString().slice(0, 10);

  const month = () => new Date().toISOString().slice(0, 7);
  const monthly = Number(env.CHEF_MONTHLY_LIMIT || 1500);
  const save = () => {
    if (sys) sys.set("_sys", "usage", "all", usage).catch(() => {});
    else { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(usageFile, JSON.stringify(usage)); } catch { /* counting in memory is enough */ } }
  };
  /** One AI action for one account: counts per day, month and in total, per kind (chat, foto). */
  function count(userId, kind = "chat", who) {
    const d = today(), m = month();
    const u = usage[userId] || { total: 0, kinds: {}, tokens: { in: 0, out: 0 } };
    if (who) { u.name = who.name; u.email = who.email; }
    if (u.day !== d) { u.day = d; u.n = 0; }
    if (u.month !== m) { u.month = m; u.mn = 0; }
    if (u.n >= limit) throw new AiError(`Je hebt vandaag ${limit} vragen aan de chef gesteld. Morgen kun je weer.`, 429);
    if (u.mn >= monthly) throw new AiError(`Je hebt deze maand ${monthly} vragen aan de chef gesteld. Volgende maand kun je weer.`, 429);
    u.n++; u.mn++; u.total++; u.kinds[kind] = (u.kinds[kind] || 0) + 1; u.last = new Date().toISOString();
    usage[userId] = u; save();
  }
  const addTokens = (userId, tin = 0, tout = 0) => { const u = usage[userId]; if (u && (tin || tout)) { u.tokens ||= { in: 0, out: 0 }; u.tokens.in += tin; u.tokens.out += tout; save(); } };

  const toMessages = (turns, images = []) => {
    const msgs = turns.filter((t) => t && (t.role === "user" || t.role === "assistant") && String(t.content || "").trim()).map((t) => ({ role: t.role, content: String(t.content) }));
    if (msgs.reduce((n, m) => n + m.content.length, 0) > MAX_ASK || images.length > MAX_IMAGES) throw new AiError("Dit is te veel in één keer voor de chef.", 413);
    if (!msgs.length || msgs.at(-1).role !== "user") throw new AiError("Geen vraag ontvangen.", 400);
    const blocks = images.map((url) => { const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/s.exec(String(url)); return m && { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } }; }).filter(Boolean);
    if (blocks.length) msgs[msgs.length - 1] = { role: "user", content: [...blocks, { type: "text", text: msgs.at(-1).content }] };
    return msgs;
  };

  const request = async (messages, stream) => {
    if (!env.ANTHROPIC_API_KEY) throw new AiError("De chef is nog niet aangezet op deze server.", 503);
    let res;
    try {
      res = await fetch(`${base}/v1/messages`, { method: "POST", headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model, max_tokens: MAX_TOKENS, messages, stream }) });
    } catch { throw new AiError("De chef is even niet bereikbaar. Probeer het zo nog eens.", 503); }
    if (!res.ok) { await res.text().catch(() => ""); throw new AiError(res.status === 429 ? "De chef is even druk. Probeer het zo nog eens." : "De chef kon niet antwoorden. Probeer het nog eens.", res.status === 429 ? 429 : 502); }
    return res;
  };

  return {
    async useStore(store) { sys = store; usage = (await store.get("_sys", "usage", "all")) || usage; },
    enabled: !!env.ANTHROPIC_API_KEY,
    /** The whole answer at once. */
    async text(userId, { turns, images, who }) {
      const messages = toMessages(turns, images); count(userId, images?.length ? "foto" : "tekst", who);
      const data = await (await request(messages, false)).json();
      addTokens(userId, data.usage?.input_tokens, data.usage?.output_tokens);
      return (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    },
    /** Calls onText(delta) while the answer is being written. */
    async stream(userId, { turns, images, who }, onText) {
      const messages = toMessages(turns, images); count(userId, images?.length ? "foto" : "chat", who);
      const res = await request(messages, true);
      let tin = 0, tout = 0;
      const dec = new TextDecoder(); let buf = "";
      for await (const chunk of res.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          try { const e = JSON.parse(line.slice(5)); if (e.type === "message_start") tin = e.message?.usage?.input_tokens || 0; if (e.type === "message_delta") tout = e.usage?.output_tokens || tout; if (e.type === "content_block_delta" && e.delta?.type === "text_delta") onText(e.delta.text); } catch { /* keep-alive */ }
        }
      }
      addTokens(userId, tin, tout);
    },
    /** What each account has used, for the owner. */
    usage: () => usage,
    limits: { day: limit, month: monthly },
  };
}
