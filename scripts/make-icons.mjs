// Draws the app icons from the logo (needs Playwright; run when the logo changes).
import fs from "node:fs";
import { createRequire } from "node:module";
import { LOGO_SVG } from "../public/js/logo.js";
const { chromium } = createRequire(import.meta.url)("playwright");
fs.mkdirSync("web", { recursive: true });
fs.writeFileSync("web/icon.svg", LOGO_SVG);
const b = await chromium.launch();
for (const size of [180, 192, 512]) {
  const p = await b.newPage({ viewport: { width: size, height: size } });
  await p.setContent(`<body style="margin:0;background:#1b1b1e">${LOGO_SVG.replace(/ rx="116"/, "").replace("<svg ", `<svg width="${size}" height="${size}" `)}</body>`);
  await p.screenshot({ path: `web/icon-${size}.png` });
}
// Maskable: the logo smaller on a plain tile, so round or squircle masks never cut it.
{
  const p = await b.newPage({ viewport: { width: 512, height: 512 } });
  await p.setContent(`<body style="margin:0;background:#1b1b1e;display:grid;place-items:center;height:512px">${LOGO_SVG.replace(/ rx="116"/, "").replace("<svg ", '<svg width="380" height="380" ')}</body>`);
  await p.screenshot({ path: "web/icon-maskable-512.png" });
}
await b.close();
console.log("icons ok");
