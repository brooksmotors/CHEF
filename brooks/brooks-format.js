// @ts-nocheck: plain JS twin, apps that typecheck .js (brooks-cad) must not fail on it
/* Brooks formats, plain JS (twin of brooks-motors-app src/lib/format.ts). Hand-written; ai-rules check-twins.mjs
   hashes the app source, so a change there goes red until this file follows. Works as a script (global brooksFormat),
   CommonJS and ESM-by-bundler. One place for money, dates, plates and VINs: never build them by hand in an app.
   Euro sign BEFORE the amount: "€ 1.234,50" (Brooks 2026-12-19). */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.brooksFormat = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const SYMBOLS = { GBP: "£", EUR: "€", USD: "$", JPY: "¥" };
  const ZERO_DECIMAL = ["JPY"];
  const DEFAULT_LOCALE = "nl-NL";
  const num = (value, locale, min, max) =>
    new Intl.NumberFormat(locale, { minimumFractionDigits: min, maximumFractionDigits: max, useGrouping: true }).format(value);
  /** Money with cents, any currency: "€ 12.345,67", "£ 12.345,67". Missing value gives "—". */
  function money(value, currency, locale) {
    if (value === null || value === undefined) return "—";
    const cur = currency || "GBP";
    const d = ZERO_DECIMAL.indexOf(cur) >= 0 ? 0 : 2;
    return (SYMBOLS[cur] || cur) + " " + num(value, locale || DEFAULT_LOCALE, d, d);
  }
  /** A number in euros, whole by default: "€ 37.500". opts = { min, max, locale } (decimals). */
  function euroAmount(value, opts) {
    if (value === null || value === undefined || Number.isNaN(value)) return "—";
    const o = opts || {};
    const min = o.min == null ? 0 : o.min;
    return "€ " + num(value, o.locale || DEFAULT_LOCALE, min, o.max == null ? min : o.max);
  }
  /** A price line as text, euro sign BEFORE the figure: "37.950 €" -> "€ 37.950"; "€ 37.950" and "Sold to Germany" stay. Display only. */
  function priceTagText(tag) {
    const t = tag == null ? "" : String(tag).trim();
    if (!t) return null;
    return t.replace(/(\d[\d.,]*)\s?€/g, (_m, n) => "€ " + n);
  }
  const asDate = (d) => (d instanceof Date ? d : new Date(d));
  /** The one place a date or time becomes text; same arguments as Intl. */
  const localeDate = (d, locale, opts) => asDate(d).toLocaleDateString(locale, opts);
  const localeTime = (d, locale, opts) => asDate(d).toLocaleTimeString(locale, opts);
  /** Dutch plate as on the car (DM-54-81, 12-ABC-3); anything else as typed, in capitals. Empty gives "". */
  function plateText(registration, plateCountry) {
    const raw = String(registration || "").trim();
    if (!raw) return "";
    const p = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
    const foreign = plateCountry && String(plateCountry).toUpperCase() !== "NL";
    if (foreign || p.length !== 6 || !/[A-Z]/.test(p) || !/[0-9]/.test(p)) return raw.toUpperCase();
    const parts = p.match(/[A-Z]+|[0-9]+/g);
    if (parts.length === 2) { const long = parts[0].length === 4 ? 0 : 1; const h = parts[long]; parts.splice(long, 1, h.slice(0, 2), h.slice(2)); }
    return parts.join("-");
  }
  /** A VIN as shown: capitals, a 17-character one in the three ISO 3779 parts. */
  function vinText(vin) {
    const raw = String(vin || "").replace(/\s+/g, "").toUpperCase();
    return raw.length === 17 ? raw.slice(0, 3) + " " + raw.slice(3, 9) + " " + raw.slice(9) : raw;
  }
  return { money, euroAmount, priceTagText, localeDate, localeTime, plateText, vinText };
});
