// Shared by both builds: the modules bundled into one script, and the stylesheet
// with dark mode following both the system and an explicit data-theme switch.
import { build } from "esbuild";
import fs from "node:fs";

export async function bundle(entry) {
  const { outputFiles } = await build({ entryPoints: [entry], bundle: true, format: "iife", target: "es2022", minify: false, write: false, legalComments: "none" });
  return outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
}

// Top-level rules of a CSS block, split on balanced braces.
function rules(block) {
  const out = []; let depth = 0, start = 0;
  for (let i = 0; i < block.length; i++) {
    if (block[i] === "{") depth++;
    else if (block[i] === "}" && --depth === 0) { out.push(block.slice(start, i + 1).trim()); start = i + 1; }
  }
  return out;
}
const scope = (rule, root) => {
  const i = rule.indexOf("{");
  const sel = rule.slice(0, i).split(",").map((s) => s.trim()).map((s) => (s === ":root" ? root : `${root} ${s}`)).join(", ");
  const body = s => s;
  return `${sel} ${body(rule.slice(i))}`;
};
export function styles() {
// Brooks measures first (corners, rows, widths from brooksmotors/ai-rules bouwblokken), then our own.
let css = fs.readFileSync("brooks/brooks-measures.css", "utf8") + "\n" + fs.readFileSync("public/app.css", "utf8").replace("color-scheme: light dark;", "color-scheme: light;");
const MEDIA = "@media (prefers-color-scheme: dark) {";
for (let at = css.indexOf(MEDIA); at >= 0; at = css.indexOf(MEDIA, at)) {
  let depth = 0, end = at;
  for (let i = at; i < css.length; i++) { if (css[i] === "{") depth++; else if (css[i] === "}" && --depth === 0) { end = i; break; } }
  const inner = rules(css.slice(at + MEDIA.length, end));
  const tag = (r, root) => scope(r, root).replace(/^(:root[^ ]*) \{/, "$1 { color-scheme: dark;");
  const next = `@media (prefers-color-scheme: dark) {\n${inner.map((r) => "  " + tag(r, ':root:not([data-theme="light"])')).join("\n")}\n}\n${inner.map((r) => tag(r, ':root[data-theme="dark"]')).join("\n")}`;
  css = css.slice(0, at) + "/*dark*/" + next.slice(1) + css.slice(end + 1);
  at += next.length;
}
css = css.replaceAll("/*dark*/", "@");
// Gedeelde knoppen/badges/velden (brooks-kit.css) + eigen brug vooraan: de eigen CSS komt erna en wint bij gelijke naam.
// De donkere stand van de kit gaat eruit: die staat in Chefs eigen CSS (systeem + data-theme).
const kit = fs.readFileSync("brooks/brooks-kit.css", "utf8").replace(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\.force-light\) \{[^}]*\}\s*\}/, "");
return kit + "\n" + fs.readFileSync("kit-bridge.css", "utf8") + "\n" + css;
}
