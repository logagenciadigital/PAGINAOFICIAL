/* ==========================================================
   LOG AGENCIA DIGITAL — Scroll-Driven Video Scrubbing
   GSAP + ScrollTrigger -> progreso 0..1 -> UN canvas que dibuja 3 videos
   ========================================================== */
(() => {
  'use strict';

  /* ---------- CONFIG ---------- */
  const SOURCES = ['videos/video1.mp4', 'videos/video2.mp4', 'videos/video3.mp4'];
  const FPS = 24;                 // fps reales de tus clips (se re-encodean sin cambiar fps)
  const WHATSAPP = '525586982988';

  /* Línea de tiempo (progreso de scroll 0..1) */
  const T = {
    v1End: 0.290,                 // video1 termina de avanzar
    zoomIn: 0.255,                // empieza zoom + blur sobre el final de video1
    cut: 0.315,                   // CONECTOR 1: pico de humo = corte oculto a video2
    smokeOut: 0.390,              // el humo se disipa
    v2End: 0.640,                 // video2 termina de avanzar
    x2: [0.600, 0.665, 0.730],    // CONECTOR 2: entra, pico, sale (fundido por negro/humo)
    v3End: 0.900,                 // video3 termina de avanzar
    close: [0.900, 0.970]         // CONECTOR 3: oscurece y regresa al logo
  };

  /* ---------- Utils ---------- */
  const $  = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
  const lerp = (a, b, t) => a + (b - a) * t;

  /* ---------- DOM ---------- */
  const scrollEl = $('#scroll');
  const cv = $('#video-canvas');
  const ctx = cv.getContext('2d', { alpha: false });
  const smokeCv = $('#smoke');
  const sctx = smokeCv.getContext('2d');
  const veil = $('#veil');
  const pool = $('#video-pool');
  const progressBar = $('#progress-bar');
  const loader = $('#loader');

  const vids = [];
  const pending = [null, null, null];
  let frames = [120, 120, 120];
  let vW = 1280, vH = 720;

  /* ====================================================
     1) PRELOAD (a blob => seeks instantáneos, sin red)
     ==================================================== */
  async function fetchBlob(src, onBytes) {
    const res = await fetch(src);
    if (!res.ok) throw new Error(res.status);
    const reader = res.body.getReader();
    const chunks = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      onBytes(value.length);
    }
    return URL.createObjectURL(new Blob(chunks, { type: 'video/mp4' }));
  }

  function makeVideo(i) {
    const v = document.createElement('video');
    v.muted = true; v.defaultMuted = true; v.playsInline = true;
    v.setAttribute('playsinline', ''); v.setAttribute('webkit-playsinline', '');
    v.preload = 'auto'; v.crossOrigin = 'anonymous';
    v.addEventListener('seeked', () => {
      if (pending[i] != null) { const t = pending[i]; pending[i] = null; v.currentTime = t; }
      dirty = true;
    });
    pool.appendChild(v);
    return v;
  }

  function whenReady(v) {
    return new Promise(res => {
      if (v.readyState >= 2) return res();
      const done = () => res();
      v.addEventListener('loadeddata', done, { once: true });
      setTimeout(done, 9000);               // iOS en ahorro de batería puede no disparar el evento
    });
  }

  async function preload() {
    const est = 8e6 * SOURCES.length;
    let got = 0;
    const bar = $('#loader-bar'), pct = $('#loader-pct');
    const tick = n => {
      got += n;
      const p = clamp(got / est, 0, 0.98);
      bar.style.transform = `scaleX(${p})`;
      pct.textContent = Math.round(p * 100) + '%';
    };

    await Promise.all(SOURCES.map(async (src, i) => {
      const v = makeVideo(i); vids[i] = v;
      let url = src;
      try { url = await fetchBlob(src, tick); }       // si es file:// cae al src directo
      catch (e) { console.warn('[LOG] fetch falló, uso src directo:', src, e.message); }
      v.src = url; v.load();
      await whenReady(v);
      if (v.duration) frames[i] = Math.max(2, Math.round(v.duration * FPS));
      if (v.videoWidth) { vW = v.videoWidth; vH = v.videoHeight; }
    }));

    bar.style.transform = 'scaleX(1)'; pct.textContent = '100%';
  }

  /* Desbloqueo iOS/Safari: primer gesto => play/pause breve para habilitar decodificación */
  let unlocked = false;
  function unlock() {
    if (unlocked) return; unlocked = true;
    vids.forEach(v => { const p = v.play(); if (p && p.then) p.then(() => v.pause()).catch(() => {}); else v.pause(); });
  }
  ['touchstart', 'pointerdown', 'wheel', 'keydown'].forEach(e => addEventListener(e, unlock, { once: true, passive: true }));

  /* ====================================================
     2) CANVAS: layout "cover" (desktop) / franja (móvil vertical)
     ==================================================== */
  let dpr = 1, cw = 0, ch = 0, portrait = false;
  let lay = { dx: 0, dy: 0, dw: 0, dh: 0, ax: 0, ay: 0, aw: 0, ah: 0 };
  let lastW = 0, lastH = 0;

  function layout(force) {
    const w = innerWidth, h = innerHeight;
    // En móvil la barra del navegador cambia la altura: no re-dimensiones por <120px
    if (!force && Math.abs(w - lastW) < 2 && Math.abs(h - lastH) < 120) return;
    lastW = w; lastH = h;
    dpr = Math.min(devicePixelRatio || 1, 1.5);
    cw = cv.width = Math.round(w * dpr);
    ch = cv.height = Math.round(h * dpr);
    portrait = h / w > 1.05;

    const cover = Math.max(cw / vW, ch / vH);
    lay.aw = vW * cover; lay.ah = vH * cover;           // ambiente (siempre cover)
    lay.ax = (cw - lay.aw) / 2; lay.ay = (ch - lay.ah) / 2;

    if (!portrait) { lay.dw = lay.aw; lay.dh = lay.ah; lay.dx = lay.ax; lay.dy = lay.ay; }
    else {
      const s = Math.min(cover, cw / (vW * 0.80));       // se ve ~80 % del ancho => el logo cabe entero
      lay.dw = vW * s; lay.dh = vH * s;
      lay.dx = (cw - lay.dw) / 2; lay.dy = ch * 0.42 - lay.dh / 2;
    }
    dirty = true;
  }

  function drawLayer(v, alpha) {
    if (alpha <= 0.002 || v.readyState < 2) return;
    if (portrait) {
      ctx.globalAlpha = alpha * 0.11;
      ctx.drawImage(v, lay.ax, lay.ay, lay.aw, lay.ah);
    }
    ctx.globalAlpha = alpha;
    ctx.drawImage(v, lay.dx, lay.dy, lay.dw, lay.dh);
    if (portrait) {                                      // difumina bordes de la franja
      const f = lay.dh * 0.30;
      let g = ctx.createLinearGradient(0, lay.dy, 0, lay.dy + f);
      g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(.35, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = alpha; ctx.fillStyle = g; ctx.fillRect(lay.dx, lay.dy, lay.dw, f);
      g = ctx.createLinearGradient(0, lay.dy + lay.dh - f, 0, lay.dy + lay.dh);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.65, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,1)');
      ctx.fillStyle = g; ctx.fillRect(lay.dx, lay.dy + lay.dh - f, lay.dw, f);
    }
    ctx.globalAlpha = 1;
  }

  /* Pide el frame t∈[0,1] del video i (cuantizado al centro del frame) */
  function seek(i, t) {
    const v = vids[i]; if (!v || !v.duration) return;
    const f = Math.round(clamp(t) * (frames[i] - 1));
    const time = (f + 0.5) / FPS;
    if (Math.abs(v.currentTime - time) < 0.0005) return;
    if (v.seeking) pending[i] = time; else v.currentTime = time;
  }

  /* ====================================================
     3) HUMO procedural (gradientes radiales animados)
     ==================================================== */
  function drawSmoke(amt, p, time) {
    const w = smokeCv.width, h = smokeCv.height;
    sctx.clearRect(0, 0, w, h);
    if (amt < 0.004) return;
    const drift = p * 30 + time * 0.16;
    for (let i = 0; i < 18; i++) {
      const a = i * 2.399963;
      const x = w * (0.5 + 0.65 * Math.sin(a + drift * 0.36 + i * 0.7));
      const y = h * (0.5 + 0.55 * Math.cos(a * 1.3 - drift * 0.27));
      const r = h * (0.55 + 0.38 * Math.sin(a * 2 + drift * 0.21));
      const tint = i % 5 === 0;                               // algunas nubes con un velo carmesí
      const c = tint ? '58,4,14' : '14,10,12';
      const g = sctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0,   `rgba(${c},${(tint ? .5 : .9) * amt})`);
      g.addColorStop(.55, `rgba(${c},${(tint ? .24 : .5) * amt})`);
      g.addColorStop(1,   `rgba(${c},0)`);
      sctx.fillStyle = g; sctx.fillRect(0, 0, w, h);
    }
  }

  /* ====================================================
     4) TEXTOS sincronizados con el scroll
     ==================================================== */
  const blocks = [
    { el: $('#t-hero'),     r: [-0.02, 0.00, 0.19, 0.26] },
    { el: $('#t-cue'),      r: [-0.02, 0.00, 0.05, 0.11] },
    { el: $('#t-lobby'),    r: [0.37, 0.42, 0.57, 0.62] },
    { el: $('#t-services'), r: [0.70, 0.74, 0.85, 0.89] },
    { el: $('#t-close'),    r: [0.90, 0.945, 1.10, 1.20], interactive: true }
  ];
  const cards = $$('.card');

  function updateText(p) {
    for (const b of blocks) {
      const inn = ss(b.r[0], b.r[1], p), out = ss(b.r[2], b.r[3], p);
      const o = inn * (1 - out);
      const y = (1 - inn) * 30 - out * 30;
      const st = b.el.style;
      st.opacity = o.toFixed(3);
      st.visibility = o < 0.01 ? 'hidden' : 'visible';
      st.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
      if (b.interactive) st.pointerEvents = o > 0.6 ? 'auto' : 'none';
    }
    // Las tarjetas entran escalonadas
    cards.forEach((c, i) => {
      const k = ss(0.715 + i * 0.012, 0.765 + i * 0.012, p);
      c.style.opacity = k.toFixed(3);
      c.style.transform = `translate3d(0,${((1 - k) * 36).toFixed(1)}px,0)`;
    });
  }

  /* ====================================================
     5) RENDER: mezcla de capas + conectores
     ==================================================== */
  let target = 0, cur = 0, dirty = true, lastFilter = '', lastTf = '';

  function render(p, time) {
    /* ---- qué videos y con qué alpha ---- */
    let l1 = 0, l2 = 0, l3 = 0, t1 = 1, t2 = 0, t3 = 0;
    t1 = clamp(p / T.v1End);
    t2 = clamp((p - T.cut) / (T.v2End - T.cut));
    t3 = clamp((p - T.v2End) / (T.v3End - T.v2End));

    if (p < T.cut) l1 = 1;                                    // video1 (congelado en su último frame mientras hace zoom)
    else {
      l2 = 1 - ss(T.x2[0] + 0.02, T.x2[1] + 0.015, p);        // video2 se apaga
      l3 = ss(T.x2[1] - 0.015, T.x2[2] - 0.02, p);            // video3 aparece
      if (p < T.x2[0]) l3 = 0;
    }

    ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, cw, ch);
    if (l1) { seek(0, t1); drawLayer(vids[0], l1); }
    if (l2) { seek(1, t2); drawLayer(vids[1], l2); }
    if (l3) { seek(2, t3); drawLayer(vids[2], l3); }

    /* ---- CONECTOR 1: zoom óptico + blur + humo ---- */
    const smoke1 = ss(T.zoomIn - 0.005, T.cut, p) * (1 - ss(T.cut, T.smokeOut, p));
    /* ---- CONECTOR 2: fundido atmosférico a negro/humo ---- */
    const smoke2 = ss(T.x2[0], T.x2[1], p) * (1 - ss(T.x2[1], T.x2[2], p));
    /* ---- CONECTOR 3: cierre ---- */
    const c = ss(T.close[0], T.close[1], p);

    let scale = 1, blur = 0, bright = 1;
    if (p < T.cut) { const z = ss(T.zoomIn, T.cut, p); scale = 1 + 0.15 * z; blur = 10 * z * z; }
    else { const z = 1 - ss(T.cut, 0.40, p); scale = 1 + 0.06 * z; blur = 3.5 * z * z; }   // asienta: dolly-out suave
    scale += 0.045 * smoke2;
    scale *= 1 + 0.05 * c; bright = 1 - 0.84 * c; blur += 7 * c;
    if (portrait) blur *= 0.6;

    const tf = `scale(${scale.toFixed(4)})`;
    const fl = (blur > 0.15 || bright < 0.995) ? `blur(${blur.toFixed(1)}px) brightness(${bright.toFixed(3)})` : 'none';
    if (tf !== lastTf) { cv.style.transform = tf; lastTf = tf; }
    if (fl !== lastFilter) { cv.style.filter = fl; lastFilter = fl; }

    /* ---- humo + velo ---- */
    const smokeAmt = Math.max(smoke1, smoke2 * 0.85, c * 0.35);
    drawSmoke(smokeAmt, p, time);
    smokeCv.style.opacity = Math.min(1, smokeAmt * 1.15).toFixed(3);
    veil.style.opacity = Math.min(0.9, smoke1 * smoke1 * 0.86 + smoke2 * 0.58).toFixed(3);

    updateText(p);
    progressBar.style.transform = `scaleY(${p.toFixed(4)})`;
  }

  /* ====================================================
     6) LOOP + PROGRESO DE SCROLL (GSAP ScrollTrigger)
     ==================================================== */
  let lastT = performance.now();
  function frame() {
    const now = performance.now();
    const dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
    const k = 1 - Math.exp(-dt * 11);                          // lerp independiente del fps => ultra-fluido
    const d = target - cur;
    if (Math.abs(d) > 0.00003) { cur += d * k; dirty = true; } else if (cur !== target) { cur = target; dirty = true; }
    const smoking = (cur > 0.24 && cur < 0.40) || (cur > 0.59 && cur < 0.74) || cur > 0.89;
    if (dirty || smoking) { render(cur, now / 1000); dirty = false; }
  }

  function bindScroll() {
    const read = () => {
      const max = scrollEl.offsetHeight - innerHeight;
      return max > 0 ? clamp((scrollY - scrollEl.offsetTop) / max) : 0;
    };
    if (window.gsap && window.ScrollTrigger) {
      gsap.registerPlugin(ScrollTrigger);
      ScrollTrigger.config({ ignoreMobileResize: true });
      ScrollTrigger.create({
        trigger: scrollEl, start: 'top top', end: 'bottom bottom',
        onUpdate: self => { target = self.progress; }
      });
      gsap.ticker.lagSmoothing(0);
      gsap.ticker.add(frame);
    } else {                                                   // fallback si el CDN no carga
      console.warn('[LOG] GSAP no cargó: uso scroll nativo');
      addEventListener('scroll', () => { target = read(); }, { passive: true });
      (function loop() { frame(); requestAnimationFrame(loop); })();
    }
    target = cur = read();
  }

  /* ====================================================
     7) UI: header CTA + formulario
     ==================================================== */
  function bindUI() {
    $('#cta-top').addEventListener('click', () => {
      const end = scrollEl.offsetTop + scrollEl.offsetHeight - innerHeight;
      scrollTo({ top: end, behavior: 'smooth' });
    });
    $('.brand').addEventListener('click', e => { e.preventDefault(); scrollTo({ top: 0, behavior: 'smooth' }); });

    const form = $('#contact'), note = $('#form-note');
    form.addEventListener('submit', e => {
      e.preventDefault();
      const f = new FormData(form);
      const name = (f.get('name') || '').toString().trim();
      const mail = (f.get('email') || '').toString().trim();
      const goal = (f.get('goal') || '').toString().trim();
      const nameInput = form.elements.name;
      nameInput.classList.toggle('is-error', !name);
      if (!name) { note.textContent = 'Escribe tu nombre para continuar.'; nameInput.focus(); return; }
      const msg = `Hola, soy ${name}${mail ? ' (' + mail + ')' : ''}. Quiero agendar una consultoría con LOG Agencia Digital.${goal ? ' Mi objetivo: ' + goal + '.' : ''}`;
      window.open(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
      note.textContent = 'Te abrimos WhatsApp con tu mensaje listo para enviar.';
    });
    form.elements.name.addEventListener('input', e => e.target.classList.remove('is-error'));
  }

  /* ====================================================
     INIT
     ==================================================== */
  (async function init() {
    try { await preload(); } catch (e) { console.error('[LOG] preload', e); }
    layout(true);
    addEventListener('resize', () => layout(false));
    addEventListener('orientationchange', () => setTimeout(() => layout(true), 250));
    bindScroll();
    bindUI();
    seek(0, 0);
    setTimeout(() => { dirty = true; }, 120);
    loader.classList.add('is-done');
    document.body.classList.remove('is-loading');
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.__LOG = { get p() { return cur; }, T };            // útil para depurar en consola
  })();
})();
