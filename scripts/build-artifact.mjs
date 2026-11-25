// Builds the whole app into one HTML file that Claude can publish as an artifact.
import fs from "node:fs";
import { bundle, styles } from "./lib.mjs";

const js = await bundle("public/app.js");
const css = styles();
const html = `<title>Chef</title>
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
