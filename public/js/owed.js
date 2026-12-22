// A number of people you chose on a recipe without a connection: you can cook with it right away,
// and the shopping list follows as soon as the line is back, also when the app was closed in between.
import { state, api, replaceRecipe } from "./core.js";

const OWED = "rb_serv";
let owed = {};
try { owed = JSON.parse(localStorage.getItem(OWED) || "{}") || {}; } catch { /* private mode: in memory */ }
const keep = () => { try { localStorage.setItem(OWED, JSON.stringify(owed)); } catch { /* private mode */ } };

export const owedServings = (id) => owed[id] || 0;
export const settle = (id) => { if (id in owed) { delete owed[id]; keep(); } };
export const owe = (id, n) => { owed[id] = n; keep(); };

/** Remember the number for this recipe; when it is on the list, the list follows. */
export async function saveServings(id, n) {
  const res = await api(`/api/recipes/${id}/to-shopping`, { json: { servings: n, sync: true } });
  if (owed[id] === n) settle(id);
  state.shopping = res.list; if (res.recipe) replaceRecipe(res.recipe);
  return res;
}
export async function sendOwed() {
  for (const [id, n] of Object.entries(owed)) {
    if (!state.recipes.some((r) => r.id === id)) { settle(id); continue; }
    try { await saveServings(id, n); } catch { return; } // still no line: next time
  }
  dispatchEvent(new Event("rb-servings"));
}
addEventListener("online", sendOwed);
