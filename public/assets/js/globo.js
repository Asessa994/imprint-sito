(function () {
  'use strict';
  /* "Dove siamo": globo in WebGL2 con i continenti come ADESIVI.
     Una sola immagine (assets/globo/terre.png) contiene la distanza dalla costa di ogni punto del mondo:
     - il mare è una sfera blu;
     - gli adesivi sono un secondo guscio poco sopra, ritagliato dove la distanza dice "terra + bordo bianco";
     - quando il globo gira, i vertici vicini al bordo dell'adesivo si alzano (di più sul lato che va
       incontro al movimento, come se l'aria ci passasse sotto) e ricadono con una piccola oscillazione.
       Le parti strette (penisole, isole lunghe) sono tutte "bordo", quindi si sollevano per intero.
     Il segnaposto (data-lat / data-lon) è un elemento HTML che segue il punto sul globo. */
  var root = document.getElementById('dove-globe');
  if (!root) return;
  var canvas = root.querySelector('canvas');
  var pin = document.getElementById('dove-pin');
  var board = pin && pin.querySelector('.dove-sign-board');
  var palette = window.IMPRINT_PALETTE || {};
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  var DEG = Math.PI / 180;
  var LAT = parseFloat(root.dataset.lat), LON = parseFloat(root.dataset.lon);
  var hasPin = Number.isFinite(LAT) && Number.isFinite(LON);
  if (!hasPin) { LAT = 41.9; LON = 12.5; }          // senza punto: guarda l'Italia
  if (pin) pin.hidden = !hasPin;

  var gl = window.IMPRINT_HAS_3D ? canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true }) : null;
  if (!gl) { root.dataset.state = 'fallback'; return; }

  // ---------- colori ----------
  function rgb(hex, fallback) {
    var m = /^#?([0-9a-f]{6})$/i.exec(hex || '') || /^#?([0-9a-f]{6})$/i.exec(fallback);
    var n = parseInt(m[1], 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255].map(function (c) { return Math.pow(c, 2.2); });
  }
  var SEA = rgb(palette['dove-mare'], '#0072b1'), LAND = rgb(palette['dove-terra'], '#b8cce5'), PAPER = rgb(palette['dove-carta'], '#ffffff');

  // ---------- shader ----------
  var COMMON = [
    '#version 300 es',
    'precision highp float;',
    'uniform sampler2D uMap;',
    'uniform mat3 uRot;',
    'uniform vec3 uWind;',            // velocità angolare "sentita" dagli adesivi (molla in ritardo sul globo)
    'uniform float uTime, uFlutter, uDist;',
    'uniform mat4 uProj;',
    'const float PI = 3.14159265;',
    'const float STEP = 0.035;',      // gradi per livello di grigio (come in tools/globo/crea-mappa.mjs)
    'const float BORDER = 0.6;',      // bordo bianco dell'adesivo, in gradi
    'const float PEEL = 3.4;',        // fin dove arriva la piega, in gradi dal bordo
    'const vec3 LIGHT = vec3(-0.42, 0.62, 0.66);',
    'vec3 sph(vec2 uv) { float lon = (uv.x * 2.0 - 1.0) * PI, lat = (0.5 - uv.y) * PI; return vec3(cos(lat) * sin(lon), sin(lat), cos(lat) * cos(lon)); }',
    'float sdLod(vec2 uv) { return (textureLod(uMap, uv, 0.0).r * 255.0 - 128.0) * STEP; }',
    'float sdMip(vec2 uv) { return (texture(uMap, uv).r * 255.0 - 128.0) * STEP; }',
    'float sdSoft(vec2 uv) { return (textureLod(uMap, uv, 2.5).r * 255.0 - 128.0) * STEP; }',   // mappa sfocata: piega morbida anche dove la costa è frastagliata
    'float speedLift(float speed) { return min(0.07, speed * 0.02); }'
  ].join('\n');

  var STICKER_VS = COMMON + '\n' + [
    'in vec2 aUV;',
    'uniform vec2 uCell;',              // passo della griglia (per la normale)
    'out vec2 vUV; out vec3 vW; out vec3 vN; out float vLift;',
    // posizione dell'adesivo in un punto della mappa, con il bordo sollevato
    'vec3 stickerAt(vec2 uv, out float h) {',
    '  vec3 pL = sph(uv), pW = uRot * pL;',
    '  float lon = (uv.x * 2.0 - 1.0) * PI, lat = (0.5 - uv.y) * PI;',
    '  vec2 px = vec2(6.0 / 2048.0, 6.0 / 1024.0);',
    '  float sd = sdSoft(uv);',
    // pendenza della distanza → direzione del bordo più vicino, verso fuori
    '  float gE = (sdSoft(uv + vec2(px.x, 0.0)) - sdSoft(uv - vec2(px.x, 0.0))) / (2.0 * 6.0 * 0.17578 * max(cos(lat), 0.08));',
    '  float gN = (sdSoft(uv - vec2(0.0, px.y)) - sdSoft(uv + vec2(0.0, px.y))) / (2.0 * 6.0 * 0.17578);',
    '  vec3 east = vec3(cos(lon), 0.0, -sin(lon)), north = vec3(-sin(lat) * sin(lon), cos(lat), -sin(lat) * cos(lon));',
    '  vec3 outL = -(gE * east + gN * north);',
    '  vec3 outW = length(outL) > 1e-5 ? uRot * normalize(outL) : vec3(0.0);',
    '  float e = clamp((sd + BORDER) / PEEL, 0.0, 1.0);',
    '  float edge = (1.0 - e) * (1.0 - e);',
    // estremità (penisole, isole, punte): nella mappa molto sfocata restano "poca terra" → si alzano di più
    '  float tip = 1.0 - smoothstep(-1.0, 4.0, (textureLod(uMap, uv, 4.5).r * 255.0 - 128.0) * STEP);',
    '  edge *= 0.3 + 0.7 * tip;',
    '  vec3 v = cross(uWind, pW);',
    '  float speed = length(v);',
    '  float facing = speed > 1e-4 ? dot(outW, v / speed) : 0.0;',
    '  float dir = 0.4 + 0.6 * smoothstep(-0.6, 0.9, facing);',      // il lato che va incontro al movimento si alza di più
    '  float wob = 1.0 + uFlutter * 0.22 * sin(uTime * 11.0 + dot(pL, vec3(9.0, 6.0, 11.0)));',
    '  h = edge * speedLift(speed) * dir * wob;',
    '  return pW * (1.004 + h) - outW * h * 0.42;',                    // si alza e si arriccia un po' verso l'interno
    '}',
    'void main() {',
    '  float h, hx, hy;',
    '  vec3 w = stickerAt(aUV, h);',
    '  vec3 dx = stickerAt(aUV + vec2(uCell.x, 0.0), hx) - stickerAt(aUV - vec2(uCell.x, 0.0), hx);',
    '  vec3 dy = stickerAt(aUV - vec2(0.0, uCell.y), hy) - stickerAt(aUV + vec2(0.0, uCell.y), hy);',
    '  vec3 n = cross(dx, dy);',
    '  vN = length(n) > 1e-9 ? normalize(n) : normalize(w);',
    '  vUV = aUV; vW = w; vLift = h;',
    '  gl_Position = uProj * vec4(w - vec3(0.0, 0.0, uDist), 1.0);',
    '}'
  ].join('\n');

  var STICKER_FS = COMMON + '\n' + [
    'uniform vec3 uLand, uPaper;',
    'in vec2 vUV; in vec3 vW; in vec3 vN; in float vLift;',
    'out vec4 outColor;',
    'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'void main() {',
    '  float sd = sdMip(vUV);',
    '  float aa = max(fwidth(sd) * 0.8, 0.004);',
    '  float a = smoothstep(-BORDER - aa, -BORDER + aa, sd);',
    '  if (a < 0.01) discard;',
    '  vec3 base = mix(uPaper, uLand, smoothstep(-aa, aa, sd));',
    '  base *= 0.985 + 0.03 * hash(floor(vUV * vec2(4096.0, 2048.0)));',   // grana della stampa
    '  vec3 n = normalize(vN);',
    '  vec3 V = normalize(vec3(0.0, 0.0, uDist) - vW);',
    '  if (!gl_FrontFacing) { n = -n; base = uPaper * 0.82; }',      // retro dell\'adesivo
    '  if (dot(n, V) < 0.0) n = -n;',
    '  vec3 L = normalize(LIGHT);',
    '  float diff = max(dot(n, L), 0.0);',
    '  float spec = pow(max(dot(n, normalize(L + V)), 0.0), 70.0) * 0.32;',  // vinile lucido
    '  float rim = pow(1.0 - max(dot(n, V), 0.0), 3.0) * 0.12;',
    '  vec3 col = base * (0.52 + 0.55 * diff) + spec + rim;',
    '  col *= 1.0 - (1.0 - smoothstep(0.0, aa * 4.0, sd + BORDER)) * 0.16;',   // taglio: spessore della carta
    '  col = pow(col, vec3(1.0 / 2.2));',
    '  outColor = vec4(col * a, a);',
    '}'
  ].join('\n');

  var SEA_VS = COMMON + '\n' + [
    'in vec2 aUV;',
    'out vec2 vUV; out vec3 vW;',
    'void main() { vec3 pW = uRot * sph(aUV); vUV = aUV; vW = pW; gl_Position = uProj * vec4(pW - vec3(0.0, 0.0, uDist), 1.0); }'
  ].join('\n');

  var SEA_FS = COMMON + '\n' + [
    'uniform vec3 uSea;',
    'in vec2 vUV; in vec3 vW;',
    'out vec4 outColor;',
    'void main() {',
    '  vec3 n = normalize(vW), V = normalize(vec3(0.0, 0.0, uDist) - vW), L = normalize(LIGHT);',
    '  float diff = max(dot(n, L), 0.0);',
    '  float fres = pow(1.0 - max(dot(n, V), 0.0), 2.4);',
    '  vec3 col = uSea * (0.38 + 0.78 * diff);',
    '  col += pow(max(dot(n, normalize(L + V)), 0.0), 40.0) * 0.10;',
    '  col = mix(col, vec3(0.55, 0.78, 1.0) * 0.9, fres * 0.42);',
    // ombra dell\'adesivo sul mare: sottile a riposo, più larga e scura quando i bordi sono alzati
    '  float sd = sdMip(vUV);',
    '  float lift = speedLift(length(cross(uWind, vW)));',
    '  float reach = 0.35 + lift * 40.0;',
    '  float shade = smoothstep(-BORDER - reach, -BORDER + 0.05, sd) * (0.28 + lift * 6.0);',
    '  col *= 1.0 - min(shade, 0.6);',
    '  col = pow(col, vec3(1.0 / 2.2));',
    '  outColor = vec4(col, 1.0);',
    '}'
  ].join('\n');

  function program(vs, fs) {
    var p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(function (pair) {
      var s = gl.createShader(pair[0]); gl.shaderSource(s, pair[1]); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error('Globo, shader: ' + gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    });
    gl.bindAttribLocation(p, 0, 'aUV');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('Globo, programma: ' + gl.getProgramInfoLog(p));
    var u = {}, count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (var i = 0; i < count; i++) { var name = gl.getActiveUniform(p, i).name; u[name] = gl.getUniformLocation(p, name); }
    return { p: p, u: u };
  }

  // griglia latitudine/longitudine che coincide con i pixel della mappa
  function grid(nx, ny) {
    var uv = new Float32Array((nx + 1) * (ny + 1) * 2), idx = new Uint32Array(nx * ny * 6), k = 0;
    for (var y = 0; y <= ny; y++) for (var x = 0; x <= nx; x++) { uv[k++] = x / nx; uv[k++] = y / ny; }
    k = 0;
    for (y = 0; y < ny; y++) for (x = 0; x < nx; x++) {
      var a = y * (nx + 1) + x, b = a + 1, c = a + nx + 1, d = c + 1;
      idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
    }
    var vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    var vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, uv, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    var ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao: vao, count: idx.length, nx: nx, ny: ny };
  }

  var sticker, sea, stickerMesh, seaMesh, texture;
  try {
    sticker = program(STICKER_VS, STICKER_FS);
    sea = program(SEA_VS, SEA_FS);
  } catch (error) { console.error(error); root.dataset.state = 'fallback'; return; }
  var small = Math.min(screen.width, screen.height) < 700;
  stickerMesh = grid(small ? 320 : 448, small ? 160 : 224);
  seaMesh = grid(96, 48);

  // ---------- quaternioni [x, y, z, w] ----------
  function qAxis(ax, angle) { var s = Math.sin(angle / 2); return [ax[0] * s, ax[1] * s, ax[2] * s, Math.cos(angle / 2)]; }
  function qMul(a, b) {
    return [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
      a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  }
  function qNorm(q) { var l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; }
  function qMat(q) {                                   // mat3 per colonne (WebGL)
    var x = q[0], y = q[1], z = q[2], w = q[3];
    return new Float32Array([1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w),
      2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w),
      2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y)]);
  }
  function rotVec(q, v) { var m = qMat(q); return [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]; }
  function errVec(target, q) {                         // rotazione che porta q su target, come asse·angolo
    var e = qMul(target, [-q[0], -q[1], -q[2], q[3]]);
    if (e[3] < 0) e = [-e[0], -e[1], -e[2], -e[3]];
    var s = Math.hypot(e[0], e[1], e[2]); if (s < 1e-9) return [0, 0, 0];
    var angle = 2 * Math.atan2(s, e[3]);
    return [e[0] / s * angle, e[1] / s * angle, e[2] / s * angle];
  }

  // ---------- stato e fisica ----------
  var DIST = 4.6, FOV = 28 * DEG;
  var q = qAxis([0, 1, 0], 0), omega = [0, 0, 0], wind = [0, 0, 0], windVel = [0, 0, 0];
  var hold = false, dragging = null, lastTouch = -1e9, visible = false, running = false, last = 0, clock = 0, ready = false;
  function target(t) {
    var sway = reduced.matches ? 0 : Math.sin(t * 0.21) * 0.3 + Math.sin(t * 0.13 + 1.7) * 0.12;
    return qMul(qAxis([1, 0, 0], (LAT - 16) * DEG), qAxis([0, 1, 0], -LON * DEG + sway));
  }
  function spinIn() {                                   // arriva girando e si ferma sul punto: gli adesivi sventolano
    lastTouch = -1e9;
    if (reduced.matches) { q = target(clock); omega = [0, 0, 0]; return; }
    q = qNorm(qMul(qAxis([0, 1, 0], -2.9), qMul(qAxis([1, 0, 0], 0.35), target(clock))));
    omega = [0, 4.2, 0];
  }
  // viaggio verso il footer (footer.js): il globo gira su se stesso seguendo lo scroll (TRAVEL_TURNS giri interi)
  // e all'arrivo è di nuovo girato sulla sede; null = fisica normale
  var travel = null, TRAVEL_TURNS = 2;
  window.ImprintGlobe = {
    travel: function (t) {
      if (t === null || t === undefined) { travel = null; return; }
      travel = Math.max(0, Math.min(1, t)); lastTouch = clock; wake();
    }
  };
  function step(dt) {
    if (travel !== null) {
      var spin = travel * TRAVEL_TURNS * Math.PI * 2, next = qMul(qAxis([0, 1, 0], spin), target(clock));
      var dq = errVec(next, q);                         // velocità apparente: fa sventolare gli adesivi
      omega = dt > 0 ? dq.map(function (v) { return Math.max(-9, Math.min(9, v / dt)); }) : omega;
      q = next; lastTouch = clock;
    } else {
    if (hold && !dragging) {                            // cartello aperto: il globo si ferma sotto il mouse
      var stop = Math.exp(-9 * dt); omega = omega.map(function (w) { return w * stop; }); lastTouch = clock;
    }
    if (!dragging) {
      if (clock - lastTouch > 2.4) {                    // dopo un attimo torna (con la molla) sul segnaposto
        var e = errVec(target(clock), q), K = 9, C = 4.4;
        for (var i = 0; i < 3; i++) omega[i] += (e[i] * K - omega[i] * C) * dt;
      } else {
        var f = Math.exp(-1.5 * dt); omega = omega.map(function (w) { return w * f; });
      }
      var speed = Math.hypot(omega[0], omega[1], omega[2]);
      if (speed > 1e-6) q = qNorm(qMul(qAxis([omega[0] / speed, omega[1] / speed, omega[2] / speed], speed * dt), q));
    }
    }
    // gli adesivi "sentono" il movimento con un po' di ritardo e rimbalzano quando il globo si ferma
    var KW = reduced.matches ? 30 : 70, CW = reduced.matches ? 11 : 6.5;
    for (var j = 0; j < 3; j++) { windVel[j] += ((omega[j] - wind[j]) * KW - windVel[j] * CW) * dt; wind[j] += windVel[j] * dt; }
  }

  // ---------- trascinamento ----------
  var radiusPx = 200;
  canvas.addEventListener('pointerdown', function (event) {
    if (event.button !== 0 || !ready) return;
    dragging = { id: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now() };
    canvas.setPointerCapture(event.pointerId); root.dataset.dragging = 'true';
    setOpen(false);
  });
  canvas.addEventListener('pointermove', function (event) {
    if (!dragging || event.pointerId !== dragging.id) return;
    var now = performance.now(), dt = Math.max(8, now - dragging.t) / 1000;
    var ax = (event.clientY - dragging.y) / radiusPx, ay = (event.clientX - dragging.x) / radiusPx;
    q = qNorm(qMul(qAxis([1, 0, 0], ax), qMul(qAxis([0, 1, 0], ay), q)));
    var k = Math.min(1, dt * 18);                       // velocità misurata, smussata
    omega = [omega[0] + (ax / dt - omega[0]) * k, omega[1] + (ay / dt - omega[1]) * k, 0];
    omega = omega.map(function (w) { return Math.max(-9, Math.min(9, w)); });
    dragging.x = event.clientX; dragging.y = event.clientY; dragging.t = now; lastTouch = clock;
    wake();
  });
  function release(event) {
    if (!dragging || event.pointerId !== dragging.id) return;
    if (performance.now() - dragging.t > 90) omega = [0, 0, 0];   // fermo prima di lasciare: niente lancio
    dragging = null; lastTouch = clock; root.dataset.dragging = 'false';
  }
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);

  // ---------- cartello stradale sul segnaposto ----------
  // mouse: compare passando sul punto, il clic apre le indicazioni (link normale);
  // dito: il primo tocco mostra il cartello, il secondo (sul cartello o sul punto) apre le indicazioni.
  var lastPointer = 'mouse', openAtPress = false, closeTimer = 0;
  function setOpen(open) {
    if (!pin || !hasPin) return;
    clearTimeout(closeTimer);
    pin.dataset.open = String(open); hold = open;
    if (open) wake();
  }
  if (pin && hasPin) {
    pin.addEventListener('pointerdown', function (event) { lastPointer = event.pointerType; openAtPress = pin.dataset.open === 'true'; });
    pin.addEventListener('pointerenter', function (event) { if (event.pointerType === 'mouse') setOpen(true); });
    pin.addEventListener('pointerleave', function (event) {
      if (event.pointerType === 'mouse') { clearTimeout(closeTimer); closeTimer = setTimeout(function () { setOpen(false); }, 260); }
    });
    pin.addEventListener('click', function (event) {
      if (lastPointer !== 'mouse' && !openAtPress) { event.preventDefault(); setOpen(true); }   // primo tocco: solo il cartello
      lastPointer = 'mouse';
    });
    pin.addEventListener('focus', function () { if (pin.matches(':focus-visible')) setOpen(true); });   // tastiera
    pin.addEventListener('blur', function () { setOpen(false); });
    pin.addEventListener('keydown', function (event) { if (event.key === 'Escape') { setOpen(false); pin.blur(); } });
    document.addEventListener('pointerdown', function (event) { if (pin.dataset.open === 'true' && !pin.contains(event.target)) setOpen(false); });
  }

  // ---------- disegno ----------
  var proj = new Float32Array(16), width = 0, height = 0;
  // misure "di layout" (senza trasformazioni): quando il globo viaggia verso il footer (footer.js) viene solo
  // scalato e spostato, quindi il canvas non va ridimensionato a ogni fotogramma
  function resize() {
    var rect = root.getBoundingClientRect(), dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round(root.offsetWidth * dpr)), h = Math.max(1, Math.round(root.offsetHeight * dpr));
    radiusPx = Math.min(rect.width, rect.height) * 0.45;
    if (w === width && h === height) return;
    width = canvas.width = w; height = canvas.height = h;
    var f = 1 / Math.tan(FOV / 2), aspect = w / h, near = 0.5, far = 20;
    var fx = aspect >= 1 ? f / aspect : f, fy = aspect >= 1 ? f : f * aspect;
    proj.fill(0); proj[0] = fx; proj[5] = fy; proj[10] = (far + near) / (near - far); proj[11] = -1; proj[14] = 2 * far * near / (near - far);
  }
  function project(p) {                                 // punto del mondo → pixel CSS dentro root (prima della scala)
    var z = p[2] - DIST, x = proj[0] * p[0] / -z, y = proj[5] * p[1] / -z;
    return [(x * 0.5 + 0.5) * root.offsetWidth, (0.5 - y * 0.5) * root.offsetHeight];
  }
  function draw() {
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    var rot = qMat(q), flutter = reduced.matches ? 0 : Math.min(1, Math.hypot(wind[0], wind[1], wind[2]) / 2.5);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, texture);
    [[sea, seaMesh], [sticker, stickerMesh]].forEach(function (pair) {
      var prog = pair[0], u = prog.u;
      gl.useProgram(prog.p);
      gl.uniform1i(u.uMap, 0);
      gl.uniformMatrix3fv(u.uRot, false, rot);
      gl.uniformMatrix4fv(u.uProj, false, proj);
      gl.uniform3fv(u.uWind, wind);
      gl.uniform1f(u.uTime, clock); gl.uniform1f(u.uFlutter, flutter); gl.uniform1f(u.uDist, DIST);
      if (u.uSea) gl.uniform3fv(u.uSea, SEA);
      if (u.uLand) { gl.uniform3fv(u.uLand, LAND); gl.uniform3fv(u.uPaper, PAPER); gl.uniform2f(u.uCell, 1 / stickerMesh.nx, 1 / stickerMesh.ny); }
      if (prog === sticker) { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE); }
      else { gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK); }
      gl.bindVertexArray(pair[1].vao);
      gl.drawElements(gl.TRIANGLES, pair[1].count, gl.UNSIGNED_INT, 0);
    });
    gl.bindVertexArray(null);
    if (pin && hasPin) {
      var p = rotVec(q, [Math.cos(LAT * DEG) * Math.sin(LON * DEG) * 1.01, Math.sin(LAT * DEG) * 1.01, Math.cos(LAT * DEG) * Math.cos(LON * DEG) * 1.01]);
      var s = project(p), front = Math.max(0, Math.min(1, (p[2] - 0.08) / 0.3));
      pin.style.transform = 'translate3d(' + s[0].toFixed(1) + 'px,' + s[1].toFixed(1) + 'px,0)';
      pin.style.opacity = front.toFixed(3);
      pin.style.visibility = front > 0.01 ? 'visible' : 'hidden';
      if (front < 0.5 && pin.dataset.open === 'true') setOpen(false);
      // il cartello resta dentro lo schermo: vicino ai bordi la tabella scorre sul palo (finché resta sopra il palo)
      if (pin.dataset.open !== 'true' && board) {
        var rect = root.getBoundingClientRect(), scale = rect.width / (root.offsetWidth || 1);
        var x = rect.left + s[0] * scale, half = board.offsetWidth / 2, margin = 10;
        var want = Math.min(Math.max(x, half + margin), window.innerWidth - half - margin) - x;
        var shift = Math.max(-half + 30, Math.min(half - 30, want));
        pin.style.setProperty('--shift', shift.toFixed(1) + 'px');
      }
    }
  }
  function frame(now) {
    if (!running) return;
    var dt = Math.min(1 / 30, Math.max(0, (now - last) / 1000)); last = now;
    clock += dt;
    step(dt / 2); step(dt / 2);
    resize(); draw();
    requestAnimationFrame(frame);
  }
  function wake() {
    if (running || !ready || !visible || document.hidden) return;
    running = true; last = performance.now(); requestAnimationFrame(frame);
  }
  function sleep() { running = false; }

  // ---------- mappa: si carica solo quando la sezione si avvicina ----------
  var loading = false;
  function load() {
    if (loading) return; loading = true;
    var image = new Image();
    image.decoding = 'async';
    image.onload = function () {
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, image);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      ready = true; root.dataset.state = 'ready';
      if (visible) spinIn();
      resize(); draw(); wake();
    };
    image.onerror = function () { root.dataset.state = 'fallback'; };
    image.src = root.dataset.map;
  }
  new IntersectionObserver(function (changes) {
    changes.forEach(function (change) { if (change.isIntersecting) load(); });
  }, { rootMargin: '150% 0px' }).observe(root);
  new IntersectionObserver(function (changes) {
    changes.forEach(function (change) {
      var was = visible;
      visible = change.isIntersecting;
      if (visible && !was && ready && change.intersectionRatio < 0.6) spinIn();   // ogni volta che rientra
      if (visible) wake(); else sleep();
    });
  }, { threshold: [0, 0.25] }).observe(root);
  document.addEventListener('visibilitychange', function () { if (document.hidden) sleep(); else wake(); });
  canvas.addEventListener('webglcontextlost', function (event) { event.preventDefault(); sleep(); root.dataset.state = 'fallback'; });
})();
