/* OBDbuddy drive model, shared by the site and Face Studio:
   the simulated drive (six stops), the Launch run at the drag strip, and the alert sounds made in the browser.
   window.OBDDrive = { stops, start(stop), advance(state), launch(), desk: { stops, start, advance, target, clock },
     sounds: { names, labels, play(name), context() } } */
(function (root) {
  'use strict';

  // ---------- The drive (the same model as the concept's Faces board, run at twice the speed) ----------
  const STOPS = {
    cold: { name: 'Cold start', start: 0 },
    hwy: { name: 'Highway', start: 0 },
    tow: { name: 'Towing', start: 8 },
    regen: { name: 'DPF regen', start: 0 },
    crawl: { name: 'Low range', start: 0 },
    park: { name: 'Parked', start: 0 }
  };

  function target(sc, t, regen) {
    const S = Math.sin;
    const o = {
      spd: 104 + 3 * S(t / 7), rpm: 1760 + 70 * S(t / 5), ect: 89, atf: 80, boost: 40 + 10 * S(t / 4),
      egt: 345 + 25 * S(t / 6), volt: 14.0, iat: 24, load: 46 + 6 * S(t / 4), lph: 10.2 + 1.5 * S(t / 4),
      fuel: 62, pitch: 0.5 * S(t / 11), roll: 0.8 * S(t / 9), glat: 0.04 * S(t / 6), hdg: 286 + 16 * S(t / 23) + 5 * S(t / 7)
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
      o.hdg = 150 + 55 * S(t / 13) + 8 * S(t / 4);                // switchbacks up the range
    } else if (sc === 'cold') {
      const warm = t >= 22, d = Math.max(0, t - 22);
      o.ect = 18 + 66 * (1 - Math.exp(-t / 40)); o.atf = 16 + 54 * (1 - Math.exp(-t / 75));
      o.rpm = t < 10 ? 1150 : warm ? 1450 + 150 * S(t / 3) : 780;
      o.spd = warm ? Math.min(50, d * 2.5) : 0; o.boost = warm ? 22 + 6 * S(t / 3) : 2;
      o.egt = 150 + Math.min(t, 80) * 2.4; o.volt = 14.4; o.lph = warm ? 6 + S(t / 3) : 1.2; o.pitch = 0.3; o.roll = 0.2; o.glat = warm ? 0.05 * S(t / 4) : 0;
      o.hdg = warm ? 40 + 95 * (1 - Math.exp(-d / 8)) : 40;      // out of the driveway and onto the road
    } else if (sc === 'regen') {
      o.egt = regen ? 585 + 15 * S(t / 3) : 350 + 15 * S(t / 6);
      o.spd = 92 + 2 * S(t / 6); o.rpm = 1720 + 50 * S(t / 5); o.ect = 90; o.atf = 81; o.boost = 42 + 8 * S(t / 4);
      o.lph = regen ? 12.5 + S(t / 4) : 9.6 + S(t / 4); o.hdg = 95 + 7 * S(t / 17);
    } else if (sc === 'crawl') {
      o.spd = 4 + 1.5 * S(t / 3); o.rpm = 1350 + 220 * S(t / 2.5); o.boost = 18 + 10 * S(t / 2.5); o.egt = 360 + 30 * S(t / 4);
      o.ect = 94; o.atf = 90 + Math.min(t, 120) * 0.05; o.lph = 4 + 1.5 * S(t / 2.5);
      o.pitch = 26 * S(t / 9) + 6 * S(t / 2.3); o.roll = 20 * S(t / 7 + 1) + 5 * S(t / 1.7); o.glat = 0.05 * S(t / 3);
      o.hdg = 200 + 140 * S(t / 15) + 35 * S(t / 4.5);           // a winding track, all round the compass
    } else if (sc === 'park') {
      o.spd = 0; o.rpm = 740 + 15 * S(t / 2); o.boost = 0; o.egt = Math.max(180, 330 - t * 2); o.ect = 88; o.atf = 74;
      o.lph = 0.9; o.load = 18; o.pitch = 1.2; o.roll = -0.6; o.glat = 0; o.hdg = 312;
    }
    o.hdg = ((o.hdg % 360) + 360) % 360;
    return o;
  }
  const AMP = { spd: 0.5, rpm: 18, ect: 0.12, atf: 0.12, boost: 1.6, egt: 3, volt: 0.015, iat: 0.1, load: 1.2, lph: 0.25, pitch: 0.25, roll: 0.25, glat: 0.008 };

  function start(sc) {
    sc = STOPS[sc] ? sc : 'cold';
    return { scen: sc, t: STOPS[sc].start, tick: 0, sig: target(sc, STOPS[sc].start, 0), soot: 62, trip: 0, hist: {} };
  }
  function advance(s) {
    const dt = 0.5, t = s.t + dt, tick = s.tick + 1;
    let soot = s.soot, regen = 0;
    if (s.scen === 'regen' && soot > 21) { regen = 1; soot = Math.max(20, soot - 1.0 * dt); }
    else soot = Math.min(95, soot + 0.004 * dt);
    const tg = target(s.scen, t, regen), sig = {};
    Object.keys(tg).forEach((k) => {
      if (k === 'hdg') {                                     // the heading eases the short way round
        const pv = s.sig.hdg, d = pv == null ? 0 : ((tg.hdg - pv) % 360 + 540) % 360 - 180, v = (pv == null ? tg.hdg : pv + d * 0.3) + (Math.random() - 0.5) * 0.6;
        sig.hdg = ((v % 360) + 360) % 360;
        return;
      }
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
  const gearAt = (v) => { let g = 0; while (g < GEARS.length - 1 && v * GEARS[g] >= SHIFT_AT) g++; return g; };
  const jit = (a) => (Math.random() - 0.5) * a;
  function launch() {
    const L = { start: 0, tau: 12.87, t100: 0, tq: 0, trap: 0, last100: null };
    function reset(at) {
      L.start = at;
      L.tau = 12.87 * (0.97 + Math.random() * 0.06);     // every run is a little different
      L.t100 = -L.tau * Math.log(1 - 100 / VMAX);
      let t = 15.6;                                       // distance = VMAX/3.6 (t - tau (1 - e^(-t/tau))); solve for 402 m
      for (let i = 0; i < 8; i++) {
        const e = Math.exp(-t / L.tau);
        t -= (VMAX / 3.6 * (t - L.tau * (1 - e)) - QUARTER) / (VMAX / 3.6 * (1 - e));
      }
      L.tq = t; L.trap = VMAX * (1 - Math.exp(-t / L.tau));
    }
    function sig(now) {
      let p = (now - L.start) / 1000;
      if (p < 0 || p >= READY + L.tq + DONE) { L.last100 = L.t100; reset(now); p = 0; }
      if (p < READY) {                                    // waiting at the line, then bringing up the launch revs
        const rev = Math.min(1, Math.max(0, (p - 1.6) / 0.8));
        return { lrs: 0, lt: 0, l100: L.last100, lq: null, trap: null, spd: 0, rpm: IDLE + (LAUNCH_RPM - IDLE) * rev + jit(30) };
      }
      const t = p - READY;
      if (t < L.tq) {                                     // running: shift at 6400 rpm, the lights flash from 6000
        const v = VMAX * (1 - Math.exp(-t / L.tau)), g = gearAt(v);
        return { lrs: 1, lt: t, l100: t >= L.t100 ? L.t100 : null, lq: null, trap: null, spd: v, rpm: Math.max(g === 0 ? LAUNCH_RPM : 0, v * GEARS[g]) + jit(40) };
      }
      const u = t - L.tq, endRpm = L.trap * GEARS[gearAt(L.trap)];  // over the line: lift off and slow down
      return { lrs: 2, lt: L.tq, l100: L.t100, lq: L.tq, trap: L.trap, spd: L.trap * Math.max(0, 1 - u / 5), rpm: IDLE + (endRpm - IDLE) * Math.exp(-u / 0.35) + jit(20) };
    }
    reset(typeof performance !== 'undefined' ? performance.now() : 0);
    return { reset: reset, sig: sig };
  }

  // ---------- The desk: the pod plugged into a computer, for desk faces ----------
  // The computer's load and temperatures move like the drive's values (on the same twice-speed clock); the focus
  // timer and the music run on real time, and carry on when the computer changes what it's doing.
  const DESK_STOPS = { idle: { name: 'Idle' }, work: { name: 'Working' }, render: { name: 'Rendering' }, game: { name: 'Gaming' } };
  const SONGS = [['Quiet Engine', 'Mara Vell', 260], ['Saltbush Static', 'The Low Range', 214], ['Copper Hours', 'Juno Park', 247], ['Night Freight', 'Otto Lane', 302]];
  const FOCUS = 1500;                                       // a 25-minute focus round
  function deskTarget(sc, t) {
    const S = Math.sin;
    // Working: the CPU never drops low enough for Mate to doze
    const o = { cpu: 24 + 8 * S(t / 3) + 4 * S(t / 1.3), gpu: 8 + 3 * S(t / 5), ram: 52 + 2 * S(t / 40), cput: 49 + 3 * S(t / 7), gput: 41 + S(t / 9) };
    if (sc === 'idle') Object.assign(o, { cpu: 4 + 1.5 * S(t / 4), gpu: 2 + S(t / 6), ram: 31 + S(t / 50), cput: 38 + S(t / 9), gput: 33 + 0.5 * S(t / 11) });
    else if (sc === 'render') {                             // every core flat out; the CPU heats past its warning level
      const k = 1 - Math.exp(-t / 25);
      Object.assign(o, { cpu: 96 + 2.5 * S(t / 2), gpu: 55 + 12 * S(t / 4), ram: 74 + 3 * S(t / 15), cput: 60 + 31 * k + 1.5 * S(t / 3), gput: 58 + 10 * k + S(t / 5) });
    } else if (sc === 'game') {                             // the graphics card does the work and warms up
      const k = 1 - Math.exp(-t / 30);
      Object.assign(o, { cpu: 44 + 9 * S(t / 2.5), gpu: 95 + 3 * S(t / 1.8), ram: 63 + 2 * S(t / 20), cput: 58 + 12 * k + 2 * S(t / 4), gput: 55 + 30 * k + S(t / 3) });
    }
    return o;
  }
  const DESK_AMP = { cpu: 3, gpu: 2, ram: 0.2, cput: 0.4, gput: 0.3 };
  // The focus timer and the music, s seconds into the session: a round starts at 18:24 left, two rounds done
  function deskClock(s) {
    const into = s + 396, rounds = (Math.floor(into / FOCUS) + 2) % 5;
    let p = (s + 102) % SONGS.reduce((a, x) => a + x[2], 0), i = 0;
    while (p >= SONGS[i][2]) { p -= SONGS[i][2]; i++; }
    const len = SONGS[i][2];
    return { focus: FOCUS - into % FOCUS, rounds: rounds, song: SONGS[i][0], artist: SONGS[i][1], tin: p, tleft: len - p, tpos: p / len * 100 };
  }
  const nowS = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
  let deskT0 = null;
  function deskStart(sc) {
    sc = DESK_STOPS[sc] ? sc : 'work';
    if (deskT0 == null) deskT0 = nowS();
    return { scen: sc, t: 0, tick: 0, sig: Object.assign(deskTarget(sc, 0), deskClock(nowS() - deskT0)) };
  }
  function deskAdvance(s) {
    const t = s.t + 0.5, tg = deskTarget(s.scen, t), sig = {};
    Object.keys(tg).forEach((k) => {
      const pv = s.sig[k], b = pv == null ? tg[k] : pv + (tg[k] - pv) * 0.3;
      sig[k] = Math.max(0, Math.min(100, b + (DESK_AMP[k] ? (Math.random() - 0.5) * DESK_AMP[k] : 0)));
    });
    return { scen: s.scen, t: t, tick: s.tick + 1, sig: Object.assign(sig, deskClock(nowS() - deskT0)) };
  }

  // ---------- Alert sounds: all six are made here in the browser; nothing is downloaded ----------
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
  const LABELS = { chime: 'Chime', beeps: 'Beeps', airhorn: 'Air horn', boing: 'Boing', wahwah: 'Wah-wah', rimshot: 'Ba-dum-tss' };
  // The audio context, made on first use (browsers only start sound after a click or a key).
  function context() {
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    if (!audio) {
      audio = new AC();
      master = audio.createDynamicsCompressor();
      master.connect(audio.destination);
    }
    if (audio.state === 'suspended') audio.resume();
    return { ac: audio, out: master };
  }
  function play(name) {
    const c = context();
    if (!c || !SOUNDS[name]) return false;
    SOUNDS[name](c.ac, c.ac.currentTime + 0.03, c.out);
    return true;
  }

  root.OBDDrive = {
    stops: STOPS, start: start, advance: advance, target: target, launch: launch,
    desk: { stops: DESK_STOPS, start: deskStart, advance: deskAdvance, target: deskTarget, clock: deskClock },
    sounds: { names: Object.keys(SOUNDS), labels: LABELS, play: play, context: context }
  };
})(window);
