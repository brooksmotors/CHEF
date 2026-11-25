// Builds the whole app into one HTML file that Claude can publish as an artifact:
// the modules bundled into one script, the stylesheet inlined, dark mode following
// both the system and Claude's own light/dark switch.
import { build } from "esbuild";
import fs from "node:fs";

const { outputFiles } = await build({ entryPoints: ["public/app.js"], bundle: true, format: "iife", target: "es2022", minify: false, write: false, legalComments: "none" });
const js = outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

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
let css = fs.readFileSync("public/app.css", "utf8").replace("color-scheme: light dark;", "color-scheme: light;");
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

const html = `<title>Ons receptenboek</title>
<script type="application/json" id="claude-artifacts-manifest">{"permissions": ["notifications"]}</script>
<style>
${css}
.empty.boot .logo { width: 84px; height: 84px; margin: 0 auto 18px; border-radius: 20px; box-shadow: var(--shadow-float); }
</style>
<div id="app"></div>
<div id="timer-root"></div>
<div id="sheet-root"></div>
<div id="toast" role="status" aria-live="polite"></div>
<script>
${js}
</script>
`;
fs.writeFileSync("dist/receptenboek.html", html);
console.log(`dist/receptenboek.html ${(html.length / 1024).toFixed(0)} KB`);
