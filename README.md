# IMPRINT — sito in Astro su Cloudflare

Questa cartella è il **sito vero**. La cartella `../tear-demo` è il prototipo da cui è stato convertito: resta come archivio, **le modifiche si fanno qui**.

- **Astro 7** genera le pagine statiche (home, `/privacy`, `404`).
- **Cloudflare Workers** ospita il sito come file statici (nessuna funzione lato server).
- Il **footer** (ultimo foglio della home, `src/components/Footer.astro`) mostra l’insegna neon “Fa’e press” che si accende quando arriva nello schermo, con sotto “Lavori in corso”. Le due immagini (accesa/spenta) si rigenerano con `tools/render-neon-footer.py` partendo da `../neon.blend`.
- **Telefono e desktop**: ogni sezione ha regole dedicate per schermi stretti (≤ 600 px e ≤ 900 px); i gadget dell’intro hanno posizioni separate desktop/mobile.

## Comandi (dalla cartella `sito-astro`)

| Comando | Cosa fa |
| --- | --- |
| `npm install` | Installa Astro, l’adattatore Cloudflare e Wrangler (la prima volta) |
| `npm run dev` | Sito in sviluppo su http://localhost:4321 con aggiornamento automatico |
| `npm run build` | Genera il sito in `dist/` |
| `npm run preview` | Build e prova locale nel runtime di Cloudflare (http://localhost:8787) |
| `npm run deploy` | Build e pubblicazione su Cloudflare (serve aver fatto `npx wrangler login`) |

`npm run dev` e `npm run build` eseguono prima `scripts/prepare.mjs`, che calcola le versioni dei file per la cache e prepara la pagina della storia 3D.

## Da completare prima di andare online

1. **Footer**: per ora “Lavori in corso”. I dati di contatto sono pronti in `src/data/contatti.json` (WhatsApp, email, telefono, città, Partita IVA) se si vorranno aggiungere.
2. **Privacy**: `src/pages/privacy.astro` è una bozza; le parti evidenziate in giallo vanno completate e fatte verificare.
3. **Dominio**: quando lo avete, impostate la variabile di build `SITE_URL` (es. `https://www.imprint.it`) per link canonici e anteprime social.

## Pubblicare su Cloudflare

**Da questo computer:** `npx wrangler login` (una volta), poi `npm run deploy`. Il sito risponde su `imprint-sito.<vostro-account>.workers.dev`; il dominio si collega da Workers → imprint-sito → Domini.

**Da GitHub (consigliato):** il repository è **questa cartella** (`sito-astro`), non tutta `imprint`. Poi in Cloudflare → Workers & Pages → Crea → Importa repository, con
- cartella principale: lasciare vuoto (`/`)
- comando di build: `npm run build`
- comando di deploy: `npx wrangler deploy`

Ogni push pubblica una nuova versione.

## Dove sono le cose

| Percorso | Contenuto |
| --- | --- |
| `src/pages/index.astro` | Home: ordine delle sezioni (= ordine dei fogli strappati) |
| `src/components/*.astro` | Una sezione per file: Intro, About, Products, Method, Social, Footer |
| `src/styles/*.css` | Stili di ogni sezione (`pages.css` per regole generali e pagine semplici) |
| `public/assets/js/*.js` | Animazioni (strappo, gadget, tunnel, storia, social) |
| `public/assets/` | Modelli 3D, fotogrammi di riserva, adesivi, foto, font, storia 3D |
| `src/data/` | Palette, posizioni dei gadget, profili social, contatti |
| `public/_headers` | Cache e intestazioni di sicurezza su Cloudflare |

**Posizioni dei gadget dell’intro:** in sviluppo il pannello “Regola gadget” è sempre visibile; sul sito pubblicato si apre aggiungendo `?regola` all’indirizzo. “Esporta posizioni” scarica il JSON: sostituitelo a `src/data/layout-defaults.json` per pubblicarlo.

`tools/migra-da-prototipo.py` è lo script usato per la conversione: **non rieseguirlo** dopo aver modificato i componenti, perché li sovrascrive.
