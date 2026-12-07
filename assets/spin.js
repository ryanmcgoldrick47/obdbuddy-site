// The 360 view in "Parked": 72 renders of the pod, one every 5 degrees, on a transparent background.
// Drag it (mouse or finger), use the arrow keys, or pick a view. Frames load once the view is near,
// coarse ones first, so it turns (in bigger steps) before they have all arrived.
(() => {
  'use strict';
  const root = document.getElementById('spin');
  if (!root || !window.HTMLCanvasElement || !window.Promise) return;
  const N = 72, STEP = 5, START = -32;              // frame i shows the pod turned START + i * STEP degrees
  const VIEWS = { front: 6, side: 60, back: 42 };    // -2, -92 and 178 degrees
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const view = root.querySelector('.spin-view');
  const still = view.querySelector('img');
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  // ?v: the frames' version. Bump it here and on the first frame in index.html with every re-render: the CDN keeps
  // the old frames for hours. v=2: re-rendered 7 Dec 2026 with the lettering and marks on the back.
  const url = (i) => 'assets/spin/' + String(i).padStart(2, '0') + '.webp?v=2';
  const frames = new Array(N).fill(null);
  let pos = 0, drawn = -1, anim = 0, started = false, drag = null;

  const norm = (f) => ((f % N) + N) % N;
  const angle = (i) => ((((START + i * STEP) + 180) % 360) + 360) % 360 - 180;
  function viewName(i) {
    const a = Math.abs(angle(i));
    if (a <= 15) return 'Front';
    if (a <= 65) return 'Front three-quarter';
    if (a <= 115) return 'Side';
    if (a <= 160) return 'Back three-quarter';
    return 'Back';
  }

  // ---------- Drawing: the nearest frame that has arrived ----------
  function nearest(i) {
    for (let k = 0; k <= N / 2; k++) {
      if (frames[norm(i + k)]) return norm(i + k);
      if (frames[norm(i - k)]) return norm(i - k);
    }
    return -1;
  }
  function size() {
    const px = Math.min(960, Math.round(view.clientWidth * (window.devicePixelRatio || 1)));
    if (px > 0 && canvas.width !== px) { canvas.width = canvas.height = px; drawn = -1; }
  }
  function draw() {
    const i = nearest(norm(Math.round(pos)));
    if (i < 0 || i === drawn) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(frames[i], 0, 0, canvas.width, canvas.height);
    drawn = i;
    if (!canvas.isConnected) { view.appendChild(canvas); still.style.visibility = 'hidden'; }
  }
  function set(f) {
    pos = norm(f);
    const i = norm(Math.round(pos));
    view.setAttribute('aria-valuenow', String(i * STEP));
    view.setAttribute('aria-valuetext', viewName(i));
    draw();
  }

  // ---------- Loading: every 9th frame, then every 3rd, then the rest ----------
  function load() {
    if (started) return;
    started = true;
    const queue = [], seen = new Set();
    [9, 3, 1].forEach((s) => { for (let i = 0; i < N; i += s) if (!seen.has(i)) { seen.add(i); queue.push(i); } });
    let active = 0;
    const next = () => {
      while (active < 6 && queue.length) {
        const i = queue.shift(), im = new Image();
        active++;
        im.decoding = 'async';
        im.src = url(i);
        const ready = im.decode ? im.decode() : new Promise((ok, no) => { im.onload = ok; im.onerror = no; });
        ready.then(() => { frames[i] = im; draw(); }, () => {}).then(() => { active--; next(); });
      }
    };
    next();
  }

  // ---------- Motion ----------
  function stop() { if (anim) cancelAnimationFrame(anim); anim = 0; }
  function coast(v) {  // v in frames per millisecond; it dies away over about a third of a second
    let last = performance.now();
    const tick = (t) => {
      const dt = Math.min(48, t - last);
      last = t;
      v *= Math.exp(-dt / 350);
      set(pos + v * dt);
      anim = Math.abs(v) > 0.002 ? requestAnimationFrame(tick) : 0;
    };
    anim = requestAnimationFrame(tick);
  }
  function turnTo(target) {
    stop();
    load();
    let d = norm(target - pos);
    if (d > N / 2) d -= N;  // the short way round
    if (reduced || Math.abs(d) < 0.5) { set(target); return; }
    const from = pos, dur = 260 + 14 * Math.abs(d), t0 = performance.now();
    const ease = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
    const tick = (t) => {
      const x = Math.min(1, (t - t0) / dur);
      set(from + d * ease(x));
      anim = x < 1 ? requestAnimationFrame(tick) : 0;
    };
    anim = requestAnimationFrame(tick);
  }

  // ---------- Dragging: one full turn across 1.25 widths of the view ----------
  const perFrame = () => (view.clientWidth * 1.25) / N;
  view.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    stop();
    load();
    drag = { id: e.pointerId, x: e.clientX, from: pos, lx: e.clientX, lt: e.timeStamp, v: 0 };
    view.setPointerCapture(e.pointerId);
    root.classList.add('is-dragging');
  });
  view.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dt = e.timeStamp - drag.lt;
    if (dt > 0) drag.v = 0.7 * drag.v + 0.3 * ((e.clientX - drag.lx) / perFrame()) / dt;
    drag.lx = e.clientX;
    drag.lt = e.timeStamp;
    set(drag.from + (e.clientX - drag.x) / perFrame());
  });
  const release = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const v = e.type === 'pointerup' && e.timeStamp - drag.lt < 80 ? drag.v : 0;  // held still before letting go: no coast
    drag = null;
    root.classList.remove('is-dragging');
    if (!reduced && Math.abs(v) > 0.004) coast(v);
  };
  view.addEventListener('pointerup', release);
  view.addEventListener('pointercancel', release);

  // ---------- Keys: the view is a slider ----------
  view.addEventListener('keydown', (e) => {
    const i = norm(Math.round(pos));
    const to = { ArrowRight: i + 1, ArrowUp: i + 1, ArrowLeft: i - 1, ArrowDown: i - 1, PageUp: i + 9, PageDown: i - 9, Home: 0, End: N - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    stop();
    load();
    set(to);
  });
  root.querySelectorAll('[data-turn]').forEach((b) => b.addEventListener('click', () => turnTo(VIEWS[b.dataset.turn])));
  window.addEventListener('resize', () => { size(); draw(); });

  // ---------- Start ----------
  view.setAttribute('role', 'slider');
  view.tabIndex = 0;
  view.setAttribute('aria-label', 'The pod, turned round: drag, or use the arrow keys');
  view.setAttribute('aria-valuemin', '0');
  view.setAttribute('aria-valuemax', String((N - 1) * STEP));
  still.draggable = false;
  root.querySelector('.spin-bar').hidden = false;
  size();
  set(0);
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) { io.disconnect(); load(); }
    }, { rootMargin: '600px 0px' });
    io.observe(root);
  } else {
    load();
  }
})();
