// Dati del sito disponibili a tutti i componenti (calcolati quando la pagina viene generata).
import palette from '../data/palette.json';
import layoutDefaults from '../data/layout-defaults.json';
import brainFraming from '../data/brain-framing.json';
import plateFraming from '../data/plate-framing.json';
import social from '../data/social.json';
import contatti from '../data/contatti.json';
import generated from '../data/generated.json';

// --- posizioni pubblicate dei gadget dell'intro ---
const GADGETS = ['cervello', 'borraccia', 'notebook', 'scatola', 'gatto', 'portatarga'] as const;
const KEYS = ['x', 'y', 'size', 'angle', 'layer'] as const;
type Item = Record<(typeof KEYS)[number], number>;
const layout: { version: 1; desktop: Record<string, Item>; mobile: Record<string, Item> } = { version: 1, desktop: {}, mobile: {} };
for (const profile of ['desktop', 'mobile'] as const) {
  for (const name of GADGETS) {
    const source = (layoutDefaults as any)[profile]?.[name];
    const item = {} as Item;
    for (const key of KEYS) {
      const value = source?.[key];
      if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`Posizione non valida: ${profile}/${name}/${key}`);
      item[key] = value;
    }
    layout[profile][name] = item;
  }
}

// --- profili social (solo indirizzi https di Instagram/TikTok) ---
for (const [name, host] of [['instagram', 'instagram.com'], ['tiktok', 'tiktok.com']] as const) {
  const url = new URL((social as any)[name]);
  if (url.protocol !== 'https:' || ![host, 'www.' + host].includes(url.hostname)) throw new Error('Profilo social non valido: ' + name);
}

// --- contatti ---
const whatsapp = String(contatti.whatsapp || '').replace(/\D/g, '');
if (whatsapp && (whatsapp.length < 10 || whatsapp.length > 15)) throw new Error('Numero WhatsApp non valido: usa il prefisso internazionale, es. 393331234567');

// JSON dentro <script>: niente "</script" possibile
const json = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c');

const bootScript =
  'window.IMPRINT_BRAIN_FRAMING=' + json(brainFraming) +
  ';window.IMPRINT_FRAME_VERSIONS=' + json(generated.frameVersions) +
  ';window.IMPRINT_LAYOUT_DEFAULTS=' + json(layout) +
  ';window.IMPRINT_MODEL_SHAPES=' + json(generated.frameShapes) +
  ';window.IMPRINT_PALETTE=' + json(palette) +
  ';window.IMPRINT_PLATE_FRAMING=' + json(plateFraming) + ';' +
  // il pannello "Regola gadget" serve solo a chi sistema il sito: in produzione si apre con ?regola
  'window.IMPRINT_LAYOUT_EDITOR=' + (import.meta.env.DEV ? 'true' : "/[?&]regola\\b/.test(location.search)") + ';' +
  "if(!window.IMPRINT_LAYOUT_EDITOR)document.documentElement.setAttribute('data-no-layout-editor','');" +
  "window.IMPRINT_HAS_3D=false;try{var probe=document.createElement('canvas'),gl=probe.getContext('webgl2');window.IMPRINT_HAS_3D=!!gl;if(gl){var release=gl.getExtension('WEBGL_lose_context');if(release)release.loseContext();}}catch(e){}";

const jsUrl = (name: string) => {
  const version = (generated.js as Record<string, string>)[name];
  if (!version) throw new Error('Script mancante: ' + name);
  return '/assets/js/' + name + '.js?v=' + version;
};
// stesso ordine del prototipo: ognuno è un modulo autonomo (function(){...})()
const SCRIPTS = ['model-fallback', 'paper-pages', 'brain-framing', 'hero-gadgets', 'hero-plate', 'layout-panel',
  'about-sticker', 'tear', 'about', 'catalog', 'tunnel', 'method', 'social', 'footer'];

export const site = {
  palette,
  themeCss: generated.themeCss,
  bootScript,
  loader: jsUrl('loader'),
  modelViewer: jsUrl('model-viewer'),
  scripts: SCRIPTS.map(jsUrl),
  platePoster: 'assets/model-frames/portatarga-poster.webp?v=' + generated.frameVersions.portatarga,
  paperAudio: generated.paperAudio,
  storySrc: 'assets/story/?v=' + generated.storyVersion,   // la cartella: Cloudflare serve index.html senza reindirizzare
  bubbles: generated.bubbles as Record<'maglia' | 'borraccia' | 'notebook' | 'scatola' | 'tazza' | 'sticker', string>,
  social: social as { instagram: string; tiktok: string },
  contatti: { ...contatti, whatsapp },
  whatsappUrl: whatsapp ? 'https://wa.me/' + whatsapp + '?text=' + encodeURIComponent(contatti.whatsappMessaggio) : ''
};
