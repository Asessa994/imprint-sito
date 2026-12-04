(function () {
  'use strict';
  // "Prova il tuo logo": scelta del prodotto (giro di 360° e spostamento a sinistra), colore e logo dell'utente.
  // Il logo caricato resta nel browser: viene solo disegnato sulla grafica del modello 3D.
  var page = document.getElementById('page-main');
  if (!page) return;
  var closeButton = document.getElementById('prova-close');
  var panel = document.getElementById('prova-panel');
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  var has3d = !!window.IMPRINT_HAS_3D;
  page.dataset['3d'] = has3d ? 'yes' : 'no';
  var SPIN_MS = 1250, LOGO_FILL = .86;   // nella grafica IMPRINT il cerchio occupa l'86% dell'immagine

  var items = Array.prototype.slice.call(page.querySelectorAll('.prova-item')).map(function (el) {
    return {
      el: el, id: el.dataset.id, viewer: el.querySelector('model-viewer'), pick: el.querySelector('.prova-pick'),
      print: JSON.parse(el.dataset.print), tint: JSON.parse(el.dataset.tint), orbit: el.dataset.orbit, clip: el.dataset.clip,
      info: panel.querySelector('.prova-info[data-id="' + el.dataset.id + '"]'),
      color: 0, yaw: 0, spin: 0, original: null, painted: '0|imprint', busy: 0
    };
  });
  var active = null, userLogo = null, userLogoName = '', userLogoId = 0, defaultLogo = null;

  // --- giro su se stesso: ruota il modello (non la camera) di "turns" giri ---
  function ease(t) { return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function spin(item, turns) {
    cancelAnimationFrame(item.spin);
    if (!has3d || reduced.matches) { item.yaw = 0; item.viewer.orientation = '0deg 0deg 0deg'; return; }
    var from = item.yaw, to = turns * 360, start = 0;
    function frame(now) {
      if (!start) start = now;
      var t = Math.min(1, (now - start) / SPIN_MS);
      item.yaw = from + (to - from) * ease(t);
      item.viewer.orientation = '0deg 0deg ' + item.yaw.toFixed(2) + 'deg';
      if (t < 1) item.spin = requestAnimationFrame(frame);
      else { item.yaw = 0; item.viewer.orientation = '0deg 0deg 0deg'; }
    }
    item.spin = requestAnimationFrame(frame);
  }

  function select(item) {
    if (active) return;
    active = item;
    page.dataset.selected = item.id;
    items.forEach(function (other) {
      other.el.dataset.state = other === item ? 'active' : 'away';
      other.pick.setAttribute('tabindex', '-1');
    });
    item.info.hidden = false;
    if (has3d) { item.viewer.setAttribute('camera-controls', ''); paint(item); playClip(item); }
    spin(item, 1);
    setTimeout(function () { if (active === item) item.info.querySelector('.prova-name').focus({ preventScroll: true }); }, reduced.matches ? 0 : 700);
    if (matchMedia('(max-width: 820px)').matches) window.scrollTo({ top: 0, behavior: reduced.matches ? 'auto' : 'smooth' });
  }

  function close() {
    if (!active) return;
    var item = active;
    active = null;
    if (has3d) {
      item.viewer.removeAttribute('camera-controls');
      item.viewer.cameraOrbit = item.orbit;          // la camera torna all'inquadratura iniziale mentre gira
    }
    page.dataset.selected = '';
    items.forEach(function (other) { other.el.dataset.state = 'fan'; other.pick.removeAttribute('tabindex'); });
    spin(item, -1);
    setTimeout(function () { if (!active) item.info.hidden = true; }, 500);
    item.pick.focus({ preventScroll: true });
    if (matchMedia('(max-width: 820px)').matches) window.scrollTo({ top: 0, behavior: reduced.matches ? 'auto' : 'smooth' });
  }

  items.forEach(function (item) {
    item.pick.addEventListener('click', function () { select(item); });
    if (has3d) {
      item.viewer.addEventListener('load', function () {
        item.el.dataset.ready = 'true';
        var material = findMaterial(item, item.print.materiale);
        var slot = material && material.pbrMetallicRoughness.baseColorTexture;
        item.original = slot && slot.texture;
        if (active === item) paint(item);
      }, { once: true });
    }
    // colori
    item.info.querySelectorAll('input[type=radio]').forEach(function (radio) {
      radio.addEventListener('change', function () { if (radio.checked) { item.color = Number(radio.value); paint(item); } });
    });
    // logo
    item.info.querySelector('.prova-file').addEventListener('change', function (event) { loadLogo(event.target, item); });
    item.info.querySelector('.prova-reset').addEventListener('click', function () {
      userLogo = null; userLogoName = ''; userLogoId++;
      updateLogoLabels(); paint(item);
      say(item, 'Torniamo al logo IMPRINT.');
    });
  });
  closeButton.addEventListener('click', close);
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && active && !document.documentElement.classList.contains('menu-open')) close();
  });

  // animazione del modello (es. le veline della borsetta) quando lo si sceglie
  function playClip(item) {
    var viewer = item.viewer;
    if (!item.clip || reduced.matches || (viewer.availableAnimations || []).indexOf(item.clip) < 0) return;
    viewer.animationName = item.clip; viewer.currentTime = 0;
    setTimeout(function () { if (active === item) { try { viewer.play({ repetitions: 1 }); } catch (e) { viewer.play(); } } }, 900);
  }

  // --- logo dell'utente ---
  function say(item, text) { item.info.querySelector('.prova-status').textContent = text; }
  function updateLogoLabels() {
    items.forEach(function (item) {
      item.info.querySelector('.prova-upload-text').textContent = userLogoName || 'Carica il tuo logo';
      item.info.querySelector('.prova-reset').hidden = !userLogo;
    });
  }
  function loadLogo(input, item) {
    var file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    if (!/^image\/(png|jpeg|webp|svg\+xml)$/.test(file.type)) { say(item, 'Questo file non è un’immagine: usa PNG, JPG o SVG.'); return; }
    if (file.size > 15 * 1024 * 1024) { say(item, 'L’immagine è troppo pesante (massimo 15 MB).'); return; }
    var url = URL.createObjectURL(file), image = new Image();
    image.onload = function () {
      if (!image.naturalWidth) { image.width = 1000; image.height = 1000; }
      userLogo = image; userLogoName = file.name; userLogoId++;
      updateLogoLabels(); paint(item);
      say(item, 'Ecco il tuo logo. Trascina il prodotto per girarlo.');
    };
    image.onerror = function () { URL.revokeObjectURL(url); say(item, 'Non riesco ad aprire questa immagine, prova con un PNG o un JPG.'); };
    image.src = url;
  }
  function getDefaultLogo() {
    if (!defaultLogo) defaultLogo = new Promise(function (resolve, reject) {
      var image = new Image(); image.onload = function () { resolve(image); }; image.onerror = reject;
      image.src = '/assets/prova-logo/logo-imprint.webp';
    });
    return defaultLogo;
  }

  // --- disegno sul modello ---
  function findMaterial(item, name) {
    var model = item.viewer.model;
    if (!model) return null;
    for (var i = 0; i < model.materials.length; i++) if (model.materials[i].name === name) return model.materials[i];
    return null;
  }
  function paint(item) {
    if (!has3d || !item.viewer.model) return;
    var swatch = item.info.querySelectorAll('.prova-swatch')[item.color];
    var hex = swatch ? swatch.style.getPropertyValue('--c').trim() : '#ffffff';
    var tint = swatch ? swatch.dataset.tint : '#ffffff';   // su texture di stoffa il colore moltiplica: bianco = com'è
    item.tint.forEach(function (name) { var m = findMaterial(item, name); if (m) m.pbrMetallicRoughness.setBaseColorFactor(tint); });
    var key = item.color + '|' + (userLogo ? 'u' + userLogoId : 'imprint');
    if (key === item.painted) return;
    item.painted = key;
    var material = findMaterial(item, item.print.materiale);
    if (!material) return;
    var slot = material.pbrMetallicRoughness.baseColorTexture;
    // grafica originale: niente da ridisegnare
    if (!userLogo && (item.color === 0 || !item.print.fondo)) { if (item.original) slot.setTexture(item.original); return; }
    var token = ++item.busy;
    (userLogo ? Promise.resolve(userLogo) : getDefaultLogo()).then(function (logo) {
      var p = item.print, canvas = document.createElement('canvas');
      canvas.width = p.texture[0]; canvas.height = p.texture[1];
      var ctx = canvas.getContext('2d');
      if (p.fondo) { ctx.fillStyle = hex; ctx.fillRect(0, 0, canvas.width, canvas.height); }
      var w = logo.naturalWidth || logo.width, h = logo.naturalHeight || logo.height, scale;
      // misure "sul prodotto" (pixel verticali della texture), poi k stringe l'orizzontale
      if (userLogo) scale = Math.min((p.larghezza || p.lato) * .92 / w, p.lato * .92 / h);
      else scale = p.lato / LOGO_FILL / Math.max(w, h);
      var dw = w * scale * p.k, dh = h * scale;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(logo, p.centro[0] - dw / 2, p.centro[1] - dh / 2, dw, dh);
      return new Promise(function (resolve) { canvas.toBlob(resolve, 'image/png'); });
    }).then(function (blob) {
      if (token !== item.busy || !blob) return;
      var url = URL.createObjectURL(blob);
      return item.viewer.createTexture(url).then(function (texture) {
        URL.revokeObjectURL(url);
        if (token === item.busy) slot.setTexture(texture);
      });
    }).catch(function (error) {
      item.painted = '';
      say(item, 'Non sono riuscito a preparare l’anteprima.');
      console.error(error);
    });
  }
})();
