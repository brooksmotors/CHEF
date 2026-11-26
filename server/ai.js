// The chef: this server calls Anthropic with the server's own key, so the key never
// reaches a phone. Each person gets a daily limit so costs stay predictable.
import fs from "node:fs";
import path from "node:path";

export class AiError extends Error { constructor(msg, status = 502) { super(msg); this.status = status; } }

export function makeAi(env = process.env, dir = "data") {
  const base = (env.ANTHROPIC_BASE_URL || "https://api.anthropic.com").replace(/\/$/, "");
  const model = env.CHEF_MODEL || "claude-sonnet-5-5";
  const limit = Number(env.CHEF_DAILY_LIMIT || 80);
  const usageFile = path.join(dir, "_usage.json");
  let usage = {};
  try { usage = JSON.parse(fs.readFileSync(usageFile, "utf8")); } catch { /* none yet */ }
  let sys = null;
  const today = () => new Date().toISOString().slice(0, 10);

  function count(userId) {
    const d = today(); usage = Object.fromEntries(Object.entries(usage).filter(([, v]) => v.day === d));
    const u = usage[userId] || { day: d, n: 0 };
    if (u.n >= limit) throw new AiError(`Je hebt vandaag ${limit} vragen aan de chef gesteld. Morgen kun je weer.`, 429);
    u.n++; usage[userId] = u;
    if (sys) sys.set("_sys", "usage", "all", usage).catch(() => {});
    else { try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(usageFile, JSON.stringify(usage)); } catch { /* counting in memory is enough */ } }
  }

  const toMessages = (turns, images = []) => {
    const msgs = turns.filter((t) => t && (t.role === "user" || t.role === "assistant") && String(t.content || "").trim()).map((t) => ({ role: t.role, content: String(t.content) }));
    if (!msgs.length || msgs.at(-1).role !== "user") throw new AiError("Geen vraag ontvangen.", 400);
    const blocks = images.map((url) => { const m = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/s.exec(String(url)); return m && { type: "image", source: { type: "base64", media_type: m[1], data: m[2] } }; }).filter(Boolean);
    if (blocks.length) msgs[msgs.length - 1] = { role: "user", content: [...blocks, { type: "text", text: msgs.at(-1).content }] };
    return msgs;
  };

  const request = async (messages, stream, maxTokens) => {
    if (!env.ANTHROPIC_API_KEY) throw new AiError("De chef is nog niet aangezet op deze server.", 503);
    let res;
    try {
      res = await fetch(`${base}/v1/messages`, { method: "POST", headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model, max_tokens: maxTokens, messages, stream }) });
    } catch { throw new AiError("De chef is even niet bereikbaar. Probeer het zo nog eens.", 503); }
    if (!res.ok) { await res.text().catch(() => ""); throw new AiError(res.status === 429 ? "De chef is even druk. Probeer het zo nog eens." : "De chef kon niet antwoorden. Probeer het nog eens.", res.status === 429 ? 429 : 502); }
    return res;
  };

  return {
    async useStore(store) { sys = store; usage = (await store.get("_sys", "usage", "all")) || usage; },
    enabled: !!env.ANTHROPIC_API_KEY,
    /** The whole answer at once. */
    async text(userId, { turns, images, maxTokens = 4000 }) {
      const messages = toMessages(turns, images); count(userId);
      const data = await (await request(messages, false, maxTokens)).json();
      return (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
    },
    /** Calls onText(delta) while the answer is being written. */
    async stream(userId, { turns, images, maxTokens = 4000 }, onText) {
      const messages = toMessages(turns, images); count(userId);
      const res = await request(messages, true, maxTokens);
      const dec = new TextDecoder(); let buf = "";
      for await (const chunk of res.body) {
        buf += dec.decode(chunk, { stream: true });
        let i;
        while ((i = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
          if (!line.startsWith("data:")) continue;
          try { const e = JSON.parse(line.slice(5)); if (e.type === "content_block_delta" && e.delta?.type === "text_delta") onText(e.delta.text); } catch { /* keep-alive */ }
        }
      }
    },
  };
}
