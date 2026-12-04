// Prepara i dati che dipendono dai file (versioni per la cache, sagome dei modelli, pagina della storia 3D).
// Parte da solo prima di `npm run dev` e `npm run build`. Scrive src/data/generated.json e public/assets/story/index.html.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public', 'assets');
const digest = (...parts) => { const h = crypto.createHash('sha256'); parts.forEach(p => h.update(p)); return h.digest('hex').slice(0, 12); };
async function files(dir) {
  const out = [];
  for (const e of await fs.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...await files(p)); else out.push(p);
  }
  return out.sort();
}

const palette = JSON.parse(await fs.readFile(path.join(root, 'src/data/palette.json'), 'utf8'));
const themeCss = ':root{' + Object.entries(palette).map(([k, v]) => '--imprint-' + k + ':' + v).join(';') + '}';

// fotogrammi di riserva: versione e sagoma cliccabile di ogni modello
const frameVersions = {}, frameShapes = {};
const frameDir = path.join(pub, 'model-frames');
for (const name of (await fs.readdir(frameDir)).filter(n => n.endsWith('.json')).sort()) {
  const stem = name.slice(0, -5), bytes = await fs.readFile(path.join(frameDir, name));
  frameShapes[stem] = JSON.parse(bytes).hitShape;
  frameVersions[stem] = digest(bytes, await fs.readFile(path.join(frameDir, stem + '.webp')));
}

// nuvolette del catalogo
const bubbles = {};
for (const name of ['maglia', 'borraccia', 'notebook', 'scatola', 'tazza', 'sticker']) {
  bubbles[name] = 'assets/catalog/bubbles/' + name + '.svg?v=' + digest(await fs.readFile(path.join(pub, 'catalog/bubbles', name + '.svg')));
}

// mappa del globo "Dove siamo" (tools/globo/crea-mappa.mjs)
const globoVersion = digest(await fs.readFile(path.join(pub, 'globo', 'terre.png')));

// script della pagina (cache)
const js = {};
for (const name of (await fs.readdir(path.join(pub, 'js'))).filter(n => n.endsWith('.js'))) {
  js[name.slice(0, -3)] = digest(await fs.readFile(path.join(pub, 'js', name)));
}

// storia 3D "Come lavoriamo": pagina nell'iframe, con la palette e la versione dei file
const storyDir = path.join(pub, 'story'), template = await fs.readFile(path.join(root, 'src/story/index.template.html'), 'utf8');
const storyParts = [Buffer.from(JSON.stringify(palette)), Buffer.from(template)];
for (const f of await files(storyDir)) if (path.basename(f) !== 'index.html') { storyParts.push(Buffer.from(path.relative(storyDir, f))); storyParts.push(await fs.readFile(f)); }
const storyVersion = digest(...storyParts);
await fs.writeFile(path.join(storyDir, 'index.html'), template.split('__STORY_VERSION__').join(storyVersion).split('__IMPRINT_THEME_CSS__').join(themeCss));

// suono dello strappo: incorporato nella pagina (49 KB) come nel prototipo
const paperAudio = 'data:audio/mpeg;base64,' + (await fs.readFile(path.join(root, 'src/build-assets/paper-rip-sync.mp3'))).toString('base64');

await fs.writeFile(path.join(root, 'src/data/generated.json'), JSON.stringify({ themeCss, frameVersions, frameShapes, bubbles, js, storyVersion, globoVersion, paperAudio }));
console.log('IMPRINT: dati preparati (' + Object.keys(frameVersions).length + ' modelli, storia ' + storyVersion + ').');
