(function () {
  'use strict';
  /* "Come lavoriamo": la scatola segue lo scroll, fotogramma per fotogramma.
     progresso = quanto si è scorso dentro .cl-story (0 quando il racconto arriva in cima allo schermo,
     1 quando la sua fine arriva in fondo allo schermo), limitato tra 0 e 1;
     fotogramma = 1 + round(progresso × 167). Nessuna riproduzione a tempo: fermi lo scroll, si ferma la scatola.
     I fotogrammi si caricano vicino al punto attuale (cache limitata, i più lontani si scartano) e sul canvas
     resta l'ultimo fotogramma pronto finché non arriva quello giusto: niente lampeggi.
     init() restituisce la funzione che toglie tutto: usata anche con la navigazione di Astro (astro:before-swap). */
  // telefoni: cache più piccola (ogni fotogramma pronto occupa memoria); i fotogrammi si decodificano fuori dal thread principale (ImageBitmap)
  var SMALL = matchMedia('(max-width: 700px)').matches;
  var CACHE_MAX = SMALL ? 26 : 36, AHEAD = SMALL ? 12 : 16, BEHIND = SMALL ? 5 : 6;

  function init() {
    var story = document.getElementById('cl-story');
    if (!story) return null;
    var canvas = story.querySelector('.cl-canvas'), ctx = canvas.getContext('2d');
    var steps = Array.prototype.slice.call(story.querySelectorAll('.cl-step'));
    var bar = story.querySelector('.cl-bar');
    var dir = story.dataset.dir, total = Number(story.dataset.frames) || 168;
    var reduced = matchMedia('(prefers-reduced-motion: reduce)');
    var cache = new Map(), target = 1, drawn = 0, heading = 1, frame = 0, near = true, alive = true, activeStep = -1;

    function url(n) { return dir + String(n).padStart(3, '0') + '.webp'; }
    function load(n) {
      if (n < 1 || n > total) return null;
      var entry = cache.get(n);
      if (entry) return entry;
      entry = { bitmap: null, img: null, ready: false, n: n, abort: null };
      cache.set(n, entry);
      var done = function (bitmap, img) {
        if (!alive || cache.get(n) !== entry) { if (bitmap) bitmap.close(); return; }
        entry.bitmap = bitmap; entry.img = img; entry.ready = true; queue();
      };
      // file → ImageBitmap: la decodifica avviene fuori dal thread principale, il disegno sul canvas è immediato
      if (window.createImageBitmap && window.fetch && window.AbortController) {
        entry.abort = new AbortController();
        fetch(url(n), { signal: entry.abort.signal }).then(function (r) { return r.blob(); }).then(function (blob) { return createImageBitmap(blob); })
          .then(function (bitmap) { done(bitmap, null); }, function () { if (cache.get(n) === entry) fallback(entry); });
      } else fallback(entry);
      return entry;
    }
    function fallback(entry) {
      var img = new Image(); entry.img = img; img.decoding = 'async';
      img.onload = function () {
        (img.decode ? img.decode() : Promise.resolve()).catch(function () {}).then(function () {
          if (!alive || cache.get(entry.n) !== entry) return;
          entry.ready = true; queue();
        });
      };
      img.src = url(entry.n);
    }
    // tiene al massimo CACHE_MAX fotogrammi: via i più lontani da quello attuale (mai quello disegnato)
    function trim() {
      if (cache.size <= CACHE_MAX) return;
      var list = Array.from(cache.values()).sort(function (a, b) { return Math.abs(b.n - target) - Math.abs(a.n - target); });
      for (var i = 0; i < list.length && cache.size > CACHE_MAX; i++) {
        if (list[i].n === drawn) continue;
        drop(list[i]); cache.delete(list[i].n);
      }
    }
    function drop(e) {
      if (e.abort) e.abort.abort();
      if (e.img) { e.img.onload = null; e.img.removeAttribute('src'); }
      if (e.bitmap) { e.bitmap.close(); e.bitmap = null; }
    }
    function preload() {
      load(target);
      var ahead = heading >= 0 ? AHEAD : BEHIND, behind = heading >= 0 ? BEHIND : AHEAD;
      for (var d = 1; d <= Math.max(ahead, behind); d++) {
        if (d <= ahead) load(target + d * (heading >= 0 ? 1 : -1));
        if (d <= behind) load(target - d * (heading >= 0 ? 1 : -1));
      }
      trim();
    }
    function draw(entry) {
      if (!entry || entry.n === drawn) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(entry.bitmap || entry.img, 0, 0, canvas.width, canvas.height);
      drawn = entry.n; story.dataset.frame = String(drawn);
    }
    function paint() {
      var entry = cache.get(target);
      if (entry && entry.ready) { draw(entry); return; }
      // il fotogramma giusto non è ancora pronto: il più vicino già pronto, se è più vicino di quello a schermo
      var best = null;
      cache.forEach(function (e) {
        if (e.ready && (!best || Math.abs(e.n - target) < Math.abs(best.n - target))) best = e;
      });
      if (best && (!drawn || Math.abs(best.n - target) < Math.abs(drawn - target))) draw(best);
    }

    function progress() {
      var rect = story.getBoundingClientRect(), span = story.offsetHeight - innerHeight;
      return span > 0 ? Math.max(0, Math.min(1, -rect.top / span)) : 1;
    }
    function update() {
      frame = 0;
      if (!alive) return;
      if (reduced.matches) { setStep(steps.length - 1); return; }   // movimento ridotto: poster e lista completa (CSS)
      var p = progress(), next = 1 + Math.round(p * (total - 1));
      if (next !== target) heading = next > target ? 1 : -1;
      target = next;
      if (bar) bar.style.setProperty('--p', p.toFixed(4));
      var s = 0;
      steps.forEach(function (el, i) { if (target >= Number(el.dataset.from)) s = i; });
      setStep(s);
      if (near) preload();
      paint();
    }
    function setStep(i) {
      if (i === activeStep) return;
      activeStep = i;
      steps.forEach(function (el, k) { el.dataset.active = String(k === i); });
    }
    function queue() { if (!frame && alive) frame = requestAnimationFrame(update); }

    // lavora solo quando il racconto è vicino allo schermo
    var io = new IntersectionObserver(function (changes) { near = changes[0].isIntersecting; if (near) queue(); }, { rootMargin: '100% 0px' });
    io.observe(story);
    addEventListener('scroll', queue, { passive: true });
    addEventListener('resize', queue);
    reduced.addEventListener('change', queue);
    if (!reduced.matches) load(1);
    queue();

    return function destroy() {
      alive = false;
      cancelAnimationFrame(frame);
      io.disconnect();
      removeEventListener('scroll', queue);
      removeEventListener('resize', queue);
      reduced.removeEventListener('change', queue);
      cache.forEach(drop);
      cache.clear();
    };
  }

  // avvio e pulizia: pagina normale, oppure navigazione di Astro (se un giorno si attiva il ClientRouter)
  var destroy = null;
  function start() { if (destroy) destroy(); destroy = init(); }
  function stop() { if (destroy) { destroy(); destroy = null; } }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  document.addEventListener('astro:page-load', start);
  document.addEventListener('astro:before-swap', stop);
  // uscendo dalla pagina senza bfcache si libera la memoria; tornando con il tasto Indietro si riparte
  addEventListener('pagehide', function (event) { if (!event.persisted) stop(); });
  addEventListener('pageshow', function (event) { if (event.persisted && !destroy) start(); });
})();
