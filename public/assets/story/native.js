
    import * as THREE from 'three';
    import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
    import { RoomEnvironment } from './vendor/environments/RoomEnvironment.js';

    const V = (x, y, z) => new THREE.Vector3(x, y, z);
    const clamp01 = x => Math.min(1, Math.max(0, x));
    const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
    const range = (p, a, b) => smooth((p - a) / (b - a));
    const brandColor = getComputedStyle(document.documentElement).getPropertyValue('--imprint-brand').trim();
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // ---------------- renderer, scena, luci ----------------
    const canvas = document.getElementById('scena');
    // telefoni: meno pixel, niente multisampling e ombre più leggere (la scena è piccola, la differenza non si vede ma lo scroll resta fluido)
    const small = matchMedia('(max-width: 700px), (pointer: coarse)').matches;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: !small, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, small ? 1.5 : 2));
    renderer.debug.checkShaderErrors = false;   // niente letture sincrone dei log degli shader: bloccavano lo scroll alla prima comparsa di ogni oggetto
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.localClippingEnabled = true;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = small ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.add(new THREE.HemisphereLight(0xffffff, 0xd9d0bf, 0.35));
    const sun = new THREE.DirectionalLight(0xffffff, 1.4);
    sun.position.set(-1.0, 2.6, 2.2);
    sun.castShadow = true;
    sun.shadow.mapSize.set(small ? 1024 : 2048, small ? 1024 : 2048);
    Object.assign(sun.shadow.camera, { left: -1.2, right: 3.0, top: 1.8, bottom: -1.8, near: 0.5, far: 8 });
    sun.shadow.bias = -0.0004;
    scene.add(sun, sun.target);
    sun.target.position.set(0.9, 0, 0);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(12, 12), new THREE.ShadowMaterial({ opacity: 0.16 }));
    ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

    const camera = new THREE.PerspectiveCamera(35, 1, 0.01, 50);

    // ---------------- caricamento modelli ----------------
    const loading = document.getElementById('caricamento');
    const loader = new GLTFLoader();
    const load = url => new Promise((ok, ko) => loader.load(url, g => ok(g.scene), undefined, ko));
    let pc, floppyRaw, tazza, borraccia, quaderno, maglia;
    try {
      let done = 0;
      loading.textContent = 'Prepariamo la scena…';
      [pc, floppyRaw, tazza, borraccia, quaderno, maglia] = await Promise.all(
        ['pc', 'floppy', 'tazza', 'borraccia', 'notebook', 'maglia']
          .map(n => load(`models/${n}.glb`)
            .then(m => { ++done; return m; })));
    } catch (err) {
      console.error(err);
      renderer.dispose();
      throw err;
    }

    // ogni modello dentro un "contenitore" con origine in basso al centro, scalato all'altezza voluta
    function holder(obj, height, center = false) {
      const h = new THREE.Group(); h.add(obj);
      let box = new THREE.Box3().setFromObject(obj);
      obj.scale.multiplyScalar(height / (box.max.y - box.min.y));
      obj.updateMatrixWorld(true);
      box = new THREE.Box3().setFromObject(obj);
      const c = box.getCenter(V());
      obj.position.sub(V(c.x, center ? c.y : box.min.y, c.z));
      obj.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      scene.add(h);
      return h;
    }
    pc.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    scene.add(pc);

    const floppy = holder(floppyRaw, 0.094, true);
    const hTazza = holder(tazza, 0.105);      hTazza.position.set(0.86, 0, 0.02);
    const hBorr = holder(borraccia, 0.27);     hBorr.position.set(1.05, 0, -0.02);
    const hQuad = holder(quaderno, 0.21);      hQuad.position.set(1.25, 0, 0.0); hQuad.rotation.y = -0.35;
    const hMaglia = holder(maglia, 0.62);      hMaglia.position.set(1.95, 0, 0);
    const prodotti = [hTazza, hBorr, hQuad];

    // ---------------- "stampa": ogni superficie stampata compare sotto una linea che scende ----------------
    const PRINT_RE = /Tazza_web|Corpo_bianco|Top_Cover|Bottom_Cover|Stampa_logo/;
    function printable(h, plainColor = 0xf3f1ec) {
      const pPrinted = new THREE.Plane(V(0, 1, 0), 0), pPlain = new THREE.Plane(V(0, -1, 0), 0);
      const meshes = [];
      h.traverse(o => { if (o.isMesh && PRINT_RE.test(o.material.name)) meshes.push(o); });
      for (const o of meshes) {
        const printed = o.material.clone(); printed.clippingPlanes = [pPrinted]; o.material = printed;
        if (printed.name !== 'Stampa_logo') {                  // copia "bianca" per la parte non ancora stampata
          const plainMat = printed.clone(); plainMat.map = null; plainMat.color = new THREE.Color(plainColor);
          plainMat.clippingPlanes = [pPlain];
          const plain = o.clone(); plain.material = plainMat; o.parent.add(plain);
        }
      }
      h.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(h);
      const size = box.getSize(V());
      const head = new THREE.Mesh(new THREE.BoxGeometry(size.x * 1.15, 0.003, size.z * 1.15),
        new THREE.MeshBasicMaterial({ color: brandColor, transparent: true, opacity: 0.85, toneMapped: false }));
      const glow = new THREE.Mesh(new THREE.BoxGeometry(size.x * 1.25, 0.012, size.z * 1.25),
        new THREE.MeshBasicMaterial({ color: brandColor, transparent: true, opacity: 0.25, toneMapped: false, depthWrite: false }));
      head.add(glow);
      const c = box.getCenter(V()); head.position.set(c.x, box.max.y, c.z); scene.add(head);
      return {
        set(t) {
          const y = box.max.y + 0.004 - (size.y + 0.008) * t;
          pPrinted.constant = -y; pPlain.constant = y;
          head.position.y = y; head.visible = t > 0.001 && t < 0.999;
        }
      };
    }
    const stampe = [printable(hTazza), printable(hBorr), printable(hQuad, 0xf7f7f7), printable(hMaglia)];

    // ---------------- schermo del PC: grafica retro' disegnata su un canvas ----------------
    const screenMesh = pc.getObjectByName('Schermo');
    const sc = document.createElement('canvas'); sc.width = small ? 512 : 1024; sc.height = small ? 384 : 768;   // telefono: metà risoluzione, si ricarica 4 volte più in fretta
    const ctx = sc.getContext('2d');
    if (small) ctx.scale(.5, .5);   // si disegna sempre in coordinate 1024×768
    const screenTex = new THREE.CanvasTexture(sc);
    screenTex.colorSpace = THREE.SRGBColorSpace; screenTex.flipY = false; screenTex.anisotropy = 4;
    screenMesh.material = new THREE.MeshBasicMaterial({ map: screenTex, toneMapped: false });

    function bevel(x, y, w, h, inset = false) {
      ctx.fillStyle = '#c0c0c0'; ctx.fillRect(x, y, w, h);
      ctx.fillStyle = inset ? '#808080' : '#ffffff'; ctx.fillRect(x, y, w, 3); ctx.fillRect(x, y, 3, h);
      ctx.fillStyle = inset ? '#ffffff' : '#404040'; ctx.fillRect(x, y + h - 3, w, 3); ctx.fillRect(x + w - 3, y, 3, h);
    }
    function floppyIcon(x, y, s) {
      ctx.fillStyle = '#0c5494'; ctx.fillRect(x, y, s, s);
      ctx.fillStyle = '#c8ccd2'; ctx.fillRect(x + s * 0.25, y, s * 0.5, s * 0.32);
      ctx.fillStyle = '#0c5494'; ctx.fillRect(x + s * 0.52, y + s * 0.05, s * 0.12, s * 0.22);
      ctx.fillStyle = '#f8f6f0'; ctx.fillRect(x + s * 0.14, y + s * 0.48, s * 0.72, s * 0.46);
      ctx.fillStyle = '#0072b1'; ctx.fillRect(x + s * 0.14, y + s * 0.48, s * 0.72, s * 0.1);
    }
    let lastKey = '';
    function drawScreen(phase, prog, blink) {
      const key = `${phase}|${Math.floor(prog * 20)}|${blink}`;
      if (key === lastKey) return;
      lastKey = key;
      ctx.fillStyle = brandColor; ctx.fillRect(0, 0, 1024, 768);              // desktop verde acqua
      ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.font = 'bold 22px Tahoma, Verdana, sans-serif';
      floppyIcon(48, 40, 64); ctx.fillText('Unità A:', 36, 136);
      // finestra
      const X = 150, Y = 170, W = 724, H = 400;
      bevel(X, Y, W, H);
      const grad = ctx.createLinearGradient(X, 0, X + W, 0);
      grad.addColorStop(0, '#000080'); grad.addColorStop(1, '#1084d0');
      ctx.fillStyle = grad; ctx.fillRect(X + 6, Y + 6, W - 12, 40);
      ctx.fillStyle = '#fff'; ctx.font = 'bold 24px Tahoma, Verdana, sans-serif';
      ctx.fillText('IMPRINT - Lettore floppy (A:)', X + 18, Y + 35);
      for (let i = 0; i < 3; i++) bevel(X + W - 46 - i * 38, Y + 11, 32, 28);
      ctx.fillStyle = '#000'; ctx.font = 'bold 22px Tahoma'; ctx.fillText('×', X + W - 38, Y + 33);
      floppyIcon(X + 40, Y + 90, 110);
      ctx.fillStyle = '#000'; ctx.font = '28px Tahoma, Verdana, sans-serif';
      if (phase === 0) {
        ctx.fillText('Inserisci il disco nell\'unità A:', X + 180, Y + 140);
        if (blink) ctx.fillRect(X + 180, Y + 165, 16, 4);
      } else if (phase === 1) {
        ctx.fillText('Lettura di il_tuo_file.pdf…', X + 180, Y + 130);
        bevel(X + 180, Y + 165, 480, 46, true);
        ctx.fillStyle = '#000080';
        const n = Math.floor(prog * 20);
        for (let i = 0; i < n; i++) ctx.fillRect(X + 188 + i * 23.4, Y + 173, 19, 30);
        ctx.fillStyle = '#000'; ctx.font = '24px Tahoma'; ctx.fillText(`${Math.round(prog * 100)}%`, X + 180, Y + 250);
      } else {
        ctx.fillStyle = '#1a8f3a'; ctx.beginPath(); ctx.arc(X + 225, Y + 150, 34, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 9; ctx.beginPath();
        ctx.moveTo(X + 208, Y + 151); ctx.lineTo(X + 221, Y + 165); ctx.lineTo(X + 244, Y + 136); ctx.stroke();
        ctx.fillStyle = '#000'; ctx.font = 'bold 40px Tahoma, Verdana, sans-serif'; ctx.fillText('File letto!', X + 280, Y + 165);
        ctx.font = '26px Tahoma, Verdana, sans-serif'; ctx.fillText('il_tuo_file.pdf · pronto per la stampa', X + 180, Y + 240);
      }
      bevel(X + W - 170, Y + H - 70, 140, 46);
      ctx.fillStyle = '#000'; ctx.font = '24px Tahoma'; ctx.fillText(phase === 2 ? 'Stampa' : 'OK', X + W - 140, Y + H - 38);
      // barra delle applicazioni
      bevel(0, 718, 1024, 50);
      bevel(6, 724, 110, 38); ctx.fillStyle = '#000'; ctx.font = 'bold 22px Tahoma'; ctx.fillText('Avvio', 28, 751);
      bevel(880, 724, 136, 38, true); ctx.font = '20px Tahoma'; ctx.fillText('12:00', 920, 750);
      // righe del tubo catodico
      ctx.fillStyle = 'rgba(0,0,0,0.07)';
      for (let y = 0; y < 768; y += 4) ctx.fillRect(0, y, 1024, 1.5);
      screenTex.needsUpdate = true;
    }
    const ledFloppy = pc.getObjectByName('LED_floppy');
    ledFloppy.material = ledFloppy.material.clone();

    // ---------------- percorsi della camera e del floppy (in base allo scroll) ----------------
    pc.updateMatrixWorld(true);
    const slot = pc.getObjectByName('Slot_floppy').getWorldPosition(V());
    const HERO = V(0.0, 0.34, 0.62);
    const CAM = [   // p, posizione, punto guardato
      [0.00, V(0.05, 0.37, 1.02), V(0.0, 0.33, 0.62)],
      [0.14, V(0.10, 0.38, 0.98), V(0.0, 0.33, 0.60)],
      [0.27, V(0.62, 0.34, 0.98), V(0.06, 0.14, 0.16)],
      [0.37, V(0.30, 0.17, 0.58), V(0.09, 0.06, 0.20)],
      [0.44, V(0.0, 0.35, 0.95), V(-0.03, 0.30, 0.15)],
      [0.53, V(0.0, 0.34, 0.92), V(-0.03, 0.31, 0.15)],
      [0.60, V(1.10, 0.31, 0.95), V(1.12, 0.12, 0.0)],
      [0.78, V(1.14, 0.28, 0.88), V(1.13, 0.12, 0.0)],
      [0.87, V(1.95, 0.42, 1.42), V(1.95, 0.32, 0.0)],
      [1.00, V(1.95, 0.40, 1.30), V(1.95, 0.32, 0.0)],
    ];
    function cameraAt(p) {
      let i = 0;
      while (i < CAM.length - 2 && p > CAM[i + 1][0]) i++;
      const [p0, a0, t0] = CAM[i], [p1, a1, t1] = CAM[i + 1];
      const k = range(p, p0, p1);
      const look = V().lerpVectors(t0, t1, k);
      const far = camera.aspect < 0.8 ? 1.15 : 1;    // telefono in verticale: camera piu' lontana
      camera.position.lerpVectors(a0, a1, k).sub(look).multiplyScalar(far).add(look);
      camera.lookAt(look);
    }
    const qUp = new THREE.Quaternion();                                   // floppy in piedi, etichetta verso di noi
    const qFlat = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));   // sdraiato, otturatore avanti
    const ENTRY = slot.clone().add(V(0, 0, 0.075));
    const INSIDE = slot.clone().add(V(0, 0, -0.041));
    const CTRL = V(0.25, 0.55, 0.55);
    function floppyAt(p, time) {
      const fly = range(p, 0.15, 0.31);              // volo verso il PC
      const align = range(p, 0.31, 0.35);            // si allinea davanti alla fessura
      const insert = range(p, 0.35, 0.41);           // entra nel lettore
      const pos = V();
      if (fly < 1) {                                  // curva morbida dall'alto
        const a = V().lerpVectors(HERO, CTRL, fly), b = V().lerpVectors(CTRL, ENTRY.clone().add(V(0, 0.06, 0.05)), fly);
        pos.lerpVectors(a, b, fly);
      } else if (align < 1) {
        pos.lerpVectors(ENTRY.clone().add(V(0, 0.06, 0.05)), ENTRY, align);
      } else {
        pos.lerpVectors(ENTRY, INSIDE, insert);
      }
      const sway = reduceMotion ? 0 : (1 - range(p, 0.10, 0.28));    // ondeggia come un foglio, poi si ferma
      floppy.position.copy(pos).add(V(0, Math.sin(time * 1.3) * 0.008 * sway, 0));
      floppy.quaternion.slerpQuaternions(qUp, qFlat, range(p, 0.17, 0.31));
      const wobble = new THREE.Euler(Math.sin(time * 0.9) * 0.14 * sway, Math.sin(time * 0.7) * 0.45 * sway,
                                     Math.sin(time * 1.1 + 1) * 0.18 * sway);
      floppy.quaternion.multiply(new THREE.Quaternion().setFromEuler(wobble));
    }

    // ---------------- scroll ----------------
    const section = document.getElementById('storia');
    let target = window.ImprintStoryState.progress, p = target, frameId = 0;
    function readScroll() {}
    function resize() {
      const w = canvas.clientWidth, h = canvas.clientHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = camera.aspect < 0.8 ? 50 : camera.aspect < 1.2 ? 45 : 35;   // telefono: inquadratura piu' larga
      // schermi larghi: la scena si sposta a destra, a sinistra restano libere le didascalie
      if (camera.aspect >= 1.2) camera.setViewOffset(w, h, -w * 0.20, 0, w, h);
      else camera.clearViewOffset();
      camera.updateProjectionMatrix();
    }
    addEventListener('resize', resize);
    resize(); readScroll();

    // shader preparati subito, con tutti gli oggetti accesi: così non si compilano a metà scroll quando un oggetto compare
    // compileAsync aspetta che il browser finisca in parallelo; il render di prova (subito cancellato dal primo fotogramma vero)
    // collega uniform e texture prima che la scena compaia, invece che durante lo scroll
    {
      const hidden = [];
      scene.traverse(o => { if (!o.visible) { hidden.push(o); o.visible = true; } });
      try { await renderer.compileAsync(scene, camera); renderer.render(scene, camera); } catch (e) {}
      hidden.forEach(o => { o.visible = false; });
    }

    const clock = new THREE.Clock();
    function frame() {
      frameId = 0;
      const state = window.ImprintStoryState;
      if (!state.active || document.hidden) return;
      const time = clock.getElapsedTime();
      target = state.progress;
      p = state.reduced ? target : p + (target - p) * 0.12;                       // scorrimento morbido
      if (Math.abs(target - p) < 0.0005) p = target;

      cameraAt(p);
      floppyAt(p, time);

      // schermo: attesa -> lettura -> letto
      const read = range(p, 0.41, 0.50);
      const phase = p < 0.405 ? 0 : read < 1 ? 1 : 2;
      drawScreen(phase, read, Math.floor(time * 2) % 2 === 0);
      ledFloppy.material.emissiveIntensity = phase === 1 ? (Math.floor(time * 8) % 2 ? 6 : 0.3) : 0.6;

      // stampe in sequenza
      stampe[0].set(range(p, 0.58, 0.64));
      stampe[1].set(range(p, 0.64, 0.70));
      stampe[2].set(range(p, 0.70, 0.76));
      stampe[3].set(range(p, 0.88, 0.96));
      if (!reduceMotion) prodotti.forEach((h, i) => { h.rotation.y = (i === 2 ? -0.35 : 0) + Math.sin(time * 0.5 + i) * 0.25; });
      if (!reduceMotion) hMaglia.rotation.y = Math.sin(time * 0.4) * 0.18;

      window.ImprintStoryUI.render(p);
      renderer.render(scene, camera);
      frameId = requestAnimationFrame(frame);
    }
    function wake() { if (!frameId && window.ImprintStoryState.active) frameId=requestAnimationFrame(frame); }
    addEventListener('imprint-story-state',wake);
    addEventListener('visibilitychange',wake);
    loading.classList.add('via');
    document.body.dataset.renderer='webgl';
    window.ImprintStoryUI.render(p);
    wake();
