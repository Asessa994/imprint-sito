# IMPRINT — sito in Astro su Cloudflare

Questa cartella è il **sito vero**. La cartella `../tear-demo` è il prototipo da cui è stato convertito: resta come archivio, **le modifiche si fanno qui**.

- **Astro 7** genera le pagine statiche (home, `/chi-siamo`, `/come-lavoriamo`, `/prova-il-tuo-logo`, `/contattaci`, `/privacy`, `404`).
- **Cloudflare Workers** ospita il sito come file statici (nessuna funzione lato server).
- **Dove siamo** (`src/components/Dove.astro`, penultimo foglio): globo in WebGL con i continenti come adesivi; quando gira, i bordi e le punte dei continenti si sollevano e ricadono. Passando sul punto (su telefono: toccandolo) spunta un cartello di legno con l’indirizzo; cliccandolo (o con un secondo tocco) si aprono le indicazioni su Google Maps. Punto, indirizzo e link si cambiano in `src/data/dove-siamo.json`, i colori in `src/data/palette.json` (`dove-mare`, `dove-terra`, `dove-carta`). La mappa `public/assets/globo/terre.png` si rigenera con `node tools/globo/crea-mappa.mjs` dai contorni Natural Earth (dominio pubblico) in `tools/globo/land-50m.json`.
- **Menu e barra in alto** (`src/components/Menu.astro`, `src/styles/menu.css`, `public/assets/js/menu.js`): dopo lo strappo compaiono il pulsante del menu e “Contattaci”; scorrendo salgono in alto e a sinistra si attacca il logo adesivo (cliccandolo si torna all’inizio; dalle pagine interne la home si apre con l’adesivo già strappato). Il menu a tutto schermo ha il logo grande a sinistra e le voci a destra; passando il mouse su una voce spunta un modello 3D. Voci, pagine e modelli si cambiano in `src/data/menu.json`, i colori in `palette.json` (`menu`, `menu-text`). Pagine fatte: **Prova il tuo logo** (`src/pages/prova-il-tuo-logo.astro`, layout `src/layouts/Page.astro`): 7 prodotti 3D a ventaglio in ordine di grandezza con la maglia al centro (penna, astuccio, borsetta, maglia, borraccia, tazza, portachiavi); cliccandone uno gira su se stesso, va a sinistra e a destra si sceglie il colore e si carica il proprio logo (anteprima solo nel browser). Prodotti, testi e colori in `src/data/prova-logo.json`. **Contattaci** (`src/pages/contattaci.astro`): scritta enorme, poi il quaderno IMPRINT 3D chiuso (`quaderno.glb`, da `tools/modelli/prepara-quaderno.py`); passando il mouse compare “Apri” e si socchiude, al clic si apre e sulla pagina c’è il modulo; dopo l’invio si richiude (modulo di prova: non invia ancora). **Chi siamo** (`src/pages/chi-siamo.astro`): poster con “Ci mettiamo la faccia.” e i volti adesivi di Francesco ed Enrico, strappo di carta, collage di foto del laboratorio (una foto è ancora un segnaposto: si cambia in `src/data/chi-siamo.json`) e timbro IMPRINT con l’adesivo “Raccontaci la tua idea.”. **Come lavoriamo** (`src/pages/come-lavoriamo.astro`): si apre con un banco di lavoro visto dall’alto (bozza, foto, campioni di colore, post-it e lista) e il titolo “Ok, facciamolo.”; poi la scatola IMPRINT passa dal disegno alla stampa fotogramma per fotogramma seguendo lo scroll (168 WebP in `public/assets/come-lavoriamo/frames/`, testi in `src/data/come-lavoriamo.json`).
- Il **footer** (ultimo foglio della home, `src/components/Footer.astro`, `public/assets/js/footer.js`): a sinistra il globo di “Dove siamo”, che scorrendo verso la fine si stacca dalla sua pagina, gira su se stesso, si ingrandisce e si posa qui girato sulla sede; dietro a tutto, come sfondo, l’insegna neon “Fa’e press” che si accende entrando nello schermo e ogni tanto sfarfalla; a destra le voci del menu, identiche a quelle del menu (`src/components/MenuVoci.astro`), e in basso gli adesivi di Instagram, TikTok e WhatsApp (WhatsApp porta a /contattaci finché in `src/data/contatti.json` non c’è il numero). L’insegna è fatta come un neon a LED flex (tubi in silicone lattiginoso su un’unica lastra di plexiglas con gli angoli arrotondati, nello stile del modello CC0 “Neon Sign Cherry” di plaggy.net); le due immagini si rigenerano con `blender --background ../neon.blend --python tools/render-neon-led.py -- public/assets/footer "#071b2e"`.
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
| `src/components/*.astro` | Una sezione per file: Intro, About, Products, Method, Social, Dove, Footer; Menu è la barra in alto con il menu |
| `src/styles/*.css` | Stili di ogni sezione (`pages.css` per regole generali e pagine semplici) |
| `public/assets/js/*.js` | Animazioni (strappo, gadget, tunnel, storia, social, globo, menu) |
| `public/assets/` | Modelli 3D, fotogrammi di riserva, adesivi, foto, font, storia 3D |
| `src/data/` | Palette, posizioni dei gadget, profili social, contatti, punto sul globo, voci del menu |
| `public/_headers` | Cache e intestazioni di sicurezza su Cloudflare |

**Posizioni dei gadget dell’intro:** in sviluppo il pannello “Regola gadget” è sempre visibile; sul sito pubblicato si apre aggiungendo `?regola` all’indirizzo. “Esporta posizioni” scarica il JSON: sostituitelo a `src/data/layout-defaults.json` per pubblicarlo.

`tools/migra-da-prototipo.py` è lo script usato per la conversione: **non rieseguirlo** dopo aver modificato i componenti, perché li sovrascrive.
