(function () {
  'use strict';
  function clamp(n) { return Math.max(0, Math.min(1, n)); }
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- Insegna neon: si accende (con lo sfarfallio) quando entra nello schermo, si spegne quando esce;
     mentre è accesa ogni tanto tremola, come un neon vero. ---------- */
  var neon = document.getElementById('footer-neon');
  if (neon) {
    var litTimer = 0, flickerTimer = 0;
    function scheduleFlicker() {
      clearTimeout(flickerTimer);
      if (reduced.matches) return;
      flickerTimer = setTimeout(function () {
        if (neon.dataset.state !== 'lit') return;
        neon.removeAttribute('data-flicker'); void neon.offsetWidth;
        neon.dataset.flicker = Math.random() < .6 ? 'a' : 'b';
        setTimeout(function () { neon.removeAttribute('data-flicker'); scheduleFlicker(); }, 1200);
      }, 4500 + Math.random() * 8000);
    }
    function turnOn() {
      if (neon.dataset.state === 'on' || neon.dataset.state === 'lit') return;
      neon.dataset.state = 'on';
      clearTimeout(litTimer);
      litTimer = setTimeout(function () { neon.dataset.state = 'lit'; scheduleFlicker(); }, reduced.matches ? 0 : 1750);
    }
    function turnOff() { clearTimeout(litTimer); clearTimeout(flickerTimer); neon.removeAttribute('data-flicker'); neon.dataset.state = 'off'; }
    if (!('IntersectionObserver' in window)) turnOn();
    else new IntersectionObserver(function (changes) {
      changes.forEach(function (change) {
        if (change.intersectionRatio >= .45) turnOn();
        else if (!change.isIntersecting) turnOff();
      });
    }, { threshold: [0, .45] }).observe(neon);
  }

  /* ---------- Il globo di "Dove siamo" va nel footer ----------
     Quando il globo arriva a metà schermo, scorrendo ancora si stacca dalla sua pagina (resta un segnaposto vuoto),
     passa in uno strato fisso sopra i fogli e, fino alla fine del sito, scivola verso il posto nel footer
     (#footer-globe) ingrandendosi e girando su se stesso; arriva girato sulla sede (globo.js, ImprintGlobe.travel). Tornando su fa il percorso al contrario e rientra nella sua pagina.
     Il globo viene solo spostato e scalato (transform): il canvas resta della misura finale e non si ridisegna storto. */
  var globe = document.getElementById('dove-globe');
  var slot = document.getElementById('footer-globe');
  var sheets = document.querySelector('.page-plates');
  if (!globe || !slot || !sheets) return;
  var layer = document.createElement('div'); layer.className = 'globe-travel'; layer.setAttribute('aria-hidden', 'true');
  document.body.appendChild(layer);
  var place = null, frame = 0;

  function lift() {
    if (place) return;
    place = document.createElement('div');
    place.className = 'dove-globe dove-globe-place';
    place.setAttribute('aria-hidden', 'true');
    globe.parentNode.insertBefore(place, globe);
    layer.appendChild(globe);
  }
  function land() {
    if (!place) return;
    place.parentNode.insertBefore(globe, place); place.remove(); place = null;
    globe.style.removeProperty('width'); globe.style.removeProperty('height'); globe.style.removeProperty('transform');
    globe.style.removeProperty('--pin-scale');
  }
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }

  function update() {
    frame = 0;
    var ready = sheets.dataset.ready === 'true' && globe.dataset.state !== 'fallback';
    var api = window.ImprintGlobe;
    if (!ready) { land(); if (api) api.travel(null); return; }
    var anchor = (place || globe).getBoundingClientRect();
    var vh = window.innerHeight, y = window.scrollY;
    var start = y + anchor.top + anchor.height / 2 - vh / 2;               // globo a metà schermo
    var end = document.documentElement.scrollHeight - vh;                 // fine del sito
    if (end - start < vh * .5 || y <= start + .5) { land(); if (api) api.travel(null); return; }
    var t = clamp((y - start) / (end - start));
    if (reduced.matches) { if (t < .85) { land(); if (api) api.travel(null); return; } t = 1; }   // niente viaggio: compare già al suo posto
    lift();
    // dove sarà il posto nel footer a fine pagina (il footer scorre 1:1): il globo punta lì, senza scendere e risalire
    var e = ease(t), r = slot.getBoundingClientRect(), to = { left: r.left, top: r.top - (end - y), width: r.width };
    // gira su se stesso mentre scende e arriva girato sulla sede; arrivato, torna libero (si può trascinare)
    if (api) api.travel(t < 1 && !reduced.matches ? e : null);
    var from = { left: anchor.left, top: vh / 2 - anchor.height / 2, width: anchor.width };   // fermo dove si è staccato
    var size = from.width + (to.width - from.width) * e;
    var left = from.left + (to.left - from.left) * e, top = from.top + (to.top - from.top) * e;
    globe.style.width = to.width + 'px'; globe.style.height = to.width + 'px';
    globe.style.transform = 'translate3d(' + left.toFixed(1) + 'px,' + top.toFixed(1) + 'px,0) scale(' + (size / to.width).toFixed(4) + ')';
    globe.style.setProperty('--pin-scale', (to.width / size).toFixed(4));   // il segnaposto resta della sua misura
  }
  function queue() { if (!frame) frame = requestAnimationFrame(update); }
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  new MutationObserver(queue).observe(sheets, { attributes: true, attributeFilter: ['data-ready'] });
  reduced.addEventListener('change', queue);
  queue();
})();
