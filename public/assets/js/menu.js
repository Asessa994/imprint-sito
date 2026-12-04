(function () {
  'use strict';
  // Barra in alto e menu (src/components/Menu.astro, src/styles/menu.css).
  var header = document.getElementById('site-header');
  var menu = document.getElementById('site-menu');
  var toggle = document.getElementById('site-menu-toggle');
  var logo = document.getElementById('site-logo');
  if (!header || !menu || !toggle || !logo) return;
  var stage = document.getElementById('stage');
  var track = document.getElementById('scroll-track') || document.getElementById('page-main');
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function clamp(n) { return Math.max(0, Math.min(1, n)); }
  function smooth(n) { n = clamp(n); return n * n * (3 - 2 * n); }

  // --- adesivo su canvas: si attacca da sinistra a destra (stessa tecnica del logo in "Chi siamo") ---
  // pad = margini del canvas rispetto all'adesivo, in frazioni di larghezza (l, r) e altezza (t, b) dell'adesivo.
  function Sticker(canvas, slot, pad, maxWidth, maxDpi, levels) {
    var ctx = canvas.getContext('2d'), buffer = document.createElement('canvas'), surface = buffer.getContext('2d');
    var texture = null, source = null, front = [], back = [], w = 0, h = 0, cw = 0, ch = 0, dpi = 1;
    function shade(image, reverse, amount) {
      var out = document.createElement('canvas'); out.width = image.width; out.height = image.height;
      var paint = out.getContext('2d'); paint.drawImage(image, 0, 0);
      paint.globalCompositeOperation = 'source-atop';
      if (reverse) { paint.fillStyle = '#ffffff'; paint.fillRect(0, 0, out.width, out.height); }
      if (amount) { paint.fillStyle = 'rgba(0,45,72,' + amount + ')'; paint.fillRect(0, 0, out.width, out.height); }
      return out;
    }
    function prepare() {
      if (texture || !source) return;
      texture = document.createElement('canvas');
      texture.width = Math.min(maxWidth, source.width);
      texture.height = Math.round(texture.width * source.height / source.width);
      var paint = texture.getContext('2d'); paint.imageSmoothingQuality = 'high';
      paint.drawImage(source, 0, 0, texture.width, texture.height);
      for (var i = 0; i < levels; i++) {
        front.push(i ? shade(texture, false, i * .24 / levels) : texture);
        back.push(shade(texture, true, i * .22 / levels));
      }
    }
    function resize() {
      // stessa misura (su iPhone la barra di Safari cambia solo l'altezza della finestra): la tela resta com'è
      var nw = slot.clientWidth, nh = slot.clientHeight, nd = Math.min(devicePixelRatio || 1, maxDpi);
      if (nw === w && nh === h && nd === dpi && canvas.width > 1) return false;
      w = nw; h = nh; dpi = nd;
      cw = w * (1 + pad.l + pad.r); ch = h * (1 + pad.t + pad.b);
      canvas.width = Math.max(1, Math.round(cw * dpi)); canvas.height = Math.max(1, Math.round(ch * dpi));
      buffer.width = canvas.width; buffer.height = canvas.height;
      return true;
    }
    function triangle(image, a, b, c) {
      var den = a.u * (b.v - c.v) + b.u * (c.v - a.v) + c.u * (a.v - b.v);
      if (Math.abs(den) < .001) return;
      if (Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) < .012) return;
      var aa = (a.x * (b.v - c.v) + b.x * (c.v - a.v) + c.x * (a.v - b.v)) / den;
      var bb = (a.y * (b.v - c.v) + b.y * (c.v - a.v) + c.y * (a.v - b.v)) / den;
      var cc = (a.x * (c.u - b.u) + b.x * (a.u - c.u) + c.x * (b.u - a.u)) / den;
      var dd = (a.y * (c.u - b.u) + b.y * (a.u - c.u) + c.y * (b.u - a.u)) / den;
      var ee = (a.x * (b.u * c.v - c.u * b.v) + b.x * (c.u * a.v - a.u * c.v) + c.x * (a.u * b.v - b.u * a.v)) / den;
      var ff = (a.y * (b.u * c.v - c.u * b.v) + b.y * (c.u * a.v - a.u * c.v) + c.y * (a.u * b.v - b.u * a.v)) / den;
      var cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
      function grow(p) { var dx = p.x - cx, dy = p.y - cy, l = Math.hypot(dx, dy) || 1; return { x: p.x + dx / l * .35, y: p.y + dy / l * .35 }; }
      var A = grow(a), B = grow(b), C = grow(c);
      surface.save(); surface.beginPath(); surface.moveTo(A.x, A.y); surface.lineTo(B.x, B.y); surface.lineTo(C.x, C.y);
      surface.closePath(); surface.clip(); surface.transform(aa, bb, cc, dd, ee, ff); surface.drawImage(image, 0, 0); surface.restore();
    }
    // p: 0 = staccato e arricciato, 1 = attaccato. rest: parte finale che resta sollevata ({ from, angle }).
    function draw(p, rest) {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!texture || !w || p <= 0) return;
      ctx.setTransform(dpi, 0, 0, dpi, 0, 0); surface.setTransform(dpi, 0, 0, dpi, 0, 0);
      surface.clearRect(0, 0, cw, ch);
      var x0 = w * pad.l, y0 = h * pad.t;
      var contact = clamp((p - .07) / .86), angle = (1 - smooth(p)) * Math.PI * .92;
      if (rest) { contact = Math.min(contact, rest.from); angle = Math.max(angle, rest.angle * smooth(p)); }
      if (angle < .002) surface.drawImage(texture, x0, y0, w, h);
      else {
        var columns = 48, rows = 3, profile = [{ x: 0, z: 0, angle: 0 }], mesh = [], x, col, row;
        for (x = 1; x <= columns; x++) {
          var u = (x - .5) / columns, prev = profile[x - 1];
          var bend = u <= contact ? 0 : angle * smooth((u - contact) / Math.max(.001, 1 - contact));
          profile.push({ x: prev.x + w / columns * Math.cos(bend), z: prev.z + w / columns * Math.sin(bend), angle: bend });
        }
        for (col = 0; col <= columns; col++) {
          var point = profile[col], scale = 1 + point.z / (w * 2);
          mesh[col] = [];
          for (row = 0; row <= rows; row++) {
            var v = row / rows;
            mesh[col][row] = { x: x0 + point.x, y: y0 + h / 2 + (v - .5) * h * scale - point.z * .28, u: col / columns * texture.width, v: v * texture.height };
          }
        }
        var strips = [];
        for (col = 0; col < columns; col++) strips.push(col);
        strips.sort(function (a, b) { return profile[a].z - profile[b].z; });
        strips.forEach(function (c) {
          var b = (profile[c].angle + profile[c + 1].angle) / 2, reverse = Math.cos(b) < 0;
          var image = (reverse ? back : front)[Math.min(levels - 1, Math.round((1 - Math.abs(Math.cos(b))) * (levels - 1)))];
          for (var r = 0; r < rows; r++) {
            var A = mesh[c][r], B = mesh[c + 1][r], C = mesh[c + 1][r + 1], D = mesh[c][r + 1];
            triangle(image, A, B, C); triangle(image, A, C, D);
          }
        });
      }
      var q = 1 - p;
      ctx.save();
      ctx.globalAlpha = smooth(p / .08);
      ctx.translate(x0 + w / 2 + q * w * .07, y0 + h / 2 - q * h * .65);
      ctx.rotate(-.025 - q * .1); ctx.scale(1 + q * .08, 1 + q * .08);
      ctx.translate(-x0 - w / 2, -y0 - h / 2);
      ctx.shadowColor = 'rgba(0,20,40,' + (.22 + q * .14) + ')';
      ctx.shadowBlur = (2 + q * 13) * dpi; ctx.shadowOffsetY = (2 + q * 12) * dpi;
      ctx.drawImage(buffer, 0, 0, canvas.width, canvas.height, 0, 0, cw, ch);
      ctx.restore();
    }
    return {
      setSource: function (image) { source = image; },
      ready: function () { prepare(); return !!texture; },
      resize: resize, draw: draw,
      ratio: function () { return source ? source.width / source.height : 0; }
    };
  }

  // Anima un adesivo verso "target" (0 staccato, 1 attaccato) a velocità costante.
  function Animator(sticker, rest, inSeconds, outSeconds, onChange) {
    var value = 0, target = 0, frame = 0, last = 0;
    function tick(now) {
      frame = 0;
      var dt = last ? Math.min(.05, (now - last) / 1000) : 0; last = now;
      if (reduced.matches) value = target;
      else if (value < target) value = Math.min(target, value + dt / inSeconds);
      else value = Math.max(target, value - dt / outSeconds);
      sticker.draw(value, rest);
      if (onChange) onChange(value);
      if (value !== target) frame = requestAnimationFrame(tick); else last = 0;
    }
    return {
      to: function (next) { target = next; if (!frame) { last = 0; frame = requestAnimationFrame(tick); } },
      set: function (next) { target = value = next; sticker.draw(value, rest); if (onChange) onChange(value); },
      redraw: function () { sticker.draw(value, rest); },
      get value() { return value; }
    };
  }

  var logoSticker = Sticker(logo.querySelector('canvas'), logo, { l: .1, r: .3, t: 2, b: 1 }, 512, 2, 9);
  var bigSlot = menu.querySelector('.site-menu-sticker');
  var bigSticker = Sticker(bigSlot.querySelector('canvas'), bigSlot, { l: .05, r: .15, t: 1.6, b: .3 }, 1024, 1.5, 6);
  var logoAnim = Animator(logoSticker, null, .8, .45, function (v) { logo.dataset.state = v > 0 ? 'on' : 'off'; });
  // nel menu il logo resta "un po' staccato": l'ultimo 20% si solleva e si piega indietro
  var bigAnim = Animator(bigSticker, { from: .8, angle: 2.8 }, .95, .3);
  var textureReady = false;

  var pageMode = header.dataset.mode === 'page';
  function useTexture(image) {
    if (textureReady) return;
    logoSticker.setSource(image); bigSticker.setSource(image);
    var ratio = (image.width / image.height).toFixed(4);
    logo.style.setProperty('--sticker-ratio', ratio); bigSlot.style.setProperty('--sticker-ratio', ratio);
    logoSticker.ready(); textureReady = true;
    logoSticker.resize(); logoAnim.redraw(); sync();
  }
  // in home la texture arriva dallo strappo; nelle pagine interne si carica l'immagine già pronta
  addEventListener('imprint-sticker-ready', function (event) { useTexture(event.detail.texture); }, { once: true });
  if (!stage) {
    var picture = new Image();
    picture.onload = function () { useTexture(picture); };
    picture.src = '/assets/menu/logo-adesivo.webp';
  }

  // --- stato della barra: visibile dopo lo strappo, "scrolled" appena si scorre ---
  var open = false, stuck = false;
  function sync() {
    var phase = stage ? stage.dataset.phase : 'complete';
    var editing = stage && stage.dataset.layoutEditor === 'true';
    var scrolled = pageMode || window.scrollY > 4;
    var visible = !editing && (open || phase === 'complete' || (scrolled && phase !== 'waiting' && phase !== 'loading'));
    // scritti solo se cambiano: sync gira a ogni fotogramma di scroll
    var section = stage ? (stage.dataset.section || 'entry') : pageTone();
    if (header.dataset.visible !== String(visible)) header.dataset.visible = String(visible);
    if (header.dataset.scrolled !== String(scrolled)) header.dataset.scrolled = String(scrolled);
    if (header.dataset.section !== section) header.dataset.section = section;
    var wantLogo = visible && scrolled;
    if (wantLogo !== stuck && textureReady) { stuck = wantLogo; logoAnim.to(stuck ? 1 : 0); }
  }
  // pagine interne: le sezioni con data-tone="light" (fondo bianco) rendono blu i pulsanti, come i fogli bianchi della home
  var tones = Array.prototype.slice.call(document.querySelectorAll('[data-tone]'));
  function pageTone() {
    for (var i = 0; i < tones.length; i++) {
      var r = tones[i].getBoundingClientRect();
      if (r.top <= 56 && r.bottom > 56) return tones[i].dataset.tone === 'light' ? 'about' : 'page';
    }
    return 'page';
  }
  var frame = 0;
  addEventListener('scroll', function () { if (!frame) frame = requestAnimationFrame(function () { frame = 0; sync(); }); }, { passive: true });
  if (stage) new MutationObserver(sync).observe(stage, { attributes: true, attributeFilter: ['data-phase', 'data-section', 'data-layout-editor'] });
  addEventListener('resize', function () { if (logoSticker.resize()) logoAnim.redraw(); if (open && bigSticker.resize()) bigAnim.redraw(); });
  sync();

  // logo: torna all'inizio della home senza ricaricare
  logo.addEventListener('click', function (event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return;
    // dalle pagine interne: la home si apre con l'adesivo già strappato (tear.js legge questo segno una volta sola)
    if (location.pathname !== '/') { try { sessionStorage.setItem('imprint-home', 'strappato'); } catch (e) {} return; }
    event.preventDefault();
    if (open) setOpen(false, true);
    window.scrollTo(0, 0);
  });

  // --- voci del menu (uguali nel menu e nel footer): pillola bianca e modello 3D al passaggio del mouse ---
  function HoverList(list) {
    var items = Array.prototype.slice.call(list.querySelectorAll('.site-menu-item')), loaded = false;
    function load() {
      if (loaded || !window.IMPRINT_HAS_3D) return;
      loaded = true;
      items.forEach(function (item) {
        var box = item.querySelector('.site-menu-model'), viewer = box && box.querySelector('model-viewer');
        if (!viewer) return;
        viewer.addEventListener('load', function () { box.dataset.ready = 'true'; if (item.dataset.active === 'true') play(item); }, { once: true });
        viewer.setAttribute('src', viewer.dataset.src);
      });
    }
    function play(item) {
      var box = item.querySelector('.site-menu-model'), viewer = box && box.querySelector('model-viewer');
      if (!viewer || box.dataset.ready !== 'true') return;
      var clip = viewer.dataset.clip;
      if (clip && (viewer.availableAnimations || []).indexOf(clip) >= 0) {
        viewer.animationName = clip; viewer.currentTime = 0;
        try { viewer.play({ repetitions: 1 }); } catch (e) { viewer.play(); }
      } else if (!clip) viewer.autoRotate = true;
    }
    function setActive(target) {
      items.forEach(function (item) {
        var on = item === target;
        if ((item.dataset.active === 'true') === on) return;
        item.dataset.active = String(on);
        var viewer = item.querySelector('model-viewer');
        if (on) { load(); play(item); }
        else if (viewer && !viewer.dataset.clip) viewer.autoRotate = false;
      });
    }
    items.forEach(function (item) {
      var link = item.querySelector('.site-menu-link');
      link.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') setActive(item); });
      link.addEventListener('focus', function () { if (link.matches(':focus-visible')) setActive(item); });
      link.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse') setActive(item); });
    });
    list.addEventListener('pointerleave', function () { setActive(null); });
    list.addEventListener('focusout', function (e) { if (!e.relatedTarget || !e.relatedTarget.closest || !list.contains(e.relatedTarget)) setActive(null); });
    return { load: load, setActive: setActive };
  }
  var menuList = HoverList(menu.querySelector('.site-menu-list'));
  var closeTimer = 0;
  // nel footer i modelli si caricano quando il footer si avvicina
  var footerList = document.querySelector('.footer-nav .site-menu-list');
  if (footerList) {
    var footerHover = HoverList(footerList);
    new IntersectionObserver(function (changes) { if (changes[0].isIntersecting) footerHover.load(); }, { rootMargin: '100% 0px' }).observe(footerList);
  }

  function setOpen(next, instant) {
    if (next === open) return;
    open = next;
    clearTimeout(closeTimer);
    var box = toggle.getBoundingClientRect();
    menu.style.setProperty('--ox', Math.round(box.left + box.width / 2) + 'px');
    menu.style.setProperty('--oy', Math.round(box.top + box.height / 2) + 'px');
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Chiudi il menu' : 'Apri il menu');
    header.dataset.menu = open ? 'open' : 'closed';
    document.documentElement.classList.toggle('menu-open', open);
    if (track) track.inert = open;
    if (open) {
      menu.dataset.state = 'open'; menu.scrollTop = 0;
      menuList.load();
      if (bigSticker.ready()) { bigSticker.resize(); bigAnim.set(0); setTimeout(function () { if (open) bigAnim.to(1); }, reduced.matches ? 0 : 280); }
      setTimeout(function () { var first = menu.querySelector('.site-menu-link'); if (open && first && document.activeElement === toggle && toggle.matches(':focus-visible')) first.focus(); }, 60);
    } else {
      menu.dataset.state = 'closed'; menuList.setActive(null);
      bigAnim.to(0);
      if (instant) menu.style.transition = 'none';
      closeTimer = setTimeout(function () { menu.style.transition = ''; }, 30);
    }
    sync();
  }
  toggle.addEventListener('click', function () { setOpen(!open); });
  // tornando indietro col browser la pagina riappare com'era: se si era usciti dal menu, il menu si richiude
  addEventListener('pageshow', function (event) { if (event.persisted && open) setOpen(false, true); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && open) { setOpen(false); toggle.focus(); }
  });
  // un link interno della home chiude il menu
  menu.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a');
    if (link && link.getAttribute('href') === '/' && location.pathname === '/') { e.preventDefault(); setOpen(false, true); window.scrollTo(0, 0); }
  });
})();
