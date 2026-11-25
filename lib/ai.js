// The AI chef: reads pasted/dictated/photographed recipes into a clean recipe,
// and answers "vanavond wil ik X maken" with a shopping list and the steps.
import Anthropic from "@anthropic-ai/sdk";
import { AISLES } from "./db.js";
import { ingToLine } from "../public/js/ingredients.js";

const MODEL = process.env.CLAUDE_MODEL || "claude-opus-5-5";
export const aiEnabled = () => !!(process.env.ANTHROPIC_API_KEY || process.env.AI_MOCK);
export const aiIsMock = () => !!process.env.AI_MOCK;

let client;
const getClient = () => (client ??= new Anthropic());

const INGREDIENT = {
  type: "object",
  additionalProperties: false,
  required: ["qty", "unit", "name", "note", "aisle"],
  properties: {
    qty: { type: "number", description: "Hoeveelheid als getal, 0 als het niet telt (snufje, naar smaak)." },
    unit: { type: "string", description: "g, kg, ml, l, el, tl, stuk, teen, snufje, cl, ... Leeg als niet nodig." },
    name: { type: "string" },
    note: { type: "string", description: "Bijv. 'fijngehakt', 'rijp'. Leeg als niets." },
    aisle: { type: "string", enum: AISLES },
  },
};

const RECIPE = {
  type: "object",
  additionalProperties: false,
  required: ["title", "kind", "category", "origin", "story", "servings", "minutes", "ingredients", "steps", "tags"],
  properties: {
    title: { type: "string" },
    kind: { type: "string", enum: ["eten", "drinken"] },
    category: { type: "string", description: "Bijv. ontbijt, lunch, hoofdgerecht, bijgerecht, dessert, snack, cocktail, mocktail, koffie." },
    origin: { type: "string", description: "Land of plek waar het vandaan komt (bijv. 'Peru', 'Lissabon, vakantie 2025'). Leeg als onbekend." },
    story: { type: "string", description: "Korte toelichting of herinnering als die in de tekst staat. Niets verzinnen." },
    servings: { type: "integer" },
    minutes: { type: "integer", description: "Totale tijd in minuten, 0 als onbekend." },
    ingredients: { type: "array", items: INGREDIENT },
    steps: { type: "array", items: { type: "string" }, description: "Eén handeling per stap, met tijden erin ('bak 8 minuten')." },
    tags: { type: "array", items: { type: "string" } },
  },
};

const SHOP_ITEM = {
  type: "object",
  additionalProperties: false,
  required: ["name", "amount", "aisle"],
  properties: {
    name: { type: "string" },
    amount: { type: "string", description: "Bijv. '2 stuks', '500 g', '1 fles'." },
    aisle: { type: "string", enum: AISLES },
  },
};

// "reply" comes first on purpose: it is streamed to the screen while the rest is still being written.
const CHAT_ANSWER = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "has_recipe", "recipe", "shopping"],
  properties: {
    reply: { type: "string", description: "Je antwoord in het Nederlands. Kort en warm. Gebruik **vet** en genummerde stappen waar het helpt." },
    has_recipe: { type: "boolean", description: "true als je een concreet recept geeft dat ze kunnen bewaren." },
    recipe: RECIPE,
    shopping: { type: "array", items: SHOP_ITEM, description: "Boodschappenlijst voor dit gerecht, leeg als er niets te kopen is." },
  },
};

const BASE_SYSTEM = `Je bent de chef van een privé receptenboek van een stel. Ze bewaren eigen creaties, gerechten en drankjes van reizen over de hele wereld.
Schrijf altijd in het Nederlands, kort en duidelijk, zonder franje. Gebruik metrische eenheden en Nederlandse supermarktnamen voor ingrediënten.
Verzin geen herinneringen of verhalen. Als iets onduidelijk is (aantal personen, allergie, wat ze in huis hebben), stel één korte vraag.
Let op veiligheid: noem het als iets rauw ei, alcohol of een bekend allergeen bevat.`;

function parseAnswer(message) {
  if (message.stop_reason === "refusal") throw new Error("De chef kan hier niet bij helpen.");
  if (message.stop_reason === "max_tokens") throw new Error("Het antwoord werd te lang. Vraag het iets korter.");
  const block = message.content.findLast((b) => b.type === "text");
  if (!block) throw new Error("Geen antwoord van de chef.");
  return JSON.parse(block.text);
}

const request = ({ system, messages, schema }) => ({
  model: MODEL,
  max_tokens: 16000,
  betas: ["server-side-fallback-2026-07-01"],
  fallbacks: "default",
  output_config: { effort: "low", format: { type: "json_schema", schema } },
  system,
  messages,
});

async function ask(params) {
  return parseAnswer(await getClient().beta.messages.create(request(params)));
}

/**
 * The text of the "reply" field of a JSON answer that is still being written.
 * Lets the chef's words appear on screen while the recipe is still coming.
 */
export function partialReply(json) {
  const start = json.match(/^\s*\{\s*"reply"\s*:\s*"/);
  if (!start) return "";
  let out = "";
  for (let i = start[0].length; i < json.length; i++) {
    const c = json[i];
    if (c === '"') break;
    if (c !== "\\") { out += c; continue; }
    const n = json[++i];
    if (n === undefined) break;
    if (n === "u") {
      const hex = json.slice(i + 1, i + 5);
      if (hex.length < 4) break;
      out += String.fromCharCode(parseInt(hex, 16)); i += 4;
    } else out += { n: "\n", t: "\t", r: "", b: "", f: "" }[n] ?? n;
  }
  return out;
}

/** Turn pasted text and/or a photo (of a cookbook page, menu, note) into a recipe. */
export async function parseRecipe({ text, image }) {
  if (aiIsMock()) return mockRecipe(text);
  const content = [];
  if (image) content.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } });
  content.push({
    type: "text",
    text: `Zet dit om naar een recept voor ons receptenboek. Neem over wat er staat; vul alleen logische dingen aan (gangpad, eenheden). Vertaal naar het Nederlands en reken om naar metrische eenheden.\n\n${text || "(zie foto)"}`,
  });
  return ask({ system: BASE_SYSTEM, messages: [{ role: "user", content }], schema: RECIPE });
}

const fullRecipe = (r) =>
  `### [${r.id}] ${r.title} (${r.servings} ${r.kind === "drinken" ? "glazen" : "personen"}${r.minutes ? `, ${r.minutes} min` : ""})\n` +
  `Ingrediënten:\n${r.ingredients.map((i) => `- ${ingToLine(i)}`).join("\n")}\nBereiding:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}` +
  (r.story ? `\nVerhaal: ${r.story}` : "");

/** Recipes from the book this question is about: the one they are looking at, plus title matches. */
export function focusRecipes(book, message, recipeId) {
  const words = new Set(message.toLowerCase().split(/[^\p{L}]+/u).filter((w) => w.length >= 4));
  const hits = book.filter((r) => r.id === recipeId || r.title.toLowerCase().split(/[^\p{L}]+/u).some((w) => words.has(w)));
  return hits.sort((a, b) => (b.id === recipeId) - (a.id === recipeId)).slice(0, 3);
}

/**
 * One chef turn. history = [{role, content}] (plain text), book = their own recipes.
 * onText is called with the reply text so far, while it is being written.
 */
export async function chefReply({ history, book, userName, notes = "", recipeId = null, image = null, onText = () => {} }) {
  const last = history.at(-1)?.content || "";
  if (aiIsMock()) return mockChat(last, onText);
  const bookText = book.length
    ? book.map((r) => `- [${r.id}] ${r.title} (${r.kind}${r.origin ? ", " + r.origin : ""}): ${r.ingredients.map((i) => i.name).join(", ")}`).join("\n")
    : "(nog leeg)";
  const system = [
    { type: "text", text: BASE_SYSTEM + `\nVraagt iemand iets dat al in hun boek staat, gebruik dan HUN versie van het recept en zeg dat.\nGeef bij "ik wil X maken" altijd: een boodschappenlijst (shopping) en de bereiding in stappen (in reply én in recipe).\nStuurt iemand een foto (koelkast, gerecht, menukaart), kijk wat erop staat en help daarmee.` },
    { type: "text", text: `Hun receptenboek:\n${bookText}`, cache_control: { type: "ephemeral" } },
  ];
  const messages = history.map((m) => ({ role: m.role, content: m.content }));
  if (image) {
    messages[messages.length - 1] = { role: "user", content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
      { type: "text", text: last },
    ] };
  }
  const focus = focusRecipes(book, last, recipeId);
  messages.push({ role: "system", content: [
    `Je praat nu met ${userName}.`,
    notes ? `Goed om te weten over dit huishouden (door henzelf opgeschreven):\n${notes}` : "",
    focus.length ? `Volledige recepten uit hun boek die bij deze vraag horen:\n\n${focus.map(fullRecipe).join("\n\n")}` : "",
  ].filter(Boolean).join("\n\n") });

  const stream = getClient().beta.messages.stream(request({ system, messages, schema: CHAT_ANSWER }));
  let json = "", shown = "";
  for await (const event of stream) {
    // A fallback model starts a fresh text block: start over.
    if (event.type === "content_block_start" && event.content_block.type === "text") json = "";
    if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
      json += event.delta.text;
      const text = partialReply(json);
      if (text !== shown) { shown = text; onText(text); }
    }
  }
  return parseAnswer(await stream.finalMessage());
}

// --- Mock mode (AI_MOCK=1): lets the app be tried without an API key. ---
function mockRecipe(text = "") {
  const drink = /sour|cocktail|pisco|gin|rum|drank|limonade/i.test(text);
  return drink
    ? {
        title: "Pisco sour", kind: "drinken", category: "cocktail", origin: "Peru", story: "",
        servings: 1, minutes: 5,
        ingredients: [
          { qty: 6, unit: "cl", name: "pisco", note: "", aisle: "Dranken" },
          { qty: 3, unit: "cl", name: "limoensap", note: "vers geperst", aisle: "Groente & fruit" },
          { qty: 2, unit: "cl", name: "suikersiroop", note: "", aisle: "Houdbaar" },
          { qty: 1, unit: "stuk", name: "eiwit", note: "", aisle: "Zuivel & eieren" },
          { qty: 0, unit: "", name: "Angostura bitters", note: "een paar druppels", aisle: "Dranken" },
        ],
        steps: ["Shake alles zonder ijs (dry shake) 15 seconden.", "Voeg ijs toe en shake nog 15 seconden.", "Zeef in een gekoeld glas en druppel de bitters op het schuim."],
        tags: ["cocktail", "rauw ei"],
      }
    : {
        title: "Avocado op toast", kind: "eten", category: "ontbijt", origin: "", story: "",
        servings: 2, minutes: 10,
        ingredients: [
          { qty: 1, unit: "stuk", name: "avocado", note: "rijp", aisle: "Groente & fruit" },
          { qty: 2, unit: "sneetje", name: "zuurdesembrood", note: "", aisle: "Brood & bakkerij" },
          { qty: 2, unit: "stuk", name: "ei", note: "", aisle: "Zuivel & eieren" },
          { qty: 0, unit: "", name: "chilivlokken", note: "naar smaak", aisle: "Kruiden & specerijen" },
        ],
        steps: ["Rooster het brood.", "Prak de avocado met zout, peper en limoen.", "Pocheer de eieren 3 minuten.", "Beleg het brood en maak af met chilivlokken."],
        tags: ["ontbijt", "vegetarisch"],
      };
}

async function mockChat(message, onText) {
  const recipe = mockRecipe(message);
  const reply = `**${recipe.title}** voor vanavond, top keuze.\n\nIk heb de boodschappen voor je klaargezet. Bereiding:\n${recipe.steps.map((s, i) => `${i + 1}. ${s}`).join("\n")}\n\n(Testmodus: dit is een voorbeeldantwoord.)`;
  const words = reply.split(/(?<=\s)/);
  for (let i = 1; i <= words.length; i += 3) { onText(words.slice(0, i).join("")); await new Promise((r) => setTimeout(r, 25)); }
  return {
    reply, has_recipe: true, recipe,
    shopping: recipe.ingredients.map((i) => ({ name: i.name, amount: i.qty ? `${i.qty} ${i.unit}`.trim() : "", aisle: i.aisle })),
  };
}
