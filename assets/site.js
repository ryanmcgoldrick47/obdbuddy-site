/* OBDbuddy site: one simulated drive that follows the page, shown on the live pod. */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const FACES = [
    { name: 'Mate', template: 'buddy', palette: 'ink', slots: ['ect', 'atf'], about: 'A character that reacts to the car' },
    { name: 'Cruise', template: 'hero', palette: 'ink', slots: ['spd', 'econ'], about: 'Speed, with economy below' },
    { name: 'Launch', template: 'launch', palette: 'ink', slots: ['rpm', 'spd'], shift: 6000, about: 'Shift lights, 0–100 and ¼ mile' },
    { name: 'Tow', template: 'trio', palette: 'ink', slots: ['atf', 'ect', 'boost'], about: 'Gearbox oil, coolant, boost' },
    { name: 'Trail', template: 'tilt', palette: 'sand', slots: ['spd'], about: 'Pitch and roll' },
    { name: 'Boost', template: 'needle', palette: 'ink', slots: ['boost', 'egt'], about: 'A needle for boost' },
    { name: 'Temps', template: 'duo', palette: 'ice', slots: ['ect', 'atf'], about: 'Coolant and gearbox oil' },
    { name: 'Engine', template: 'quad', palette: 'night', slots: ['boost', 'egt', 'volt', 'lph'], about: 'Four values, night colours' },
    { name: 'DPF', template: 'graph', palette: 'ink', slots: ['egt', 'soot'], about: 'Exhaust temperature, last minute' }
  ];
  const SCENS = {
    cold: { face: 'Mate', start: 0, note: 'A winter morning. Temperatures show blue until they’re warm, and Mate shivers until the coolant passes 50 °C.' },
    hwy: { face: 'Cruise', start: 0, note: 'Steady highway cruising. Everything sits in its normal band, and Mate relaxes.' },
    tow: { face: 'Tow', start: 8, note: 'A long climb with a van behind. Gearbox oil passes 110 °C, then 120 °C, and cools again on the crest.' },
    regen: { face: 'DPF', start: 0, note: 'The particulate filter burns off. Exhaust temperature steps up, soot falls, and the REGEN tag shows until it finishes.' },
    crawl: { face: 'Trail', start: 0, note: 'A rocky climb in low range. Pitch and roll swing hard, and Mate leans with the car.' },
    park: { face: 'Mate', start: 0, note: 'Parked with the engine idling. Mate gets sleepy.' }
  };
  const LAUNCH_NOTE = 'A standing start at the drag strip. The shift lights fill with the revs and flash red at the shift point, and the pod times 0–100 km/h and the quarter mile.';
  const PALS = ['ink', 'sand', 'ice', 'night'];
  const ALERT_IDS = ['atf', 'ect', 'egt', 'volt'];

  // ---------- The drive (the same model as the concept's Faces board, run at twice the speed) ----------
  function target(sc, t, regen) {
    const S = Math.sin;
    const o = {
      spd: 104 + 3 * S(t / 7), rpm: 1760 + 70 * S(t / 5), ect: 89, atf: 80, boost: 40 + 10 * S(t / 4),
      egt: 345 + 25 * S(t / 6), volt: 14.0, iat: 24, load: 46 + 6 * S(t / 4), lph: 10.2 + 1.5 * S(t / 4),
      fuel: 62, pitch: 0.5 * S(t / 11), roll: 0.8 * S(t / 9), glat: 0.04 * S(t / 6)
    };
    if (sc === 'tow') {
      const climb = t < 80, k = 1 - Math.exp(-t / 20), after = Math.max(0, t - 80);
      const atfTop = 86 + 40 * (1 - Math.exp(-4)), ectTop = 92 + 13 * (1 - Math.exp(-80 / 35));
      o.atf = climb ? 86 + 40 * k : Math.max(98, atfTop - after * 0.5);
      o.ect = climb ? 92 + 13 * (1 - Math.exp(-t / 35)) : Math.max(92, ectTop - after * 0.15);
      o.spd = climb ? 80 - 6 * k + 1.5 * S(t / 5) : Math.min(95, 74 + after * 0.6);
      o.rpm = climb ? 2350 + 120 * S(t / 4) : 1850 + 50 * S(t / 5);
      o.boost = climb ? 128 + 10 * S(t / 3) : 55 + 8 * S(t / 4);
      o.egt = climb ? 640 + 60 * k + 15 * S(t / 3.5) : Math.max(380, 700 - after * 6);
      o.lph = climb ? 26 + 2 * S(t / 3) : 12; o.pitch = climb ? 6 + 0.8 * S(t / 6) : 0.5;
    } else if (sc === 'cold') {
      const warm = t >= 22, d = Math.max(0, t - 22);
      o.ect = 18 + 66 * (1 - Math.exp(-t / 40)); o.atf = 16 + 54 * (1 - Math.exp(-t / 75));
      o.rpm = t < 10 ? 1150 : warm ? 1450 + 150 * S(t / 3) : 780;
      o.spd = warm ? Math.min(50, d * 2.5) : 0; o.boost = warm ? 22 + 6 * S(t / 3) : 2;
      o.egt = 150 + Math.min(t, 80) * 2.4; o.volt = 14.4; o.lph = warm ? 6 + S(t / 3) : 1.2; o.pitch = 0.3; o.roll = 0.2; o.glat = warm ? 0.05 * S(t / 4) : 0;
    } else if (sc === 'regen') {
      o.egt = regen ? 585 + 15 * S(t / 3) : 350 + 15 * S(t / 6);
      o.spd = 92 + 2 * S(t / 6); o.rpm = 1720 + 50 * S(t / 5); o.ect = 90; o.atf = 81; o.boost = 42 + 8 * S(t / 4);
      o.lph = regen ? 12.5 + S(t / 4) : 9.6 + S(t / 4);
    } else if (sc === 'crawl') {
      o.spd = 4 + 1.5 * S(t / 3); o.rpm = 1350 + 220 * S(t / 2.5); o.boost = 18 + 10 * S(t / 2.5); o.egt = 360 + 30 * S(t / 4);
      o.ect = 94; o.atf = 90 + Math.min(t, 120) * 0.05; o.lph = 4 + 1.5 * S(t / 2.5);
      o.pitch = 26 * S(t / 9) + 6 * S(t / 2.3); o.roll = 20 * S(t / 7 + 1) + 5 * S(t / 1.7); o.glat = 0.05 * S(t / 3);
    } else if (sc === 'park') {
      o.spd = 0; o.rpm = 740 + 15 * S(t / 2); o.boost = 0; o.egt = Math.max(180, 330 - t * 2); o.ect = 88; o.atf = 74;
      o.lph = 0.9; o.load = 18; o.pitch = 1.2; o.roll = -0.6; o.glat = 0;
    }
    return o;
  }
  const AMP = { spd: 0.5, rpm: 18, ect: 0.12, atf: 0.12, boost: 1.6, egt: 3, volt: 0.015, iat: 0.1, load: 1.2, lph: 0.25, pitch: 0.25, roll: 0.25, glat: 0.008 };
  function advance(s) {
    const dt = 0.5, t = s.t + dt, tick = s.tick + 1;
    let soot = s.soot, regen = 0;
    if (s.scen === 'regen' && soot > 21) { regen = 1; soot = Math.max(20, soot - 1.0 * dt); }
    else soot = Math.min(95, soot + 0.004 * dt);
    const tg = target(s.scen, t, regen), sig = {};
    Object.keys(tg).forEach((k) => {
      const pv = s.sig[k], b = pv == null ? tg[k] : pv + (tg[k] - pv) * 0.3;
      sig[k] = b + (AMP[k] ? (Math.random() - 0.5) * AMP[k] : 0);
    });
    sig.spd = Math.max(0, sig.spd); sig.rpm = Math.max(0, sig.rpm);
    sig.soot = soot; sig.regen = regen;
    sig.econ = sig.spd >= 3 ? sig.lph / sig.spd * 100 : null;
    const trip = s.trip + sig.spd * dt / 3600; sig.trip = trip;
    const hist = {};
    ['egt', 'soot', 'boost', 'spd'].forEach((k) => { const a = (s.hist[k] || []).slice(-119); a.push(sig[k]); hist[k] = a; });
    return { scen: s.scen, t: t, tick: tick, sig: sig, soot: soot, trip: trip, hist: hist };
  }

  // ---------- Launch: a standing start at the drag strip, on its own real-time clock ----------
  // Speed rises as v = 220 (1 - e^(-t/tau)) km/h: about 7.8 s to 100 km/h and 15.6 s over the quarter mile.
  const GEARS = [115, 68.2, 46.9, 35.3, 28];            // rpm per km/h in each gear
  const VMAX = 220, QUARTER = 402.336, READY = 3, DONE = 6, SHIFT_AT = 6400, LAUNCH_RPM = 3300, IDLE = 820;
  const L = { start: 0, tau: 12.87, t100: 0, tq: 0, trap: 0, last100: null };
  function newRun(start) {
    L.start = start;
    L.tau = 12.87 * (0.97 + Math.random() * 0.06);       // every run is a little different
    L.t100 = -L.tau * Math.log(1 - 100 / VMAX);
    let t = 15.6;                                         // distance = VMAX/3.6 (t - tau (1 - e^(-t/tau))); solve for 402 m
    for (let i = 0; i < 8; i++) {
      const e = Math.exp(-t / L.tau);
      t -= (VMAX / 3.6 * (t - L.tau * (1 - e)) - QUARTER) / (VMAX / 3.6 * (1 - e));
    }
    L.tq = t; L.trap = VMAX * (1 - Math.exp(-t / L.tau));
  }
  newRun(performance.now());
  const gearAt = (v) => { let g = 0; while (g < GEARS.length - 1 && v * GEARS[g] >= SHIFT_AT) g++; return g; };
  const jit = (a) => (Math.random() - 0.5) * a;
  function launchSig(now) {
    let p = (now - L.start) / 1000;
    if (p < 0 || p >= READY + L.tq + DONE) { L.last100 = L.t100; newRun(now); p = 0; }
    if (p < READY) {                                      // waiting at the line, then bringing up the launch revs
      const rev = Math.min(1, Math.max(0, (p - 1.6) / 0.8));
      return { lrs: 0, lt: 0, l100: L.last100, lq: null, trap: null, spd: 0, rpm: IDLE + (LAUNCH_RPM - IDLE) * rev + jit(30) };
    }
    const t = p - READY;
    if (t < L.tq) {                                       // running: shift at 6400 rpm, the lights flash from 6000
      const v = VMAX * (1 - Math.exp(-t / L.tau)), g = gearAt(v);
      return { lrs: 1, lt: t, l100: t >= L.t100 ? L.t100 : null, lq: null, trap: null, spd: v, rpm: Math.max(g === 0 ? LAUNCH_RPM : 0, v * GEARS[g]) + jit(40) };
    }
    const u = t - L.tq, endRpm = L.trap * GEARS[gearAt(L.trap)];  // over the line: lift off and slow down
    return { lrs: 2, lt: L.tq, l100: L.t100, lq: L.tq, trap: L.trap, spd: L.trap * Math.max(0, 1 - u / 5), rpm: IDLE + (endRpm - IDLE) * Math.exp(-u / 0.35) + jit(20) };
  }
  const launchTick = (now) => (reduced ? 10 : Math.floor(now / 60));

  // ---------- State ----------
  let drive = { scen: 'cold', t: 0, tick: 0, sig: target('cold', 0, 0), soot: 62, trip: 0, hist: {} };
  let faceIdx = 0;
  const palOf = {};                 // colour picked with Enter, per face
  let ack = false;                  // an alert dismissed with a button stays quiet until it clears
  let lockUntil = 0;                // a jump along the drive ignores the chapters it scrolls past
  let launchOn = false;             // the pod shows Launch, which runs its own drag-strip run
  const faceByName = (n) => FACES.findIndex((f) => f.name === n);
  const withPal = (f) => Object.assign({}, f, { palette: palOf[f.name] || f.palette });

  function setScen(id, fromUser) {
    if (!SCENS[id] || (drive.scen === id && !fromUser)) return;
    drive = Object.assign({}, drive, { scen: id, t: SCENS[id].start });
    if (id === 'regen' && drive.soot < 40) drive.soot = 62;
    faceIdx = Math.max(0, faceByName(SCENS[id].face));
    ack = false;
    document.querySelectorAll('.trip button').forEach((b) => {
      if (b.dataset.go === id) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    $('nowNote').textContent = SCENS[id].note;
    paint();
  }

  // Launch takes the pod off the drive: its own note, no alerts, and a run that starts at the line.
  function syncMode() {
    const on = FACES[faceIdx].template === 'launch';
    if (on === launchOn) return;
    launchOn = on;
    if (on) newRun(performance.now() - 1200);
    $('nowNote').textContent = on ? LAUNCH_NOTE : SCENS[drive.scen].note;
  }

  // ---------- Drawing ----------
  const stageEl = $('stageFace');
  const tickNow = () => (reduced ? 10 : drive.tick);
  let galleryOn = false;

  function alertNow() {
    if (ack) return null;
    const id = ALERT_IDS.find((k) => OBDFace.stateOf(OBDFace.cat[k], drive.sig[k]) === 'alarm');
    return id || null;
  }
  // An alert takes over every face except Mate (who reacts instead) and Launch (which isn't on this drive).
  const alertShown = () => (FACES[faceIdx].template === 'buddy' || FACES[faceIdx].template === 'launch' ? null : alertNow());

  function paintLaunch(now) {
    stageEl.innerHTML = OBDFace.render(withPal(FACES[faceIdx]), launchSig(now), null, launchTick(now), { still: reduced });
  }

  function paint() {
    syncMode();
    const now = performance.now(), base = withPal(FACES[faceIdx]);
    if (launchOn) {
      paintLaunch(now);
      stageEl.setAttribute('aria-label', base.name + ' face: ' + OBDFace.describe(base, launchSig(now)));
      $('nowFace').textContent = base.name;
    } else {
      const al = alertShown();
      const shown = al ? { name: 'Alert', template: 'hero', palette: base.palette, slots: [al] } : base;
      stageEl.innerHTML = OBDFace.render(shown, drive.sig, drive.hist, tickNow());
      stageEl.setAttribute('aria-label', (al ? OBDFace.cat[al].name + ' alarm' : base.name + ' face') + ': ' + OBDFace.describe(shown, drive.sig));
      $('nowFace').textContent = al ? OBDFace.cat[al].name + ', past its alarm level' : base.name;
    }
    if (galleryOn) {
      document.querySelectorAll('#faceList button').forEach((b, i) => {
        const f = withPal(FACES[i]), isLaunch = f.template === 'launch';
        b.querySelector('.face').innerHTML = isLaunch
          ? OBDFace.render(f, launchSig(now), null, 0, { still: true })
          : OBDFace.render(f, drive.sig, drive.hist, tickNow());
        b.setAttribute('aria-pressed', String(i === faceIdx));
      });
    }
  }

  // ---------- Faces to try ----------
  const list = $('faceList');
  FACES.forEach((f, i) => {
    const li = document.createElement('li');
    li.innerHTML = '<button type="button" aria-pressed="false"><span class="face" aria-hidden="true"></span><span class="name"></span><span class="about"></span></button>';
    li.querySelector('.name').textContent = f.name;
    li.querySelector('.about').textContent = f.about;
    li.querySelector('button').setAttribute('aria-label', 'Show ' + f.name + ' on the pod: ' + f.about.charAt(0).toLowerCase() + f.about.slice(1));
    li.querySelector('button').addEventListener('click', () => { faceIdx = i; ack = true; paint(); });
    list.appendChild(li);
  });

  // ---------- The pod's buttons: back and next change the face, Enter changes its colours or quiets an alert ----------
  $('hwBack').addEventListener('click', () => { if (alertShown()) ack = true; else faceIdx = (faceIdx + FACES.length - 1) % FACES.length; paint(); });
  $('hwFwd').addEventListener('click', () => { if (alertShown()) ack = true; else faceIdx = (faceIdx + 1) % FACES.length; paint(); });
  $('hwEnter').addEventListener('click', () => {
    if (alertShown()) { ack = true; paint(); return; }
    const f = FACES[faceIdx], cur = palOf[f.name] || f.palette;
    palOf[f.name] = PALS[(PALS.indexOf(cur) + 1) % PALS.length];
    paint();
  });

  // ---------- The drive follows the page ----------
  document.querySelectorAll('.trip button').forEach((b) => b.addEventListener('click', () => {
    const el = $(b.dataset.go);
    lockUntil = performance.now() + 1400;
    if (el) el.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    setScen(b.dataset.go, true);
  }));
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((entries) => {
      if (performance.now() < lockUntil) return;
      entries.forEach((e) => { if (e.isIntersecting) setScen(e.target.dataset.scen, false); });
    }, { rootMargin: '-45% 0px -50% 0px' });
    document.querySelectorAll('.chapter[data-scen]').forEach((c) => io.observe(c));
    const seen = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.target === list) galleryOn = e.isIntersecting; });
      paint();
    }, { rootMargin: '120px 0px' });
    seen.observe(list);
  } else { galleryOn = true; }

  // ---------- Alert sounds: pick one to hear it. All six are made here in the browser; nothing is downloaded. ----------
  let audio = null, master = null, noiseBuf = null;
  function env(g, at, peak, attack, end, held) {
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(peak, at + attack);
    if (held) g.gain.setValueAtTime(peak, end - 0.04);
    g.gain.exponentialRampToValueAtTime(0.0001, end);
  }
  function osc(ac, type, hz, at, end, peak, held, dest) {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(hz, at);
    env(g, at, peak, 0.01, end, held);
    o.connect(g).connect(dest); o.start(at); o.stop(end + 0.05);
    return o;
  }
  function noise(ac, at, end, peak, type, hz, dest) {
    if (!noiseBuf) {
      noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noiseBuf; s.loop = true; f.type = type; f.frequency.value = hz;
    env(g, at, peak, 0.004, end, false);
    s.connect(f).connect(g).connect(dest); s.start(at); s.stop(end + 0.05);
  }
  function wobble(ac, param, hz, from, to, at, end) {   // vibrato on a pitch
    const l = ac.createOscillator(), d = ac.createGain();
    l.frequency.value = hz; d.gain.setValueAtTime(from, at); d.gain.exponentialRampToValueAtTime(to, end);
    l.connect(d).connect(param); l.start(at); l.stop(end);
  }
  const SOUNDS = {
    chime(ac, t, out) { [[988, 0], [740, 0.16], [988, 0.42], [740, 0.58]].forEach((n) => osc(ac, 'triangle', n[0], t + n[1], t + n[1] + 0.14, 0.22, false, out)); },
    beeps(ac, t, out) { [0, 0.13, 0.26, 0.52, 0.65, 0.78].forEach((d) => osc(ac, 'square', 1320, t + d, t + d + 0.08, 0.06, true, out)); },
    airhorn(ac, t, out) {
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600; lp.connect(out);
      [[0, 0.34], [0.44, 0.12], [0.62, 0.12], [0.8, 0.75]].forEach((blast) => [466, 469, 233].forEach((hz) => {
        const o = osc(ac, 'sawtooth', hz * 0.92, t + blast[0], t + blast[0] + blast[1], 0.07, true, lp);
        o.frequency.exponentialRampToValueAtTime(hz, t + blast[0] + 0.05);
      }));
    },
    boing(ac, t, out) {
      const o = osc(ac, 'triangle', 140, t, t + 0.8, 0.32, false, out);
      o.frequency.exponentialRampToValueAtTime(620, t + 0.05);
      o.frequency.exponentialRampToValueAtTime(170, t + 0.75);
      wobble(ac, o.frequency, 14, 70, 4, t, t + 0.8);
    },
    wahwah(ac, t, out) {
      [[392, 0, 0.36], [370, 0.4, 0.36], [349, 0.8, 0.36], [330, 1.2, 1.1]].forEach((n, i) => {
        const at = t + n[1], end = at + n[2], lp = ac.createBiquadFilter();
        lp.type = 'lowpass'; lp.Q.value = 6; lp.connect(out);
        lp.frequency.setValueAtTime(350, at); lp.frequency.exponentialRampToValueAtTime(1500, at + 0.12); lp.frequency.exponentialRampToValueAtTime(500, end);
        const o = osc(ac, 'sawtooth', n[0], at, end, 0.07, true, lp);
        if (i === 3) wobble(ac, o.frequency, 6, 9, 9, at + 0.2, end);
      });
    },
    rimshot(ac, t, out) {
      noise(ac, t, t + 0.12, 0.35, 'bandpass', 1800, out); osc(ac, 'triangle', 190, t, t + 0.1, 0.25, false, out);
      const tom = osc(ac, 'sine', 160, t + 0.17, t + 0.42, 0.5, false, out); tom.frequency.exponentialRampToValueAtTime(80, t + 0.42);
      noise(ac, t + 0.36, t + 1.25, 0.22, 'highpass', 6500, out);
    }
  };
  function play(name) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC || !SOUNDS[name]) return;
    if (!audio) {
      audio = new AC();
      master = audio.createDynamicsCompressor();
      master.connect(audio.destination);
    }
    if (audio.state === 'suspended') audio.resume();
    SOUNDS[name](audio, audio.currentTime + 0.03, master);
  }
  const toneBtns = document.querySelectorAll('.tones button');
  toneBtns.forEach((b) => b.addEventListener('click', () => {
    toneBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    play(b.dataset.tone);
  }));

  // ---------- The faces clip: plays while it's on screen; with reduced motion it waits for its controls ----------
  const clip = document.querySelector('.clip video');
  if (clip) {
    if (reduced || !('IntersectionObserver' in window)) clip.controls = true;
    else {
      new IntersectionObserver(([e]) => {
        if (e.isIntersecting) clip.play().catch(() => { clip.controls = true; });  // autoplay refused (e.g. power saving)
        else clip.pause();
      }, { threshold: 0.4 }).observe(clip);
    }
  }

  // ---------- Run ----------
  setScen('cold', true);
  setInterval(() => {
    if (document.hidden) return;
    drive = advance(drive);
    if (ack && !ALERT_IDS.some((k) => OBDFace.stateOf(OBDFace.cat[k], drive.sig[k]) === 'alarm')) ack = false;
    paint();
  }, 250);
  setInterval(() => {                 // Launch's shift lights and timer need a faster frame than the drive
    if (document.hidden || !launchOn) return;
    paintLaunch(performance.now());
  }, 50);
})();
