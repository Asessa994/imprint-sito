"""Migrazione una tantum dal prototipo (tear-demo/) al progetto Astro (sito-astro/).
Copia asset, stili e script, e divide index.template.html in componenti Astro.
Rieseguirlo sovrascrive i file generati (non tocca Base.astro, Contact.astro, contatti, API).
Uso, dalla cartella sito-astro:  python tools/migra-da-prototipo.py"""
import re, shutil, json
from pathlib import Path

astro = Path(__file__).resolve().parent.parent
proto = astro.parent / 'tear-demo'
A = proto / 'assets'
pub = astro / 'public' / 'assets'
src = astro / 'src'


def copytree(a, b, skip=lambda p: False):
    for f in a.rglob('*'):
        if f.is_file() and not skip(f):
            t = b / f.relative_to(a)
            t.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(f, t)


def is_doc(f):
    return f.suffix.lower() == '.md'


# ---------------- asset pubblici ----------------
copytree(A / 'models', pub / 'models', lambda f: f.name == 'quack.mp3')
copytree(A / 'model-frames', pub / 'model-frames')
copytree(A / 'catalog' / 'previews', pub / 'catalog' / 'previews')
copytree(A / 'catalog' / 'tunnel', pub / 'catalog' / 'tunnel')
for name in ['maglia', 'borraccia', 'notebook', 'scatola', 'tazza', 'sticker']:
    (pub / 'catalog' / 'bubbles').mkdir(parents=True, exist_ok=True)
    shutil.copyfile(A / 'catalog' / 'bubbles' / f'{name}.svg', pub / 'catalog' / 'bubbles' / f'{name}.svg')
copytree(A / 'social' / 'photos', pub / 'social' / 'photos', is_doc)
copytree(A / 'social' / 'previews', pub / 'social' / 'previews', is_doc)
copytree(A / 'story', pub / 'story', lambda f: is_doc(f) or f.name == 'index.html')
(pub / 'founders').mkdir(parents=True, exist_ok=True)
for f in (A / 'founders').glob('*-sticker.png'):
    shutil.copyfile(f, pub / 'founders' / f.name)
(pub / 'intro').mkdir(parents=True, exist_ok=True)
for n in ['imprint-intero.png', 'imprint-strappato.png']:
    shutil.copyfile(A / n, pub / 'intro' / n)
(pub / 'fonts').mkdir(parents=True, exist_ok=True)
for n in ['inter-tight.woff2', 'OFL.txt']:
    shutil.copyfile(astro.parent / 'fonts' / n, pub / 'fonts' / n)

# ---------------- dati di build ----------------
data = src / 'data'; data.mkdir(parents=True, exist_ok=True)
for a, b in [('palette.json', 'palette.json'), ('layout-defaults.json', 'layout-defaults.json'),
             ('brain-framing.json', 'brain-framing.json'), ('plate-framing.json', 'plate-framing.json'),
             ('social/links.json', 'social.json')]:
    shutil.copyfile(A / a, data / b)
(src / 'story').mkdir(parents=True, exist_ok=True)
shutil.copyfile(A / 'story' / 'index.html', src / 'story' / 'index.template.html')
(src / 'build-assets').mkdir(parents=True, exist_ok=True)
shutil.copyfile(A / 'audio' / 'paper-rip-sync.mp3', src / 'build-assets' / 'paper-rip-sync.mp3')

# ---------------- stili ----------------
styles = src / 'styles'; styles.mkdir(parents=True, exist_ok=True)
for n in ['style.css', 'about.css', 'catalog.css', 'tunnel.css', 'method.css', 'social.css']:
    css = (proto / n).read_text(encoding='utf-8')
    css = css.replace('url("assets/fonts/', 'url("/assets/fonts/')
    (styles / n).write_text(css, encoding='utf-8')

# ---------------- script (classici, nell'ordine originale) ----------------
js = pub / 'js'; js.mkdir(parents=True, exist_ok=True)
for n in ['model-fallback', 'paper-pages', 'brain-framing', 'hero-gadgets', 'hero-plate', 'layout-panel',
          'about-sticker', 'tear', 'about', 'catalog', 'tunnel', 'method', 'social']:
    shutil.copyfile(proto / f'{n}.js', js / f'{n}.js')
runtime = (proto / 'vendor' / 'model-viewer-3.5.0.min.js').read_text(encoding='utf-8')
(js / 'model-viewer.js').write_text(
    '/* model-viewer 3.5.0 (Apache-2.0, vedi model-viewer-LICENSE.txt): caricato solo se il browser ha WebGL 2 */\n'
    'if(window.IMPRINT_HAS_3D){\n' + runtime + '\n}\n', encoding='utf-8')
shutil.copyfile(proto / 'vendor' / 'model-viewer-LICENSE.txt', js / 'model-viewer-LICENSE.txt')

# ---------------- componenti dal markup ----------------
html = (proto / 'index.template.html').read_text(encoding='utf-8')
rep = [
    (r'src="__MODEL_([A-Z]+)__"', lambda m: f'src="assets/models/{m.group(1).lower()}.glb"'),
    (r'src="__PLATE_POSTER__"', lambda m: 'src={site.platePoster}'),
    (r'src="__INTACT_IMAGE__"', lambda m: 'src="assets/intro/imprint-intero.png"'),
    (r'src="__TORN_IMAGE__"', lambda m: 'src="assets/intro/imprint-strappato.png"'),
    (r'src="__PAPER_AUDIO__"', lambda m: 'src={site.paperAudio}'),
    (r'<audio id="duck-sound"[^>]*></audio>\n', lambda m: ''),
    (r'href="__SOCIAL_([A-Z]+)_URL__"', lambda m: f'href={{site.social.{m.group(1).lower()}}}'),
    (r'src="assets/catalog/bubbles/([a-z]+)\.svg"', lambda m: f'src={{site.bubbles.{m.group(1)}}}'),
    (r'data-src="assets/story/index\.html"', lambda m: 'data-src={site.storySrc}'),
]
for pattern, fn in rep:
    html = re.sub(pattern, fn, html)
assert '__' not in re.sub(r'__TEAR_(CSS|JS)__|__MODEL_VIEWER_RUNTIME__|__IMPRINT_THEME_COLOR__', '', html), \
    re.findall(r'__[A-Z_]+__', html)

plates = html.split('<div class="page-plates">\n', 1)[1].split('\n</div>\n<div class="paper-layer"', 1)[0]
intro = '<main id="stage"' + html.split('<main id="stage"', 1)[1].split('</main>', 1)[0] + '</main>'
head = '---\n// Generato da tools/migra-da-prototipo.py: le modifiche manuali vanno fatte qui, non nel prototipo.\nimport { site } from \'../lib/site\';\n---\n'
comp = src / 'components'; comp.mkdir(parents=True, exist_ok=True)
names = {'entry': 'Entry', 'about': 'About', 'products': 'Products', 'method': 'Method', 'social': 'Social'}
for part in re.findall(r'  <section data-page="(\w+)".*?</section>', plates, re.S):
    pass
for m in re.finditer(r'  (<section data-page="(\w+)".*?</section>)', plates, re.S):
    body = m.group(1)
    uses = 'site.' in body
    (comp / f'{names[m.group(2)]}.astro').write_text((head if uses else '') + body + '\n', encoding='utf-8')
(comp / 'Intro.astro').write_text(head + intro + '\n', encoding='utf-8')
print('migrazione completata:', sorted(p.name for p in comp.glob('*.astro')))
