# Ons receptenboek

Chef is een receptenboek met een AI-chef. Eten en drankjes, eigen creaties en gerechten van reizen.

- **Klaar voor je**: bovenaan staat wat je nu kunt doen: een idee voor vanavond uit je eigen boek, boodschappen die nog open staan, of een gerecht waar je alles voor in huis hebt.
- **Recepten**: plak een recept of een link, spreek het in of maak een foto van een kookboek. De AI zet het netjes in het boek. Zoeken op naam, land of ingrediënt.
- **Recept aanpassen**: zeg in gewone taal wat er anders moet, en bewaar het als nieuw recept of pas het bestaande aan (met "Zet terug").
- **Kookmodus**: één stap per scherm met de hoeveelheden die je in die stap nodig hebt. Het scherm blijft aan. Tijden in een stap worden timers, die blijven gaan tot je ze stopt.
- **Boodschappen**: recept op de lijst, omgerekend naar het aantal personen, per gangpad, dubbele dingen opgeteld. Alles is terug te zetten.
- **Chef**: praat of typ. Kent jullie eigen recepten en de notitie "Over ons" (allergieën, voorkeuren).
- **Zonder verbinding**: recepten en lijst blijven leesbaar, ook als je de app opnieuw opent. Afvinken kan gewoon door en wordt later verstuurd.

De app draait op twee manieren uit dezelfde code: als website op Railway (`web/`) en als Claude-artifact (`dist/receptenboek.html`). Node 22, gewone HTML, CSS en JavaScript, esbuild als enige bouwstap.

```
server/              website-server: login, opslag (Postgres of bestanden), AI, feedback
public/app.js        router
public/js/           core, shell (kader en navigatie), ui (vensters, menu's), backend (gegevens), timers
public/js/views/     recepten, recept, kookmodus, chef, boodschappen
public/app.css       alleen wat Chef eigen is; de rest komt uit brooks/
brooks/              gedeelde Brooks-bouwblokken uit ai-rules, nooit met de hand bewerken
scripts/             bouwen en de controles (check-*.mjs)
test/                node --test
```

## Lokaal draaien

```bash
npm install
npm run build && npm run build:artifact
env -u DATABASE_URL npm start
npm test
```

## Railway

`railway.json` start de server. Variabelen:

| Variabele | Waarde |
|---|---|
| `DATABASE_URL` | Postgres; zonder deze gebruikt Chef bestanden in `DATA_DIR` |
| `CHEF_SECRET` | lange willekeurige tekst voor de login |
| `GOOGLE_CLIENT_ID` | inloggen met Google |
| `OWNER_EMAILS` | wie `/admin` mag openen |
| `ANTHROPIC_API_KEY` | sleutel voor de AI-chef |
| `CHEF_DAILY_LIMIT`, `CHEF_MONTHLY_LIMIT` | optioneel, hoeveel AI-vragen per persoon |
| `GITHUB_FEEDBACK_TOKEN`, `GITHUB_FEEDBACK_REPO` | optioneel, feedback uit de app wordt een GitHub-issue |

Foto en naam bij feedback blijven in Chef (`/admin`). Ze gaan alleen naar GitHub met `FEEDBACK_PHOTOS_TO_GITHUB=1` en een privé repo.

Op de iPhone: open de site in Safari, Deel, Zet op beginscherm. Dan opent hij als app.
