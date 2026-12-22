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
const KIT_ROOT = ":root:not(.force-light)";
const scope = (rule, root) => {
  const i = rule.indexOf("{");
  const sel = rule.slice(0, i).split(",").map((s) => s.trim()).map((s) => (s === ":root" || s === KIT_ROOT ? root : s.startsWith(KIT_ROOT + " ") ? root + s.slice(KIT_ROOT.length) : `${root} ${s}`)).join(", ");
  const body = s => s;
  return `${sel} ${body(rule.slice(i))}`;
};
export function styles() {
// The shared pieces first (kit, then measures), then Chef's own: with the same weight, Chef's own wins.
const read = (f) => fs.readFileSync(f, "utf8");
let css = [read("brooks/brooks-kit.css"), read("brooks/brooks-measures.css"), read("public/app.css")].join("\n").replaceAll("color-scheme: light dark;", "color-scheme: light;");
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
return css;
}
