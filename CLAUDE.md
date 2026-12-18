# CLAUDE.md: Chef

Chef is ons receptenboek met een AI-chef. Draait als Claude-artifact of op een eigen server (Railway). Meer in `README.md`.

## Brooks-werkwijze en stijl (uit brooksmotors/ai-rules, map bouwblokken/)
Dezelfde regels als in de Brooks Motors-app, zodat elk project hetzelfde werkt:
- **Werkwijze:** volg de account-skill `brooks-werkwijze` (plan met elke plek, bewijs vóór "klaar", eerst de oorzaak, het goedgekeurde plaatje is het contract, korte threads met overdrachtsblok, plus de algemene regels).
- **Ontwerp:** laad vóór elk UI-werk `emil-apple-design` + `brooks-apple` (in `.claude/skills/`). Paden in brooks-apple (`docs/agents/...`, `src/app/ui/...`) wijzen naar de Brooks-app; de voorbeelden staan in `brooksmotors/ai-rules` onder `bouwblokken/from-app/`.
- **Harde regels:** nooit data verzinnen; PR only, nooit naar main pushen of force-pushen; nooit een rode check mergen; wat Brooks ziet wacht op zijn ja met voor/na (iPhone 390x844 + Mac); geld, juridisch, publiceren, berichten naar buiten en een nieuwe externe dienst altijd eerst zijn ja; zelf live kijken vóór "klaar"; euroteken NA het bedrag ("37.500 €"); één van elk gedeeld stuk (één terugknop, één zoekveld); maten en kleuren als tokens.
- **Met Brooks praten:** kort, vet, Nederlands; één vraag met advies; vraag tussen 🟥 … 🟥, wat af is tussen 🟩 … 🟩; eerlijk cijfer ("dit is een 6").
- **Gedeelde maten (Brooks 2026-12-10, "overal gelijk trekken"):** hoeken, rijhoogtes, breedtes en tekstmaten komen uit `brooks/brooks-measures.css`; `scripts/lib.mjs` zet het vóór `public/app.css` in beide builds. Schrijf een rol met het getal als vangnet: `border-radius: var(--radius-card, 14px)`; rollen: xs 2, sm 4, lg 8, field 10, card 14, tile 18, panel 22, group 26, sheet 42. Nooit met de hand bewerken; `test/measures.test.js` laat hand-getypte hoeken alleen dalen.
- **Kleuren (Brooks 2026-12-18):** hand-getypte kleuren (hex, rgb, hsl buiten `--token:`) mogen alleen dalen; `node scripts/check-colours.mjs` (in `npm test`), baseline `brooks/colours-baseline.json`. Nieuwe kleur = token. Lager? `--write`.
- **Nieuw scherm = alleen bouwblokken (Brooks 2026-12-18):** pas bestaande blokken toe (`brooks/brooks-measures.css`, skills, kit in `ai-rules/bouwblokken/from-app/src/app/ui`). Past een stuk bijna: breid het blok uit in de Brooks-app (ai-rules krijgt het vanzelf) en zeg in de PR "Dit verandert overal". Ontbreekt een stuk: eerst als blok in de Brooks-app (Bouwblokken-pagina), nooit een eigen kopie hier. Hand-getypte maten laten de check laten falen.
- **Bijwerken:** `scripts/sync-bouwblokken.sh <ai-rules-checkout>` haalt de maten en de skills uit `ai-rules/bouwblokken`, dat elke maandag de nieuwste versie uit de Brooks-app haalt. Daarna `npm run build && npm run build:artifact` en een PR.
