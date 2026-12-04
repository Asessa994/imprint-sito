(function () {
  'use strict';
  /* Passaggio da una pagina all'altra del sito, come l'apertura del menu:
     al clic un cerchio blu notte cresce dal punto cliccato fino a coprire tutto, poi si cambia pagina;
     la nuova pagina si apre coperta (lo decide subito lo script nel <head>, site.ts → transitionHead)
     e il cerchio si richiude verso lo stesso punto.
     Il cerchio è html::after (stili nel <head>), quindi c'è già al primo disegno della pagina. */
  var root = document.documentElement, KEY = 'imprint-transizione', MS = 620;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  var leaving = false;

  function at(x, y) { root.style.setProperty('--tx', x + 'px'); root.style.setProperty('--ty', y + 'px'); }

  // --- arrivo: il cerchio si richiude ---
  function reveal() {
    if (!root.classList.contains('tr-cover')) return;
    var saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(KEY) || 'null'); sessionStorage.removeItem(KEY); } catch (e) {}
    if (saved) at(saved.x * innerWidth, saved.y * innerHeight);
    root.classList.add('tr-anim'); void root.offsetWidth;
    root.classList.remove('tr-cover');
    setTimeout(function () { if (!leaving) root.classList.remove('tr-anim'); }, MS + 40);
  }
  function whenReady() {
    var done = false;
    function go() { if (done) return; done = true; requestAnimationFrame(function () { requestAnimationFrame(reveal); }); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(go);
    setTimeout(go, 450);                                   // non si aspetta più di così
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', whenReady, { once: true });
  else whenReady();

  // tornando indietro col browser la pagina può riapparire com'era (coperta): si scopre subito
  addEventListener('pageshow', function (event) {
    if (event.persisted) { leaving = false; root.classList.remove('tr-cover', 'tr-anim'); }
  });

  // --- partenza: il cerchio cresce dal clic, poi si cambia pagina ---
  document.addEventListener('click', function (event) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    var link = event.target.closest && event.target.closest('a[href]');
    if (!link || link.target && link.target !== '_self' || link.hasAttribute('download')) return;
    var url = new URL(link.href, location.href);
    if (url.origin !== location.origin || !/^https?:$/.test(url.protocol)) return;
    if (url.pathname === location.pathname && url.search === location.search) return;   // stessa pagina (anche #ancore)
    if (reduced.matches) return;                                                        // movimento ridotto: cambio normale
    event.preventDefault();
    leaving = true;
    var rect = link.getBoundingClientRect();
    var x = event.clientX || rect.left + rect.width / 2, y = event.clientY || rect.top + rect.height / 2;
    try { sessionStorage.setItem(KEY, JSON.stringify({ x: x / innerWidth, y: y / innerHeight })); } catch (e) {}
    at(x, y);
    if (root.classList.contains('menu-open')) {          // il menu copre già lo schermo con lo stesso colore
      root.classList.add('tr-cover'); location.href = url.href; return;
    }
    root.classList.remove('tr-cover'); root.classList.add('tr-anim'); void root.offsetWidth;
    root.classList.add('tr-cover');
    setTimeout(function () { location.href = url.href; }, MS);
  });
})();
