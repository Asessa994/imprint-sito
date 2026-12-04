(function () {
  'use strict';
  // Pagina "Chi siamo": entrate durante lo scroll e volti che si sollevano al tocco (gli strappi di carta sono in strappi.js).
  var page = document.querySelector('.cs');
  if (!page) return;
  document.documentElement.classList.add('cs-js');
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- entrate durante lo scroll (foto, frase, timbro, adesivo) ---------- */
  var items = document.querySelectorAll('[data-reveal]');
  if (reduced.matches || !('IntersectionObserver' in window)) items.forEach(function (el) { el.classList.add('is-in'); });
  else {
    var io = new IntersectionObserver(function (changes) {
      changes.forEach(function (c) { if (c.isIntersecting) { c.target.classList.add('is-in'); io.unobserve(c.target); } });
    }, { rootMargin: '0px 0px -12% 0px', threshold: .15 });
    items.forEach(function (el) { io.observe(el); });
  }

  /* ---------- volti: su touch il tocco li solleva (il mouse usa :hover, la tastiera :focus-visible) ---------- */
  var faces = Array.prototype.slice.call(document.querySelectorAll('.cs-face'));
  faces.forEach(function (face) {
    face.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return;
      var on = face.dataset.lift !== 'true';
      faces.forEach(function (f) { f.dataset.lift = 'false'; });
      face.dataset.lift = String(on);
    });
    face.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); face.dataset.lift = String(face.dataset.lift !== 'true'); }
    });
  });
  document.addEventListener('pointerdown', function (e) {
    if (!e.target.closest || !e.target.closest('.cs-face')) faces.forEach(function (f) { f.dataset.lift = 'false'; });
  }, { passive: true });
})();
