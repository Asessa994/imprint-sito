(function () {
  'use strict';
  /* Contatore di caricamento dell'intro (0 → 100).
     Segue il caricamento vero: immagini dell'adesivo, modelli 3D dei gadget, targa e font.
     tear.js chiama ImprintLoader.finish() quando tutto è pronto: il numero arriva a 100, sale e sparisce,
     e la promessa si risolve a metà uscita, così l'adesivo comincia ad arrivare mentre il contatore se ne va. */
  var box = document.getElementById('intro-loader');
  var api = window.ImprintLoader = { finish: function () { return Promise.resolve(); }, fail: function () {} };
  if (!box) return;
  var out = document.getElementById('intro-loader-count'), errorText = document.getElementById('intro-loader-error');
  var stage = document.getElementById('stage');
  var reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // ritorno alla home dal logo (adesivo già strappato): niente contatore, si aspetta solo che sia tutto pronto
  var quiet = false;
  try { quiet = sessionStorage.getItem('imprint-home') === 'strappato'; } catch (e) {}
  if (quiet) { out.style.visibility = 'hidden'; reduce = true; }
  var shown = 0, target = 0, start = performance.now(), last = start, finishing = false, failed = false, resolveFinish = null;

  function imagesLoaded() {
    var n = 0;
    ['intact-source', 'torn-source'].forEach(function (id) { var i = document.getElementById(id); if (i && i.complete && i.naturalWidth) n++; });
    return n / 2;
  }
  function measure() {
    var models = Math.min(1, (Number(stage && stage.dataset.modelsLoaded) || 0) / 5);
    var plate = document.getElementById('hero-plate');
    var plateReady = plate && plate.dataset.modelReady === 'true' ? 1 : 0;
    var fonts = document.fonts && document.fonts.status === 'loaded' ? 1 : 0;
    return .15 * imagesLoaded() + .65 * models + .12 * plateReady + .08 * fonts;
  }
  function show(value) {
    var n = String(Math.min(100, Math.floor(value * 100)));
    if (out.textContent !== n) { out.textContent = n; box.setAttribute('aria-valuenow', n); }
  }
  function leave() {
    show(1);
    if (reduce) { box.hidden = true; resolveFinish(); return; }
    box.classList.add('intro-loader-out');
    setTimeout(resolveFinish, 380);                 // l'adesivo parte mentre il numero esce
    setTimeout(function () { box.hidden = true; }, 760);
  }
  function step(now) {
    if (failed) return;
    var dt = Math.min(.1, (now - last) / 1000); last = now;
    if (!finishing) {
      target = Math.max(target, measure());
      // piccolo avanzamento continuo: il numero non resta fermo mentre i modelli si scaricano (mai oltre 97)
      var goal = Math.min(.97, target + .12 * (1 - Math.exp(-(now - start) / 2500)));
      if (goal > shown) shown += (goal - shown) * Math.min(1, dt * 3);
    } else {
      shown = Math.min(1, shown + dt * 1.6 + (1 - shown) * dt * 5);
    }
    show(shown);
    if (finishing && shown >= 1) { leave(); return; }
    requestAnimationFrame(step);
  }

  api.finish = function () {
    if (!api.done) api.done = new Promise(function (resolve) { resolveFinish = resolve; finishing = true; if (reduce) { shown = 1; } });
    return api.done;
  };
  api.fail = function (message) {
    failed = true;
    if (errorText) { errorText.textContent = message; errorText.hidden = false; }
  };
  requestAnimationFrame(step);
})();
