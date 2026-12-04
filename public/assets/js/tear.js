(function () {
  'use strict';
  var palette = window.IMPRINT_PALETTE;
  var stage = document.getElementById('stage');
  var canvas = document.getElementById('scene');
  var ctx = canvas.getContext('2d', { alpha: false });
  var heroFront = document.getElementById('hero-front');
  var heroFrontCtx = heroFront.getContext('2d');
  var gadgets = new window.ImprintGadgets(document.getElementById('gadget-layer'), stage);
  var flapCanvas = document.createElement('canvas');
  var flapCtx = flapCanvas.getContext('2d');
  var restartButton = document.getElementById('restart');
  var handle = document.getElementById('tear-handle');
  var cueText = document.getElementById('cue-text');
  var soundButton = document.getElementById('sound-toggle');
  var soundLabel = document.getElementById('sound-label');
  var phaseLabel = document.getElementById('phase');
  var loadingLabel = document.getElementById('loading');
  var scrollTrack = document.getElementById('scroll-track');
  var scrollCopy = document.getElementById('scroll-copy');
  var pageBook = new window.ImprintPageStack(document.getElementById('paper-pages'), stage, Array.from(document.querySelectorAll('[data-page]')));
  var reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  var graphics, layout, progress = 0, playing = false, ready = false;
  var frameId = 0, lastTime = 0, resizeFrame = 0;
  var TEAR_MS = 2000, duration = 4400, lastPhase = '', dragging = false;
  var plate = new window.ImprintHeroPlate(document.getElementById('hero-plate'), stage, {start:TEAR_MS+1520,duration:880});
  var manualTear = 0, committed = false, dragStartX = 0, dragStartTear = 0;
  var activePointer = null, pausedByVisibility = false;
  var soundEnabled = true, paperAudio = null, segmentCount = 0;
  var scrollUnlocked = false, peelProgress = 0, peelDistance = 1, peelFrame = 0, peelCache = null;
  var lastPeelState = 'attached';
  var gadgetSnapshotPending = false, gadgetSnapshotToken = 0;
  var settledHeroPainted = false, peelGonePainted = false;
  function setStageData(key, value) { if (stage.dataset[key] !== value) stage.dataset[key] = value; }
  // Arrivo: l'adesivo entra capovolto (si vede il retro bianco) e si stende sul fondo lungo una piega diagonale,
  // fermandosi con l'angolo in alto a sinistra ancora sollevato. Solo dopo si può strappare.
  var ARRIVAL_MS = 1650, arrival = 0, arrived = false, arrivalFrame = 0, focusAfterArrival = false;
  var arrivalCanvas = document.createElement('canvas'), arrivalCtx = arrivalCanvas.getContext('2d');
  var layoutPanel=new window.ImprintLayoutPanel(new window.ImprintHeroLayout(gadgets,plate),stage,function(open,whole){
    if(!ready)return;
    if(open){endDrag();pause();committed=true;manualTear=1;peelProgress=0;peelCache=null;gadgetSnapshotToken++;gadgetSnapshotPending=false;window.scrollTo(0,0);setProgress(1);updatePeelControl();}
    gadgets.setEditing(open,whole);plate.setEditing(open);render(progress);
  },function(){peelCache=null;if(ready)render(progress);});
  var fingerprint = Array.from(document.querySelectorAll('[data-fingerprint-ridge]')).map(function (path) {
    return { path: new Path2D(path.getAttribute('d')), length: path.getTotalLength() };
  });
  var SHADE_COUNT = 9;

  function clamp(n) { return Math.max(0, Math.min(1, n)); }
  function smooth(n) { n = clamp(n); return n * n * (3 - 2 * n); }
  function outCubic(n) { return 1 - Math.pow(1 - clamp(n), 3); }
  function noise(n) { var x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function surface(w, h, read) {
    var element = document.createElement('canvas'); element.width = Math.ceil(w); element.height = Math.ceil(h);
    return { canvas: element, ctx: element.getContext('2d', read ? { willReadFrequently: true } : undefined) };
  }

  // The supplied recording is decoded locally after the first explicit gesture.
  // A continuous voice follows the tear position, with short fades when pausing or seeking.
  function unlockPaperAudio() {
    if (!soundEnabled) return;
    try {
      if (!paperAudio) {
        var AudioEngine = window.AudioContext || window.webkitAudioContext;
        if (!AudioEngine) { stage.dataset.soundState = 'unavailable'; return; }
        var engine = new AudioEngine({ latencyHint: 'interactive' });
        var master = engine.createGain(); master.gain.value = .86; master.connect(engine.destination);
        var encoded = document.getElementById('paper-sound').getAttribute('src').split(',')[1];
        var raw = atob(encoded), bytes = new Uint8Array(raw.length);
        for (var i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
        var audio = paperAudio = {
          engine: engine, master: master, buffer: null, voice: null, nodes: new Set(),
          watchdog: 0, pendingMotion: null, lastMotionAt: 0, lastPosition: 0, rate: 1
        };
        stage.dataset.soundState = 'loading';
        var resumed = engine.state === 'suspended' ? engine.resume() : Promise.resolve();
        Promise.all([engine.decodeAudioData(bytes.buffer), resumed]).then(function (decoded) {
          audio.buffer = decoded[0]; stage.dataset.soundDuration = audio.buffer.duration.toFixed(3);
          stage.dataset.soundState = soundEnabled ? 'ready' : 'muted';
          var pending = audio.pendingMotion; audio.pendingMotion = null;
          if (soundEnabled && pending && performance.now() - pending.at < 160) paperScrape(pending.position, pending.strength);
        }).catch(function () { stage.dataset.soundState = 'unavailable'; });
      } else if (paperAudio.engine.state === 'suspended') {
        paperAudio.engine.resume().then(function () {
          if (soundEnabled && paperAudio.buffer && !paperAudio.voice) stage.dataset.soundState = 'ready';
        }).catch(function () { stage.dataset.soundState = 'unavailable'; });
      }
    } catch (error) { stage.dataset.soundState = 'unavailable'; }
  }

  function fadePaperVoice(voice) {
    if (!voice || voice.fading) return;
    voice.fading = true;
    var now = paperAudio.engine.currentTime;
    voice.envelope.gain.cancelScheduledValues(now);
    voice.envelope.gain.setTargetAtTime(.0001, now, .006);
    try { voice.source.stop(now + .028); } catch (error) { /* Already ended. */ }
  }

  function paperScrape(position, strength) {
    if (!soundEnabled || !paperAudio) return;
    var audio = paperAudio, motionAt = performance.now();
    position = clamp(position);
    if (!audio.buffer || audio.engine.state !== 'running') {
      audio.pendingMotion = { position: position, strength: strength, at: motionAt }; return;
    }
    var now = audio.engine.currentTime;
    var target = position * Math.max(.01, audio.buffer.duration - .025);
    var elapsed = (motionAt - audio.lastMotionAt) / 1000;
    var distance = Math.max(0, position - audio.lastPosition);
    var desired = elapsed > .008 && elapsed < .18 ? distance * audio.buffer.duration / elapsed : 1;
    desired = Math.max(.65, Math.min(1.85, desired));
    audio.rate = audio.rate * .62 + desired * .38;
    var voice = audio.voice;
    var head = voice ? voice.offset + (now - voice.startedAt) * voice.rate : -1;
    if (!voice || voice.fading || Math.abs(head - target) > .17) {
      fadePaperVoice(voice);
      var source = audio.engine.createBufferSource(), envelope = audio.engine.createGain();
      source.buffer = audio.buffer; source.playbackRate.value = audio.rate;
      envelope.gain.setValueAtTime(.0001, now);
      envelope.gain.exponentialRampToValueAtTime(.66 + clamp(strength) * .2, now + .010);
      source.connect(envelope); envelope.connect(audio.master);
      voice = { source: source, envelope: envelope, offset: target, startedAt: now, rate: audio.rate, fading: false };
      audio.voice = voice; audio.nodes.add(voice);
      source.onended = function () {
        audio.nodes.delete(voice); if (audio.voice === voice) audio.voice = null;
        source.disconnect(); envelope.disconnect();
        if (!audio.nodes.size) stage.dataset.soundState = soundEnabled ? 'ready' : 'muted';
      };
      source.start(now, Math.min(target, audio.buffer.duration - .012));
      stage.dataset.soundSegments = String(++segmentCount);
    } else {
      voice.offset = head; voice.startedAt = now; voice.rate = audio.rate;
      voice.source.playbackRate.setTargetAtTime(audio.rate, now, .025);
      voice.envelope.gain.setTargetAtTime(.66 + clamp(strength) * .2, now, .020);
    }
    audio.lastPosition = position; audio.lastMotionAt = motionAt;
    stage.dataset.soundState = 'active'; stage.dataset.soundPosition = String(Math.round(position * 1000));
    clearTimeout(audio.watchdog);
    audio.watchdog = setTimeout(stopPaperAudio, 110);
  }

  function stopPaperAudio() {
    if (!paperAudio) return;
    var audio = paperAudio; clearTimeout(audio.watchdog); audio.watchdog = 0;
    audio.pendingMotion = null; audio.lastMotionAt = 0;
    audio.nodes.forEach(fadePaperVoice); audio.voice = null;
    stage.dataset.soundState = soundEnabled ? (audio.buffer ? 'ready' : 'loading') : 'muted';
  }

  function updateSoundControl() {
    soundButton.setAttribute('aria-pressed', String(soundEnabled));
    soundButton.setAttribute('aria-label', soundEnabled ? 'Disattiva il suono della carta' : 'Attiva il suono della carta');
    soundLabel.textContent = soundEnabled ? 'Suono attivo' : 'Suono disattivato';
    stage.dataset.soundEnabled = String(soundEnabled);
    if (paperAudio) paperAudio.master.gain.setTargetAtTime(soundEnabled ? .86 : .0001, paperAudio.engine.currentTime, .015);
    if (!soundEnabled) { stopPaperAudio(); stage.dataset.soundState = 'muted'; }
  }

  // Only the rendering matte changes: both approved source PNGs remain unmodified.
  function prepareMatte(image) {
    var temp = surface(image.naturalWidth, image.naturalHeight, true);
    temp.ctx.drawImage(image, 0, 0);
    var pixels = temp.ctx.getImageData(0, 0, temp.canvas.width, temp.canvas.height);
    var data = pixels.data;
    var bounds = { left: temp.canvas.width, top: temp.canvas.height, right: 0, bottom: 0 };
    for (var y = 0; y < temp.canvas.height; y++) {
      for (var x = 0; x < temp.canvas.width; x++) {
        var index = (y * temp.canvas.width + x) * 4;
        var luminance = data[index] * .2126 + data[index + 1] * .7152 + data[index + 2] * .0722;
        var alpha = smooth((luminance - 48) / 34);
        data[index + 3] = Math.round(alpha * 255);
        if (alpha > .7) {
          bounds.left = Math.min(bounds.left, x); bounds.right = Math.max(bounds.right, x);
          bounds.top = Math.min(bounds.top, y); bounds.bottom = Math.max(bounds.bottom, y);
        }
      }
    }
    temp.ctx.putImageData(pixels, 0, 0);
    return { canvas: temp.canvas, bounds: bounds };
  }

  function cropForRendering(image, bounds) {
    var result = surface(bounds.width, bounds.height, true);
    result.ctx.drawImage(image, bounds.left, bounds.top, bounds.width, bounds.height, 0, 0, bounds.width, bounds.height);
    return result;
  }

  function makeShades(source, count) {
    count = count || SHADE_COUNT;
    var variants = [];
    for (var i = 0; i < count; i++) {
      var layer = surface(source.width, source.height);
      layer.ctx.drawImage(source, 0, 0);
      if (i) {
        layer.ctx.globalCompositeOperation = 'source-atop';
        layer.ctx.fillStyle = 'rgba(7,15,24,' + (i / (count - 1) * .312) + ')';
        layer.ctx.fillRect(0, 0, source.width, source.height);
      }
      variants.push(layer.canvas);
    }
    return variants;
  }

  function prepareGraphics(intactImage, tornImage) {
    var original = prepareMatte(intactImage);
    var torn = prepareMatte(tornImage);
    var bounds = {
      left: Math.max(0, original.bounds.left - 8), top: Math.max(0, original.bounds.top - 8),
      width: original.bounds.right - original.bounds.left + 17,
      height: original.bounds.bottom - original.bounds.top + 17
    };
    var intact = cropForRendering(original.canvas, bounds);
    var lower = cropForRendering(torn.canvas, bounds);
    var w = bounds.width, h = bounds.height;
    var fullData = intact.ctx.getImageData(0, 0, w, h);
    var lowerData = lower.ctx.getImageData(0, 0, w, h);
    var seam = new Float32Array(w), maxSeam = 0;
    for (var x = 0; x < w; x++) {
      var first = -1;
      for (var y = Math.floor(h * .22); y < h * .74; y++) {
        if (lowerData.data[(y * w + x) * 4 + 3] > 75) { first = y; break; }
      }
      seam[x] = first === -1 ? h * .48 : first;
    }
    // Small transparent gaps in the die-cut silhouette are not extra tear notches.
    for (var s = 0; s < w; s++) {
      var sample = [];
      for (var d = -3; d <= 3; d++) sample.push(seam[Math.max(0, Math.min(w - 1, s + d))]);
      sample.sort(function (a, b) { return a - b; });
      seam[s] = sample[3]; maxSeam = Math.max(maxSeam, seam[s]);
    }
    var meshHeight = Math.min(h, Math.ceil(maxSeam + 10));
    var front = surface(w, meshHeight, true), back = surface(w, meshHeight, true);
    var frontPixels = front.ctx.createImageData(w, meshHeight);
    var backPixels = back.ctx.createImageData(w, meshHeight);
    for (var yy = 0; yy < meshHeight; yy++) {
      for (var xx = 0; xx < w; xx++) {
        var k = (yy * w + xx) * 4;
        var remaining = lowerData.data[k + 3] / 255;
        var withinUpper = 1 - smooth((yy - seam[xx] - 3) / 7);
        var a = Math.round(fullData.data[k + 3] * (1 - remaining) * withinUpper);
        var rim = clamp(1 - Math.abs(yy - seam[xx]) / 3) * .75;
        frontPixels.data[k] = fullData.data[k] * (1 - rim) + 249 * rim;
        frontPixels.data[k + 1] = fullData.data[k + 1] * (1 - rim) + 249 * rim;
        frontPixels.data[k + 2] = fullData.data[k + 2] * (1 - rim) + 243 * rim;
        frontPixels.data[k + 3] = a;
        var grain = noise(xx * 7 + yy * 311) * 5;
        backPixels.data[k] = 249 - grain; backPixels.data[k + 1] = 248 - grain;
        backPixels.data[k + 2] = 241 - grain; backPixels.data[k + 3] = a;
      }
    }
    front.ctx.putImageData(frontPixels, 0, 0); back.ctx.putImageData(backPixels, 0, 0);
    var backside = surface(w, h, true);
    backside.ctx.drawImage(intact.canvas, 0, 0);
    backside.ctx.globalCompositeOperation = 'source-in';
    backside.ctx.fillStyle = '#fbfaf3'; backside.ctx.fillRect(0, 0, w, h);
    return {
      width: w, height: h, seam: seam, meshHeight: meshHeight,
      intact: intact.canvas, lower: lower.canvas, backside: backside.canvas,
      front: makeShades(front.canvas), back: makeShades(back.canvas)
    };
  }

  function resize() {
    var width = stage.clientWidth, height = stage.clientHeight;
    var dpi = Math.min(devicePixelRatio || 1, 2);
    var availableHeight = Math.max(200, height - 180);
    var displayWidth = Math.min(width * .91, 1440, availableHeight * 1.85);
    var scale = displayWidth / graphics.width;
    var mobile = width < 600;
    // telefono: il logo scende e i gadget hanno più spazio in altezza sopra di lui
    var centerY = Math.min(availableHeight * (mobile ? .76 : .70), availableHeight - graphics.height * scale * .5);
    centerY = Math.max(graphics.height * scale * .5 + 24, centerY);
    var seamY = centerY + (graphics.meshHeight - graphics.height * .5 - 18) * scale;
    var productWidth = Math.min(width * .94, displayWidth * .96, (seamY - 40) * 2.5);
    var productHeight = Math.min(productWidth * (mobile ? .72 : .50), Math.max(100, seamY - 36));
    var printSize = Math.min(displayWidth * (mobile ? .3 : .24), (seamY - 36) * .59);
    var productTop = seamY - productHeight;
    layout = {
      width: width, height: height, dpi: dpi, scale: scale,
      left: (width - displayWidth) / 2,
      top: centerY - graphics.height * scale / 2,
      centerY: centerY, logoBottom: centerY + graphics.height * scale / 2, columns: width < 600 ? 64 : 106, rows: 5,
      seamY: seamY, productWidth: productWidth, productHeight: productHeight,
      productLeft: (width - productWidth) / 2, productTop: productTop,
      printSize: printSize, printLeft: width / 2 - printSize / 2,
      printTop: Math.max(18, productTop - printSize * .65),
      foldSize: Math.max(22, Math.min(60, displayWidth * .047))
    };
    peelCache = null;
    settledHeroPainted = false; peelGonePainted = false;
    gadgets.resize(layout);
    plate.resize(layout);
    pageBook.resize(width, height, dpi, Math.round(Math.max(620, height * 1.35)));
    if (scrollUnlocked) setScrollRange(true);
    [canvas, flapCanvas, heroFront, arrivalCanvas].forEach(function (c) { c.width = Math.round(width * dpi); c.height = Math.round(height * dpi); });
    render(progress);
  }

  function project(x, y, z) {
    var camera = graphics.width * 1.9;
    var perspective = camera / (camera - z);
    return {
      x: layout.left + graphics.width * layout.scale / 2 + (x - graphics.width / 2) * layout.scale * perspective,
      y: layout.top + graphics.height * layout.scale / 2 + (y - graphics.height / 2) * layout.scale * perspective - z * layout.scale * .18,
      z: z
    };
  }

  // Cylindrical bending preserves the distance along each paper row (angle = arc/radius).
  // The tear tip travels horizontally; only material already behind that tip can curl.
  function deform(x, y, tip, release) {
    var distance = Math.max(0, tip - x);
    var radius = graphics.width * (.043 + .014 * Math.sin(tip / graphics.width * Math.PI));
    radius *= 1 + .045 * Math.sin(y / graphics.meshHeight * Math.PI * 1.3);
    var angle = distance / radius, mx, mz;
    if (angle <= Math.PI) {
      mx = tip - radius * Math.sin(angle);
      mz = radius * (1 - Math.cos(angle));
    } else {
      mx = tip + distance - Math.PI * radius;
      mz = 2 * radius;
    }
    var lift = distance * .115 * (.7 + .3 * Math.sin(tip / graphics.width * Math.PI));
    var wave = Math.sin(distance * .016 + y * .018 + tip * .003) * radius * .027 * smooth(distance / 80);
    var my = y - lift - Math.sin(Math.min(Math.PI, angle)) * radius * .1 + wave;
    mx += release * graphics.width * .72;
    my -= release * graphics.height * 1.9;
    mz += release * graphics.width * .08;
    var point = project(mx, my, mz);
    point.u = x; point.v = y; point.normal = Math.cos(Math.min(Math.PI, angle));
    return point;
  }

  function drawTriangle(target, texture, a, b, c, expandEdges) {
    var denominator = a.u * (b.v - c.v) + b.u * (c.v - a.v) + c.u * (a.v - b.v);
    if (Math.abs(denominator) < .0001) return;
    var signedArea = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
    if (Math.abs(signedArea) < .025) return;
    var longestEdge = Math.max(Math.hypot(b.x - a.x, b.y - a.y), Math.hypot(c.x - b.x, c.y - b.y), Math.hypot(a.x - c.x, a.y - c.y));
    var altitude = Math.abs(signedArea) / Math.max(.001, longestEdge);
    if (expandEdges && altitude < .10) return;
    var edgePadding = Math.min(1.1, altitude * .45);
    var minX = Math.min(a.x, b.x, c.x), maxX = Math.max(a.x, b.x, c.x);
    var minY = Math.min(a.y, b.y, c.y), maxY = Math.max(a.y, b.y, c.y);
    if (minX > layout.width + 15 || maxX < -15 || minY > layout.height + 15 || maxY < -15) return;
    var aa = (a.x * (b.v - c.v) + b.x * (c.v - a.v) + c.x * (a.v - b.v)) / denominator;
    var bb = (a.y * (b.v - c.v) + b.y * (c.v - a.v) + c.y * (a.v - b.v)) / denominator;
    var cc = (a.x * (c.u - b.u) + b.x * (a.u - c.u) + c.x * (b.u - a.u)) / denominator;
    var dd = (a.y * (c.u - b.u) + b.y * (a.u - c.u) + c.y * (b.u - a.u)) / denominator;
    var ee = (a.x * (b.u * c.v - c.u * b.v) + b.x * (c.u * a.v - a.u * c.v) + c.x * (a.u * b.v - b.u * a.v)) / denominator;
    var ff = (a.y * (b.u * c.v - c.u * b.v) + b.y * (c.u * a.v - a.u * c.v) + c.y * (a.u * b.v - b.u * a.v)) / denominator;
    var centerX = (a.x + b.x + c.x) / 3, centerY = (a.y + b.y + c.y) / 3;
    function extended(p) {
      var dx = p.x - centerX, dy = p.y - centerY;
      var length = Math.hypot(dx, dy) || 1;
      return { x: p.x + dx / length * 1.25, y: p.y + dy / length * 1.25 };
    }
    function edgeExpanded(p, previous, next) {
      var sign = signedArea > 0 ? 1 : -1;
      var l1 = Math.hypot(p.x - previous.x, p.y - previous.y) || 1;
      var l2 = Math.hypot(next.x - p.x, next.y - p.y) || 1;
      var n1x = (p.y - previous.y) / l1 * sign, n1y = -(p.x - previous.x) / l1 * sign;
      var n2x = (next.y - p.y) / l2 * sign, n2y = -(next.x - p.x) / l2 * sign;
      var bx = n1x + n2x, by = n1y + n2y, length = Math.hypot(bx, by) || 1;
      bx /= length; by /= length;
      var distance = Math.min(32, edgePadding / Math.max(.012, bx * n1x + by * n1y));
      return { x: p.x + bx * distance, y: p.y + by * distance };
    }
    var A = expandEdges ? edgeExpanded(a, c, b) : extended(a);
    var B = expandEdges ? edgeExpanded(b, a, c) : extended(b);
    var C = expandEdges ? edgeExpanded(c, b, a) : extended(c);
    target.save(); target.beginPath(); target.moveTo(A.x, A.y); target.lineTo(B.x, B.y); target.lineTo(C.x, C.y); target.closePath(); target.clip();
    target.transform(aa, bb, cc, dd, ee, ff); target.drawImage(texture, 0, 0); target.restore();
  }

  function renderFlap(tip, release) {
    var columns = Math.max(1, Math.ceil(tip / graphics.width * layout.columns));
    var rows = layout.rows, points = [], triangles = [];
    for (var col = 0; col <= columns; col++) {
      var x = tip * col / columns;
      var column = [];
      for (var row = 0; row <= rows; row++) column.push(deform(x, graphics.meshHeight * row / rows, tip, release));
      points.push(column);
    }
    for (var i = 0; i < columns; i++) {
      for (var j = 0; j < rows; j++) {
        var a = points[i][j], b = points[i + 1][j], c = points[i][j + 1], d = points[i + 1][j + 1];
        triangles.push([a, b, c], [b, d, c]);
      }
    }
    triangles.sort(function (a, b) { return (a[0].z + a[1].z + a[2].z) - (b[0].z + b[1].z + b[2].z); });
    flapCtx.setTransform(layout.dpi, 0, 0, layout.dpi, 0, 0);
    flapCtx.clearRect(0, 0, layout.width, layout.height);
    triangles.forEach(function (triangle) {
      var a = triangle[0], b = triangle[1], c = triangle[2];
      var signedArea = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
      var isBack = signedArea < 0;
      var normal = Math.abs((a.normal + b.normal + c.normal) / 3);
      var shade = Math.round(clamp(.12 + (1 - normal) * .78 + (isBack ? .08 : 0)) * (SHADE_COUNT - 1));
      drawTriangle(flapCtx, isBack ? graphics.back[shade] : graphics.front[shade], a, b, c);
    });
    ctx.save();
    ctx.shadowColor = 'rgba(4,9,22,.42)'; ctx.shadowBlur = Math.max(5, 15 * layout.scale);
    ctx.shadowOffsetX = 5 * layout.scale; ctx.shadowOffsetY = 11 * layout.scale;
    ctx.drawImage(flapCanvas, 0, 0, layout.width, layout.height); ctx.restore();
  }

  function drawBase(p, tip) {
    var w = graphics.width * layout.scale, h = graphics.height * layout.scale;
    ctx.save(); ctx.shadowColor = 'rgba(3,7,20,.38)'; ctx.shadowBlur = 7 * layout.scale;
    ctx.shadowOffsetY = 7 * layout.scale;
    if (p <= .00001) {
      ctx.drawImage(graphics.intact, layout.left, layout.top, w, h);
    } else {
      var sx = layout.left + tip * layout.scale;
      ctx.save(); ctx.beginPath(); ctx.rect(-20, -20, sx + 20, layout.height + 40); ctx.clip();
      ctx.drawImage(graphics.lower, layout.left, layout.top, w, h); ctx.restore();
      if (tip < graphics.width) {
        ctx.save(); ctx.beginPath(); ctx.rect(sx - .4, -20, layout.width - sx + 30, layout.height + 40); ctx.clip();
        ctx.drawImage(graphics.intact, layout.left, layout.top, w, h); ctx.restore();
      }
    }
    ctx.restore();
  }

  function drawFibers(tip, release) {
    if (tip < 3 || tip > graphics.width - 3 || release > .05) return;
    ctx.save(); ctx.lineWidth = Math.max(.45, .65 * layout.scale);
    for (var k = 0; k < 10; k++) {
      var xx = Math.max(0, tip - 5 - k * 3.2);
      var sy = graphics.seam[Math.min(graphics.width - 1, Math.round(xx))];
      var flat = project(xx, sy, 0), folded = deform(xx, sy - 1, tip, release);
      ctx.strokeStyle = 'rgba(255,254,245,' + (.42 + noise(k + 7) * .25) + ')';
      ctx.beginPath(); ctx.moveTo(flat.x, flat.y);
      ctx.quadraticCurveTo((flat.x + folded.x) / 2 - 2, flat.y - 2 - noise(k + 9) * 4, folded.x, folded.y); ctx.stroke();
    }
    ctx.restore();
  }

  // semipiano della piega: verso=+1 parte già attaccata (s >= c), -1 parte ancora sollevata (s < c)
  function halfPlane(target, side, c) {
    var d = Math.SQRT1_2, big = (layout.width + layout.height) * 3;
    var qx = layout.left + d * c, qy = layout.top + d * c, ux = -d * big, uy = d * big, nx = d * big * side, ny = d * big * side;
    target.beginPath(); target.moveTo(qx + ux, qy + uy); target.lineTo(qx - ux, qy - uy);
    target.lineTo(qx - ux + nx, qy - uy + ny); target.lineTo(qx + ux + nx, qy + uy + ny); target.closePath();
  }
  function drawArrival(t) {
    var L = layout.left, T = layout.top, W = graphics.width * layout.scale, H = graphics.height * layout.scale, d = Math.SQRT1_2;
    var sMax = (W + H) * d, sEnd = (16 * layout.scale + layout.foldSize) * d;   // sEnd = la piega dell'angolo da tirare
    var drop = outCubic(t / .26);                                               // entra dal basso a destra
    var lay = clamp((t - .2) / .8); lay = 1 - Math.pow(1 - lay, 2.4);           // si stende, rallentando alla fine
    var c = sMax + (sEnd - sMax) * lay;
    var offX = (1 - drop) * W * .1, offY = (1 - drop) * H * .3;
    // parte già attaccata: il fronte stampato
    if (c < sMax) {
      ctx.save(); halfPlane(ctx, 1, c); ctx.clip();
      ctx.shadowColor = 'rgba(3,7,20,.38)'; ctx.shadowBlur = 7 * layout.scale; ctx.shadowOffsetY = 7 * layout.scale;
      ctx.drawImage(graphics.intact, L, T, W, H); ctx.restore();
    }
    // parte sollevata: il retro, ribaltato oltre la piega, con l'ombra della curva vicino alla piega
    var f = arrivalCtx, dpi = layout.dpi;
    f.setTransform(1, 0, 0, 1, 0, 0); f.clearRect(0, 0, arrivalCanvas.width, arrivalCanvas.height);
    f.setTransform(dpi, 0, 0, dpi, 0, 0); f.save();
    var dq = (L + T) * d + c;                                                   // d·q, q = punto sulla piega
    f.transform(0, -1, -1, 0, 2 * d * dq, 2 * d * dq);                          // riflessione rispetto alla piega (45°)
    halfPlane(f, -1, c); f.clip();
    f.drawImage(graphics.backside, L, T, W, H); f.restore();
    var qx = L + d * c, qy = T + d * c, span = Math.max(40, Math.min(W, H) * .55);
    var shade = f.createLinearGradient(qx, qy, qx + d * span, qy + d * span);
    shade.addColorStop(0, 'rgba(70,82,98,.34)'); shade.addColorStop(.16, 'rgba(255,255,255,.05)');
    shade.addColorStop(.42, 'rgba(255,255,255,0)'); shade.addColorStop(1, 'rgba(40,50,64,.10)');
    f.globalCompositeOperation = 'source-atop'; f.fillStyle = shade; f.fillRect(0, 0, layout.width, layout.height);
    f.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = clamp(drop * 1.6);
    var lift = 1 - lay * .7;                                                    // più è sollevato, più l'ombra è lontana
    ctx.shadowColor = 'rgba(3,7,20,' + (.28 + .12 * lift) + ')'; ctx.shadowBlur = (10 + 16 * lift) * layout.scale * dpi;
    ctx.shadowOffsetX = 5 * lift * layout.scale * dpi; ctx.shadowOffsetY = (6 + 10 * lift) * layout.scale * dpi;
    ctx.drawImage(arrivalCanvas, offX * dpi, offY * dpi); ctx.restore();
  }
  function startArrival() {
    cancelAnimationFrame(arrivalFrame);
    if (reducedMotion.matches) { finishArrival(); return; }
    arrived = false; arrival = 0; stage.dataset.arrival = 'playing';
    var start = 0;
    arrivalFrame = requestAnimationFrame(function step(now) {
      if (!start) start = now;
      arrival = clamp((now - start) / ARRIVAL_MS); render(progress);
      if (arrival < 1) arrivalFrame = requestAnimationFrame(step); else finishArrival();
    });
  }
  // Tornando alla home dal logo di una pagina interna (menu.js) l'adesivo è già strappato: niente arrivo né strappo.
  var skipIntro = false;
  try { skipIntro = sessionStorage.getItem('imprint-home') === 'strappato'; sessionStorage.removeItem('imprint-home'); } catch (e) {}
  function showTorn() {
    cancelAnimationFrame(arrivalFrame);
    arrived = true; arrival = 1; stage.dataset.arrival = 'done';
    committed = true; manualTear = 1; setProgress(1);
  }
  function finishArrival() {
    arrived = true; arrival = 1; stage.dataset.arrival = 'done'; render(progress); updateControls();
    if (focusAfterArrival) { focusAfterArrival = false; handle.focus({ preventScroll: true }); }
  }

  function drawFoldedCorner() {
    if (manualTear > .008 || committed) return;
    var x = layout.left + 8 * layout.scale, y = layout.top + 8 * layout.scale;
    var size = layout.foldSize;
    ctx.save();
    // The lifted corner exposes the background; its reverse folds over the printed face.
    ctx.fillStyle = palette.entry; ctx.beginPath(); ctx.moveTo(x - 3, y - 3);
    ctx.lineTo(x + size + 2, y - 3); ctx.lineTo(x - 3, y + size + 2); ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'rgba(4,8,20,.48)'; ctx.shadowBlur = size * .19;
    ctx.shadowOffsetX = size * .07; ctx.shadowOffsetY = size * .10;
    var paper = ctx.createLinearGradient(x + size * .25, y + size * .25, x + size, y + size);
    paper.addColorStop(0, '#c9ccd0'); paper.addColorStop(.38, '#fafaf0'); paper.addColorStop(1, '#fffef6');
    ctx.fillStyle = paper; ctx.beginPath(); ctx.moveTo(x, y + size);
    ctx.lineTo(x + size, y); ctx.quadraticCurveTo(x + size * .8, y + size * .78, x + size, y + size);
    ctx.quadraticCurveTo(x + size * .55, y + size * .88, x, y + size); ctx.closePath(); ctx.fill();
    ctx.shadowColor = 'transparent'; ctx.strokeStyle = 'rgba(255,255,255,.76)'; ctx.lineWidth = .8;
    ctx.beginPath(); ctx.moveTo(x + .5, y + size); ctx.lineTo(x + size, y + .5); ctx.stroke(); ctx.restore();
  }

  // Layer order is intentional: fingerprint, product stickers, then the fixed torn wordmark.
  function drawFingerprint(time) {
    if (time <= TEAR_MS) return;
    var reveal = outCubic((time - TEAR_MS) / 620);
    var scan = clamp((time - TEAR_MS - 120) / 1140);
    var size = layout.printSize;
    var y = layout.printTop + (layout.seamY - layout.printTop) * (1 - reveal);
    var pulse = Math.sin(clamp((scan - .73) / .27) * Math.PI) * .09;
    ctx.save(); ctx.globalAlpha = reveal;
    var s = size / 200 * (1 + pulse);
    ctx.translate(layout.printLeft + size / 2, y + size * .55);
    ctx.scale(s, s); ctx.translate(-100, -110);
    ctx.lineWidth = 8.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    fingerprint.forEach(function (ridge, index) {
      ctx.setLineDash([]); ctx.strokeStyle = 'rgba(151,204,230,.14)'; ctx.stroke(ridge.path);
      var delay = (fingerprint.length - 1 - index) * .055;
      var filled = smooth((scan - delay) / .74);
      ctx.setLineDash([ridge.length, ridge.length + 2]);
      ctx.lineDashOffset = ridge.length * (1 - filled);
      ctx.strokeStyle = palette.accent; ctx.shadowColor = 'rgba(184,204,229,.34)';
      ctx.shadowBlur = scan < 1 ? 8 : 0; ctx.stroke(ridge.path);
      ctx.shadowBlur = 0;
      if (filled > .02 && filled < .98) {
        var glint = Math.min(16, ridge.length * filled);
        ctx.setLineDash([glint, ridge.length * 3]);
        ctx.lineDashOffset = -ridge.length * filled + glint;
        ctx.strokeStyle = '#f6fdff'; ctx.lineWidth = 9; ctx.stroke(ridge.path); ctx.lineWidth = 8.4;
      }
    });
    ctx.restore();
  }

  function drawProducts(time, intoPeel) {
    if (time <= TEAR_MS + 300) return;
    var t = clamp((time - TEAR_MS - 300) / 1120);
    if (!intoPeel) { gadgets.setReveal(t); return; }
    ctx.drawImage(gadgets.snapshot, 0, 0, layout.width, layout.height);
  }

  function paintHeroFront() {
    heroFrontCtx.setTransform(layout.dpi, 0, 0, layout.dpi, 0, 0);
    heroFrontCtx.clearRect(0, 0, layout.width, layout.height);
    var saved = ctx;
    try { ctx = heroFrontCtx; drawBase(1, graphics.width); } finally { ctx = saved; }
  }

  // Cache the complete alpha-cut composition as a single, reversible paper surface.
  function preparePeelSurface() {
    if (peelCache) return;
    var gadgetBounds=gadgets.getBounds();
    var plateBounds=plate.getBounds();
    var left = Math.max(0, Math.floor(Math.min(layout.left, gadgetBounds.left, layout.printLeft,plateBounds.left) - 20));
    var top = Math.max(0, Math.floor(Math.min(layout.top, gadgetBounds.top, layout.printTop,plateBounds.top) - 22));
    var right = Math.min(layout.width, Math.ceil(Math.max(layout.left + graphics.width * layout.scale,gadgetBounds.right,plateBounds.right) + 22));
    var bottom = Math.min(layout.height, Math.ceil(Math.max(layout.top + graphics.height * layout.scale,gadgetBounds.bottom,plateBounds.bottom) + 24));
    var bounds = { left: left, top: top, width: right - left, height: bottom - top };
    var quality = Math.min(1.2, 1400 / bounds.width);
    var front = surface(bounds.width * quality, bounds.height * quality);
    var saved = ctx;
    try {
      ctx = front.ctx; ctx.setTransform(quality, 0, 0, quality, -left * quality, -top * quality);
      drawFingerprint(duration); drawProducts(duration, true); drawBase(1, graphics.width); plate.draw(ctx);
    } finally { ctx = saved; }
    var back = surface(front.canvas.width, front.canvas.height, true);
    back.ctx.drawImage(front.canvas, 0, 0);
    // The printed face has drop shadows; these are not white material on the reverse.
    var reversePixels = back.ctx.getImageData(0, 0, back.canvas.width, back.canvas.height);
    for (var pixel = 3; pixel < reversePixels.data.length; pixel += 4) {
      reversePixels.data[pixel] = Math.round(smooth((reversePixels.data[pixel] / 255 - .20) / .80) * 255);
    }
    back.ctx.putImageData(reversePixels, 0, 0);
    back.ctx.globalCompositeOperation = 'source-in';
    var paper = back.ctx.createLinearGradient(0, 0, back.canvas.width, back.canvas.height);
    paper.addColorStop(0, '#fdfcf6'); paper.addColorStop(.6, '#f4f3ed'); paper.addColorStop(1, '#e8e9e5');
    back.ctx.fillStyle = paper; back.ctx.fillRect(0, 0, back.canvas.width, back.canvas.height);
    peelCache = { bounds: bounds, quality: quality, front: makeShades(front.canvas, 2), back: makeShades(back.canvas, 2) };
  }

  function peelPoint(x, y, amount, crease, radius) {
    var bounds = peelCache.bounds;
    var nx = -.27, ny = Math.sqrt(1 - nx * nx), tx = ny, ty = -nx;
    var along = nx * x + ny * y, across = tx * x + ty * y;
    var distance = Math.max(0, along - crease);
    var angle = distance / radius, mx = x, my = y, z = 0;
    if (distance > 0) {
      var wrapped = angle < Math.PI ? radius * Math.sin(angle) : -(distance - Math.PI * radius);
      var bent = crease + wrapped;
      mx = tx * across + nx * bent; my = ty * across + ny * bent;
      z = radius * (1 - Math.cos(Math.min(Math.PI, angle)));
    }
    var release = smooth((amount - .83) / .17);
    var camera = Math.max(bounds.width, bounds.height) * 2.8;
    var perspective = camera / (camera - z);
    return {
      x: bounds.left + bounds.width * .5 + (mx - bounds.width * .5) * perspective - release * bounds.width * .045,
      y: bounds.top + bounds.height * .5 + (my - bounds.height * .5) * perspective - z * .14 - release * (layout.height + bounds.height * .85),
      z: z, u: x * peelCache.quality, v: y * peelCache.quality,
      normal: Math.cos(Math.min(Math.PI, angle))
    };
  }

  function renderPeel(amount) {
    if (amount >= .9999) return;
    preparePeelSurface();
    var bounds = peelCache.bounds;
    if (reducedMotion.matches) {
      ctx.save(); ctx.globalAlpha = 1 - smooth(amount);
      ctx.drawImage(peelCache.front[0], bounds.left, bounds.top - amount * 60, bounds.width, bounds.height);
      ctx.restore(); return;
    }
    var radius = Math.max(18, Math.min(bounds.height * .23, bounds.width * .088));
    var normalY = Math.sqrt(1 - .27 * .27);
    var maximum = bounds.height * normalY, minimum = -.27 * bounds.width;
    var crease = maximum + radius * .05 - clamp(amount / .90) * (maximum - minimum + radius * .20);
    var columns = layout.width < 600 ? 12 : 18;
    var curveRows = layout.width < 600 ? 48 : 64;
    // Rows follow the crease rather than a screen grid, preserving the curved lip.
    var normalRows = [minimum, maximum];
    for (var step = 0; step <= curveRows; step++) {
      var along = crease + Math.PI * radius * step / curveRows;
      if (along > minimum && along < maximum) normalRows.push(along);
    }
    normalRows.sort(function (a, b) { return a - b; });
    var acrossMaximum = normalY * bounds.width + .27 * bounds.height;
    var rows = normalRows.length - 1;
    var points = [], triangles = [];
    for (var col = 0; col <= columns; col++) {
      var column = [], across = acrossMaximum * col / columns;
      for (var row = 0; row <= rows; row++) {
        var s = normalRows[row];
        column.push(peelPoint(normalY * across - .27 * s, .27 * across + normalY * s, amount, crease, radius));
      }
      points.push(column);
    }
    for (var i = 0; i < columns; i++) {
      for (var j = 0; j < rows; j++) {
        var a = points[i][j], b = points[i + 1][j], c = points[i][j + 1], d = points[i + 1][j + 1];
        triangles.push([a, b, c], [b, d, c]);
      }
    }
    triangles.sort(function (a, b) { return a[0].z + a[1].z + a[2].z - b[0].z - b[1].z - b[2].z; });
    flapCtx.setTransform(layout.dpi, 0, 0, layout.dpi, 0, 0);
    flapCtx.clearRect(0, 0, layout.width, layout.height);
    triangles.forEach(function (triangle) {
      var a = triangle[0], b = triangle[1], c = triangle[2];
      var back = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0;
      var normal = Math.abs((a.normal + b.normal + c.normal) / 3);
      var shade = clamp((1 - normal) * .85), textures = back ? peelCache.back : peelCache.front;
      drawTriangle(flapCtx, textures[0], a, b, c, true);
      if (shade > .003) {
        flapCtx.globalAlpha = shade;
        drawTriangle(flapCtx, textures[1], a, b, c, true);
        flapCtx.globalAlpha = 1;
      }
    });
    ctx.save(); ctx.shadowColor = 'rgba(4,8,20,.35)'; ctx.shadowBlur = 16;
    ctx.shadowOffsetX = 3; ctx.shadowOffsetY = 9;
    ctx.drawImage(flapCanvas, 0, 0, layout.width, layout.height); ctx.restore();
  }

  function setScrollRange(preserve) {
    var previous = pageBook.progress;
    peelDistance = Math.round(Math.max(620, layout.height * 1.35));
    pageBook.setEnabled(true);
    scrollTrack.style.height = '';
    if (preserve) window.scrollTo(0, previous * pageBook.totalDistance);
  }

  function updatePeelControl() {
    var state = peelProgress <= .0001 ? 'attached' : peelProgress >= .9999 ? 'removed' : 'peeling';
    setStageData('peelProgress', String(Math.round(peelProgress * 1000))); setStageData('peelState', state);
    var copy = pageBook.atEnd ? 'Scorri in alto per tornare' : pageBook.active ? 'Scorri per continuare' : 'Scorri per staccare l’adesivo';
    if (scrollCopy.textContent !== copy) scrollCopy.textContent = copy;
    lastPeelState = state;
  }

  function onPageScroll() {
    if (!ready || !scrollUnlocked || peelFrame) return;
    peelFrame = requestAnimationFrame(function () {
      peelFrame = 0;
      var nextPeel = window.scrollY >= peelDistance - .5 ? 1 : clamp(window.scrollY / peelDistance);
      if (nextPeel > 0 && peelProgress <= .0001) {
        var token = ++gadgetSnapshotToken; gadgetSnapshotPending = true; gadgets.freeze();plate.freeze();
        Promise.all([gadgets.capture(),plate.capture()]).catch(function () { stage.dataset.gadgetSnapshot = 'unavailable'; }).finally(function () {
          if (token !== gadgetSnapshotToken) return;
          gadgetSnapshotPending = false; peelCache = null; render(progress);
        });
      }
      peelProgress = nextPeel;
      render(progress); updatePeelControl();
    });
  }

  function phaseFor(p) {
    var time = p * duration;
    if (p <= .00001 && !committed) return 'waiting';
    if (time < TEAR_MS * .08) return 'intact';
    if (time < TEAR_MS * .84) return 'tearing';
    if (time < TEAR_MS - .5) return 'removing';
    if (Math.abs(time - TEAR_MS) <= .5) return 'torn';
    if (time < TEAR_MS + 520) return 'fingerprint';
    if (time >= plate.startMs && p < .9999) return 'plate';
    return p < .9999 ? 'products' : 'complete';
  }
  function render(p) {
    if (!ready || !layout) return;
    var time = p * duration, tear = clamp(time / TEAR_MS);
    var visiblePeel = gadgetSnapshotPending ? 0 : peelProgress;
    var bookGone = scrollUnlocked && window.scrollY >= peelDistance - .5;
    var liveModels = committed && time > TEAR_MS + 300 && visiblePeel <= .0001 && !bookGone;
    gadgets.setVisible(liveModels);
    plate.render(time,liveModels,gadgetSnapshotPending);
    if (heroFront.hidden !== !liveModels) heroFront.hidden = !liveModels;
    // attributi scritti solo se cambiano (ogni scrittura fa ricalcolare gli stili e risveglia il menu)
    setStageData('phase', phaseFor(p)); setStageData('progress', String(Math.round(p * 1000)));
    setStageData('tearProgress', String(Math.round(tear * 1000)));
    setStageData('elapsedMs', String(Math.round(time)));
    // adesivo già staccato e scena già dipinta così: durante lo scroll del resto della home resta da muovere solo la piega dei fogli
    var peelGone = p >= .9999 && visiblePeel >= .9999;
    if (peelGone && peelGonePainted) { pageBook.render(window.scrollY, scrollUnlocked); return; }
    peelGonePainted = peelGone;
    // The fingerprint, products and torn wordmark are already settled here.
    // Repainting their full-resolution shadows would stall the short impact.
    if(settledHeroPainted&&liveModels&&time>=plate.startMs&&p<.9999)return;
    ctx.setTransform(layout.dpi, 0, 0, layout.dpi, 0, 0);
    ctx.fillStyle = palette.entry; ctx.fillRect(0, 0, layout.width, layout.height);
    if (p >= .9999 && visiblePeel > .0001) { settledHeroPainted=false; renderPeel(visiblePeel); pageBook.render(window.scrollY, scrollUnlocked); return; }
    if (!arrived && !committed) { drawArrival(arrival); pageBook.render(window.scrollY, false); return; }
    var core = clamp((tear - .08) / .73);
    var advancing = core - .011 * Math.sin(core * Math.PI * 12) * Math.sin(core * Math.PI);
    var tip = graphics.width * advancing;
    var release = smooth((tear - .84) / .16);
    if (committed) { drawFingerprint(time); drawProducts(time); }
    if (liveModels) paintHeroFront(); else drawBase(core <= 0 ? 0 : tear, tip);
    drawFoldedCorner();
    if (tip > .2 && tear < .9999) { drawFibers(tip, release); renderFlap(tip, release); }
    settledHeroPainted=liveModels&&time>=plate.startMs;
    pageBook.render(window.scrollY, p >= .9999 && scrollUnlocked);
  }

  function updateControls() {
    var phase = phaseFor(progress);
    if (phase === 'complete' && !scrollUnlocked) {
      scrollUnlocked = true; setScrollRange(false); updatePeelControl();
    }
    handle.disabled = !ready || committed || !arrived;
    restartButton.disabled = phase !== 'complete';
    stage.dataset.interaction = committed ? (phase === 'complete' ? 'complete' : 'revealing') : dragging ? 'dragging' : manualTear > 0 ? 'partial' : 'waiting';
    stage.dataset.manualTear = String(Math.round(manualTear * 1000));
    cueText.textContent = manualTear > 0 ? 'Continua a tirare' : 'Tira verso destra';
    if (layout) {
      var x = layout.left + manualTear * graphics.width * layout.scale + layout.foldSize * .55;
      var y = layout.top + layout.foldSize * .55 + 8 * layout.scale;
      x = Math.max(30, Math.min(layout.width - 32, x));
      stage.style.setProperty('--handle-x', x + 'px'); stage.style.setProperty('--handle-y', y + 'px');
      stage.style.setProperty('--cue-x', Math.min(layout.width - 165, x + 4) + 'px');
      stage.style.setProperty('--cue-y', Math.max(12, y - 95) + 'px');
    }
    if (phase !== lastPhase) {
      phaseLabel.textContent = { waiting: 'In attesa: tira l’angolo verso destra.', intact: 'Tira verso destra per strappare.', tearing: 'Lo strappo segue il tuo gesto.', removing: 'Il lembo viene rimosso.', torn: 'Strappo completato.', fingerprint: 'Si disegna l’impronta.', products: 'Emergono i primi gadget.', plate: 'La targa si posa sul logo.', complete: 'Impronta, gadget e targa svelati. Puoi riprovare lo strappo.' }[phase];
      lastPhase = phase;
    }
  }

  function setProgress(value) { progress = clamp(value); render(progress); updateControls(); }
  function pause() {
    playing = false; cancelAnimationFrame(frameId); frameId = 0; lastTime = 0;
    stopPaperAudio(); updateControls();
  }
  function tick(now) {
    if (!playing || !committed) return;
    var dt = Math.max(0, now - lastTime);
    if (progress * duration < TEAR_MS) paperScrape(progress * duration / TEAR_MS, .58);
    var elapsed=progress*duration,nextTime=elapsed+dt;
    // Enter the plate phase at its first frame, even after a slow canvas paint.
    if(elapsed<plate.startMs&&nextTime>=plate.startMs)nextTime=plate.startMs;
    else if(elapsed>=plate.startMs)nextTime=elapsed+Math.min(dt,64);
    var next = nextTime / duration;
    if (next * duration >= TEAR_MS) { manualTear = 1; stopPaperAudio(); }
    setProgress(next); lastTime = now;
    if (progress >= 1) { pause(); return; }
    frameId = requestAnimationFrame(tick);
  }
  function playCommitted() {
    if (!ready || !committed || progress >= 1) return;
    if (reducedMotion.matches) { manualTear = 1; setProgress(1); return; }
    cancelAnimationFrame(frameId); playing = true; lastTime = performance.now();
    updateControls(); frameId = requestAnimationFrame(tick);
  }
  function endDrag() {
    dragging = false;
    var pointer = activePointer; activePointer = null;
    if (pointer !== null && handle.hasPointerCapture(pointer)) handle.releasePointerCapture(pointer);
  }
  function completeTear() {
    if (committed) return;
    endDrag(); committed = true; paperScrape(progress * duration / TEAR_MS, .9); playCommitted();
  }
  function setManualTear(value) {
    var next = Math.max(manualTear, clamp(value));
    var distance = next - manualTear;
    manualTear = next;
    if (distance > .0002) paperScrape(manualTear * .82, clamp(distance * 35));
    setProgress(manualTear > 0 ? (.08 + manualTear * .73) * TEAR_MS / duration : 0);
    if (manualTear >= .98) completeTear();
  }
  function reset() {
    endDrag(); pause(); committed = false; manualTear = 0; pausedByVisibility = false;
    scrollUnlocked = false; peelProgress = 0; peelCache = null; pageBook.reset();
    gadgetSnapshotToken++; gadgetSnapshotPending = false; gadgets.reset(); plate.reset(); heroFront.hidden = true;
    cancelAnimationFrame(peelFrame); peelFrame = 0; scrollTrack.style.height = '';
    window.scrollTo(0, 0); updatePeelControl();
    setProgress(0); focusAfterArrival = true; startArrival();
  }
  restartButton.addEventListener('click', reset);
  soundButton.addEventListener('click', function () {
    soundEnabled = !soundEnabled; gadgets.setMuted(!soundEnabled); updateSoundControl(); if (soundEnabled) unlockPaperAudio();
  });
  handle.addEventListener('pointerdown', function (event) {
    if (!ready || !arrived || committed || (event.button !== undefined && event.button !== 0) || event.isPrimary === false) return;
    event.preventDefault(); unlockPaperAudio();
    dragging = true; activePointer = event.pointerId;
    dragStartX = event.clientX; dragStartTear = manualTear;
    handle.setPointerCapture(event.pointerId); updateControls();
  });
  handle.addEventListener('pointermove', function (event) {
    if (!dragging || committed || event.pointerId !== activePointer) return;
    event.preventDefault();
    var travel = graphics.width * layout.scale * .82;
    setManualTear(dragStartTear + (event.clientX - dragStartX) / travel);
  });
  function releasePointer(event) {
    if (!dragging || event.pointerId !== activePointer) return;
    endDrag(); stopPaperAudio();
    if (manualTear >= .9) completeTear(); else updateControls();
  }
  handle.addEventListener('pointerup', releasePointer);
  handle.addEventListener('pointercancel', function (event) {
    if (event.pointerId === activePointer) { endDrag(); stopPaperAudio(); updateControls(); }
  });
  handle.addEventListener('lostpointercapture', function () {
    if (dragging) { endDrag(); stopPaperAudio(); updateControls(); }
  });
  handle.addEventListener('keydown', function (event) {
    if (!ready || !arrived || committed) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault(); unlockPaperAudio(); setManualTear(manualTear + .08);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault(); unlockPaperAudio(); committed = true; playCommitted();
    }
  });
  // Assistive technology can activate the semantic button without a pointer gesture.
  handle.addEventListener('click', function (event) {
    if (event.detail === 0 && ready && arrived && !committed) { unlockPaperAudio(); committed = true; playCommitted(); }
  });
  document.addEventListener('visibilitychange', function () {
    if (document.hidden) {
      pausedByVisibility = playing; endDrag(); pause();
    } else if (pausedByVisibility && committed) { pausedByVisibility = false; playCommitted(); }
  });
  window.addEventListener('resize', function () {
    if (!ready) return;
    // su iPhone la barra di Safari compare e sparisce mentre si scorre: la finestra cambia altezza ma la scena (100svh) no.
    // Rifare tutto riportava anche lo scroll indietro (scrollTo) e bloccava lo scorrimento: si rifà solo se la scena cambia misura.
    if (layout && stage.clientWidth === layout.width && stage.clientHeight === layout.height) return;
    endDrag(); stopPaperAudio();
    cancelAnimationFrame(resizeFrame); resizeFrame = requestAnimationFrame(function () { resize(); updateControls(); });
  });
  reducedMotion.addEventListener('change', function () {
    if (reducedMotion.matches && playing) { pause(); manualTear = 1; setProgress(1); }
  });
  window.addEventListener('scroll', onPageScroll, { passive: true });
  stage.addEventListener('imprint-plate-ready',function(){peelCache=null;if(ready)render(progress);});

  function loadImage(image) {
    if (image.complete && image.naturalWidth) return Promise.resolve(image);
    return new Promise(function (resolve, reject) {
      image.addEventListener('load', function () { resolve(image); }, { once: true });
      image.addEventListener('error', reject, { once: true });
    });
  }
  Promise.all([loadImage(document.getElementById('intact-source')), loadImage(document.getElementById('torn-source')), gadgets.ready,plate.ready]).then(function (images) {
    if (!ctx || !flapCtx) throw new Error('Canvas non disponibile');
    graphics = prepareGraphics(images[0], images[1]); ready = true;
    window.dispatchEvent(new CustomEvent('imprint-sticker-ready', { detail: { texture: graphics.intact } }));
    resize(); setProgress(0); loadingLabel.textContent = 'Adesivo pronto: strappalo dall’angolo in alto a sinistra.';
    updateControls(); updateSoundControl();layoutPanel.setReady();
    (window.ImprintLoader ? window.ImprintLoader.finish() : Promise.resolve()).then(skipIntro ? showTorn : startArrival);
  }).catch(function (error) {
    loadingLabel.textContent = 'Non riesco a preparare l’animazione. Prova ad aggiornare la pagina o ad aprirla con Chrome o Edge.';
    if (window.ImprintLoader) window.ImprintLoader.fail(loadingLabel.textContent);
    stage.dataset.phase = 'error'; console.error(error);
  });
})();
