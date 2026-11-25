// Country of origin -> flag. "Peru", "Lissabon, Portugal" and "Thais" all find theirs.
const C = {
  PE: "peru peruaans", IT: "italië italie italiaans", FR: "frankrijk frans", ES: "spanje spaans", PT: "portugal portugees",
  GR: "griekenland grieks", TR: "turkije turks", MA: "marokko marokkaans", MX: "mexico mexicaans", TH: "thailand thais",
  VN: "vietnam vietnamees", JP: "japan japans", CN: "china chinees", KR: "korea zuid-korea koreaans", IN: "india indiaas indisch",
  ID: "indonesië indonesie indonesisch bali", NL: "nederland nederlands hollands", BE: "belgië belgie belgisch", DE: "duitsland duits",
  GB: "engeland engels groot-brittannië schotland brits", IE: "ierland iers", US: "amerika amerikaans verenigde staten usa vs",
  AR: "argentinië argentinie argentijns", BR: "brazilië brazilie braziliaans", CL: "chili chileens", CO: "colombia colombiaans",
  CU: "cuba cubaans", SR: "suriname surinaams", LB: "libanon libanees", IL: "israël israel israëlisch", EG: "egypte egyptisch",
  ZA: "zuid-afrika zuid-afrikaans", SE: "zweden zweeds", NO: "noorwegen noors", DK: "denemarken deens", FI: "finland fins",
  AT: "oostenrijk oostenrijks", CH: "zwitserland zwitsers", PL: "polen pools", HU: "hongarije hongaars", HR: "kroatië kroatie kroatisch",
  CZ: "tsjechië tsjechie tsjechisch", RU: "rusland russisch", UA: "oekraïne oekraine oekraïens", GE: "georgië georgie georgisch",
  IR: "iran iraans perzisch", SY: "syrië syrie syrisch", ET: "ethiopië ethiopie ethiopisch", KE: "kenia keniaans", TZ: "tanzania zanzibar",
  AU: "australië australie australisch", NZ: "nieuw-zeeland", CA: "canada canadees", JM: "jamaica jamaicaans", LK: "sri lanka",
  NP: "nepal nepalees", MY: "maleisië maleisie maleisisch", SG: "singapore", PH: "filipijnen filipijns", TW: "taiwan taiwanees",
  BO: "bolivia boliviaans", EC: "ecuador", CR: "costa rica", IS: "ijsland ijslands", MT: "malta maltees", CY: "cyprus", TN: "tunesië tunesie tunesisch",
};
const byName = new Map();
for (const [code, names] of Object.entries(C)) for (const n of names.split(" ")) byName.set(n, code);
for (const [code, n] of [["LK", "sri lanka"], ["CR", "costa rica"], ["US", "verenigde staten"]]) byName.set(n, code);
const emoji = (code) => String.fromCodePoint(...[...code].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

export function flag(origin) {
  const text = String(origin || "").toLowerCase();
  if (!text) return "";
  for (const two of ["sri lanka", "costa rica", "verenigde staten"]) if (text.includes(two)) return emoji(byName.get(two));
  for (const word of text.split(/[^\p{L}-]+/u)) { const code = byName.get(word); if (code) return emoji(code); }
  return "";
}

/** Countries offered first when discovering new dishes. */
export const COUNTRIES = ["Italië", "Frankrijk", "Spanje", "Griekenland", "Portugal", "Marokko", "Libanon", "Turkije", "India", "Thailand", "Vietnam", "Japan", "Korea", "China", "Indonesië", "Mexico", "Peru", "Argentinië", "Suriname", "Amerika"];
