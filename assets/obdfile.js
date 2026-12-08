/* OBDbuddy files: faces (.obdface), car profiles (.obdprofile), share links, and PID formulas.
   Works in the browser (window.OBDFile) and in Node (module.exports), so the formats can be tested without a page.
   The formats are written up in docs/face-files.md. */
(function (root) {
  'use strict';

  const TEMPLATES = ['hero', 'duo', 'trio', 'quad', 'needle', 'graph', 'tilt', 'ball', 'dial', 'buddy', 'launch', 'custom'];
  const PALETTES = ['ink', 'sand', 'ice', 'night', 'green', 'amber'];
  const VERSION = 1;
  const ID = /^[a-z][a-z0-9_]{0,15}$/;           // value ids: the catalogue's (spd, ect...) or a profile's own (x_...)
  const CUSTOM = /^x_[a-z0-9_]{1,14}$/;          // a profile's own values always start with x_
  const SOUND = /^(chime|beeps|airhorn|boing|wahwah|rimshot|none|my_[a-z0-9_]{1,24})$/;

  // ---------- Custom faces: a list of elements drawn in order on the 466 x 466 face ----------
  // Each key: ['n', lowest, highest, default] a number, ['b', default] yes/no, ['c', default] a colour (a palette
  // role or #rrggbb), ['e', [choices], default], ['s', longest, default] text, ['id'] a value, ['ido'] a value or none.
  // Files keep only what differs from the default. The renderer (face.js) reads the defaults from here.
  const COLOURS = ['fg', 'dim', 'faint', 'acc', 'warn', 'alarm', 'cold', 'go'];
  const ICONS = ['temp', 'fuel', 'battery', 'drop', 'turbo', 'engine', 'warn', 'speed', 'mountain', 'clock', 'bolt', 'fan', 'flag', 'gear', 'leaf', 'snow', 'car'];
  const MAX_ELS = 64;
  const XY = ['n', -100, 566, 233], OP = ['n', 0.05, 1, 1], ROT = ['n', -180, 180, 0], ANG = (d) => ['n', -360, 360, d], SCALE = ['n', 0.3, 2.5, 1];
  const WEIGHT = ['e', [300, 400, 500, 600, 700, 800], 600], ALIGN = ['e', ['middle', 'start', 'end'], 'middle'], CAP = ['e', ['round', 'butt'], 'round'];
  const EL = {
    value:  { id: ['id'], x: XY, y: ['n', -100, 566, 260], fs: ['n', 10, 240, 96], fw: WEIGHT, ff: ['e', ['c', 'b'], 'c'], a: ALIGN, u: ['b', false], fit: ['b', true], ls: ['n', 0, 20, 0], c: ['c', 'fg'], al: ['b', true], rot: ROT, o: OP,
              deg: ['b', false], pre: ['b', false], hd: ['e', ['no', 'deg', 'card', 'both'], 'no'] },
    label:  { id: ['id'], what: ['e', ['lab', 'unit', 'name', 'min', 'max', 'ku'], 'lab'], x: XY, y: ['n', -100, 566, 160], fs: ['n', 8, 160, 20], fw: WEIGHT, ff: ['e', ['c', 'b'], 'b'], a: ALIGN, ls: ['n', 0, 20, 3], c: ['c', 'dim'], rot: ROT, o: OP },
    text:   { s: ['s', 32, 'TEXT'], x: XY, y: XY, fs: ['n', 8, 240, 24], fw: WEIGHT, ff: ['e', ['c', 'b'], 'b'], a: ALIGN, ls: ['n', 0, 20, 2], c: ['c', 'fg'], rot: ROT, o: OP },
    arc:    { id: ['id'], x: XY, y: XY, r: ['n', 6, 240, 206], w: ['n', 1, 80, 16], a0: ANG(135), sw: ANG(270), tr: ['b', true], z: ['b', true], v: ['b', true], cap: CAP, c: ['c', 'acc'], tc: ['c', 'faint'], al: ['b', true], o: OP,
              seg: ['n', 0, 60, 0], gap: ['n', 0, 30, 3] },
    bar:    { id: ['id'], x: XY, y: ['n', -100, 566, 380], l: ['n', 8, 466, 200], w: ['n', 1, 80, 14], rot: ROT, tr: ['b', true], z: ['b', true], cap: CAP, c: ['c', 'acc'], tc: ['c', 'faint'], al: ['b', true], o: OP,
              seg: ['n', 0, 60, 0], gap: ['n', 0, 40, 4] },
    needle: { id: ['id'], x: XY, y: XY, r: ['n', 8, 240, 190], a0: ANG(150), sw: ANG(240), w: ['n', 1, 24, 7], tail: ['n', 0, 120, 34], hub: ['n', 0, 60, 20], c: ['c', 'acc'], al: ['b', true], o: OP },
    ticks:  { id: ['ido'], auto: ['b', false], nums: ['b', false], x: XY, y: XY, r: ['n', 6, 240, 212], l: ['n', 1, 120, 14], n: ['n', 1, 120, 24], maj: ['n', 0, 60, 4], ml: ['n', 1, 160, 30],
              a0: ANG(150), sw: ANG(240), w: ['n', 0.5, 20, 3], mw: ['n', 0.5, 20, 5], nfs: ['n', 8, 80, 26], nr: ['n', 0, 240, 154], c: ['c', 'dim'], mc: ['c', 'fg'], o: OP },
    graph:  { id: ['id'], x: XY, y: ['n', -100, 566, 300], wd: ['n', 20, 466, 326], ht: ['n', 10, 400, 88], lw: ['n', 1, 16, 4], fill: ['b', true], grid: ['b', true], lims: ['b', false], c: ['c', 'acc'], al: ['b', true], o: OP },
    lamp:   { id: ['id'], x: XY, y: ['n', -100, 566, 100], r: ['n', 3, 120, 16], ic: ['e', ['none'].concat(ICONS), 'none'], c: ['c', 'go'], off: ['c', 'faint'], o: OP },
    icon:   { ic: ['e', ICONS, 'temp'], id: ['ido'], x: XY, y: XY, s: ['n', 8, 240, 48], c: ['c', 'dim'], al: ['b', true], rot: ROT, o: OP },
    circle: { x: XY, y: XY, r: ['n', 1, 240, 40], w: ['n', 0, 80, 0], c: ['c', 'faint'], o: OP },
    rect:   { x: XY, y: XY, wd: ['n', 1, 466, 120], ht: ['n', 1, 466, 60], rr: ['n', 0, 233, 12], w: ['n', 0, 80, 0], rot: ROT, c: ['c', 'faint'], o: OP },
    line:   { x: ['n', -100, 566, 133], y: XY, x2: ['n', -100, 566, 333], y2: XY, w: ['n', 0.5, 40, 3], dash: ['b', false], cap: CAP, c: ['c', 'faint'], o: OP },
    compass: { st: ['e', ['ring', 'ball'], 'ring'], x: XY, y: XY, r: ['n', 30, 240, 212], c: ['c', 'fg'], mc: ['c', 'acc'], o: OP },
    ctext:  { s: ['s', 40, 'TEXT'], x: XY, y: XY, r: ['n', 10, 240, 190], at: ANG(-90), fs: ['n', 8, 120, 24], fw: WEIGHT, ff: ['e', ['c', 'b'], 'b'], ls: ['n', 0, 20, 3], inv: ['b', false], c: ['c', 'dim'], o: OP },
    clock:  { fmt: ['e', ['hm', 'hm12', 'hms', 'ampm', 'date', 'dm', 'day'], 'hm'], x: XY, y: ['n', -100, 566, 260], fs: ['n', 8, 240, 96], fw: WEIGHT, ff: ['e', ['c', 'b'], 'c'], a: ALIGN, ls: ['n', 0, 20, 0], c: ['c', 'fg'], rot: ROT, o: OP },
    mate:   { id: ['id'], id2: ['id'], x: XY, y: ['n', -100, 566, 220], s: ['n', 0.3, 2, 1], c: ['c', 'fg'], o: OP },
    tilt:   { st: ['e', ['pitch', 'roll'], 'pitch'], x: XY, y: ['n', -100, 566, 212], s: SCALE, nums: ['b', true], c: ['c', 'fg'], mc: ['c', 'acc'], al: ['b', true], o: OP },
    shift:  { x: XY, y: XY, r: ['n', 20, 240, 206], w: ['n', 2, 80, 24], a0: ANG(206), sw: ANG(128), n: ['n', 2, 30, 12], gap: ['n', 0, 20, 2.4], fl: ['b', true], o: OP },
    timer:  { x: XY, y: XY, s: SCALE, c: ['c', 'fg'], mc: ['c', 'acc'], o: OP }
  };
  // Every part: when it shows (always, or while a value is on, off, warning or in alarm), blinking, and hidden or
  // locked in Face Studio's layers
  const COMMON = { when: ['e', ['always', 'on', 'off', 'warn', 'alarm'], 'always'], wid: ['ido'], bl: ['b', false], hid: ['b', false], lk: ['b', false] };
  Object.keys(EL).forEach((t) => Object.assign(EL[t], COMMON));
  const HEXCOL = /^#[0-9a-fA-F]{6}$/;
  const colourOk = (v) => typeof v === 'string' && (COLOURS.indexOf(v) >= 0 || v === 'bg' || HEXCOL.test(v));   // a part may also take the background's colour
  function cleanEl(o) {
    if (!o || typeof o !== 'object' || !Object.prototype.hasOwnProperty.call(EL, o.t)) return null;
    const spec = EL[o.t], e = { t: o.t };
    Object.keys(spec).forEach((k) => {
      const s = spec[k], v = o[k];
      if (v == null) return;
      let out;
      if (s[0] === 'n') { const n = num(v); if (n == null) return; out = Math.round(Math.max(s[1], Math.min(s[2], n)) * 10) / 10; if (out === s[3]) return; }
      else if (s[0] === 'b') { if (typeof v !== 'boolean' || v === s[1]) return; out = v; }
      else if (s[0] === 'c') { if (!colourOk(v) || v === s[1]) return; out = HEXCOL.test(v) ? v.toUpperCase() : v; }
      else if (s[0] === 'e') { const i = s[1].indexOf(v); if (i < 0 || v === s[2]) return; out = s[1][i]; }
      else if (s[0] === 's') { out = str(v, s[1]); if (!out || out === s[2]) return; }
      else { if (typeof v !== 'string' || !ID.test(v)) return; out = v; }
      e[k] = out;
    });
    if (spec.id && spec.id[0] === 'id' && !e.id) e.id = 'spd';   // a value element always shows a value
    if (spec.id2 && !e.id2) e.id2 = e.id;
    if (!e.when) delete e.wid;                                    // a part that always shows waits on no value
    return e;
  }

  // The values a Custom face shows, in its parts' order: the ones the pod reads for it
  function slotsOf(els) {
    const ids = [], add = (id) => { if (id && ids.indexOf(id) < 0) ids.push(id); };
    (els || []).forEach((e) => {
      if (e.t === 'compass') add('hdg');
      if (e.t === 'tilt') add(e.st || 'pitch');
      if (e.t === 'shift' || e.t === 'timer') add('rpm');
      if (e.t === 'timer') add('spd');
      add(e.id); add(e.id2); add(e.wid);
    });
    return ids.slice(0, 16);
  }
  const str = (v, max, dflt) => { const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''; return (s || dflt || '').slice(0, max); };
  const num = (v) => (typeof v === 'number' && isFinite(v) ? v : (typeof v === 'string' && v.trim() !== '' && isFinite(+v) ? +v : null));
  const clampInt = (v, lo, hi, dflt) => { const n = num(v); return n == null ? dflt : Math.round(Math.max(lo, Math.min(hi, n))); };

  class FileError extends Error {}
  const fail = (msg) => { throw new FileError(msg); };

  // ---------- A value's definition (custom PIDs, and limits) ----------
  const LIMIT_KEYS = ['w', 'a', 'wl', 'al', 'cold'];
  function cleanLimits(o) {
    const out = {};
    if (!o || typeof o !== 'object') return out;
    LIMIT_KEYS.forEach((k) => { const n = num(o[k]); if (n != null) out[k] = n; });
    return out;
  }
  function cleanMetric(o) {
    if (!o || typeof o !== 'object') return null;
    const min = num(o.min), max = num(o.max);
    if (min == null || max == null || !(max > min)) return null;
    const m = { lab: str(o.lab, 8, 'VALUE').toUpperCase(), name: str(o.name, 32, str(o.lab, 8, 'Value')), unit: str(o.unit, 8), min: min, max: max, dp: clampInt(o.dp, 0, 2, 0) };
    Object.assign(m, cleanLimits(o));
    if (o.abs === true) m.abs = true;
    return m;
  }

  // ---------- Faces ----------
  function cleanFace(o) {
    if (!o || typeof o !== 'object') fail('This isn’t a face.');
    const template = TEMPLATES.indexOf(o.template) >= 0 ? o.template : fail('This face uses a layout this version doesn’t know: ' + String(o.template).slice(0, 20) + '.');
    const f = {
      name: str(o.name, 24, 'My face'),
      template: template,
      palette: PALETTES.indexOf(o.palette) >= 0 ? o.palette : 'ink',
      slots: (Array.isArray(o.slots) ? o.slots : []).slice(0, 4).map((s) => (typeof s === 'string' && ID.test(s) ? s : null))
    };
    const about = str(o.about, 80); if (about) f.about = about;
    const author = str(o.author, 32); if (author) f.author = author;
    if (o.desk === true) f.desk = true;                  // a face for the desk: the pod shows it while it's plugged into a computer
    if (template === 'custom') {                         // the values it shows are the ones its parts use
      f.els = (Array.isArray(o.els) ? o.els : []).slice(0, MAX_ELS).map(cleanEl).filter(Boolean);
      f.slots = slotsOf(f.els);
    }
    if (template === 'launch' || (f.els && f.els.some((e) => e.t === 'shift' || e.t === 'timer'))) {   // shift lights' own settings
      f.shift = clampInt(o.shift, 2000, 12000, 6000);
      f.lightsFrom = clampInt(o.lightsFrom, 1000, f.shift - 200, Math.round(f.shift * 0.55));
    }
    if (o.cols && typeof o.cols === 'object') {            // the owner's own colours, on top of the set's: any of COLOURS, as #RRGGBB
      const c = {};
      COLOURS.forEach((k) => { const v = o.cols[k]; if (typeof v === 'string' && HEXCOL.test(v)) c[k] = v.toUpperCase(); });
      if (Object.keys(c).length) f.cols = c;
    }
    if (typeof o.bg === 'string' && HEXCOL.test(o.bg) && o.bg.toUpperCase() !== '#000000') f.bg = o.bg.toUpperCase();   // the screen's background, black if not set
    if (o.metrics && typeof o.metrics === 'object') {      // display definitions for a profile's own values it shows
      const ms = {};
      Object.keys(o.metrics).forEach((id) => { if (CUSTOM.test(id) && f.slots.indexOf(id) >= 0) { const m = cleanMetric(o.metrics[id]); if (m) ms[id] = m; } });
      if (Object.keys(ms).length) f.metrics = ms;
    }
    return f;
  }

  // ---------- PID formulas: A..H are the reply's data bytes. No eval: a small parser that only knows arithmetic. ----------
  const FUNCS = {
    min: [2, Math.min], max: [2, Math.max], abs: [1, Math.abs],
    s8: [1, (x) => ((x & 255) ^ 128) - 128],                 // a byte as signed (-128..127)
    s16: [2, (h, l) => ((((h & 255) << 8) | (l & 255)) ^ 32768) - 32768],   // two bytes as signed (-32768..32767)
    bit: [2, (x, n) => (x >> n) & 1]
  };
  const BIN = { '|': [1, (a, b) => a | b], '^': [2, (a, b) => a ^ b], '&': [3, (a, b) => a & b], '<<': [4, (a, b) => a << b], '>>': [4, (a, b) => a >> b],
    '+': [5, (a, b) => a + b], '-': [5, (a, b) => a - b], '*': [6, (a, b) => a * b], '/': [6, (a, b) => a / b], '%': [6, (a, b) => a % b] };
  function compile(src) {
    src = String(src == null ? '' : src);
    if (!src.trim()) fail('Write a formula, for example A-40.');
    if (src.length > 120) fail('Keep the formula under 120 characters.');
    const toks = [], re = /\s*(0x[0-9a-fA-F]+|\d+(?:\.\d+)?|[A-Za-z_][A-Za-z0-9_]*|<<|>>|[-+*/%&|^(),])/y;
    let i = 0;
    while (i < src.length) {
      if (/^\s+$/.test(src.slice(i))) break;
      re.lastIndex = i;
      const m = re.exec(src);
      if (!m) fail('The formula can’t use “' + src.slice(i).trim().charAt(0) + '”. Use A to H for the bytes, numbers, + − × ÷ and brackets.');
      toks.push(m[1]); i = re.lastIndex;
    }
    let p = 0;
    const peek = () => toks[p], take = () => toks[p++];
    function atom() {
      const t = take();
      if (t == null) fail('The formula ends too soon.');
      if (t === '(') { const e = expr(0); if (take() !== ')') fail('A bracket isn’t closed.'); return e; }
      if (t === '-') { const e = atom(); return (b) => -e(b); }
      if (t === '+') return atom();
      if (/^0x/i.test(t)) { const v = parseInt(t, 16); return () => v; }
      if (/^\d/.test(t)) { const v = parseFloat(t); return () => v; }
      if (/^[A-H]$/.test(t)) { const k = t.charCodeAt(0) - 65; return (b) => (b[k] == null ? NaN : b[k]); }
      const fn = FUNCS[t.toLowerCase()];
      if (fn) {
        if (take() !== '(') fail(t + ' needs brackets, like ' + t + '(A).');
        const args = [];
        if (peek() !== ')') { args.push(expr(0)); while (peek() === ',') { take(); args.push(expr(0)); } }
        if (take() !== ')') fail('A bracket isn’t closed.');
        if (args.length !== fn[0]) fail(t + ' takes ' + fn[0] + (fn[0] === 1 ? ' value.' : ' values.'));
        return (b) => fn[1].apply(null, args.map((a) => a(b)));
      }
      fail('“' + t + '” isn’t a byte or a function. The bytes are A to H.');
    }
    function expr(minPrec) {
      let left = atom();
      for (;;) {
        const op = BIN[peek()];
        if (!op || op[0] < minPrec) return left;
        take();
        const right = expr(op[0] + 1), l = left, f = op[1];
        left = (b) => f(l(b), right(b));
      }
    }
    const e = expr(0);
    if (p < toks.length) fail('The formula has something extra at “' + toks[p] + '”.');
    return (bytes) => { const v = e(bytes || []); return typeof v === 'number' && isFinite(v) ? v : NaN; };
  }
  function hexBytes(s) {
    const parts = String(s || '').trim().split(/[\s,:]+/).filter(Boolean);
    if (parts.length > 8) fail('Give at most 8 bytes.');
    return parts.map((h) => (/^(0x)?[0-9a-fA-F]{1,2}$/.test(h) ? parseInt(h.replace(/^0x/i, ''), 16) : fail('“' + h + '” isn’t a byte in hex, like 4E.')));
  }

  // ---------- Car profiles ----------
  const HEX = (n) => new RegExp('^[0-9A-F]{' + n + '}$');
  // Requests that only read: current data, freeze frame, vehicle info, and the two read-by-identifier services.
  // Anything that writes, resets, clears codes or opens a session (04, 10, 11, 14, 27, 2E, 31...) is refused here and
  // again on the pod.
  const READ_MODES = ['01', '02', '09', '21', '22'];
  function cleanPid(o, taken) {
    if (!o || typeof o !== 'object') fail('A value in this profile is empty.');
    const m = cleanMetric(o) || fail('“' + str(o.name, 32, 'A value') + '” needs a lowest and a highest value, the highest above the lowest.');
    let id = typeof o.id === 'string' && CUSTOM.test(o.id) ? o.id : 'x_' + (m.lab.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'value').slice(0, 12);
    if (taken[id]) { let k = 2; while (taken[id + k]) k++; id = (id + k).slice(0, 16); }
    taken[id] = 1;
    const header = str(o.header, 8, '7E0').toUpperCase(), mode = str(o.mode, 2, '22').toUpperCase(), pid = str(o.pid, 4).toUpperCase();
    if (!(HEX(3).test(header) || HEX(8).test(header))) fail(m.name + ': the header is 3 hex digits (like 7E0) or 8 for 29-bit IDs.');
    if (!HEX(2).test(mode)) fail(m.name + ': the mode is 2 hex digits, like 01, 21 or 22.');
    if (READ_MODES.indexOf(mode) < 0) fail(m.name + ': mode ' + mode + ' isn’t a reading mode. OBDbuddy only reads from the car, with modes ' + READ_MODES.join(', ') + '.');
    if (!(HEX(2).test(pid) || HEX(4).test(pid))) fail(m.name + ': the PID is 2 or 4 hex digits, like 0C or 1310.');
    const formula = str(o.formula, 120, 'A');
    compile(formula);
    return Object.assign({ id: id }, m, { header: header, mode: mode, pid: pid, formula: formula, every: clampInt(o.every, 1, 60, 1) });
  }
  function cleanAlert(o) {
    o = o && typeof o === 'object' ? o : {};
    return { on: o.on !== false, warn: SOUND.test(o.warn) ? o.warn : 'chime', alarm: SOUND.test(o.alarm) ? o.alarm : 'beeps', takeover: o.takeover !== false };
  }
  function cleanProfile(o) {
    if (!o || typeof o !== 'object') fail('This isn’t a car profile.');
    const taken = {};
    const pids = (Array.isArray(o.pids) ? o.pids : []).slice(0, 32).map((x) => cleanPid(x, taken));
    const p = { name: str(o.name, 32, 'My car'), car: str(o.car, 60), notes: str(o.notes, 400), pids: pids, limits: {}, alerts: {} };
    const known = (id) => typeof id === 'string' && ID.test(id) && (!CUSTOM.test(id) || taken[id]);
    if (o.limits && typeof o.limits === 'object') Object.keys(o.limits).forEach((id) => { if (known(id)) { const l = cleanLimits(o.limits[id]); if (Object.keys(l).length) p.limits[id] = l; } });
    if (o.alerts && typeof o.alerts === 'object') Object.keys(o.alerts).slice(0, 32).forEach((id) => { if (known(id)) p.alerts[id] = cleanAlert(o.alerts[id]); });
    if (Array.isArray(o.faces)) p.faces = o.faces.slice(0, 16).map(cleanFace);
    return p;
  }

  // ---------- Files ----------
  function faceFile(face) {
    return JSON.stringify({ format: 'obdface', version: VERSION, face: cleanFace(face) }, null, 2) + '\n';
  }
  function profileFile(profile) {
    return JSON.stringify({ format: 'obdprofile', version: VERSION, profile: cleanProfile(profile) }, null, 2) + '\n';
  }
  // Read a file's text: { kind: 'face', face } or { kind: 'profile', profile }. Throws FileError with a sentence to show.
  function read(text) {
    let o;
    try { o = JSON.parse(String(text).trim()); } catch (e) { fail('This file isn’t a face or a car profile: it can’t be read as one.'); }
    if (!o || typeof o !== 'object') fail('This file isn’t a face or a car profile.');
    if (o.version != null && o.version > VERSION) fail('This file was made by a newer Face Studio. Update to open it.');
    if (o.format === 'obdface') return { kind: 'face', face: cleanFace(o.face) };
    if (o.format === 'obdprofile') return { kind: 'profile', profile: cleanProfile(o.profile) };
    fail('This file isn’t a face or a car profile.');
  }

  // ---------- Share links: the face itself rides in the address, after # (so it never reaches a server) ----------
  const b64 = {
    enc(s) {
      const bytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(s) : Buffer.from(s, 'utf8');
      let bin = ''; bytes.forEach((c) => { bin += String.fromCharCode(c); });
      const t = typeof btoa !== 'undefined' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
      return t.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },
    dec(t) {
      t = t.replace(/-/g, '+').replace(/_/g, '/');
      const bin = typeof atob !== 'undefined' ? atob(t) : Buffer.from(t, 'base64').toString('binary');
      const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
      return typeof TextDecoder !== 'undefined' ? new TextDecoder().decode(bytes) : Buffer.from(bytes).toString('utf8');
    }
  };
  function linkHash(face) { return '#face=' + VERSION + '.' + b64.enc(JSON.stringify(cleanFace(face))); }
  function fromHash(hash) {
    const m = /^#?face=(\d+)\.([A-Za-z0-9_-]+)$/.exec(String(hash || ''));
    if (!m) return null;
    if (+m[1] > VERSION) fail('This link was made by a newer Face Studio.');
    let o;
    try { o = JSON.parse(b64.dec(m[2])); } catch (e) { fail('This link is cut short or changed: the face in it can’t be read.'); }
    return cleanFace(o);
  }

  const api = { VERSION, TEMPLATES, PALETTES, READ_MODES, FileError, cleanFace, cleanProfile, cleanMetric, cleanLimits, cleanAlert,
    compile, hexBytes, faceFile, profileFile, read, linkHash, fromHash, isCustom: (id) => CUSTOM.test(id),
    EL, ICONS, COLOURS, MAX_ELS, cleanEl, slotsOf };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.OBDFile = api;
})(typeof window !== 'undefined' ? window : globalThis);
