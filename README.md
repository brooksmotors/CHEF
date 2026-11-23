# Ons receptenboek

Privé receptenboek voor Renk en Imme: eten en drankjes, eigen creaties en gerechten van reizen.

- **Recepten**: plakken, inspreken of een foto van een kookboek maken → de AI zet het netjes in het boek. Of zelf invullen (alles bewaart vanzelf).
- **Foto's**: elke upload wordt rechtgezet, verkleind (max 1600 px) en als WebP opgeslagen, plus een thumbnail.
- **Boodschappen**: recept → lijst (met aantal personen omgerekend), samengevoegd per gangpad, afvinken, delen.
- **Chef**: "Ik wil vanavond X maken" → boodschappenlijst + bereiding, met knoppen om beide te bewaren. Kent jullie eigen recepten.

Stack: Node 22, Express, SQLite (better-sqlite3), sharp, Anthropic SDK. Geen build-stap.

## Lokaal draaien

```bash
npm install
ACCOUNTS="Renk|renk@voorbeeld.nl|test;Imme|imme@voorbeeld.nl|test" AI_MOCK=1 npm run dev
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
