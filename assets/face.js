/* OBDbuddy face renderer.
   The same drawing code as the pod's face renderer in the concept prototype, rewritten to return one SVG.
   OBDFace.render(face, sig, hist, tick) -> SVG markup (viewBox 0 0 466 466, round crop done in CSS).
   A face may carry, for drawing only: face.metrics {id: definition} for values a car profile adds (custom PIDs), and
   face.limits {id: {w, a, wl, al, cold}} for the owner's own warning and alarm levels; both override the catalogue. */
(function (root) {
  'use strict';

  const CAT = {
    spd:   { lab: 'SPEED',   name: 'Vehicle speed',     unit: 'km/h',  min: 0,   max: 160,  dp: 0 },
    rpm:   { lab: 'RPM',     name: 'Engine speed',      unit: 'rpm',   min: 0,   max: 4500, dp: 0, w: 4000, a: 4300 },
    ect:   { lab: 'COOLANT', name: 'Coolant',           unit: '°C',    min: 40,  max: 120,  dp: 0, w: 105, a: 110, cold: 60 },
    atf:   { lab: 'TRANS',   name: 'Gearbox oil',       unit: '°C',    min: 40,  max: 130,  dp: 0, w: 110, a: 120, cold: 40 },
    boost: { lab: 'BOOST',   name: 'Boost',             unit: 'kPa',   min: 0,   max: 160,  dp: 0 },
    egt:   { lab: 'EGT',     name: 'Exhaust temp',      unit: '°C',    min: 100, max: 850,  dp: 0, w: 700, a: 760 },
    soot:  { lab: 'DPF',     name: 'DPF soot',          unit: '%',     min: 0,   max: 100,  dp: 0, w: 80 },
    regen: { lab: 'REGEN',   name: 'DPF regen',         unit: '',      min: 0,   max: 1,    dp: 0, kind: 'state' },
    volt:  { lab: 'BATT',    name: 'Battery',           unit: 'V',     min: 11,  max: 15,   dp: 1, wl: 12.6, al: 12.0 },
    iat:   { lab: 'INTAKE',  name: 'Intake air',        unit: '°C',    min: 0,   max: 80,   dp: 0, w: 60 },
    load:  { lab: 'LOAD',    name: 'Engine load',       unit: '%',     min: 0,   max: 100,  dp: 0 },
    lph:   { lab: 'FLOW',    name: 'Fuel flow',         unit: 'L/h',   min: 0,   max: 40,   dp: 1 },
    econ:  { lab: 'ECON',    name: 'Fuel economy',      unit: 'L/100', min: 0,   max: 30,   dp: 1 },
    fuel:  { lab: 'FUEL',    name: 'Fuel level',        unit: '%',     min: 0,   max: 100,  dp: 0, wl: 15, al: 8 },
    pitch: { lab: 'PITCH',   name: 'Pitch',             unit: '°',     min: -40, max: 40,   dp: 0, w: 30, a: 38, abs: true },
    roll:  { lab: 'ROLL',    name: 'Roll',              unit: '°',     min: -40, max: 40,   dp: 0, w: 25, a: 32, abs: true },
    hdg:   { lab: 'HEADING', name: 'Heading',           unit: '°',     min: 0,   max: 360,  dp: 0 },
    glat:  { lab: 'G-LAT',   name: 'Cornering g',       unit: 'g',     min: -1,  max: 1,    dp: 2 },
    trip:  { lab: 'TRIP',    name: 'Trip',              unit: 'km',    min: 0,   max: 999,  dp: 1 },
    lt:    { lab: 'TIME',    name: 'Run time',          unit: 's',     min: 0,   max: 60,   dp: 2 },
    l100:  { lab: '0–100',   name: '0 to 100 km/h',     unit: 's',     min: 0,   max: 30,   dp: 2 },
    lq:    { lab: '¼ MILE',  name: 'Quarter mile',      unit: 's',     min: 0,   max: 30,   dp: 2 },
    trap:  { lab: 'TRAP',    name: 'Trap speed',        unit: 'km/h',  min: 0,   max: 300,  dp: 0 }
  };

  const PAL = {
    ink:   { fg: '#F2F0EB', dim: '#8E8B85', faint: '#2B2B2E', acc: '#FF6A1A', warn: '#FFB21E', alarm: '#FF3B30', cold: '#5AA9FF', go: '#3DD68C' },
    sand:  { fg: '#F4E7D4', dim: '#A39580', faint: '#2E2822', acc: '#E9A25F', warn: '#FFC857', alarm: '#FF4D3D', cold: '#86BCE6', go: '#A8D46F' },
    ice:   { fg: '#E9F5FB', dim: '#89A6B2', faint: '#1D272C', acc: '#5FD4F5', warn: '#FFC24A', alarm: '#FF4D5E', cold: '#A4CCFF', go: '#5FE3B4' },
    night: { fg: '#FF9A80', dim: '#9A4A3A', faint: '#2A1411', acc: '#FF5A3C', warn: '#FFB04A', alarm: '#FF2D2D', cold: '#FF9A80', go: '#FF9A80' },
    green: { fg: '#8EF27C', dim: '#4E9A45', faint: '#14261A', acc: '#FF7A2E', warn: '#FFC83D', alarm: '#FF4436', cold: '#6EC3FF', go: '#8EF27C' },   // a classic green-lit dash, with orange needles
    amber: { fg: '#FFB04A', dim: '#A86C28', faint: '#2C1D0E', acc: '#FF5A28', warn: '#FFE04A', alarm: '#FF3B30', cold: '#8FCBFF', go: '#FFB04A' }
  };
  const HEX6 = /^#[0-9A-Fa-f]{6}$/;

  // The layouts, and what each of their value slots shows (the pod draws pitch and roll on Tilt itself).
  const TPL = {
    hero:   { name: 'Hero',   about: 'One big number', slots: ['Big number', 'Below it'], need: 1 },
    duo:    { name: 'Duo',    about: 'Two dials', slots: ['Left', 'Right'], need: 2 },
    trio:   { name: 'Trio',   about: 'A dial and two values', slots: ['Dial', 'Bottom left', 'Bottom right'], need: 3 },
    quad:   { name: 'Quad',   about: 'Four values', slots: ['Top left', 'Top right', 'Bottom left', 'Bottom right'], need: 4 },
    needle: { name: 'Needle', about: 'A needle gauge', slots: ['Needle', 'Below it'], need: 1 },
    graph:  { name: 'Graph',  about: 'The last minute', slots: ['Graphed', 'Below it'], need: 1 },
    tilt:   { name: 'Tilt',   about: 'Pitch and roll', slots: ['Below the dials'], need: 0 },
    ball:   { name: 'Ball',   about: 'A floating compass', slots: ['Below the ball'], need: 0 },
    dial:   { name: 'Bezel',  about: 'A compass ring', slots: ['Inside, left', 'Inside, right'], need: 0 },
    buddy:  { name: 'Mate',   about: 'A character', slots: ['Left eye', 'Right eye'], need: 2 },
    launch: { name: 'Launch', about: 'Shift lights and a timer', slots: [], need: 0 },
    custom: { name: 'Custom', about: 'Design your own', slots: [], need: 0 }
  };

  const FC = "'Barlow Condensed', 'Arial Narrow', sans-serif";
  const FB = "Barlow, 'Helvetica Neue', Arial, sans-serif";
  const f1 = (n) => String(Math.round(n * 10) / 10);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  // Custom faces: an element key's default, from the element specs in obdfile.js
  const DF = (s) => (s[0] === 'n' ? s[3] : s[0] === 'b' || s[0] === 'c' ? s[1] : s[0] === 'e' || s[0] === 's' ? s[2] : null);
  const rotTf = (r, x, y) => (r ? 'rotate(' + f1(r) + ' ' + f1(x) + ' ' + f1(y) + ')' : '');
  const isNum = (v) => typeof v === 'number' && !isNaN(v);
  // Icons on a 24 x 24 grid, drawn as 2-unit lines (the pod draws the same paths)
  const ICON = {
    temp: 'M12 3 a2 2 0 0 1 2 2 v8.6 a4 4 0 1 1 -4 0 V5 a2 2 0 0 1 2 -2 Z M12 9 v7 M16 6 h3 M16 9.5 h3',
    fuel: 'M5 21 V5 a2 2 0 0 1 2 -2 h5 a2 2 0 0 1 2 2 v16 M3.5 21 h12 M7 9 h5 M14 9 h2 a2 2 0 0 1 2 2 v5.5 a1.5 1.5 0 0 0 3 0 V8 l-3 -3',
    battery: 'M3 8 h18 v11 H3 Z M7 8 V5.5 M17 8 V5.5 M6 13.5 h3.5 M14.5 13.5 h3.5 M16.25 11.75 v3.5',
    drop: 'M12 3 C12 3 5.5 10.5 5.5 14.5 a6.5 6.5 0 0 0 13 0 C18.5 10.5 12 3 12 3 Z',
    turbo: 'M12 12 m-8.5 0 a8.5 8.5 0 1 0 8.5 -8.5 h9 M12 12 m-4 0 a4 4 0 1 0 4 -4',
    engine: 'M3 10 h3 V8 h4 V6 h6 v2 h2 l2 2 h2 v6 h-2 l-2 2 H9 l-2 -2 H6 v-2 H3 Z',
    warn: 'M12 3.5 L21.5 20 H2.5 Z M12 9.5 v5 M12 17.2 v0.3',
    speed: 'M4 17 a8 8 0 1 1 16 0 M12 17 l4 -6 M6.3 11.5 l1.4 0.8 M12 9 v1.6',
    mountain: 'M2 20 L9 8 l4 6 l3 -4 l6 10 Z',
    clock: 'M12 12 m-9 0 a9 9 0 1 0 18 0 a9 9 0 1 0 -18 0 M12 7 v5 l3.5 2',
    bolt: 'M13 2 L4 14 h7 l-1 8 l9 -12 h-7 Z',
    fan: 'M12 12 m-1.6 0 a1.6 1.6 0 1 0 3.2 0 a1.6 1.6 0 1 0 -3.2 0 M12 10.4 C10.5 6 12.5 3 15.5 3.8 c2.2 0.7 0.4 4.8 -3.5 6.6 M13.4 12.8 c3.4 3 3.6 6.4 0.7 7.4 c-2.2 0.7 -3.2 -3.5 -2.1 -7 M10.6 12.8 c-4.4 0.8 -7 -1.3 -6 -4.1 c0.8 -2.1 4.8 -0.6 6 4.1',
    flag: 'M5 21 V3.5 M5 4 h13 l-2.5 4 l2.5 4 H5',
    gear: 'M12 8.5 a3.5 3.5 0 1 0 0.01 0 M12 2.5 v3 M12 18.5 v3 M2.5 12 h3 M18.5 12 h3 M5.3 5.3 l2.1 2.1 M16.6 16.6 l2.1 2.1 M5.3 18.7 l2.1 -2.1 M16.6 7.4 l2.1 -2.1',
    leaf: 'M5 19 C5 9 11 4 20 4 C20 13 15 19 5 19 Z M5 19 L13 11',
    snow: 'M12 2.5 v19 M3.8 7.25 l16.4 9.5 M3.8 16.75 l16.4 -9.5 M9 4 l3 2 l3 -2 M9 20 l3 -2 l3 2',
    car: 'M3 16 v-4 l2.2 -5 h13.6 l2.2 5 v4 Z M6 16 v2.5 M18 16 v2.5 M3.5 12 h17 M7 14 h1.5 M15.5 14 h1.5'
  };

  const F = {
    pt(a, r, cx, cy) { const t = a * Math.PI / 180; return [(cx == null ? 233 : cx) + r * Math.cos(t), (cy == null ? 233 : cy) + r * Math.sin(t)]; },
    arc(r, a0, a1, cx, cy) {
      const p0 = this.pt(a0, r, cx, cy), p1 = this.pt(a1, r, cx, cy), d = a1 - a0;
      return 'M' + f1(p0[0]) + ' ' + f1(p0[1]) + ' A' + r + ' ' + r + ' 0 ' + (Math.abs(d) > 180 ? 1 : 0) + ' ' + (d >= 0 ? 1 : 0) + ' ' + f1(p1[0]) + ' ' + f1(p1[1]);
    },
    circ(cx, cy, r) { return 'M' + f1(cx - r) + ' ' + f1(cy) + ' a' + r + ' ' + r + ' 0 1 0 ' + (2 * r) + ' 0 a' + r + ' ' + r + ' 0 1 0 ' + (-2 * r) + ' 0 Z'; },
    line(x1, y1, x2, y2) { return 'M' + f1(x1) + ' ' + f1(y1) + ' L' + f1(x2) + ' ' + f1(y2); },
    P(L, d, o) { o = o || {}; L.push({ d: d, f: o.f || 'none', s: o.s || 'none', w: o.w || 0, cap: o.cap || 'round', dash: o.dash || '', o: o.o == null ? 1 : o.o, tf: o.tf || '' }); },
    T(L, x, y, s, o) { o = o || {}; L.push({ x: x, y: y, s: s == null ? '' : String(s), fs: o.fs || 24, fw: o.fw || 600, ff: o.ff || FC, c: o.c || '#F2F0EB', a: o.a || 'middle', ls: o.ls || 0, o: o.o == null ? 1 : o.o, tf: o.tf || '' }); },

    def(face, id) {
      if (!id) return null;
      const base = (face && face.metrics && face.metrics[id]) || CAT[id];
      if (!base) return null;
      const lim = face && face.limits && face.limits[id];
      return lim ? Object.assign({}, base, lim) : base;
    },
    stateOf(m, v) {
      if (!m || m.kind || v == null || isNaN(v)) return 'ok';
      const x = m.abs ? Math.abs(v) : v;
      if (m.a != null && x >= m.a) return 'alarm';
      if (m.al != null && x <= m.al) return 'alarm';
      if (m.w != null && x >= m.w) return 'warn';
      if (m.wl != null && x <= m.wl) return 'warn';
      if (m.cold != null && x < m.cold) return 'cold';
      return 'ok';
    },
    colOf(st, pal, base) { return st === 'alarm' ? pal.alarm : st === 'warn' ? pal.warn : st === 'cold' ? pal.cold : base; },
    frac(m, v) { if (m.kind === 'state') return v ? 1 : 0; if (v == null || isNaN(v)) return 0; return Math.max(0, Math.min(1, (v - m.min) / (m.max - m.min))); },
    trimNum(v) { return String(Math.round(v * 100) / 100).replace('-', '−'); },
    fmtN(m, v) { if (Math.abs(v) >= 1000) return this.trimNum(v / 1000) + 'k'; return m.dp ? this.trimNum(Math.round(v * 10) / 10) : String(Math.round(v)).replace('-', '−'); },
    fmt(id, m, v, sig) {
      if (m.kind === 'state') return v ? 'ON' : 'OFF';
      if (m.kind === 'none' || v == null || isNaN(v)) return '—';
      if (id === 'econ' && sig && sig.spd != null && sig.spd < 3) return '—';
      const s = m.dp ? v.toFixed(m.dp) : String(Math.round(v));
      return s === '-0' ? '0' : s.replace('-', '−');
    },
    fitFs(s, fs) { const n = String(s).length; return n <= 3 ? fs : n === 4 ? Math.round(fs * 0.84) : Math.round(fs * 0.7); },
    mv(ctx, id) {
      const m = this.def(ctx.face, id) || { lab: id ? String(id).toUpperCase().slice(0, 8) : 'EMPTY', unit: '', min: 0, max: 1, dp: 0, kind: 'none' };
      const v = id ? ctx.sig[id] : null;
      return { id: id, m: m, v: v, st: this.stateOf(m, v), f: this.frac(m, v), txt: this.fmt(id, m, v, ctx.sig) };
    },
    ticks(a0, sw, n, r1, r2, majEvery, r2maj) {
      let d = '';
      for (let i = 0; i <= n; i++) { const a = a0 + sw * i / n, maj = majEvery && i % majEvery === 0, p = this.pt(a, r1), q = this.pt(a, maj ? r2maj : r2); d += this.line(p[0], p[1], q[0], q[1]) + ' '; }
      return d;
    },
    zones(ctx, m, R, a0, sw, w) {
      if (m.kind || m.abs) return;
      const pal = ctx.pal;
      if (m.w != null) { const fw = this.frac(m, m.w), fa = m.a != null ? this.frac(m, m.a) : 1; if (fa > fw) this.P(ctx.back, this.arc(R, a0 + sw * fw, a0 + sw * fa), { s: pal.warn, w: w, o: 0.3, cap: 'butt' }); }
      if (m.a != null) { const fa = this.frac(m, m.a); if (fa < 1) this.P(ctx.back, this.arc(R, a0 + sw * fa, a0 + sw), { s: pal.alarm, w: w, o: 0.42, cap: 'butt' }); }
      if (m.wl != null) {
        const fl = this.frac(m, m.wl), fal = m.al != null ? this.frac(m, m.al) : 0;
        if (fl > fal) this.P(ctx.back, this.arc(R, a0 + sw * fal, a0 + sw * fl), { s: pal.warn, w: w, o: 0.3, cap: 'butt' });
        if (m.al != null && fal > 0) this.P(ctx.back, this.arc(R, a0, a0 + sw * fal), { s: pal.alarm, w: w, o: 0.42, cap: 'butt' });
      }
    },
    valArc(ctx, x, R, a0, sw, w) { if (x.f > 0.004) this.P(ctx.back, this.arc(R, a0, a0 + sw * x.f), { s: this.colOf(x.st, ctx.pal, ctx.pal.acc), w: w }); },
    small(ctx, x, cx, cy, o) {
      o = o || {}; const pal = ctx.pal;
      this.T(ctx.texts, cx, cy - (o.lgap || 44), x.m.lab, { fs: o.lfs || 17, c: pal.dim, ls: 3, ff: FB });
      this.T(ctx.texts, cx, cy, x.txt, { fs: this.fitFs(x.txt, o.fs || 54), c: this.colOf(x.st, pal, pal.fg) });
      if (x.m.unit) this.T(ctx.texts, cx, cy + (o.ugap || 24), x.m.unit, { fs: o.ufs || 17, c: pal.dim, ff: FB, fw: 500 });
    },
    inline(ctx, x, y, fs) {
      const pal = ctx.pal;
      this.T(ctx.texts, 226, y - 2, x.m.lab, { fs: 16, c: pal.dim, a: 'end', ls: 3, ff: FB });
      this.T(ctx.texts, 240, y, x.txt + (x.m.unit ? ' ' + x.m.unit : ''), { fs: fs || 30, a: 'start', c: this.colOf(x.st, pal, pal.fg) });
    },

    t_hero(ctx, sl) {
      const pal = ctx.pal, x = this.mv(ctx, sl(0)), A0 = 135, SW = 270, R = 206;
      this.P(ctx.back, this.arc(R, A0, A0 + SW), { s: pal.faint, w: 16 });
      this.zones(ctx, x.m, R, A0, SW, 16);
      this.valArc(ctx, x, R, A0, SW, 16);
      this.P(ctx.back, this.ticks(A0, SW, 20, 188, 180, 5, 170), { s: pal.dim, w: 3, o: 0.7, cap: 'butt' });
      const pm = this.pt(A0, 168), pM = this.pt(A0 + SW, 168);
      this.T(ctx.texts, pm[0] + 4, pm[1] + 26, this.fmtN(x.m, x.m.min), { fs: 20, c: pal.dim, fw: 500 });
      this.T(ctx.texts, pM[0] - 4, pM[1] + 26, this.fmtN(x.m, x.m.max), { fs: 20, c: pal.dim, fw: 500 });
      this.T(ctx.texts, 233, 148, x.m.lab, { fs: 24, c: pal.dim, ls: 5, ff: FB });
      this.T(ctx.texts, 233, 282, x.txt, { fs: this.fitFs(x.txt, 156), c: this.colOf(x.st, pal, pal.fg) });
      if (x.m.unit) this.T(ctx.texts, 233, 322, x.m.unit, { fs: 28, c: pal.dim, ff: FB, fw: 500 });
      if (sl(1)) {
        const y = this.mv(ctx, sl(1));
        this.T(ctx.texts, 233, 384, y.m.lab, { fs: 15, c: pal.dim, ls: 3, ff: FB });
        this.T(ctx.texts, 233, 422, y.txt + (y.m.unit ? ' ' + y.m.unit : ''), { fs: 36, c: this.colOf(y.st, pal, pal.fg) });
      }
    },
    t_duo(ctx, sl) {
      const pal = ctx.pal, R = 206;
      [[0, 120, 120, 148], [1, 60, -120, 318]].forEach((c) => {
        const x = this.mv(ctx, sl(c[0])), a0 = c[1], sw = c[2], cx = c[3];
        this.P(ctx.back, this.arc(R, a0, a0 + sw), { s: pal.faint, w: 16 });
        this.zones(ctx, x.m, R, a0, sw, 16);
        this.valArc(ctx, x, R, a0, sw, 16);
        this.P(ctx.back, this.ticks(a0, sw, 8, 188, 180, 4, 172), { s: pal.dim, w: 3, o: 0.7, cap: 'butt' });
        this.T(ctx.texts, cx, 176, x.m.lab, { fs: 19, c: pal.dim, ls: 3, ff: FB });
        this.T(ctx.texts, cx, 262, x.txt, { fs: this.fitFs(x.txt, 96), c: this.colOf(x.st, pal, pal.fg) });
        if (x.m.unit) this.T(ctx.texts, cx, 296, x.m.unit, { fs: 22, c: pal.dim, ff: FB, fw: 500 });
      });
      this.P(ctx.back, this.line(233, 150, 233, 316), { s: pal.faint, w: 2 });
    },
    t_trio(ctx, sl) {
      const pal = ctx.pal, R = 206, A0 = 200, SW = 140, x = this.mv(ctx, sl(0));
      this.P(ctx.back, this.arc(R, A0, A0 + SW), { s: pal.faint, w: 16 });
      this.zones(ctx, x.m, R, A0, SW, 16);
      this.valArc(ctx, x, R, A0, SW, 16);
      this.P(ctx.back, this.ticks(A0, SW, 14, 188, 180, 7, 172), { s: pal.dim, w: 3, o: 0.7, cap: 'butt' });
      this.T(ctx.texts, 233, 112, x.m.lab, { fs: 21, c: pal.dim, ls: 4, ff: FB });
      this.T(ctx.texts, 233, 214, x.txt, { fs: this.fitFs(x.txt, 118), c: this.colOf(x.st, pal, pal.fg) });
      if (x.m.unit) this.T(ctx.texts, 233, 250, x.m.unit, { fs: 23, c: pal.dim, ff: FB, fw: 500 });
      this.P(ctx.back, this.line(110, 286, 356, 286), { s: pal.faint, w: 2 });
      this.P(ctx.back, this.line(233, 302, 233, 404), { s: pal.faint, w: 2 });
      this.small(ctx, this.mv(ctx, sl(1)), 163, 362, { fs: 54 });
      this.small(ctx, this.mv(ctx, sl(2)), 303, 362, { fs: 54 });
    },
    t_quad(ctx, sl) {
      const pal = ctx.pal, pos = [[163, 200], [303, 200], [163, 334], [303, 334]], arcs = [[190, 70], [280, 70], [100, 70], [10, 70]];
      this.P(ctx.back, this.line(233, 124, 233, 404), { s: pal.faint, w: 2 });
      this.P(ctx.back, this.line(96, 266, 370, 266), { s: pal.faint, w: 2 });
      for (let i = 0; i < 4; i++) {
        const x = this.mv(ctx, sl(i)), a = arcs[i];
        this.P(ctx.back, this.arc(214, a[0], a[0] + a[1]), { s: pal.faint, w: 9 });
        if (x.f > 0.004) this.P(ctx.back, this.arc(214, a[0], a[0] + a[1] * x.f), { s: this.colOf(x.st, pal, pal.acc), w: 9 });
        this.small(ctx, x, pos[i][0], pos[i][1], { fs: 60, lgap: 46, ugap: 25, lfs: 16, ufs: 16 });
      }
    },
    t_graph(ctx, sl) {
      const pal = ctx.pal, x = this.mv(ctx, sl(0)), data = (ctx.hist && x.id && ctx.hist[x.id]) || [];
      this.T(ctx.texts, 233, 104, x.m.lab, { fs: 21, c: pal.dim, ls: 4, ff: FB });
      this.T(ctx.texts, 233, 190, x.txt, { fs: this.fitFs(x.txt, 100), c: this.colOf(x.st, pal, pal.fg) });
      if (x.m.unit) this.T(ctx.texts, 233, 222, x.m.unit, { fs: 21, c: pal.dim, ff: FB, fw: 500 });
      const X0 = 70, X1 = 396, Y0 = 250, Y1 = 338;
      [Y0, (Y0 + Y1) / 2, Y1].forEach((y) => this.P(ctx.back, this.line(X0, y, X1, y), { s: pal.faint, w: 2, dash: '3 7' }));
      const vals = data.filter((v) => typeof v === 'number' && !isNaN(v));
      if (vals.length > 1) {
        let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
        const minSpan = (x.m.max - x.m.min) * 0.12;
        if (hi - lo < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; }
        const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
        const n = data.length; let d = '', first = null, last = null;
        data.forEach((v, i) => {
          if (typeof v !== 'number' || isNaN(v)) return;
          const px = X0 + (X1 - X0) * i / Math.max(1, n - 1), py = Y1 - (Y1 - Y0) * (v - lo) / (hi - lo);
          d += (d ? ' L' : 'M') + f1(px) + ' ' + f1(py);
          if (!first) first = [px, py];
          last = [px, py];
        });
        const col = this.colOf(x.st, pal, pal.acc);
        this.P(ctx.back, d + ' L' + f1(last[0]) + ' ' + Y1 + ' L' + f1(first[0]) + ' ' + Y1 + ' Z', { f: col, o: 0.14 });
        this.P(ctx.back, d, { s: col, w: 4 });
        this.P(ctx.back, this.circ(last[0], last[1], 7), { f: col });
        this.T(ctx.texts, X1 + 8, Y0 + 6, this.fmtN(x.m, hi), { fs: 15, c: pal.dim, a: 'start', fw: 500 });
        this.T(ctx.texts, X1 + 8, Y1 + 5, this.fmtN(x.m, lo), { fs: 15, c: pal.dim, a: 'start', fw: 500 });
      }
      this.T(ctx.texts, X0, Y1 + 26, '−60 s', { fs: 15, c: pal.dim, a: 'start', ff: FB, fw: 500 });
      this.T(ctx.texts, X1, Y1 + 26, 'now', { fs: 15, c: pal.dim, a: 'end', ff: FB, fw: 500 });
      if (sl(1)) this.inline(ctx, this.mv(ctx, sl(1)), 410, 30);
    },
    t_needle(ctx, sl) {
      const pal = ctx.pal, x = this.mv(ctx, sl(0)), m = x.m, A0 = 150, SW = 240, span = (m.max - m.min) || 1;
      const steps = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
      let step = steps[steps.length - 1];
      for (let i = 0; i < steps.length; i++) { if (span / steps[i] <= 8) { step = steps[i]; break; } }
      const kilo = m.max >= 1000;
      let tk = '', tkm = '';
      this.zones(ctx, m, 205, A0, SW, 9);
      for (let i = 0; i < 80; i++) {
        const v = m.min + i * step / 5;
        if (v > m.max + 1e-9) break;
        const a = A0 + SW * (v - m.min) / span, maj = i % 5 === 0, p = this.pt(a, 212), q = this.pt(a, maj ? 182 : 198);
        if (maj) {
          tkm += this.line(p[0], p[1], q[0], q[1]) + ' ';
          const t = this.pt(a, 154);
          this.T(ctx.texts, t[0], t[1] + 10, kilo ? this.trimNum(v / 1000) : this.trimNum(v), { fs: 30, c: pal.fg });
        } else tk += this.line(p[0], p[1], q[0], q[1]) + ' ';
      }
      this.P(ctx.back, tk, { s: pal.dim, w: 2.5, cap: 'butt' });
      this.P(ctx.back, tkm, { s: pal.fg, w: 5, cap: 'butt' });
      const a = A0 + SW * x.f, tip = this.pt(a, 196), tail = this.pt(a + 180, 34), col = this.colOf(x.st, pal, pal.acc);
      this.P(ctx.front, this.line(tail[0], tail[1], tip[0], tip[1]), { s: col, w: 7 });
      this.P(ctx.front, this.circ(233, 233, 20), { f: '#1B1B1D', s: '#3A3A3E', w: 2 });
      this.P(ctx.front, this.circ(233, 233, 7), { f: col });
      this.T(ctx.texts, 233, 300, m.lab, { fs: 21, c: pal.dim, ls: 4, ff: FB });
      this.T(ctx.texts, 233, 326, kilo ? '×1000 ' + m.unit : m.unit, { fs: 17, c: pal.dim, ff: FB, fw: 500 });
      this.T(ctx.texts, 233, 398, x.txt, { fs: 50, c: this.colOf(x.st, pal, pal.fg) });
      if (sl(1)) {
        const y = this.mv(ctx, sl(1));
        this.T(ctx.texts, 233, 436, y.m.lab + '  ' + y.txt + (y.m.unit ? ' ' + y.m.unit : ''), { fs: 20, c: this.colOf(y.st, pal, pal.dim), ff: FB, ls: 1 });
      }
    },
    dial(ctx, x, cx, cy, rot, kind) {
      const pal = ctx.pal, col = this.colOf(x.st, pal, pal.fg);
      let tk = '';
      for (let g = -40; g <= 40; g += 10) { const a = 270 + g, maj = g % 20 === 0, p = this.pt(a, 92, cx, cy), q = this.pt(a, maj ? 79 : 86, cx, cy); tk += this.line(p[0], p[1], q[0], q[1]) + ' '; }
      this.P(ctx.back, tk, { s: pal.dim, w: 3, cap: 'butt' });
      const pa = 270 + Math.max(-45, Math.min(45, rot)), p1 = this.pt(pa, 98, cx, cy), p2 = this.pt(pa - 5, 112, cx, cy), p3 = this.pt(pa + 5, 112, cx, cy);
      this.P(ctx.back, 'M' + f1(p1[0]) + ' ' + f1(p1[1]) + ' L' + f1(p2[0]) + ' ' + f1(p2[1]) + ' L' + f1(p3[0]) + ' ' + f1(p3[1]) + ' Z', { f: this.colOf(x.st, pal, pal.acc) });
      this.P(ctx.back, this.line(cx - 70, cy + 34, cx + 70, cy + 34), { s: pal.faint, w: 3 });
      const tf = 'translate(' + cx + ' ' + (cy + 20) + ') rotate(' + f1(rot) + ') scale(1.05)';
      if (kind === 'side') {
        this.P(ctx.back, 'M-62 6 L-62 -14 Q-62 -18 -58 -18 L-46 -19 L-34 -38 Q-32 -41 -27 -41 L28 -41 Q32 -41 35 -37 L46 -21 L58 -17 Q62 -16 62 -11 L62 6 Z', { f: col, tf: tf });
        this.P(ctx.back, 'M-27 -35 L-3 -35 L-3 -22 L-38 -22 Z M3 -35 L27 -35 L38 -22 L3 -22 Z', { f: ctx.bg, tf: tf });
        this.P(ctx.back, this.circ(-37, 8, 12) + ' ' + this.circ(37, 8, 12), { f: ctx.bg, s: col, w: 4, tf: tf });
      } else {
        this.P(ctx.back, 'M-44 6 L-44 -18 Q-44 -22 -40 -24 L-33 -44 Q-31 -48 -26 -48 L26 -48 Q31 -48 33 -44 L40 -24 Q44 -22 44 -18 L44 6 Z', { f: col, tf: tf });
        this.P(ctx.back, 'M-26 -42 L26 -42 L31 -28 L-31 -28 Z', { f: ctx.bg, tf: tf });
        this.P(ctx.back, this.circ(0, -9, 11), { f: ctx.bg, tf: tf });
        this.P(ctx.back, this.circ(0, -9, 5), { f: col, tf: tf });
        this.P(ctx.back, 'M-48 0 h14 v16 h-14 Z M34 0 h14 v16 h-14 Z', { f: ctx.bg, s: col, w: 4, tf: tf });
      }
      this.T(ctx.texts, cx, 318, ((x.v || 0) > 0.5 ? '+' : '') + x.txt + '°', { fs: 62, c: col });
      this.T(ctx.texts, cx, 350, x.m.lab, { fs: 17, c: pal.dim, ls: 3, ff: FB });
    },
    t_tilt(ctx, sl) {
      const pal = ctx.pal, P = this.mv(ctx, 'pitch'), R = this.mv(ctx, 'roll');
      this.P(ctx.back, this.line(233, 132, 233, 352), { s: pal.faint, w: 2 });
      this.dial(ctx, P, 150, 212, -(P.v || 0), 'side');
      this.dial(ctx, R, 316, 212, (R.v || 0), 'rear');
      if (sl(0)) this.inline(ctx, this.mv(ctx, sl(0)), 420, 28);
    },
    t_buddy(ctx, sl) {
      const pal = ctx.pal, s = ctx.sig, tick = ctx.tick || 0, a = this.mv(ctx, sl(0)), b = this.mv(ctx, sl(1));
      const sts = [a.st, b.st].concat(['ect', 'atf', 'egt', 'volt', 'roll', 'pitch'].map((id) => this.stateOf(this.def(ctx.face, id), s[id])));
      let mood = 'happy';
      if (sts.indexOf('alarm') >= 0) mood = 'alarm';
      else if (sts.indexOf('warn') >= 0) mood = 'hot';
      else if (s.ect != null && s.ect < 50) mood = 'cold';
      else if (s.regen) mood = 'cook';
      else if ((s.boost || 0) > 100) mood = 'push';
      else if (Math.abs(s.pitch || 0) > 14 || Math.abs(s.roll || 0) > 12) mood = 'tilt';
      else if ((s.spd || 0) > 90) mood = 'cruise';
      else if ((s.spd || 0) < 1 && (s.rpm || 0) < 900) mood = 'idle';
      const jx = mood === 'cold' ? (tick % 2 ? 2.5 : -2.5) : 0;
      const dy = Math.max(-24, Math.min(24, -(s.pitch || 0) * 1.2)), rr = Math.max(-20, Math.min(20, (s.roll || 0) * 0.7));
      const tf = 'translate(' + f1(jx) + ' ' + f1(dy) + ') rotate(' + f1(rr) + ' 233 220)';
      const R = 56;
      const lidBase = { happy: 0.06, cruise: 0.3, cook: 0.36, idle: 0.5, cold: 0.16, hot: 0.12, alarm: 0, push: 0, tilt: 0.08 }[mood];
      const lid = ((tick % 47) < 2 && mood !== 'alarm') ? 1 : lidBase;
      const lx = Math.max(-22, Math.min(22, -(s.glat || 0) * 60 + (s.roll || 0) * 0.5));
      const ly = Math.max(-18, Math.min(18, mood === 'tilt' ? 12 : -(s.pitch || 0) * 0.5));
      [[163, 200, a], [303, 200, b]].forEach((e) => {
        const cx = e[0], cy = e[1], x = e[2];
        this.P(ctx.back, this.arc(70, 150, 390, cx, cy), { s: pal.faint, w: 7, tf: tf });
        if (x.f > 0.004) this.P(ctx.back, this.arc(70, 150, 150 + 240 * x.f, cx, cy), { s: this.colOf(x.st, pal, pal.acc), w: 7, tf: tf });
        this.P(ctx.back, this.circ(cx, cy, R), { f: pal.fg, tf: tf });
        const pr = mood === 'push' ? 14 : 20, px = cx + lx, py = cy + ly;
        this.P(ctx.back, this.circ(px, py, pr), { f: ctx.bg, tf: tf });
        this.P(ctx.back, this.circ(px - 7, py - 7, 5), { f: pal.fg, tf: tf });
        if (lid >= 0.98) this.P(ctx.back, this.circ(cx, cy, R + 1), { f: ctx.bg, tf: tf });
        else if (lid > 0.01) {
          const c = cy - R + 2 * R * lid, hw = Math.sqrt(Math.max(0, R * R - (c - cy) * (c - cy))) + 1;
          this.P(ctx.back, 'M' + f1(cx - hw) + ' ' + f1(c) + ' A' + (R + 1) + ' ' + (R + 1) + ' 0 ' + (c > cy ? 1 : 0) + ' 1 ' + f1(cx + hw) + ' ' + f1(c) + ' Z', { f: ctx.bg, tf: tf });
        }
        if (mood === 'cruise' || mood === 'cook') {
          const c2 = cy + R - 2 * R * 0.22, hw2 = Math.sqrt(R * R - (c2 - cy) * (c2 - cy)) + 1;
          this.P(ctx.back, 'M' + f1(cx - hw2) + ' ' + f1(c2) + ' A' + (R + 1) + ' ' + (R + 1) + ' 0 0 0 ' + f1(cx + hw2) + ' ' + f1(c2) + ' Z', { f: ctx.bg, tf: tf });
        }
      });
      const BR = {
        happy: ['M116 104 Q163 86 210 100', 'M256 100 Q303 86 350 104'],
        cruise: ['M118 106 Q163 92 208 102', 'M258 102 Q303 92 348 106'],
        cook: ['M118 106 Q163 92 208 102', 'M258 102 Q303 92 348 106'],
        push: ['M116 96 Q163 78 210 92', 'M256 92 Q303 78 350 96'],
        idle: ['M122 112 L204 112', 'M262 112 L344 112'],
        cold: ['M120 100 Q163 94 206 96', 'M260 96 Q303 94 346 100'],
        hot: ['M118 106 Q160 102 206 86', 'M260 86 Q306 102 348 106'],
        alarm: ['M118 86 Q166 94 208 110', 'M258 110 Q300 94 348 86'],
        tilt: ['M118 96 Q163 82 208 94', 'M258 100 Q303 94 348 104']
      }[mood];
      this.P(ctx.back, BR[0] + ' ' + BR[1], { s: pal.fg, w: 10, tf: tf });
      const MO = {
        happy: ['M197 306 Q233 334 269 306', pal.fg], cruise: ['M189 302 Q233 344 277 302', pal.fg], cook: ['M195 304 Q233 336 271 304', pal.fg],
        push: [this.circ(233, 314, 15), pal.fg], idle: ['M211 314 L255 314', pal.fg], cold: ['M193 314 q10 -10 20 0 t20 0 t20 0 t20 0', pal.cold],
        hot: ['M201 320 Q233 302 265 320', pal.fg], alarm: ['M193 316 L206 304 L219 316 L232 304 L245 316 L258 304 L271 316', pal.alarm], tilt: [this.circ(233, 316, 10), pal.fg]
      }[mood];
      this.P(ctx.back, MO[0], { s: MO[1], w: 9, tf: tf });
      if (mood === 'hot') this.P(ctx.back, 'M372 112 q-13 19 -13 28 a13 13 0 0 0 26 0 q0 -9 -13 -28 Z', { f: pal.cold, tf: tf });
      if (mood === 'cook') this.P(ctx.back, 'M233 338 c11 13 17 22 11 33 c-4 7 -18 7 -22 0 c-5 -9 2 -16 5 -22 c2 7 7 7 6 0 Z', { f: pal.acc, tf: tf });
      [[a, 168], [b, 298]].forEach((q) => {
        const x = q[0];
        this.T(ctx.texts, q[1], 398, x.m.lab, { fs: 14, c: pal.dim, ls: 3, ff: FB });
        this.T(ctx.texts, q[1], 430, x.txt + (x.m.unit === '°C' ? '°' : ''), { fs: 32, c: this.colOf(x.st, pal, pal.fg) });
      });
      ctx.mood = mood;
    },

    /* Launch: shift lights across the top that fill with the revs and flash red at the shift point,
       and a timer for 0-100 km/h and the quarter mile from a standing start.
       sig.lrs: 0 waiting at a stop, 1 running, 2 finished; sig.lt run time; sig.l100, sig.lq, sig.trap results. */
    t_launch(ctx, sl) {
      const pal = ctx.pal, s = ctx.sig, face = ctx.face || {};
      const shift = face.shift || 6000, start = face.lightsFrom || Math.round(shift * 0.55);
      const rpm = s.rpm || 0, N = 12, A0 = 206, A1 = 334, gap = 2.4, seg = (A1 - A0 - gap * (N - 1)) / N;
      const over = rpm >= shift, on = ctx.still || (ctx.tick % 4) < 2;
      for (let i = 0; i < N; i++) {
        const a = A0 + i * (seg + gap), lit = rpm >= start + (shift - start) * (i + 1) / (N + 0.5);
        let col = pal.faint;
        if (over) col = on ? pal.alarm : pal.faint;
        else if (lit) col = i < 5 ? pal.go : i < 9 ? pal.warn : pal.alarm;
        this.P(ctx.back, this.arc(206, a, a + seg), { s: col, w: 24, cap: 'butt' });
      }
      if (over && on) this.P(ctx.front, this.circ(233, 233, 229), { s: pal.alarm, w: 7 });
      const st = s.lrs || 0, f2 = (v) => (v == null || isNaN(v) ? '—' : v.toFixed(2));
      let lab, big, unit, bigCol = pal.fg, left, right;
      const rpmCell = { lab: 'RPM', txt: String(Math.round(rpm)), unit: '', c: over ? pal.alarm : pal.fg };
      const spdCell = { lab: 'SPEED', txt: String(Math.round(s.spd || 0)), unit: 'km/h', c: pal.fg };
      if (st === 0) {
        lab = 'LAUNCH'; big = 'READY'; unit = 'stop, then go'; bigCol = pal.dim;
        left = rpmCell; right = { lab: '0–100', txt: f2(s.l100), unit: 's', c: pal.fg };
      } else if (st === 1 && s.l100 == null) {
        lab = '0–100 KM/H'; big = f2(s.lt); unit = 's'; left = rpmCell; right = spdCell;
      } else if (st === 1) {
        lab = '¼ MILE'; big = f2(s.lt); unit = 's'; left = { lab: '0–100', txt: f2(s.l100), unit: 's', c: pal.acc }; right = spdCell;
      } else {
        lab = '¼ MILE'; big = f2(s.lq); unit = 's'; bigCol = pal.acc;
        left = { lab: '0–100', txt: f2(s.l100), unit: 's', c: pal.acc }; right = { lab: 'TRAP', txt: String(Math.round(s.trap || 0)), unit: 'km/h', c: pal.fg };
      }
      this.T(ctx.texts, 233, 150, lab, { fs: 21, c: pal.dim, ls: 4, ff: FB });
      this.T(ctx.texts, 233, 256, big, { fs: big === 'READY' ? 84 : this.fitFs(big, 124), c: bigCol });
      this.T(ctx.texts, 233, 292, unit, { fs: 22, c: pal.dim, ff: FB, fw: 500 });
      this.P(ctx.back, this.line(110, 322, 356, 322), { s: pal.faint, w: 2 });
      this.P(ctx.back, this.line(233, 336, 233, 420), { s: pal.faint, w: 2 });
      [[left, 163], [right, 303]].forEach((q) => {
        const x = q[0], cx = q[1];
        this.T(ctx.texts, cx, 352, x.lab, { fs: 15, c: pal.dim, ls: 3, ff: FB });
        this.T(ctx.texts, cx, 398, x.txt, { fs: this.fitFs(x.txt, 46), c: x.c });
        if (x.unit) this.T(ctx.texts, cx, 420, x.unit, { fs: 15, c: pal.dim, ff: FB, fw: 500 });
      });
    },

    // ---------- Compasses: the heading (hdg) comes from the pod's own compass, 0–360°, 0 = north ----------
    cardinal(h) { return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round((((h % 360) + 360) % 360) / 45) % 8]; },
    hdgOf(ctx) { const v = ctx.sig.hdg; return isNum(v) ? ((v % 360) + 360) % 360 : null; },
    // A ball floating in a dome, seen a little from above: the band round its middle turns with the heading under a fixed line.
    // The ball stays level as the car pitches and rolls, so on the pod it tilts the other way. L: { back, texts, front }.
    ballC(ctx, L, cx, cy, R, h, o) {
      o = o || {};
      const pal = ctx.pal, op = o.o == null ? 1 : o.o, fg = o.c || pal.fg, north = o.mc || pal.acc, k = R / 168, b = 13;
      const roll = Math.max(-25, Math.min(25, -(ctx.sig.roll || 0))), eps = Math.max(2, Math.min(24, 12 + (ctx.sig.pitch || 0) * 0.4)) * Math.PI / 180;
      const ce = Math.cos(eps), se = Math.sin(eps), rad = Math.PI / 180;
      const proj = (lam, phi) => {
        const l = lam * rad, p = phi * rad, x = R * Math.cos(p) * Math.sin(l), y = R * Math.sin(p), z = R * Math.cos(p) * Math.cos(l);
        return [cx + x, cy - (y * ce - z * se), y * se + z * ce];
      };
      const tf = roll ? 'rotate(' + f1(roll) + ' ' + f1(cx) + ' ' + f1(cy) + ')' : '';
      this.P(L.back, this.circ(cx, cy, R), { f: '#111114', o: op });
      let band = '';
      for (let l = -90; l <= 90; l += 6) { const q = proj(l, b); band += (band ? ' L' : 'M') + f1(q[0]) + ' ' + f1(q[1]); }
      for (let l = 90; l >= -90; l -= 6) { const q = proj(l, -b); band += ' L' + f1(q[0]) + ' ' + f1(q[1]); }
      this.P(L.back, band + ' Z', { f: pal.faint, o: op, tf: tf });
      let edge = '';
      [b, -b].forEach((phi) => { for (let l = -88; l <= 88; l += 4) { const q = proj(l, phi); edge += (l === -88 ? ' M' : ' L') + f1(q[0]) + ' ' + f1(q[1]); } });
      this.P(L.back, edge, { s: pal.dim, w: 1.5 * k, o: 0.7 * op, tf: tf });
      let minor = '', major = '';
      const labels = [];
      for (let d = 0; d < 360; d += 5) {
        let lam = ((d - (h || 0)) % 360 + 540) % 360 - 180;
        if (Math.abs(lam) > 86) continue;
        const top = b - 1.2, len = d % 30 === 0 ? 7 : d % 10 === 0 ? 4.6 : 2.8, p = proj(lam, top), q = proj(lam, top - len);
        if (d % 10 === 0) major += 'M' + f1(p[0]) + ' ' + f1(p[1]) + ' L' + f1(q[0]) + ' ' + f1(q[1]) + ' '; else minor += 'M' + f1(p[0]) + ' ' + f1(p[1]) + ' L' + f1(q[0]) + ' ' + f1(q[1]) + ' ';
        if (d % 30 === 0) labels.push([lam, d]);
      }
      this.P(L.back, minor, { s: pal.dim, w: 2 * k, cap: 'butt', o: op, tf: tf });
      this.P(L.back, major, { s: fg, w: 2.6 * k, cap: 'butt', o: op, tf: tf });
      for (let i = 0; i < 16; i++) {                              // light from the upper left, over the ball and its band
        const t = i / 15;
        this.P(L.back, this.circ(cx - R * 0.3 * t, cy - R * 0.34 * t, R * (1 - 0.8 * t)), { f: '#FFFFFF', o: 0.0135 * op });
      }
      this.P(L.back, this.circ(cx, cy, R - 5 * k), { s: '#000000', w: 10 * k, o: 0.45 * op });
      const NAMES = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      labels.forEach((x) => {
        const lam = x[0], d = x[1], p = proj(lam, -b * 0.6), sx = Math.cos(lam * rad), fs = (NAMES[d] ? 34 : 28) * k;
        const s = NAMES[d] || String(d / 10);
        this.T(L.texts, p[0], p[1], s, { fs: f1(fs), fw: NAMES[d] ? 700 : 600, c: d === 0 ? north : fg, o: op * Math.max(0, Math.min(1, (sx - 0.08) / 0.45)),
          tf: (tf ? tf + ' ' : '') + 'translate(' + f1(p[0]) + ' ' + f1(p[1]) + ') scale(' + Math.round(sx * 1000) / 1000 + ' 1) translate(' + f1(-p[0]) + ' ' + f1(-p[1]) + ')' });
      });
      const t0 = proj(0, b)[1], t1 = proj(0, -b)[1];
      this.P(L.front, this.line(cx, t0 - 16 * k, cx, t1 + 12 * k), { s: north, w: 3.5 * k, o: op });
      this.P(L.front, 'M' + f1(cx - 9 * k) + ' ' + f1(t0 - 26 * k) + ' L' + f1(cx + 9 * k) + ' ' + f1(t0 - 26 * k) + ' L' + f1(cx) + ' ' + f1(t0 - 12 * k) + ' Z', { f: north, o: op });
      this.P(L.front, this.arc(R * 0.86, 204, 246, cx, cy), { s: '#FFFFFF', w: 9 * k, o: 0.16 * op });
      this.P(L.front, this.circ(this.pt(257, R * 0.86, cx, cy)[0], this.pt(257, R * 0.86, cx, cy)[1], 4.2 * k), { f: '#FFFFFF', o: 0.13 * op });
    },
    // A compass ring like a watch bezel: it turns so the heading sits under the mark at the top
    ringC(ctx, L, cx, cy, R, h, o) {
      o = o || {};
      const pal = ctx.pal, op = o.o == null ? 1 : o.o, fg = o.c || pal.fg, north = o.mc || pal.acc, k = R / 212, hh = h || 0;
      let minor = '', mid = '';
      for (let d = 0; d < 360; d += 5) {
        if (d % 30 === 0) continue;
        const a = d - hh - 90, ten = d % 10 === 0, p = this.pt(a, R, cx, cy), q = this.pt(a, R - (ten ? 16 : 9) * k, cx, cy), seg = this.line(p[0], p[1], q[0], q[1]) + ' ';
        if (ten) mid += seg; else minor += seg;
      }
      this.P(L.back, minor, { s: pal.dim, w: 2 * k, cap: 'butt', o: 0.75 * op });
      this.P(L.back, mid, { s: pal.dim, w: 3 * k, cap: 'butt', o: op });
      this.P(L.back, this.circ(cx, cy, R - 56 * k), { s: pal.faint, w: 2 * k, o: op });
      const NAMES = { 0: 'N', 90: 'E', 180: 'S', 270: 'W' };
      for (let d = 0; d < 360; d += 30) {
        const a = d - hh - 90, card = NAMES[d], fs = (card ? 40 : 25) * k, p = this.pt(a, R - (card ? 29 : 25) * k, cx, cy);
        this.T(L.texts, p[0], p[1] + fs * 0.35, card || String(d), { fs: f1(fs), fw: card ? 700 : 600, c: d === 0 ? north : card ? fg : pal.dim, o: op,
          tf: 'rotate(' + f1(d - hh) + ' ' + f1(p[0]) + ' ' + f1(p[1]) + ')' });
      }
      const top = cy - R;
      this.P(L.front, 'M' + f1(cx - 11 * k) + ' ' + f1(top - 15 * k) + ' L' + f1(cx + 11 * k) + ' ' + f1(top - 15 * k) + ' L' + f1(cx) + ' ' + f1(top + 3 * k) + ' Z', { f: north, o: op });
    },
    t_ball(ctx, sl) {
      const pal = ctx.pal, h = this.hdgOf(ctx);
      this.P(ctx.back, this.circ(233, 200, 182), { s: '#1A1A1D', w: 14 });
      this.ballC(ctx, ctx, 233, 200, 168, h);
      this.T(ctx.texts, 233, 418, h == null ? '–' : this.cardinal(h) + ' ' + Math.round(h) % 360 + '°', { fs: 34, c: pal.fg });
      if (sl(0)) {
        const x = this.mv(ctx, sl(0));
        this.T(ctx.texts, 233, 449, x.m.lab + '  ' + x.txt + (x.m.unit ? ' ' + x.m.unit : ''), { fs: 17, c: this.colOf(x.st, pal, pal.dim), ff: FB, ls: 1 });
      }
    },
    t_dial(ctx, sl) {
      const pal = ctx.pal, h = this.hdgOf(ctx);
      this.ringC(ctx, ctx, 233, 233, 212, h);
      this.T(ctx.texts, 233, 168, h == null ? '' : this.cardinal(h), { fs: 30, c: pal.acc, ls: 2 });
      this.T(ctx.texts, 233, 262, h == null ? '–' : Math.round(h) % 360 + '°', { fs: 96, c: pal.fg });
      const a = sl(0), b = sl(1);
      if (a && b) { this.small(ctx, this.mv(ctx, a), 186, 340, { fs: 38, lgap: 30, ugap: 20, lfs: 13, ufs: 13 }); this.small(ctx, this.mv(ctx, b), 280, 340, { fs: 38, lgap: 30, ugap: 20, lfs: 13, ufs: 13 }); }
      else if (a || b) this.small(ctx, this.mv(ctx, a || b), 233, 340, { fs: 38, lgap: 30, ugap: 20, lfs: 13, ufs: 13 });
    },

    // ---------- Custom faces: each element drawn in order, in its own colours and sizes ----------
    col(ctx, c) { return c && c.charAt(0) === '#' ? c : (ctx.pal[c] || ctx.pal.fg); },
    zoneSpans(m) {
      const z = [];
      if (!m || m.kind || m.abs) return z;
      if (m.w != null) { const fw = this.frac(m, m.w), fa = m.a != null ? this.frac(m, m.a) : 1; if (fa > fw) z.push([fw, fa, 'warn']); }
      if (m.a != null) { const fa = this.frac(m, m.a); if (fa < 1) z.push([fa, 1, 'alarm']); }
      if (m.wl != null) {
        const fl = this.frac(m, m.wl), fal = m.al != null ? this.frac(m, m.al) : 0;
        if (fl > fal) z.push([fal, fl, 'warn']);
        if (m.al != null && fal > 0) z.push([0, fal, 'alarm']);
      }
      return z;
    },
    shade(ctx, g, x) { const base = this.col(ctx, g('c')); return g('al') ? this.colOf(x.st, ctx.pal, base) : base; },
    font(g) { return { fs: g('fs'), fw: g('fw'), ff: g('ff') === 'b' ? FB : FC, a: g('a'), ls: g('ls'), o: g('o'), tf: rotTf(g('rot'), g('x'), g('y')) }; },
    t_custom(ctx) {
      const spec = (root.OBDFile && root.OBDFile.EL) || {}, L = ctx.seq;
      (ctx.face.els || []).forEach((e, i) => {
        const sp = spec[e.t];
        if (!sp || typeof this['e_' + e.t] !== 'function') return;
        const g = (k) => (e[k] != null ? e[k] : sp[k] ? DF(sp[k]) : null);
        if (ctx.tag) L.push({ g: i });
        try { this['e_' + e.t](ctx, g, L); } catch (err) { /* one broken element never stops the face */ }
        if (ctx.tag) L.push({ ge: 1 });
      });
    },
    e_value(ctx, g, L) {
      const x = this.mv(ctx, g('id')), o = this.font(g);
      if (g('fit')) o.fs = this.fitFs(x.txt, o.fs);
      o.c = this.shade(ctx, g, x);
      this.T(L, g('x'), g('y'), x.txt + (g('u') && x.m.unit ? ' ' + x.m.unit : ''), o);
    },
    e_label(ctx, g, L) {
      const m = this.mv(ctx, g('id')).m, w = g('what'), o = this.font(g);
      o.c = this.col(ctx, g('c'));
      this.T(L, g('x'), g('y'), w === 'unit' ? m.unit : w === 'name' ? m.name : w === 'min' ? this.fmtN(m, m.min) : w === 'max' ? this.fmtN(m, m.max) : m.lab, o);
    },
    e_text(ctx, g, L) { const o = this.font(g); o.c = this.col(ctx, g('c')); this.T(L, g('x'), g('y'), g('s'), o); },
    e_arc(ctx, g, L) {
      const x = this.mv(ctx, g('id')), cx = g('x'), cy = g('y'), r = g('r'), w = g('w'), a0 = g('a0'), cap = g('cap'), o = g('o'), full = Math.abs(g('sw')) >= 360;
      const sw = full ? (g('sw') > 0 ? 359.9 : -359.9) : g('sw');
      if (g('tr')) this.P(L, full ? this.circ(cx, cy, r) : this.arc(r, a0, a0 + sw, cx, cy), { s: this.col(ctx, g('tc')), w: w, cap: cap, o: o });
      if (g('z')) this.zoneSpans(x.m).forEach((z) => this.P(L, this.arc(r, a0 + sw * z[0], a0 + sw * z[1], cx, cy), { s: ctx.pal[z[2]], w: w, cap: 'butt', o: (z[2] === 'warn' ? 0.3 : 0.42) * o }));
      if (g('v') && x.f > 0.004) this.P(L, this.arc(r, a0, a0 + sw * x.f, cx, cy), { s: this.shade(ctx, g, x), w: w, cap: cap, o: o });
    },
    e_bar(ctx, g, L) {
      const x = this.mv(ctx, g('id')), l = g('l'), w = g('w'), t = g('rot') * Math.PI / 180, ux = Math.cos(t), uy = Math.sin(t), o = g('o'), cap = g('cap');
      const x0 = g('x') - ux * l / 2, y0 = g('y') - uy * l / 2, seg = (f0, f1) => this.line(x0 + ux * l * f0, y0 + uy * l * f0, x0 + ux * l * f1, y0 + uy * l * f1);
      if (g('tr')) this.P(L, seg(0, 1), { s: this.col(ctx, g('tc')), w: w, cap: cap, o: o });
      if (g('z')) this.zoneSpans(x.m).forEach((z) => this.P(L, seg(z[0], z[1]), { s: ctx.pal[z[2]], w: w, cap: 'butt', o: (z[2] === 'warn' ? 0.3 : 0.42) * o }));
      if (x.f > 0.004) this.P(L, seg(0, x.f), { s: this.shade(ctx, g, x), w: w, cap: cap, o: o });
    },
    e_needle(ctx, g, L) {
      const x = this.mv(ctx, g('id')), cx = g('x'), cy = g('y'), a = g('a0') + g('sw') * x.f, col = this.shade(ctx, g, x), o = g('o'), hub = g('hub');
      const tip = this.pt(a, g('r'), cx, cy), tail = this.pt(a + 180, g('tail'), cx, cy);
      this.P(L, this.line(tail[0], tail[1], tip[0], tip[1]), { s: col, w: g('w'), o: o });
      if (hub > 0) { this.P(L, this.circ(cx, cy, hub), { f: '#1B1B1D', s: '#3A3A3E', w: 2, o: o }); this.P(L, this.circ(cx, cy, Math.max(2, hub * 0.35)), { f: col, o: o }); }
    },
    e_ticks(ctx, g, L) {
      const cx = g('x'), cy = g('y'), R = g('r'), a0 = g('a0'), sw = g('sw'), o = g('o'), id = g('id'), m = id ? this.mv(ctx, id).m : null;
      let minor = '', major = '';
      const nums = [], tick = (a, len, maj) => { const p = this.pt(a, R, cx, cy), q = this.pt(a, R - len, cx, cy), d = this.line(p[0], p[1], q[0], q[1]) + ' '; if (maj) major += d; else minor += d; };
      if (m && !m.kind && g('auto')) {                     // steps from the value's range, as on the Needle layout
        const span = (m.max - m.min) || 1, steps = [0.1, 0.2, 0.25, 0.5, 1, 2, 2.5, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
        let step = steps[steps.length - 1];
        for (let i = 0; i < steps.length; i++) { if (span / steps[i] <= 8) { step = steps[i]; break; } }
        for (let i = 0; i < 400; i++) {
          const v = m.min + i * step / 5;
          if (v > m.max + 1e-9) break;
          const a = a0 + sw * (v - m.min) / span, maj = i % 5 === 0;
          tick(a, maj ? g('ml') : g('l'), maj);
          if (maj) nums.push([a, v]);
        }
      } else {
        const n = Math.max(1, Math.round(g('n'))), mj = Math.round(g('maj'));
        for (let i = 0; i <= n; i++) {
          const a = a0 + sw * i / n, maj = mj > 0 && i % mj === 0;
          tick(a, maj ? g('ml') : g('l'), maj);
          if (maj && m) nums.push([a, m.min + (m.max - m.min) * i / n]);
        }
      }
      if (minor) this.P(L, minor, { s: this.col(ctx, g('c')), w: g('w'), cap: 'butt', o: o });
      if (major) this.P(L, major, { s: this.col(ctx, g('mc')), w: g('mw'), cap: 'butt', o: o });
      if (g('nums') && m && !m.kind) {
        const kilo = m.max >= 1000, fs = g('nfs');
        nums.forEach((nv) => { const t = this.pt(nv[0], g('nr'), cx, cy); this.T(L, t[0], t[1] + fs * 0.34, kilo ? this.trimNum(nv[1] / 1000) : this.trimNum(nv[1]), { fs: fs, c: this.col(ctx, g('mc')), o: o }); });
      }
    },
    e_graph(ctx, g, L) {
      const x = this.mv(ctx, g('id')), data = (ctx.hist && x.id && ctx.hist[x.id]) || [], o = g('o'), lw = g('lw');
      const X0 = g('x') - g('wd') / 2, X1 = g('x') + g('wd') / 2, Y0 = g('y') - g('ht') / 2, Y1 = g('y') + g('ht') / 2;
      if (g('grid')) [Y0, (Y0 + Y1) / 2, Y1].forEach((y) => this.P(L, this.line(X0, y, X1, y), { s: ctx.pal.faint, w: 2, dash: '3 7', o: o }));
      const vals = data.filter(isNum);
      if (vals.length < 2) return;
      let lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
      const minSpan = (x.m.max - x.m.min) * 0.12;
      if (hi - lo < minSpan) { const c = (hi + lo) / 2; lo = c - minSpan / 2; hi = c + minSpan / 2; }
      const pad = (hi - lo) * 0.12; lo -= pad; hi += pad;
      let d = '', first = null, last = null;
      data.forEach((v, i) => {
        if (!isNum(v)) return;
        const px = X0 + (X1 - X0) * i / Math.max(1, data.length - 1), py = Y1 - (Y1 - Y0) * (v - lo) / (hi - lo);
        d += (d ? ' L' : 'M') + f1(px) + ' ' + f1(py);
        if (!first) first = [px, py];
        last = [px, py];
      });
      const col = this.shade(ctx, g, x);
      if (g('fill')) this.P(L, d + ' L' + f1(last[0]) + ' ' + f1(Y1) + ' L' + f1(first[0]) + ' ' + f1(Y1) + ' Z', { f: col, o: 0.14 * o });
      this.P(L, d, { s: col, w: lw, o: o });
      this.P(L, this.circ(last[0], last[1], lw * 1.75), { f: col, o: o });
    },
    e_lamp(ctx, g, L) {
      const x = this.mv(ctx, g('id')), cx = g('x'), cy = g('y'), r = g('r'), o = g('o'), state = x.m.kind === 'state';
      const lit = state ? !!x.v : x.st !== 'ok', col = !lit ? this.col(ctx, g('off')) : state ? this.col(ctx, g('c')) : this.colOf(x.st, ctx.pal, this.col(ctx, g('c')));
      if (lit) this.P(L, this.circ(cx, cy, r + 5), { s: col, w: 3, o: 0.35 * o });
      this.P(L, this.circ(cx, cy, r), { f: col, o: o });
      if (g('ic') !== 'none') this.icon(L, g('ic'), cx, cy, r * 1.25, '#000000', 0, o);
    },
    e_icon(ctx, g, L) {
      const id = g('id'), base = this.col(ctx, g('c'));
      this.icon(L, g('ic'), g('x'), g('y'), g('s'), id && g('al') ? this.colOf(this.mv(ctx, id).st, ctx.pal, base) : base, g('rot'), g('o'));
    },
    icon(L, ic, cx, cy, s, col, rot, o) {
      if (!ICON[ic]) return;
      this.P(L, ICON[ic], { s: col, w: 2, o: o, tf: 'translate(' + f1(cx) + ' ' + f1(cy) + ')' + (rot ? ' rotate(' + f1(rot) + ')' : '') + ' scale(' + Math.round(s / 24 * 1000) / 1000 + ') translate(-12 -12)' });
    },
    e_circle(ctx, g, L) {
      const col = this.col(ctx, g('c')), w = g('w');
      this.P(L, this.circ(g('x'), g('y'), g('r')), w > 0 ? { s: col, w: w, o: g('o') } : { f: col, o: g('o') });
    },
    e_rect(ctx, g, L) {
      const cx = g('x'), cy = g('y'), wd = g('wd'), ht = g('ht'), r = Math.min(g('rr'), wd / 2, ht / 2), x0 = cx - wd / 2, y0 = cy - ht / 2, x1 = cx + wd / 2, y1 = cy + ht / 2;
      const a = (x, y) => (r > 0 ? ' A' + f1(r) + ' ' + f1(r) + ' 0 0 1 ' + f1(x) + ' ' + f1(y) : '');
      const d = 'M' + f1(x0 + r) + ' ' + f1(y0) + ' H' + f1(x1 - r) + a(x1, y0 + r) + ' V' + f1(y1 - r) + a(x1 - r, y1) + ' H' + f1(x0 + r) + a(x0, y1 - r) + ' V' + f1(y0 + r) + a(x0 + r, y0) + ' Z';
      const col = this.col(ctx, g('c')), w = g('w'), tf = rotTf(g('rot'), cx, cy);
      this.P(L, d, w > 0 ? { s: col, w: w, o: g('o'), tf: tf } : { f: col, o: g('o'), tf: tf });
    },
    e_line(ctx, g, L) {
      const w = g('w');
      this.P(L, this.line(g('x'), g('y'), g('x2'), g('y2')), { s: this.col(ctx, g('c')), w: w, cap: g('cap'), dash: g('dash') ? f1(w * 2.5) + ' ' + f1(w * 2.5) : '', o: g('o') });
    },
    e_compass(ctx, g, L) {
      const all = { back: L, texts: L, front: L }, o = { c: this.col(ctx, g('c')), mc: this.col(ctx, g('mc')), o: g('o') };
      if (g('st') === 'ball') this.ballC(ctx, all, g('x'), g('y'), g('r'), this.hdgOf(ctx), o);
      else this.ringC(ctx, all, g('x'), g('y'), g('r'), this.hdgOf(ctx), o);
    },

    /* Worst state across the face's own values, as the pod uses it for the ring and for alerts. */

    level(face, sig) {
      if (face.template === 'launch') return '';
      const ids = (face.slots || []).slice();
      if (face.template === 'tilt') ids.push('pitch', 'roll');
      const sts = ids.map((id) => this.stateOf(this.def(face, id), sig[id]));
      return sts.indexOf('alarm') >= 0 ? 'alarm' : sts.indexOf('warn') >= 0 ? 'warn' : '';
    },

    /* A face's colours: its set's, with any of the owner's own colours (face.cols) on top. */
    palOf(face) {
      const base = PAL[face.palette] || PAL.ink, own = face.cols;
      if (!own || typeof own !== 'object') return base;
      const p = Object.assign({}, base);
      Object.keys(base).forEach((k) => { if (typeof own[k] === 'string' && HEX6.test(own[k])) p[k] = own[k]; });
      return p;
    },

    render(face, sig, hist, tick, opts) {
      const tpl = face.template || 'hero', pal = this.palOf(face);
      const bg = HEX6.test(face.bg || '') ? face.bg : '#000';   // the screen behind the face; black unless the owner picks one
      const ctx = { back: [], texts: [], front: [], seq: [], pal: pal, bg: bg, sig: sig || {}, hist: hist || {}, tick: tick || 0, face: face, still: !!(opts && opts.still), tag: !!(opts && opts.tag) };
      const slots = face.slots || [];
      const sl = (i) => slots[i] || null;
      try {
        const fn = this['t_' + tpl];
        (typeof fn === 'function' ? fn : this.t_hero).call(this, ctx, sl);
        if (ctx.sig.regen && tpl !== 'buddy' && tpl !== 'custom') {
          if (tpl === 'needle' || tpl === 'ball' || tpl === 'dial') this.T(ctx.texts, 233, tpl === 'needle' ? 354 : 386, '● REGEN', { fs: tpl === 'needle' ? 16 : 14, c: pal.acc, ls: 3, ff: FB });
          else { this.P(ctx.back, 'M197 48 h72 a14 14 0 0 1 0 28 h-72 a14 14 0 0 1 0 -28 Z', { f: ctx.bg, s: pal.acc, w: 2 }); this.T(ctx.texts, 233, 68, 'REGEN', { fs: 16, c: pal.acc, ls: 3, ff: FB }); }
        }
        const lvl = this.level(face, ctx.sig);
        if (lvl) this.P(ctx.front, this.circ(233, 233, 229), { s: lvl === 'alarm' ? pal.alarm : pal.warn, w: 7, o: lvl === 'alarm' ? 0.55 + 0.45 * Math.sin(ctx.tick * 0.9) : 0.85 });
      } catch (e) {
        this.T(ctx.texts, 233, 240, 'Face error', { fs: 28, c: '#FF3B30' });
      }
      const path = (p) => '<path d="' + p.d + '" fill="' + p.f + '" stroke="' + p.s + '" stroke-width="' + p.w + '" stroke-linecap="' + p.cap + '" stroke-linejoin="round"' +
        (p.dash ? ' stroke-dasharray="' + p.dash + '"' : '') + (p.o !== 1 ? ' opacity="' + f1(p.o * 100) / 100 + '"' : '') + (p.tf ? ' transform="' + p.tf + '"' : '') + '/>';
      const text = (t) => '<text x="' + f1(t.x) + '" y="' + f1(t.y) + '" text-anchor="' + t.a + '" font-family="' + esc(t.ff) + '" font-size="' + t.fs + '" font-weight="' + t.fw + '"' +
        (t.ls ? ' letter-spacing="' + t.ls + '"' : '') + ' fill="' + t.c + '"' + (t.o !== 1 ? ' opacity="' + t.o + '"' : '') + (t.tf ? ' transform="' + t.tf + '"' : '') + '>' + esc(t.s) + '</text>';
      const seq = ctx.seq.map((it) => (it.g != null ? '<g data-i="' + it.g + '">' : it.ge ? '</g>' : it.d != null ? path(it) : text(it))).join('');
      return '<svg viewBox="0 0 466 466" aria-hidden="true" focusable="false"><rect width="466" height="466" fill="' + bg + '"/>' +
        ctx.back.map(path).join('') + seq + ctx.texts.map(text).join('') + ctx.front.map(path).join('') + '</svg>';
    },

    /* A short spoken-style summary of a face, for its accessible name. */
    describe(face, sig) {
      const ctx = { sig: sig || {}, face: face };
      if (face.template === 'launch') {
        const s = ctx.sig, f2 = (v) => (v == null ? 'not yet' : v.toFixed(2) + ' s');
        const run = s.lrs === 1 ? 'running, ' + f2(s.lt) : s.lrs === 2 ? 'finished' : 'waiting at a stop';
        return 'Engine speed ' + Math.round(s.rpm || 0) + ' rpm, timer ' + run + ', 0 to 100 km/h ' + f2(s.l100) + ', quarter mile ' + f2(s.lq);
      }
      const ids = face.template === 'tilt' ? ['pitch', 'roll'].concat(face.slots || []) : face.template === 'ball' || face.template === 'dial' ? ['hdg'].concat(face.slots || []) : (face.slots || []);
      return ids.map((id) => { const x = this.mv(ctx, id); return x.m.name + ' ' + x.txt + (x.m.unit ? ' ' + x.m.unit : ''); }).join(', ');
    }
  };

  root.OBDFace = {
    render: F.render.bind(F), level: F.level.bind(F), describe: F.describe.bind(F), stateOf: F.stateOf.bind(F),
    metric: F.def.bind(F),                    // metric(face, id): the value's definition, with the face's own metrics and limits
    format: (m, v) => F.fmt('', m, v, null),  // a value as the pod writes it
    palette: F.palOf.bind(F),                 // palette(face): the colours a face is drawn in, its own on top of its set's
    cat: CAT, palettes: Object.keys(PAL), colours: PAL, templates: TPL, icons: ICON
  };
})(window);
