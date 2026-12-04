(function () {
  'use strict';
  // Pagina Contattaci: quaderno 3D che si apre.
  //   intro  → la scritta CONTATTACI entra, poi arriva il quaderno chiuso
  //   closed → quaderno chiuso; passando il mouse sul quaderno → peek ("Apri" + copertina socchiusa)
  //   open   → al clic si apre del tutto, la camera va di fronte e il modulo appare sulla pagina
  //   sending→ dopo "Invia" con tutto a posto il modulo sparisce e il quaderno si richiude; poi compare il grazie
  // La copertina si muove con l'animazione "Apri" del modello usata come manopola: 0 chiuso, 1 aperto.
  var page = document.getElementById('page-main');
  var viewer = document.getElementById('contatti-quaderno');
  var form = document.getElementById('contatti-form');
  var openBtn = page && page.querySelector('.contatti-open');
  var done = document.getElementById('contatti-done');
  var again = document.getElementById('contatti-again');
  var status = document.getElementById('contatti-stato');
  if (!page || !form) return;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  var has3d = !!window.IMPRINT_HAS_3D && !!viewer;
  page.dataset['3d'] = has3d ? 'yes' : 'no';

  var PEEK = 0.14;                                     // copertina socchiusa (~27°)
  var CLOSED_VIEW = { orbit: '26deg 82deg 0.62m', target: '0.004m 0.118m 0m' };
  var stage = 'intro', pose = 0, poseFrame = 0, ready = false;
  function setStage(next) { stage = next; page.dataset.stage = next; }

  // --- copertina: porta l'animazione al punto voluto, con un'accelerazione morbida ---
  function moveCover(to, seconds) {
    cancelAnimationFrame(poseFrame);
    var from = pose, start = 0, dur = reduced.matches ? 0 : seconds * 1000;
    function step(now) {
      if (!start) start = now;
      var t = dur ? Math.min(1, (now - start) / dur) : 1;
      var e = t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      pose = from + (to - from) * e;
      viewer.currentTime = Math.min(pose, .995) * (viewer.duration || 1);   // a fine animazione ripartirebbe da 0
      if (t < 1) poseFrame = requestAnimationFrame(step);
    }
    poseFrame = requestAnimationFrame(step);
  }

  // --- camera: chiuso di tre quarti; aperto di fronte, inquadrando la doppia pagina (su telefono solo la pagina) ---
  function openView() {
    var narrow = viewer.clientWidth < 700;
    var w = narrow ? 0.168 : 0.318, h = 0.232, cx = narrow ? 0.005 : -0.0705;
    // campo visivo verticale che model-viewer usa davvero su questo schermo (sugli schermi stretti lo allarga)
    var fov = (viewer.getFieldOfView ? viewer.getFieldOfView() : 30) * Math.PI / 180, aspect = viewer.clientWidth / Math.max(1, viewer.clientHeight);
    var ty = Math.tan(fov / 2), tx = ty * aspect;
    var r = Math.max(h / 2 / ty, w / 2 / tx) * (narrow ? 1.04 : 1.2);
    viewer.cameraTarget = cx + 'm ' + (narrow ? '0.105' : '0.112') + 'm 0m';   // un po' più in basso: sopra c'è la barra
    viewer.cameraOrbit = '0deg 90deg ' + r.toFixed(3) + 'm';
  }
  // dopo l'invio il quaderno chiuso sta un po' più lontano e più in alto: sotto c'è il grazie
  function closedView(afterSend) {
    viewer.cameraTarget = afterSend ? '0.004m 0.085m 0m' : CLOSED_VIEW.target;
    viewer.cameraOrbit = afterSend ? '26deg 82deg 0.8m' : CLOSED_VIEW.orbit;
  }

  // --- il modulo segue la pagina del quaderno (due punti agli angoli della pagina) ---
  function placeForm() {
    if (!has3d || !ready) return;
    var a = viewer.queryHotspot('hotspot-pagina-a'), b = viewer.queryHotspot('hotspot-pagina-b');
    if (!a || !b) return;
    var x = Math.min(a.canvasPosition.x, b.canvasPosition.x), y = Math.min(a.canvasPosition.y, b.canvasPosition.y);
    var w = Math.abs(b.canvasPosition.x - a.canvasPosition.x), h = Math.abs(b.canvasPosition.y - a.canvasPosition.y);
    var vr = viewer.getBoundingClientRect(), pr = page.getBoundingClientRect();
    form.style.left = (vr.left - pr.left + x) + 'px'; form.style.top = (vr.top - pr.top + y) + 'px';
    form.style.setProperty('--pw', w + 'px'); form.style.height = h + 'px';
  }

  function open() {
    if (stage === 'open' || stage === 'intro' || stage === 'sending') return;
    setStage('open'); done.hidden = true;
    moveCover(1, 1.1); openView();
    say('Quaderno aperto: compila il modulo.');
    setTimeout(function () { if (stage === 'open') { var first = form.querySelector('input'); if (first) first.focus({ preventScroll: true }); } }, reduced.matches ? 0 : 1200);
  }
  function close(afterSend) {
    setStage(afterSend ? 'sending' : 'closed');
    setTimeout(function () {
      moveCover(0, 1); closedView(afterSend);
      setTimeout(function () {
        setStage('closed');
        if (afterSend) { done.hidden = false; done.querySelector('p').focus({ preventScroll: true }); say('Messaggio pronto. Grazie!'); }
      }, reduced.matches ? 0 : 1100);
    }, reduced.matches || !afterSend ? 0 : 350);
  }
  function say(text) { if (status) status.textContent = text; }

  // --- passaggio del mouse e clic: solo sul quaderno vero (non sullo spazio intorno) ---
  function onBook(event) {
    var hit = viewer.positionAndNormalFromPoint ? viewer.positionAndNormalFromPoint(event.clientX, event.clientY) : null;
    return !!hit;
  }
  var hoverFrame = 0, lastMove = null;
  if (has3d) {
    viewer.addEventListener('pointermove', function (event) {
      if (event.pointerType !== 'mouse') return;
      lastMove = event;
      if (hoverFrame) return;
      hoverFrame = requestAnimationFrame(function () {
        hoverFrame = 0;
        if (stage !== 'closed' && stage !== 'peek') return;
        var over = onBook(lastMove);
        if (over && stage === 'closed') { setStage('peek'); moveCover(PEEK, .45); }
        else if (!over && stage === 'peek') { setStage('closed'); moveCover(0, .4); }
      });
    });
    viewer.addEventListener('pointerleave', function () { if (stage === 'peek') { setStage('closed'); moveCover(0, .4); } });
    viewer.addEventListener('click', function (event) { if ((stage === 'closed' || stage === 'peek') && (event.target === openBtn || onBook(event))) open(); });
    openBtn.addEventListener('click', function (event) { event.stopPropagation(); open(); });
    viewer.addEventListener('camera-change', placeForm);
    addEventListener('resize', function () { if (stage === 'open') openView(); placeForm(); });
    viewer.addEventListener('load', function () {
      ready = true;
      // l'animazione va avviata una volta perché il tempo si possa poi impostare a mano (da fermi)
      try { viewer.play({ repetitions: 1 }); viewer.pause(); } catch (e) {}
      viewer.currentTime = 0; pose = 0;
      // la scritta entra per prima, poi il quaderno
      setTimeout(function () { if (stage === 'intro') setStage('closed'); placeForm(); }, reduced.matches ? 0 : 650);
    }, { once: true });
    viewer.addEventListener('error', function () { page.dataset['3d'] = 'no'; setStage('open'); });
  } else {
    setStage('open');
  }
  // X: si torna al quaderno chiuso (il modulo resta compilato com'era)
  var closeBtn = document.getElementById('contatti-close');
  if (closeBtn) closeBtn.addEventListener('click', function () { if (stage === 'open') { close(false); openBtn.focus({ preventScroll: true }); say('Quaderno chiuso.'); } });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && stage === 'open' && has3d && !document.documentElement.classList.contains('menu-open')) { close(false); openBtn.focus(); }
  });
  again.addEventListener('click', function () {
    form.reset(); fields.forEach(function (f) { f.touched = false; showField(f, false); });
    if (has3d) open(); else { done.hidden = true; }
  });

  // --- controllo dei campi (messaggi in italiano) ---
  var fields = Array.prototype.slice.call(form.querySelectorAll('input, select, textarea')).map(function (el) {
    return { el: el, box: el.closest('.contatti-field'), err: document.getElementById(el.id + '-err'), touched: false };
  });
  function valid(f) {
    if (f.el.name === 'nome' || f.el.name === 'messaggio') {
      return f.el.value.trim().length >= Number(f.el.getAttribute('minlength') || 1) && f.el.checkValidity();
    }
    return f.el.checkValidity();
  }
  function showField(f, force) {
    var ok = valid(f), show = force || f.touched;
    var empty = f.el.type === 'checkbox' ? !f.el.checked : !f.el.value.trim();
    f.box.dataset.state = !show ? '' : ok ? (empty ? '' : 'good') : 'bad';
    f.err.textContent = show && !ok ? f.err.dataset.msg : '';
    f.el.setAttribute('aria-invalid', show && !ok ? 'true' : 'false');
  }
  fields.forEach(function (f) {
    var ev = f.el.tagName === 'SELECT' || f.el.type === 'checkbox' ? 'change' : 'input';
    f.el.addEventListener(ev, function () { if (ev === 'change') f.touched = true; showField(f, false); });
    f.el.addEventListener('blur', function () { if (f.el.value || f.el.type === 'checkbox') f.touched = true; showField(f, false); });
  });
  form.addEventListener('submit', function (event) {
    event.preventDefault();
    if (!fields.every(valid)) {
      fields.forEach(function (f) { f.touched = true; showField(f, true); });
      form.dataset.shake = 'false'; void form.offsetWidth; form.dataset.shake = reduced.matches ? 'false' : 'true';
      var first = fields.find(function (f) { return !valid(f); });
      if (first) first.el.focus();
      say('Mancano dei campi obbligatori.');
      return;
    }
    // modulo di prova: non si invia niente; il quaderno si chiude
    if (has3d) close(true);
    else { done.hidden = false; say('Messaggio pronto. Grazie!'); }
  });
})();
