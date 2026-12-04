# CLAUDE.md: Chef

Chef is ons receptenboek met een AI-chef. Draait als Claude-artifact of op een eigen server (Railway). Meer in `README.md`.

## Brooks-werkwijze en stijl (uit brooksmotors/brooks-starter)
Dezelfde regels als in de Brooks Motors-app, zodat elk project hetzelfde werkt:
- **Werkwijze:** volg de account-skill `brooks-werkwijze` (plan met elke plek, bewijs vóór "klaar", eerst de oorzaak, het goedgekeurde plaatje is het contract, korte threads met overdrachtsblok, plus de algemene regels).
- **Ontwerp:** laad vóór elk UI-werk `emil-apple-design` + `brooks-apple` (in `.claude/skills/`). Paden in brooks-apple (`docs/agents/...`, `src/app/ui/...`) wijzen naar de Brooks-app; de voorbeelden staan in brooks-starter onder `from-app/`.
- **Harde regels:** nooit data verzinnen; PR only, nooit naar main pushen of force-pushen; nooit een rode check mergen; wat Brooks ziet wacht op zijn ja met voor/na (iPhone 390x844 + Mac); geld, juridisch, publiceren, berichten naar buiten en een nieuwe externe dienst altijd eerst zijn ja; zelf live kijken vóór "klaar"; euroteken NA het bedrag ("37.500 €"); één van elk gedeeld stuk (één terugknop, één zoekveld); maten en kleuren als tokens.
- **Met Brooks praten:** kort, vet, Nederlands; één vraag met advies; vraag tussen 🟥 … 🟥, wat af is tussen 🟩 … 🟩; eerlijk cijfer ("dit is een 6").
- **Bijwerken:** de skills hier komen uit brooks-starter, dat elke maandag de nieuwste versie uit de app haalt. Kopieer bij een update `.claude/skills/` opnieuw.
