(function () {
  'use strict';
  /* Insegna neon del footer: si accende (con lo sfarfallio) quando entra nello schermo, si spegne quando esce,
     così ogni volta che si torna in fondo si riaccende. */
  var neon = document.getElementById('footer-neon');
  if (!neon || !('IntersectionObserver' in window)) { if (neon) neon.dataset.state = 'on'; return; }
  new IntersectionObserver(function (changes) {
    changes.forEach(function (change) {
      if (change.intersectionRatio >= .45) neon.dataset.state = 'on';
      else if (!change.isIntersecting) neon.dataset.state = 'off';
    });
  }, { threshold: [0, .45] }).observe(neon);
})();
