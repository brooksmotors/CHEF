// The book is organised around the moment of the day: what you are looking for
// at eight in the morning is not what you want at six in the evening.
export const MOMENTS = [
  { id: "ontbijt", label: "Ontbijt", icon: "sun" },
  { id: "lunch", label: "Lunch", icon: "bowl" },
  { id: "snack", label: "Borrel", icon: "cookie" },
  { id: "diner", label: "Diner", icon: "fork" },
  { id: "dessert", label: "Dessert", icon: "cake" },
  { id: "drinken", label: "Drankjes", icon: "glass" },
];
const byId = Object.fromEntries(MOMENTS.map((m) => [m.id, m]));

export function momentOf(r) {
  if (r.kind === "drinken") return byId.drinken;
  const c = `${r.category} ${(r.tags || []).join(" ")}`.toLowerCase();
  if (/ontbijt|brunch/.test(c)) return byId.ontbijt;
  if (/dessert|toetje|nagerecht|gebak|taart|cake|zoet|koek/.test(c)) return byId.dessert;
  if (/lunch|salade|broodje|sandwich|soep/.test(c)) return byId.lunch;
  if (/snack|borrel|hapje|tapas|voorgerecht|tussendoor/.test(c)) return byId.snack;
  return byId.diner;
}

/** The moment that fits the clock right now. */
export function nowMoment(date = new Date()) {
  const h = date.getHours();
  return byId[h >= 5 && h < 11 ? "ontbijt" : h < 15 && h >= 11 ? "lunch" : h >= 15 && h < 17 ? "snack" : h >= 17 && h < 21 ? "diner" : h >= 21 || h < 2 ? "drinken" : "ontbijt"];
}
export const greeting = (date = new Date()) => { const h = date.getHours(); return h >= 5 && h < 12 ? "Goedemorgen" : h >= 12 && h < 18 ? "Goedemiddag" : h >= 18 && h < 24 ? "Goedenavond" : "Nog wakker"; };

/** What you can pick as the kind of dish when editing. */
export const CATEGORIES = { eten: ["ontbijt", "lunch", "diner", "bijgerecht", "borrelhapje", "snack", "dessert"], drinken: ["cocktail", "mocktail", "koffie", "thee", "smoothie", "drankje"] };
