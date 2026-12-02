(function () {
  'use strict';
  var section = document.getElementById('chi-siamo');
  var slot = document.getElementById('about-logo-slot');
  var canvas = document.getElementById('about-logo-canvas');
  if (!section || !slot || !canvas) return;
  var ctx = canvas.getContext('2d');
  if (!ctx) return;
  var texture, front = [], back = [], frame = 0, visible = false, previous = -1, displayed = 0;
  var width = 0, height = 0, dpi = 1;
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  var buffer = document.createElement('canvas'), surface = buffer.getContext('2d');
  function clamp(n) { return Math.max(0, Math.min(1, n)); }
  function smooth(n) { n = clamp(n); return n * n * (3 - 2 * n); }

  // Reuse the prepared, transparent texture from the entrance sticker.
  function shade(source, reverse, amount) {
    var image = document.createElement('canvas');
    image.width = source.width; image.height = source.height;
    var paint = image.getContext('2d');
    paint.drawImage(source, 0, 0);
    paint.globalCompositeOperation = 'source-atop';
    paint.fillStyle = reverse ? '#ffffff' : 'rgba(0,45,72,' + amount + ')';
    paint.fillRect(0, 0, image.width, image.height);
    if (reverse && amount) {
      paint.fillStyle = 'rgba(0,45,72,' + amount + ')';
      paint.fillRect(0, 0, image.width, image.height);
    }
    return image;
  }
  addEventListener('imprint-sticker-ready', function (event) {
    var original = event.detail.texture;
    texture = document.createElement('canvas');
    texture.width = Math.min(768, original.width);
    texture.height = Math.round(texture.width * original.height / original.width);
    var paint = texture.getContext('2d');
    paint.imageSmoothingQuality = 'high';
    paint.drawImage(original, 0, 0, texture.width, texture.height);
    for (var i = 0; i < 9; i++) {
      front.push(i ? shade(texture, false, i * .027) : texture);
      back.push(shade(texture, true, i * .024));
    }
    resize(); queue();
  }, { once: true });

  function resize() {
    width = slot.clientWidth; height = slot.clientHeight;
    dpi = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(width * 1.8 * dpi));
    canvas.height = Math.max(1, Math.round(height * 5 * dpi));
    buffer.width = canvas.width; buffer.height = canvas.height;
    previous = -1; queue();
  }

  // Affine texture triangles form one continuous curled sheet.
  function triangle(image, a, b, c) {
    var denominator = a.u * (b.v - c.v) + b.u * (c.v - a.v) + c.u * (a.v - b.v);
    if (Math.abs(denominator) < .001) return;
    var area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(area) < .012) return;
    var aa = (a.x * (b.v - c.v) + b.x * (c.v - a.v) + c.x * (a.v - b.v)) / denominator;
    var bb = (a.y * (b.v - c.v) + b.y * (c.v - a.v) + c.y * (a.v - b.v)) / denominator;
    var cc = (a.x * (c.u - b.u) + b.x * (a.u - c.u) + c.x * (b.u - a.u)) / denominator;
    var dd = (a.y * (c.u - b.u) + b.y * (a.u - c.u) + c.y * (b.u - a.u)) / denominator;
    var ee = (a.x * (b.u * c.v - c.u * b.v) + b.x * (c.u * a.v - a.u * c.v) + c.x * (a.u * b.v - b.u * a.v)) / denominator;
    var ff = (a.y * (b.u * c.v - c.u * b.v) + b.y * (c.u * a.v - a.u * c.v) + c.y * (a.u * b.v - b.u * a.v)) / denominator;
    var cx = (a.x + b.x + c.x) / 3, cy = (a.y + b.y + c.y) / 3;
    function expand(p) {
      var dx = p.x - cx, dy = p.y - cy, length = Math.hypot(dx, dy) || 1;
      return { x: p.x + dx / length * .35, y: p.y + dy / length * .35 };
    }
    var A = expand(a), B = expand(b), C = expand(c);
    surface.save(); surface.beginPath(); surface.moveTo(A.x, A.y);
    surface.lineTo(B.x, B.y); surface.lineTo(C.x, C.y); surface.closePath(); surface.clip();
    surface.transform(aa, bb, cc, dd, ee, ff);
    surface.drawImage(image, 0, 0); surface.restore();
  }

  function draw(p) {
    if (!texture || !width || !height) return;
    ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
    ctx.clearRect(0, 0, width * 1.8, height * 5);
    if (p <= 0) return;
    surface.setTransform(dpi, 0, 0, dpi, 0, 0);
    surface.clearRect(0, 0, width * 1.8, height * 5);
    var w = width, h = w * texture.height / texture.width;
    var x0 = width * .4, y0 = height * 2 + (height - h) / 2;
    var contact = clamp((p - .07) / .86), angle = (1 - smooth(p)) * Math.PI * .92;
    var columns = 48, rows = 3, profile = [{ x: 0, z: 0, angle: 0 }];
    for (var x = 1; x <= columns; x++) {
      var u = (x - .5) / columns;
      var bend = u <= contact ? 0 : angle * smooth((u - contact) / Math.max(.001, 1 - contact));
      var before = profile[x - 1];
      profile.push({ x: before.x + w / columns * Math.cos(bend), z: before.z + w / columns * Math.sin(bend), angle: bend });
    }
    var mesh = [];
    for (var col = 0; col <= columns; col++) {
      var point = profile[col], scale = 1 + point.z / (w * 2);
      mesh[col] = [];
      for (var row = 0; row <= rows; row++) {
        var v = row / rows;
        mesh[col][row] = {
          x: x0 + point.x,
          y: y0 + h / 2 + (v - .5) * h * scale - point.z * .28,
          z: point.z, u: col / columns * texture.width, v: v * texture.height
        };
      }
    }
    if (p >= .999) surface.drawImage(texture, x0, y0, w, h);
    else {
      var strips = [];
      for (var strip = 0; strip < columns; strip++) strips.push(strip);
      strips.sort(function (a, b) { return profile[a].z - profile[b].z; });
      strips.forEach(function (column) {
        var bend = (profile[column].angle + profile[column + 1].angle) / 2;
        var reverse = Math.cos(bend) < 0;
        var shadeIndex = Math.min(8, Math.round((1 - Math.abs(Math.cos(bend))) * 8));
        var image = (reverse ? back : front)[shadeIndex];
        for (var r = 0; r < rows; r++) {
          var a = mesh[column][r], b = mesh[column + 1][r], c = mesh[column + 1][r + 1], d = mesh[column][r + 1];
          triangle(image, a, b, c); triangle(image, a, c, d);
        }
      });
    }
    ctx.save();
    ctx.globalAlpha = smooth(p / .08);
    ctx.translate(x0 + w / 2, y0 + h / 2);
    ctx.translate((1 - p) * w * .07, -(1 - p) * h * .65);
    ctx.rotate((-.025 - (1 - p) * .10));
    ctx.scale(1 + (1 - p) * .08, 1 + (1 - p) * .08);
    ctx.translate(-x0 - w / 2, -y0 - h / 2);
    ctx.shadowColor = 'rgba(0,45,72,' + (.16 + (1 - p) * .16) + ')';
    ctx.shadowBlur = 2 + (1 - p) * 13;
    ctx.shadowOffsetY = 2 + (1 - p) * 12;
    ctx.drawImage(buffer, 0, 0, canvas.width, canvas.height, 0, 0, width * 1.8, height * 5);
    ctx.restore();
  }

  function update() {
    frame = 0;
    if (!texture || document.hidden) return;
    var rect = section.getBoundingClientRect();
    var localTop = slot.getBoundingClientRect().top - rect.top;
    // Keep the gap visible while the sticker lands, also on short screens.
    var start = Math.min(24, innerHeight * .65 - localTop);
    var target = reduced.matches ? 1 : rect.height ? smooth((start - rect.top) / Math.max(110, innerHeight * .21)) : 0;
    displayed = visible && !reduced.matches ? displayed + (target - displayed) * .14 : target;
    if (Math.abs(target - displayed) < .001) displayed = target;
    if (displayed !== previous) {
      previous = displayed; draw(displayed);
      slot.dataset.progress = String(Math.round(displayed * 1000));
      slot.dataset.state = displayed <= 0 ? 'waiting' : displayed >= 1 ? 'attached' : 'attaching';
    }
    if (visible && displayed !== target) queue();
  }
  function queue() { if (!frame) frame = requestAnimationFrame(update); }
  new IntersectionObserver(function (entries) { visible = entries[0].isIntersecting; if (visible) queue(); }, { rootMargin: '250px 0px' }).observe(section);
  new ResizeObserver(resize).observe(slot);
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', resize); document.addEventListener('visibilitychange', queue);
  reduced.addEventListener('change', function () { previous = -1; queue(); });
  if (document.fonts) document.fonts.ready.then(resize);
})();
