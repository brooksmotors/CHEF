# Ons receptenboek

Privé receptenboek voor Renk en Imme: eten en drankjes, eigen creaties en gerechten van reizen.

- **Recepten**: plak een recept of een link, spreek het in of maak een foto van een kookboek. De AI zet het netjes in het boek. Zelf invullen kan ook (alles bewaart vanzelf). Zoeken op naam, land of ingrediënt, filteren op eten, drinken, favorieten en plek.
- **Link plakken**: de app leest het recept van de pagina (schema.org JSON-LD) en neemt de foto mee. Werkt ook zonder AI-sleutel.
- **Kookmodus**: één stap per scherm, groot leesbaar, vegen of tikken. Het scherm blijft aan. Tijden in een stap ("bak 8 minuten") worden timers.
- **Kooklog**: na het koken sterren en een notitie voor de volgende keer. Het recept toont hoe vaak en wanneer het gemaakt is.
- **Boodschappen**: recept op de lijst (omgerekend naar het aantal personen, zonder wat je al in huis hebt), per gangpad, dubbele dingen opgeteld. Afvinken, vegen om weg te halen, delen. De andere telefoon ziet wijzigingen direct.
- **Chef**: "Ik wil vanavond X maken" geeft de bereiding plus knoppen voor boodschappen en bewaren. Het antwoord verschijnt terwijl het geschreven wordt. Kent jullie eigen recepten en de notitie "Over ons" (allergieën, voorkeuren). Een foto meesturen kan (koelkast, menukaart).
- **Foto's**: elke upload wordt in de browser verkleind, op de server rechtgezet, als WebP opgeslagen (max 1600 px) plus een thumbnail.
- **Offline**: recepten, foto's en de boodschappenlijst blijven leesbaar zonder verbinding. Wijzigen kan alleen online.

Stack: Node 22, Express, SQLite (better-sqlite3), sharp, Anthropic SDK. Geen build-stap, geen framework.

```
server.js            routes
lib/                 db, login, foto's, AI-chef, import van links, live updates
public/app.js        router, login, live updates
public/js/           core (helpers), ui (sheets, menu's), motion (veren en gebaren), timers
public/js/views/     recepten, recept, kookmodus, chef, boodschappen
public/sw.js         offline
test/                node --test
```

## Lokaal draaien

```bash
npm install
ACCOUNTS="Renk|renk@voorbeeld.nl|test;Imme|imme@voorbeeld.nl|test" AI_MOCK=1 npm run dev
npm test
```

`AI_MOCK=1` geeft voorbeeldantwoorden zonder API-sleutel.

## Railway

1. New service → GitHub repo → deze repo.
2. Add volume, mount path `/data`.
3. Variables:

| Variabele | Waarde |
|---|---|
| `DATA_DIR` | `/data` |
| `ACCOUNTS` | `Renk|email|wachtwoord;Imme|email|wachtwoord` |
| `SESSION_SECRET` | lange willekeurige tekst (bijv. `openssl rand -hex 32`) |
| `ANTHROPIC_API_KEY` | sleutel voor de AI-chef |
| `NODE_ENV` | `production` |
| `CLAUDE_MODEL` | optioneel, standaard `claude-opus-5-5` |

4. Settings → Networking → Generate domain (of eigen domein).

Iemand uit `ACCOUNTS` halen sluit die persoon direct buiten.

Op de iPhone: open de site in Safari, Deel → Zet op beginscherm. Dan opent hij als app.
