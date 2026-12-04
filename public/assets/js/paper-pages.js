(function () {
  'use strict';
  function clamp(n) { return Math.max(0, Math.min(1, n)); }
  function smooth(n) { n = clamp(n); return n * n * (3 - 2 * n); }
  function hash(n) { var x = Math.sin(n * 127.1 + 91.73) * 43758.5453; return x - Math.floor(x); }
  function noise(x, seed) { var i = Math.floor(x), t = smooth(x - i); return hash(i + seed) * (1 - t) + hash(i + seed + 1) * t; }

  window.ImprintPageStack = function (canvas, stage, plates) {
    var ctx = canvas.getContext('2d');
    var controls = stage.querySelector('.controls');
    var introCanvas = stage.querySelector('#scene');
    var sheets = plates[0].parentElement;
    var palette = window.IMPRINT_PALETTE;
    var pages = plates.map(function (plate) {
      var name = plate.dataset.page;
      return { name: name, color: palette[name] };
    });
    var tearStyles = [
      { direction: 'right-left', angle: 4, curl: .30 },
      { direction: 'left-right', angle: 3, curl: .27 },
      { direction: 'right-left', angle: -2.5, curl: .28 },
      { direction: 'left-right', angle: 2, curl: .27 },
      { direction: 'right-left', angle: -2, curl: .28 },
      { direction: 'left-right', angle: 2.5, curl: .27 }
    ];
    var width = 1, height = 1, dpi = 1, paperHeight = 1, headroom = 1, transitions = [], flowEnabled = false, tearing = -1;
    var reduced = matchMedia('(prefers-reduced-motion: reduce)');
    var tile = document.createElement('canvas'); tile.width = tile.height = 256;
    var tileCtx = tile.getContext('2d'), pixels = tileCtx.createImageData(256, 256);
    for (var y = 0; y < 256; y++) {
      for (var x = 0; x < 256; x++) {
        var index = (y * 256 + x) * 4;
        var broad = noise(x * .049 + noise(y * .06, 44) * 8, 51);
        var grain = hash(x * 1.9 + y * 271.3);
        var grey = 234 + (broad - .5) * 25 + (grain - .5) * 23;
        pixels.data[index] = grey; pixels.data[index + 1] = grey; pixels.data[index + 2] = grey - 3; pixels.data[index + 3] = 255;
      }
    }
    tileCtx.putImageData(pixels, 0, 0);
    tileCtx.lineWidth = .45;
    for (var f = 0; f < 750; f++) {
      var fx = hash(f + 13) * 256, fy = hash(f + 413) * 256;
      tileCtx.strokeStyle = f % 3 ? 'rgba(255,255,255,.23)' : 'rgba(130,130,125,.14)';
      tileCtx.beginPath(); tileCtx.moveTo(fx, fy);
      tileCtx.quadraticCurveTo(fx + 1, fy + 1, fx + 2 + hash(f + 2) * 4, fy + hash(f + 51) * 3); tileCtx.stroke();
    }
    var paperPattern = ctx.createPattern(tile, 'repeat');
    var curlTexture = document.createElement('canvas'); curlTexture.width = 512; curlTexture.height = 96;
    var curlTextureCtx = curlTexture.getContext('2d');
    var curlPixels = curlTextureCtx.createImageData(curlTexture.width, curlTexture.height);
    var api = this;
    this.progress = 0; this.totalDistance = 1; this.active = false; this.section = 0; this.atEnd = false;

    function selectSection(index) {
      api.section = index; stage.dataset.section = pages[index].name;
    }

    function activateTear(index) {
      if (tearing === index) return;
      plates.forEach(function (plate) {
        plate.removeAttribute('data-tearing'); plate.removeAttribute('data-receiving');
        plate.style.removeProperty('clip-path');
      });
      tearing = index;
      if (index >= 0) {
        plates[index].setAttribute('data-tearing', 'true');
        plates[index + 1].setAttribute('data-receiving', 'true');
      }
    }

    function measureFlow() {
      transitions = [];
      if (!flowEnabled) { api.totalDistance = 1; return; }
      var band = Math.max(20, Math.min(69, Math.min(width, height) * .065));
      var exit = Math.max(height * .24, band * 1.4 + height * .07 + 36);
      for (var i = 1; i < plates.length; i++) {
        var top = plates[i].offsetTop;
        transitions.push({ start: top - height, end: top + exit, from: i - 1, to: i });
      }
      api.totalDistance = Math.max(1, sheets.offsetHeight - height);
    }

    // Editorial content can grow on narrow screens or after the local font loads.
    // Re-measure native offsets without translating the incoming content.
    var flowObserver = new ResizeObserver(function () { if (flowEnabled) measureFlow(); });
    plates.forEach(function (plate) { flowObserver.observe(plate); });

    this.setEnabled = function (enabled) {
      flowEnabled = Boolean(enabled); sheets.dataset.ready = String(flowEnabled);
      plates.forEach(function (plate, i) {
        plate.toggleAttribute('inert', !flowEnabled && i !== 0);
        if (flowEnabled || i === 0) plate.removeAttribute('aria-hidden');
        else plate.setAttribute('aria-hidden', 'true');
      });
      measureFlow();
    };

    this.resize = function (w, h, pixelRatio, introDistance) {
      width = w; height = h; dpi = pixelRatio;
      var band = Math.max(20, Math.min(69, Math.min(w, h) * .065));
      var exit = Math.max(h * .24, band * 1.4 + h * .07 + 36);
      headroom = Math.ceil(h * .07 + 32);
      paperHeight = Math.ceil(h + Math.max(180, band * 3) + exit + headroom + 12);
      canvas.width = Math.round(w * dpi); canvas.height = Math.round(paperHeight * dpi);
      canvas.style.width = w + 'px'; canvas.style.height = paperHeight + 'px';
      sheets.style.setProperty('--entry-height', (h + introDistance) + 'px');
      sheets.style.setProperty('--page-height', Math.round(h * 1.84) + 'px');
      sheets.style.setProperty('--footer-height', Math.round(h * 1.47) + 'px');
      sheets.style.setProperty('--paper-overhang', (h + 240) + 'px');
      measureFlow();
    };

    function paintCurlMaterial(angle, radius, depth, length, front, mirrored) {
      var w = curlTexture.width, h = curlTexture.height, data = curlPixels.data;
      for (var y = 0; y < h; y++) {
        var v = y / (h - 1), flareDerivative = .82 + .18 * Math.sin(v * Math.PI * .5) + v * .18 * Math.cos(v * Math.PI * .5) * Math.PI * .5;
        for (var x = 0; x < w; x++) {
          var u = x / (w - 1), theta = angle * u + .045 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI);
          var nx = -depth * Math.sin(theta) * length;
          var ny = depth * radius * flareDerivative * (1 - Math.cos(theta));
          var nz = radius * Math.cos(theta) * length;
          var back = nx * .12 + ny * .20 + nz < 0, sign = back ? -1 : 1;
          var normal = Math.hypot(nx, ny, nz) || 1;
          nx = nx / normal * sign; ny = ny / normal * sign; nz = nz / normal * sign;
          var light = Math.max(0, nx * (mirrored ? .52 : -.52) + ny * -.42 + nz * .74);
          var shade = .42 + Math.min(1, light) * .58;
          var sheen = back ? Math.pow(Math.max(0, nx * (mirrored ? .25 : -.25) + ny * -.10 + nz * .963), 22) * 8 : 0;
          var grain = (pixels.data[(((y * 3) % 256) * 256 + x % 256) * 4] - 234) * .10;
          var index = (y * w + x) * 4, base = back ? [248, 247, 240] : front;
          for (var channel = 0; channel < 3; channel++) data[index + channel] = Math.min(255, Math.max(0, base[channel] * shade + sheen + grain));
          data[index + 3] = 255;
        }
      }
      curlTextureCtx.putImageData(curlPixels, 0, 0);
    }

    function curlTriangle(a, b, c) {
      var det = a.u * (b.v - c.v) + b.u * (c.v - a.v) + c.u * (a.v - b.v);
      var area = (b.px - a.px) * (c.py - a.py) - (b.py - a.py) * (c.px - a.px);
      if (Math.abs(det) < .0001 || Math.abs(area) < .015) return;
      if (Math.min(a.px, b.px, c.px) > width + 16 || Math.max(a.px, b.px, c.px) < -16 || Math.min(a.py, b.py, c.py) > height + 16 || Math.max(a.py, b.py, c.py) < -16) return;
      var aa = (a.px * (b.v - c.v) + b.px * (c.v - a.v) + c.px * (a.v - b.v)) / det;
      var bb = (a.py * (b.v - c.v) + b.py * (c.v - a.v) + c.py * (a.v - b.v)) / det;
      var cc = (a.px * (c.u - b.u) + b.px * (a.u - c.u) + c.px * (b.u - a.u)) / det;
      var dd = (a.py * (c.u - b.u) + b.py * (a.u - c.u) + c.py * (b.u - a.u)) / det;
      var ee = (a.px * (b.u * c.v - c.u * b.v) + b.px * (c.u * a.v - a.u * c.v) + c.px * (a.u * b.v - b.u * a.v)) / det;
      var ff = (a.py * (b.u * c.v - c.u * b.v) + b.py * (c.u * a.v - a.u * c.v) + c.py * (a.u * b.v - b.u * a.v)) / det;
      var longest = Math.max(Math.hypot(b.px - a.px, b.py - a.py), Math.hypot(c.px - b.px, c.py - b.py), Math.hypot(a.px - c.px, a.py - c.py));
      var padding = Math.min(.85, Math.abs(area) / Math.max(.001, longest) * .40);
      function expanded(p, previous, next) {
        var sign = area > 0 ? 1 : -1;
        var l1 = Math.hypot(p.px - previous.px, p.py - previous.py) || 1, l2 = Math.hypot(next.px - p.px, next.py - p.py) || 1;
        var n1x = (p.py - previous.py) / l1 * sign, n1y = -(p.px - previous.px) / l1 * sign;
        var nx = n1x + (next.py - p.py) / l2 * sign, ny = n1y - (next.px - p.px) / l2 * sign;
        var n = Math.hypot(nx, ny) || 1; nx /= n; ny /= n;
        var distance = Math.min(12, padding / Math.max(.02, nx * n1x + ny * n1y));
        return { x: p.px + nx * distance, y: p.py + ny * distance };
      }
      var A = expanded(a, c, b), B = expanded(b, a, c), C = expanded(c, b, a);
      ctx.save(); ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.lineTo(C.x, C.y); ctx.closePath(); ctx.clip();
      ctx.transform(aa, bb, cc, dd, ee, ff); ctx.drawImage(curlTexture, 0, 0); ctx.restore();
    }

    function drawPaperCurl(t, tipX, tipTop, bottom, vertical, foldW, color, mirrored) {
      var mobile = width < 600, rows = mobile ? 28 : 40, columns = mobile ? 22 : 28;
      var curlAngle = Math.PI + .24 + Math.sin(t * Math.PI) * .18;
      var depthRadius = Math.min(120, Math.max(18, foldW * .33)) * (.82 + .18 * Math.sin(t * Math.PI));
      var endY = bottom + foldW * .30, length = endY - tipTop;
      var camera = Math.max(1100, width * 1.8, height * 2);
      var grid = [], faces = [], maxDepth = 0, contact = new Path2D();
      var shadowLeft = [], shadowRight = [];
      var frontColor = [parseInt(color.slice(1, 3), 16), parseInt(color.slice(3, 5), 16), parseInt(color.slice(5, 7), 16)];
      paintCurlMaterial(curlAngle, foldW, depthRadius, length, frontColor, mirrored);
      for (var row = 0; row <= rows; row++) {
        var v = row / rows, y = tipTop + length * v;
        var flare = v * (.82 + .18 * Math.sin(v * Math.PI * .5));
        var radius = foldW * flare, depth = depthRadius * flare, anchor = vertical(y), points = [];
        var left = null, right = null;
        for (var col = 0; col <= columns; col++) {
          var u = col / columns;
          var angle = curlAngle * u + .045 * Math.sin(v * Math.PI) * Math.sin(u * Math.PI);
          var x = anchor + radius * Math.sin(angle), z = depth * (1 - Math.cos(angle));
          var perspective = camera / (camera - z);
          var p = { x: x, y: y, z: z, u: u * curlTexture.width, v: v * curlTexture.height,
            px: anchor + (x - anchor) * perspective - z * .12,
            py: tipTop + (y - tipTop) * (1 + (perspective - 1) * .10) - z * .20 };
          points.push(p); maxDepth = Math.max(maxDepth, z);
          var ground = { x: x + z * (mirrored ? -.52 : .52), y: y + z * .28 };
          if (!left || ground.x < left.x) left = ground;
          if (!right || ground.x > right.x) right = ground;
        }
        grid.push(points); shadowLeft.push(left); shadowRight.push(right);
        if (!row) contact.moveTo(anchor, y); else contact.lineTo(anchor, y);
      }
      for (var r = 0; r < rows; r++) {
        for (var c = 0; c < columns; c++) {
          var a = grid[r][c], b = grid[r][c + 1], d = grid[r + 1][c], e = grid[r + 1][c + 1];
          faces.push({ points: [a, b, e, d], depth: (a.z + b.z + d.z + e.z) * .25 });
        }
      }
      faces.sort(function (a, b) { return a.depth - b.depth; });

      ctx.save();
      // The lower end remains beyond the viewport even when the sheet is lifted.
      ctx.beginPath(); ctx.rect(-width, -height, width * 3, height * 2 + Math.max(180, height * .2)); ctx.clip();
      var shadow = new Path2D(); shadow.moveTo(shadowLeft[0].x, shadowLeft[0].y);
      shadowLeft.forEach(function (p) { shadow.lineTo(p.x, p.y); });
      for (var sr = shadowRight.length - 1; sr >= 0; sr--) shadow.lineTo(shadowRight[sr].x, shadowRight[sr].y);
      shadow.closePath();
      ctx.save(); ctx.filter = 'blur(' + Math.max(5, Math.min(16, depthRadius * .10)).toFixed(1) + 'px)';
      ctx.fillStyle = 'rgba(4,9,17,.23)'; ctx.fill(shadow); ctx.restore();
      ctx.save(); ctx.strokeStyle = 'rgba(3,7,12,.30)'; ctx.lineWidth = Math.max(2, Math.min(8, foldW * .025));
      ctx.shadowColor = 'rgba(2,5,10,.25)'; ctx.shadowBlur = 6; ctx.stroke(contact); ctx.restore();

      faces.forEach(function (face) {
        var p = face.points; curlTriangle(p[0], p[1], p[2]); curlTriangle(p[0], p[2], p[3]);
      });

      var lip = new Path2D();
      grid.forEach(function (points, index) {
        var p = points[columns]; if (!index) lip.moveTo(p.px, p.py); else lip.lineTo(p.px, p.py);
      });
      ctx.strokeStyle = 'rgba(105,110,104,.60)'; ctx.lineWidth = 1.6; ctx.stroke(lip);
      ctx.strokeStyle = 'rgba(255,255,248,.88)'; ctx.lineWidth = .65; ctx.stroke(lip);
      ctx.restore();
      stage.dataset.paperModel = 'curved-mesh'; stage.dataset.paperMeshFaces = String(faces.length);
      stage.dataset.paperDepth = maxDepth.toFixed(1);
    }

    function drawTear(t, seed, style, seamY, outgoing) {
      // The paper canvas and the clipped section share a native scrolling layer.
      // Both sides of their join use exactly the same sampled edge.
      ctx.save();
      if (style.direction === 'left-right') {
        ctx.translate(width, 0); ctx.scale(-1, 1);
      }
      var band = Math.max(20, Math.min(69, Math.min(width, height) * .065));
      var bleed = Math.max(180, band * 3);
      var sweep = smooth(t / .80), release = smooth((t - .66) / .34);
      var tipX = width + 20 - (width + 36) * sweep - (width * .46 + bleed) * release;
      var slope = Math.tan(style.angle * Math.PI / 180);
      slope = Math.sign(slope) * Math.min(Math.abs(slope), height * .14 / width);
      var textureScale = Math.min(width, height) < 600 ? .62 : 1;
      var step = width < 600 ? 2 : 3;
      function edge(x) {
        // At every fixed x this line moves up exactly with native scroll. The tear
        // tip travels along it, without lowering the page before raising it again.
        return seamY + (width * .5 - x) * slope + ((noise(x * .018, seed) - .5) * 15 + (noise(x * .071, seed + 91) - .5) * 10 + (noise(x * .39, seed + 13) - .5) * 4) * textureScale;
      }
      function thickness(x) { return band * (.78 + noise(x * .011, seed + 313) * .42) + (noise(x * .103, seed + 88) - .5) * 6 * textureScale; }
      var tipTop = edge(tipX);
      function vertical(y) {
        var rough = (noise(y * .046, seed + 82) - noise(tipTop * .046, seed + 82)) * 12 * textureScale;
        rough += (noise(y * .27, seed + 9) - noise(tipTop * .27, seed + 9)) * 3;
        return tipX + rough * smooth(Math.abs(y - tipTop) / 24);
      }
      var start = Math.max(-bleed, tipX), right = width + bleed, bottom = height + bleed;
      var edgePoints = [[start, edge(start)]];
      for (var xx = start + step; xx < right; xx += step) edgePoints.push([xx, edge(xx)]);
      edgePoints.push([right, edge(right)]);
      var front = [[-bleed, -bleed], [right, -bleed]].concat(edgePoints.slice().reverse());
      if (tipX > -bleed) {
        for (var yy = tipTop; yy < bottom; yy += 3) front.push([vertical(yy), yy]);
        front.push([vertical(bottom), bottom], [-bleed, bottom]);
      }
      var top = outgoing.getBoundingClientRect().top;
      outgoing.style.clipPath = 'polygon(' + front.map(function (p) {
        return (style.direction === 'left-right' ? width - p[0] : p[0]).toFixed(2) + 'px ' + (p[1] - top).toFixed(2) + 'px';
      }).join(',') + ')';

      // A small underlap closes antialiasing seams without changing the torn outline.
      var rim = new Path2D(); rim.moveTo(edgePoints[0][0], edgePoints[0][1] - 1.5);
      edgePoints.forEach(function (p) { rim.lineTo(p[0], p[1] - 1.5); });
      for (var ri = edgePoints.length - 1; ri >= 0; ri--) {
        var point = edgePoints[ri]; rim.lineTo(point[0], point[1] + thickness(point[0]));
      }
      rim.closePath();
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.32)'; ctx.shadowBlur = 15; ctx.shadowOffsetY = 5;
      ctx.fillStyle = paperPattern; ctx.fill(rim); ctx.restore();

      ctx.save(); ctx.lineWidth = .55; ctx.strokeStyle = 'rgba(255,255,248,.65)'; ctx.beginPath();
      for (var fibre = start; fibre < right; fibre += 5) {
        var upper = edge(fibre), lower = upper + thickness(fibre), length = 1.5 + hash(fibre + seed) * 4;
        ctx.moveTo(fibre, upper + 1); ctx.lineTo(fibre - 1, upper - length);
        ctx.moveTo(fibre + 1, lower - 1); ctx.lineTo(fibre + 2, lower + length * .65);
      }
      ctx.stroke(); ctx.restore();

      // A double-sided projected mesh rolls over itself at the moving tear tip.
      if (tipX < width + 20 && tipTop < bottom) {
        var remaining = bottom - tipTop;
        var foldW = Math.min(width * style.curl, Math.max(width * .18, remaining * .54));
        drawPaperCurl(t, tipX, tipTop, bottom, vertical, foldW, pages[tearing].color, style.direction === 'left-right');
      }
      ctx.restore();
    }

    this.render = function (scrollY, enabled) {
      api.progress = clamp(scrollY / api.totalDistance);
      api.atEnd = enabled && scrollY >= api.totalDistance - .5;
      stage.dataset.bookEnd = String(api.atEnd);
      if (!enabled || !flowEnabled || !transitions.length || scrollY < transitions[0].start) {
        canvas.hidden = true; api.active = false; selectSection(0);
        activateTear(-1); introCanvas.hidden = false;
        controls.removeAttribute('inert'); introCanvas.removeAttribute('aria-hidden');
        stage.dataset.pageTurn = '0'; stage.dataset.pageTransition = '-1'; return;
      }
      canvas.hidden = false; api.active = true;
      introCanvas.hidden = true;
      introCanvas.setAttribute('aria-hidden', 'true');
      ctx.setTransform(dpi, 0, 0, dpi, 0, 0); ctx.clearRect(0, 0, width, paperHeight);
      var active = null, current = 0;
      for (var i = 0; i < transitions.length; i++) {
        if (scrollY >= transitions[i].end) current = transitions[i].to;
        else if (scrollY >= transitions[i].start) { active = transitions[i]; break; }
        else break;
      }
      if (active) {
        controls.setAttribute('inert', '');
        var t = clamp((scrollY - active.start) / (active.end - active.start));
        var style = tearStyles[active.from];
        activateTear(reduced.matches ? -1 : active.from);
        var seamY = plates[active.to].getBoundingClientRect().top;
        // The absolute document anchor does not depend on scroll progress. Native
        // scrolling therefore carries the rim and the section together between frames.
        canvas.style.top = (plates[active.to].offsetTop - headroom) + 'px';
        ctx.setTransform(dpi, 0, 0, dpi, 0, (headroom - seamY) * dpi);
        if (!reduced.matches) drawTear(t, 193 + active.from * 919, style, seamY, plates[active.from]);
        stage.dataset.pageEdgeY = seamY.toFixed(2);
        stage.dataset.tearDirection = style.direction;
        selectSection(t < .55 ? active.from : active.to);
        stage.dataset.pageTurn = String(Math.round(t * 1000)); stage.dataset.pageTransition = String(active.from);
      } else {
        controls.removeAttribute('inert');
        activateTear(-1); selectSection(current);
        stage.dataset.pageTurn = '1000'; stage.dataset.pageTransition = '-1';
      }
    };
    this.reset = function () { api.progress = 0; api.atEnd = false; api.active = false; canvas.hidden = true; introCanvas.hidden = false; activateTear(-1); api.setEnabled(false); controls.removeAttribute('inert'); introCanvas.removeAttribute('aria-hidden'); selectSection(0); stage.dataset.bookEnd = 'false'; stage.dataset.pageTurn = '0'; stage.dataset.pageTransition = '-1'; };
    this.reset();
  };
})();
