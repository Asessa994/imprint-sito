(function () {
  'use strict';
  // Strappi di carta fermi tra le sezioni delle pagine interne (Chi siamo, Come lavoriamo).
  // Uso: <div class="carta-strappo" data-from="#ffffff" data-seed="7" data-angle="1.4" aria-hidden="true"><canvas></canvas></div>
  // in cima alla sezione che arriva; stili in src/styles/strappi.css.
  /* ---------- strappo: stesso bordo della home (public/assets/js/paper-pages.js), fermo, quasi orizzontale ----------
     Sopra la linea c'è il colore della sezione precedente, sotto la fascia di carta strappata con le fibre e l'ombra. */
  function clamp(n) { return Math.max(0, Math.min(1, n)); }
  function smooth(n) { n = clamp(n); return n * n * (3 - 2 * n); }
  function hash(n) { var x = Math.sin(n * 127.1 + 91.73) * 43758.5453; return x - Math.floor(x); }
  function noise(x, seed) { var i = Math.floor(x), t = smooth(x - i); return hash(i + seed) * (1 - t) + hash(i + seed + 1) * t; }
  var tile = document.createElement('canvas'); tile.width = tile.height = 256;
  (function paintPaper() {
    var c = tile.getContext('2d'), px = c.createImageData(256, 256);
    for (var y = 0; y < 256; y++) for (var x = 0; x < 256; x++) {
      var i = (y * 256 + x) * 4, broad = noise(x * .049 + noise(y * .06, 44) * 8, 51), grain = hash(x * 1.9 + y * 271.3);
      var g = 234 + (broad - .5) * 25 + (grain - .5) * 23;
      px.data[i] = g; px.data[i + 1] = g; px.data[i + 2] = g - 3; px.data[i + 3] = 255;
    }
    c.putImageData(px, 0, 0); c.lineWidth = .45;
    for (var f = 0; f < 750; f++) {
      var fx = hash(f + 13) * 256, fy = hash(f + 413) * 256;
      c.strokeStyle = f % 3 ? 'rgba(255,255,255,.23)' : 'rgba(130,130,125,.14)';
      c.beginPath(); c.moveTo(fx, fy); c.quadraticCurveTo(fx + 1, fy + 1, fx + 2 + hash(f + 2) * 4, fy + hash(f + 51) * 3); c.stroke();
    }
  })();

  var tears = Array.prototype.slice.call(document.querySelectorAll('.carta-strappo'));
  function drawTear(box) {
    var canvas = box.querySelector('canvas'), w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    var seed = Number(box.dataset.seed) || 1, angle = Number(box.dataset.angle) || 0;
    var seam = parseFloat(getComputedStyle(box).transform.split(',')[5]) || 0;   // la linea cade dove inizia la sezione
    var y0 = -seam, band = Math.max(20, Math.min(60, Math.min(w, innerHeight) * .055));
    var slope = Math.tan(angle * Math.PI / 180), texture = w < 600 ? .62 : 1, step = w < 600 ? 2 : 3;
    function edge(x) {
      return y0 + (w * .5 - x) * slope + ((noise(x * .018, seed) - .5) * 15 + (noise(x * .071, seed + 91) - .5) * 10 + (noise(x * .39, seed + 13) - .5) * 4) * texture;
    }
    function thickness(x) { return band * (.78 + noise(x * .011, seed + 313) * .42) + (noise(x * .103, seed + 88) - .5) * 6 * texture; }
    var pts = [];
    for (var x = -10; x <= w + 10; x += step) pts.push([x, edge(x)]);
    // sopra: il foglio della sezione precedente
    ctx.beginPath(); ctx.moveTo(-10, -10); pts.forEach(function (p) { ctx.lineTo(p[0], p[1]); }); ctx.lineTo(w + 10, -10); ctx.closePath();
    ctx.fillStyle = box.dataset.from || '#ffffff'; ctx.fill();
    // fascia di carta strappata con l'ombra
    var rim = new Path2D(); rim.moveTo(pts[0][0], pts[0][1] - 1.5);
    pts.forEach(function (p) { rim.lineTo(p[0], p[1] - 1.5); });
    for (var i = pts.length - 1; i >= 0; i--) rim.lineTo(pts[i][0], pts[i][1] + thickness(pts[i][0]));
    rim.closePath();
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.30)'; ctx.shadowBlur = 15; ctx.shadowOffsetY = 5;
    ctx.fillStyle = ctx.createPattern(tile, 'repeat'); ctx.fill(rim); ctx.restore();
    // fibre sui due bordi
    ctx.lineWidth = .55; ctx.strokeStyle = 'rgba(255,255,248,.65)'; ctx.beginPath();
    for (var fx = 0; fx < w; fx += 5) {
      var upper = edge(fx), lower = upper + thickness(fx), len = 1.5 + hash(fx + seed) * 4;
      ctx.moveTo(fx, upper + 1); ctx.lineTo(fx - 1, upper - len);
      ctx.moveTo(fx + 1, lower - 1); ctx.lineTo(fx + 2, lower + len * .65);
    }
    ctx.stroke();
  }
  function drawAll() { tears.forEach(drawTear); }
  var resizeTimer = 0, lastW = 0;
  addEventListener('resize', function () {
    if (innerWidth === lastW) return;                 // su telefono la barra dell'indirizzo cambia solo l'altezza
    clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { lastW = innerWidth; drawAll(); }, 120);
  });
  lastW = innerWidth; drawAll();
  if (document.fonts) document.fonts.ready.then(drawAll);

})();
