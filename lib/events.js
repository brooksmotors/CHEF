// Live updates: when one of you changes the shopping list or the book,
// the other phone refreshes by itself (server-sent events).
const clients = new Set();

export function eventsHandler(req, res) {
  res.set({ "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", "X-Accel-Buffering": "no" });
  res.flushHeaders();
  res.write("retry: 4000\n\n");
  clients.add(res);
  const beat = setInterval(() => res.write(": ping\n\n"), 25_000);
  req.on("close", () => { clearInterval(beat); clients.delete(res); });
}

export function broadcast(topic, cid = "") {
  const line = `data: ${JSON.stringify({ topic, cid })}\n\n`;
  for (const res of clients) res.write(line);
}

/** After every successful change, tell everyone which part changed. */
export function announceChanges(req, res, next) {
  if (req.method === "GET") return next();
  res.on("finish", () => {
    if (res.statusCode >= 400) return;
    const p = req.path;
    const topic = /shopping/.test(p) ? "shopping" : /^\/(recipes|import|cooked)/.test(p) ? "recipes" : null;
    if (topic) broadcast(topic, String(req.get("X-Client-Id") || "").slice(0, 40));
  });
  next();
}
