/* Face Studio: make faces, set alert levels and sounds, add a car's PIDs, share and publish faces, and send it all
   to the pod. Everything stays in this browser (localStorage) until it's sent or shared.
   Uses assets/face.js (drawing), drive.js (the simulated drive and sounds), obdfile.js (files) and podlink.js (the pod). */
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const F = window.OBDFile, D = window.OBDDrive, P = window.OBDPod, FACE = window.OBDFace;
  const CAT = FACE.cat, TPL = FACE.templates;
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // ---------- Values, in the groups the pickers show ----------
  const GROUPS = [
    ['Driving', ['spd', 'rpm', 'load', 'glat', 'trip']],
    ['Temperatures', ['ect', 'atf', 'iat', 'egt']],
    ['Diesel and turbo', ['boost', 'soot', 'regen']],
    ['Fuel', ['lph', 'econ', 'fuel']],
    ['Battery', ['volt']],
    ['Direction and slope', ['hdg', 'pitch', 'roll']]
  ];
  // A desk face's values: the computer's, the pod's focus timer and what's playing. Every face can use the pod's clock.
  const DESK_GROUPS = [
    ['The computer', ['cpu', 'gpu', 'ram', 'cput', 'gput']],
    ['Focus timer', ['focus', 'rounds']],
    ['Now playing', ['song', 'artist', 'tpos', 'tin', 'tleft']]
  ];
  const CLOCK_GROUP = ['The pod’s clock', ['sec']];
  const groupsOf = (f) => (f.desk ? DESK_GROUPS : GROUPS).concat([CLOCK_GROUP]);
  const DESK_SLOTS = { hero: ['cpu', 'cput'], duo: ['cput', 'gput'], trio: ['cpu', 'cput', 'gput'], quad: ['cpu', 'gpu', 'cput', 'gput'], needle: ['cpu', 'cput'],
    graph: ['cpu', 'cput'], tilt: ['cpu'], ball: ['cpu'], dial: ['cpu', 'gpu'], buddy: ['cput', 'gput'], launch: [] };
  const slotsFor = (f) => (f.desk ? DESK_SLOTS : DEFAULT_SLOTS);
  const DEFAULT_SLOTS = { hero: ['spd', 'econ'], duo: ['ect', 'atf'], trio: ['atf', 'ect', 'boost'], quad: ['boost', 'egt', 'volt', 'lph'],
    needle: ['boost', 'egt'], graph: ['egt', 'soot'], tilt: ['spd'], ball: ['spd'], dial: ['spd', 'ect'], buddy: ['ect', 'atf'], launch: [] };
  const COMPASS = { ball: 1, dial: 1 };                       // layouts that show the heading from the pod's compass
  const NEW_FACE = { name: 'My face', template: 'trio', palette: 'ink', slots: ['atf', 'ect', 'boost'] };
  const NEW_ALERT = { on: true, warn: 'chime', alarm: 'beeps', takeover: true };
  const NEW_PROFILE = { name: 'My car', car: '', pids: [], limits: {},
    alerts: { atf: Object.assign({}, NEW_ALERT, { alarm: 'airhorn' }), ect: Object.assign({}, NEW_ALERT), egt: Object.assign({}, NEW_ALERT), volt: Object.assign({}, NEW_ALERT, { takeover: false }) } };
  const PAL_NAMES = { ink: 'Ink', sand: 'Sand', ice: 'Ice', night: 'Night', green: 'Green', amber: 'Amber' };
  const OWN = [['fg', 'Main'], ['dim', 'Soft'], ['faint', 'Faint'], ['acc', 'Accent'], ['warn', 'Warning'], ['alarm', 'Alarm'], ['cold', 'Cold'], ['go', 'Good'], ['bg', 'Background']];

  // ---------- Small helpers ----------
  function h(tag, attrs, kids) {
    const el = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach((k) => {
      const v = attrs[k];
      if (v == null || v === false) return;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k.slice(0, 2) === 'on') el.addEventListener(k.slice(2), v);
      else el.setAttribute(k, v === true ? '' : v);
    });
    (kids || []).forEach((c) => { if (c != null) el.append(c); });
    return el;
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const uniq = (a) => a.filter((x, i) => x && a.indexOf(x) === i);
  const slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  function bytesToB64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
  const b64ToBytes = (b) => Uint8Array.from(atob(b), (c) => c.charCodeAt(0));

  const store = {
    get(k, d) { try { const v = localStorage.getItem('obd.studio.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) {
      try { localStorage.setItem('obd.studio.' + k, JSON.stringify(v)); return true; }
      catch (e) { say('This browser is out of room for Face Studio. Remove a sound or a face, then try again.', 'bad'); return false; }
    },
    del(k) { try { localStorage.removeItem('obd.studio.' + k); } catch (e) { /* private mode */ } }
  };

  // ---------- State ----------
  function safe(fn, dflt) { try { return fn(); } catch (e) { return clone(dflt); } }
  let face = safe(() => F.cleanFace(store.get('face', NEW_FACE)), NEW_FACE);
  let currentId = store.get('current', null);                 // which of your faces is open, if any
  let profile = safe(() => F.cleanProfile(store.get('profile', NEW_PROFILE)), NEW_PROFILE);
  let mine = store.get('faces', []).filter((x) => x && x.face);
  let mySounds = store.get('sounds', []);                     // [{ id, name, bytes }]; the audio is in sound.<id>

  function saveFace() { store.set('face', face); store.set('current', currentId); }
  function saveProfile() { store.set('profile', profile); }

  // ---------- Notices ----------
  let noticeTimer = 0;
  function say(text, kind, act) {
    const n = $('notice'), b = $('noticeAct');
    $('noticeText').textContent = text;
    n.className = 'notice' + (kind === 'bad' ? ' bad' : '');
    n.hidden = false;
    if (act) { b.textContent = act.label; b.hidden = false; b.onclick = () => { n.hidden = true; act.fn(); }; } else b.hidden = true;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => { n.hidden = true; }, act ? 10000 : 6000);
  }

  // ---------- A value's definition, with this car's levels ----------
  function pidOf(id) { return profile.pids.find((p) => p.id === id) || null; }
  function profileMetrics() {
    const ms = {};
    profile.pids.forEach((p) => {
      const m = { lab: p.lab, name: p.name, unit: p.unit, min: p.min, max: p.max, dp: p.dp };
      ['w', 'a', 'wl', 'al'].forEach((k) => { if (p[k] != null) m[k] = p[k]; });
      ms[p.id] = m;
    });
    return ms;
  }
  // The face as drawn here: its values plus this profile's own, with this car's levels
  function composed(f) { return Object.assign({}, f, { metrics: Object.assign({}, f.metrics || {}, profileMetrics()), limits: profile.limits }); }
  // The face as saved and shared: definitions for any of the profile's own values it shows, no levels
  function forFile(f) {
    const ms = {}, own = profileMetrics();
    (f.slots || []).forEach((id) => { if (id && F.isCustom(id)) { if (own[id]) ms[id] = own[id]; else if (f.metrics && f.metrics[id]) ms[id] = f.metrics[id]; } });
    const out = Object.assign({}, f, { metrics: ms });
    delete out.limits;
    return F.cleanFace(out);
  }
  const metric = (id) => FACE.metric(composed(face), id);
  const nameOf = (id) => { const m = metric(id); return m ? m.name : id; };
  const lowSide = (m) => !!m && (m.wl != null || m.al != null) && m.w == null && m.a == null;
  // A design's parts, leaving out hidden ones
  const partsOf = (f, types) => f.template === 'custom' && (f.els || []).some((e) => types.indexOf(e.t) >= 0 && !e.hid);
  // Faces that run on the launch timer's own clock: the Launch layout, or a design with a launch timer in it
  const timed = (f) => f.template === 'launch' || partsOf(f, ['timer']);
  // Faces an alarm doesn't take over: Mate's, and the launch timer's
  const keepsFace = (f) => f.template === 'buddy' || f.template === 'launch' || partsOf(f, ['mate', 'timer']);
  // Faces with shift lights to set up
  const hasShift = (f) => f.template === 'launch' || partsOf(f, ['shift', 'timer']);
  function idsShown(f) {
    if (f.template === 'launch') return [];
    const ids = uniq((f.template === 'tilt' ? ['pitch', 'roll'] : COMPASS[f.template] ? ['hdg'] : []).concat(f.slots || []));
    return timed(f) ? ids.filter((id) => id !== 'spd' && id !== 'rpm') : ids;   // the launch timer runs those itself
  }

  // ---------- The drive, the signals and the alerts ----------
  let drive = D.start('hwy');
  let desk = D.desk.start('work');                           // the pod on a computer, for desk faces
  const onDesk = () => !!face.desk;
  const launch = D.launch();
  let tick = 0, sig = {}, hist = {};
  const pins = {};                                            // values held by a Try slider
  let liveOn = false, liveSig = {};
  const alertState = {};
  let takeover = null, ack = false, soundOn = false;

  function signals() {
    const s = Object.assign({}, onDesk() ? desk.sig : drive.sig), d = new Date();
    if (!onDesk()) profile.pids.forEach((p, i) => {            // a profile's own values wander about mid-range here
      s[p.id] = p.min + (p.max - p.min) * (0.4 + 0.15 * Math.sin(drive.t / (6 + i * 1.7) + i));
    });
    s.sec = d.getSeconds() + d.getMilliseconds() / 1000;      // the pod's clock
    if (liveOn) Object.assign(s, liveSig);
    Object.keys(pins).forEach((id) => { s[id] = pins[id]; });
    return s;
  }
  function pushHist(s) {
    Object.keys(s).forEach((k) => {
      if (typeof s[k] !== 'number') return;
      const a = hist[k] || (hist[k] = []);
      a.push(s[k]);
      if (a.length > 120) a.shift();
    });
  }
  function checkAlerts(s) {
    const f = composed(face);
    let any = false;
    takeover = null;
    if (onDesk()) return;                                     // the car's alerts sleep while the pod is on a desk
    Object.keys(profile.alerts).forEach((id) => {
      const a = profile.alerts[id], m = FACE.metric(f, id);
      if (!a.on || !m) { alertState[id] = 'ok'; return; }
      const st = FACE.stateOf(m, s[id]), was = alertState[id] || 'ok';
      if (st !== was) {
        if (st === 'alarm') ring(a.alarm);
        else if (st === 'warn' && was !== 'alarm') ring(a.warn);
        alertState[id] = st;
      }
      if (st === 'alarm') { any = true; if (a.takeover && !takeover) takeover = id; }
    });
    if (!any) ack = false;
  }
  const takeoverNow = () => (!ack && takeover && !keepsFace(face) ? takeover : null);
  // The signals a face is drawn with: on a timed face, the launch timer's run over the drive's
  function faceSig(f, now) { const L = launch.sig(now || performance.now()); return f.template === 'launch' ? L : timed(f) ? Object.assign({}, sig, L) : sig; }
  function ring(id) { if (soundOn) playSound(id); }

  // ---------- The live pod ----------
  const stageFace = $('stageFace');
  let lastNote = '', lastNoteKind = '';
  function setNote(text, kind) {
    if (text === lastNote && kind === lastNoteKind) return;
    lastNote = text; lastNoteKind = kind;
    const n = $('nowNote'); n.textContent = text; n.className = 'now-note' + (kind ? ' ' + kind : '');
  }
  function stateLine() {
    const f = composed(face), ids = onDesk() ? idsShown(face) : uniq(Object.keys(profile.alerts).filter((id) => profile.alerts[id].on).concat(idsShown(face)));
    let worst = null, rank = { ok: 0, cold: 1, warn: 2, alarm: 3 };
    ids.forEach((id) => {
      const m = FACE.metric(f, id);
      if (!m) return;
      const st = FACE.stateOf(m, sig[id]);
      if (!worst || rank[st] > rank[worst.st]) worst = { id: id, st: st, m: m };
    });
    const where = liveOn ? 'Live from your pod' : onDesk() ? D.desk.stops[desk.scen].name + ' at the desk' : D.stops[drive.scen].name;
    if (!worst || worst.st === 'ok') return [where + '. Everything in its normal band.', ''];
    const val = FACE.format(worst.m, sig[worst.id]) + (worst.m.unit ? ' ' + worst.m.unit : '');
    if (worst.st === 'cold') return [where + '. ' + worst.m.name + ' is still cold, ' + val + '.', ''];
    if (worst.st === 'warn') return [worst.m.name + ' is past its warning level, ' + val + '.', 'warn'];
    return [worst.m.name + ' is past its alarm level, ' + val + '.', 'alarm'];
  }
  function paint() {
    const f = composed(face);
    $('nowFace').textContent = face.name;
    if (timed(face)) { paintLaunch(); paintDesign(); $('quiet').hidden = true; setNote('A standing start at the drag strip, on its own clock.', ''); return; }
    const al = takeoverNow();
    const shownFace = al ? Object.assign({}, f, { name: 'Alert', template: 'hero', slots: [al] }) : f;
    stageFace.innerHTML = FACE.render(shownFace, sig, hist, reduced ? 10 : tick);
    stageFace.setAttribute('aria-label', (al ? nameOf(al) + ' alarm' : face.name + ' face') + ': ' + FACE.describe(shownFace, sig));
    paintDesign();
    $('quiet').hidden = !al;
    if (al) setNote(nameOf(al) + ' is past its alarm level, so the face hands over to it until it settles.', 'alarm');
    else { const s = stateLine(); setNote(s[0], s[1]); }
  }
  function paintLaunch() {
    const now = performance.now(), s = faceSig(face, now);
    stageFace.innerHTML = FACE.render(composed(face), s, face.template === 'launch' ? null : hist, reduced ? 10 : Math.floor(now / 60), { still: reduced });
    stageFace.setAttribute('aria-label', face.name + ' face: ' + FACE.describe(face, s));
  }
  $('quiet').addEventListener('click', () => { ack = true; paint(); });
  $('soundOn').addEventListener('change', (e) => { soundOn = e.target.checked; if (soundOn) D.sounds.context(); });

  // The stops: where the test drive is, or what the computer is doing for a desk face
  let mode = null;
  function syncMode() {
    const m = onDesk() ? 'desk' : 'car';
    if (m === mode) return;
    mode = m;
    hist = {};
    const stops = m === 'desk' ? D.desk.stops : D.stops, ol = $('trip');
    ol.textContent = '';
    ol.setAttribute('aria-label', m === 'desk' ? 'What the computer is doing' : 'Where the test drive is');
    Object.keys(stops).forEach((id) => ol.append(h('li', null, [h('button', { type: 'button', 'data-stop': id, onclick: () => goStop(id) }, [h('span', { class: 'dot' }), stops[id].name])])));
    $('tryNote').textContent = m === 'desk' ? 'Drag a value to see the face change. It stays there until you let it follow the desk again.'
      : 'Drag a value past its levels to see the face change and hear its alert. It stays there until you let it follow the drive again.';
    document.querySelectorAll('#edAdd [data-t="shift"], #edAdd [data-t="timer"]').forEach((b) => { b.hidden = m === 'desk'; });   // nothing to time on a desk
    document.querySelectorAll('#fFor button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.for === m)));
  }
  function goStop(id) {
    if (onDesk()) desk = D.desk.start(id); else drive = D.start(id);
    hist = {}; Object.keys(alertState).forEach((k) => delete alertState[k]); ack = false; markStop(); tickOnce();
  }
  function markStop() {
    syncMode();
    const isL = face.template === 'launch', cur = onDesk() ? desk.scen : drive.scen;
    document.querySelectorAll('#trip button').forEach((b) => {
      b.disabled = isL;
      if (b.dataset.stop === cur && !isL) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    $('tripNote').hidden = !isL;
  }

  // Try values: a slider for each value on the face and each value the pod watches
  function buildPins() {
    const box = $('pins'), ids = face.template === 'launch' ? [] : uniq(idsShown(face).concat(onDesk() ? [] : Object.keys(profile.alerts).filter((id) => profile.alerts[id].on)))
      .filter((id) => !timed(face) || (id !== 'spd' && id !== 'rpm'));
    Object.keys(pins).forEach((id) => { if (ids.indexOf(id) < 0) delete pins[id]; });
    box.textContent = '';
    if (!ids.length) { box.append(h('p', { text: face.template === 'launch' ? 'Launch runs on its own, so there’s nothing to hold here.' : 'This face shows no values to hold.' })); return; }
    ids.forEach((id) => {
      const m = metric(id);
      if (!m || m.kind === 'state' || m.kind === 'text') return;
      const span = m.max - m.min, step = m.dp ? Math.pow(10, -m.dp) : span > 1000 ? 10 : 1;
      const out = h('output', { id: 'pinOut-' + id });
      const r = h('input', { type: 'range', id: 'pin-' + id, min: m.min, max: m.max, step: step, value: sig[id] != null ? sig[id] : m.min,
        oninput: (e) => { pins[id] = +e.target.value; row.classList.add('pinned'); follow.hidden = false; tickOnce(true); } });
      const follow = h('button', { type: 'button', class: 'follow', hidden: !(id in pins), text: onDesk() ? 'Follow the desk' : 'Follow the drive', onclick: () => { delete pins[id]; row.classList.remove('pinned'); follow.hidden = true; tickOnce(true); } });
      const row = h('div', { class: 'pin' + (id in pins ? ' pinned' : '') }, [h('label', { for: 'pin-' + id, text: m.name }), out, r, follow]);
      box.append(row);
    });
    updatePins();
  }
  function updatePins() {
    document.querySelectorAll('#pins .pin').forEach((row) => {
      const r = row.querySelector('input'), id = r.id.slice(4), m = metric(id);
      if (!m) return;
      const v = sig[id];
      if (!(id in pins) && v != null && document.activeElement !== r) r.value = v;
      row.querySelector('output').textContent = (v == null ? '–' : FACE.format(m, v)) + (m.unit ? ' ' + m.unit : '');
    });
  }

  function tickOnce(noAdvance) {
    if (!noAdvance && face.template !== 'launch' && !liveOn) { drive = D.advance(drive); desk = D.desk.advance(desk); }
    tick++;
    sig = signals();
    pushHist(sig);
    checkAlerts(sig);
    paint();
    updatePins();
    paintPod();
  }

  // ---------- Tabs ----------
  const tabs = Array.from(document.querySelectorAll('[role=tab]'));
  function showTab(name, focus) {
    tabs.forEach((t) => {
      const on = t.id === 't-' + name;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      $(t.getAttribute('aria-controls')).hidden = !on;
      if (on && focus) t.focus();
    });
    if (name === 'gallery') loadGallery();
    if (name === 'desk') renderDesk();
    if (name === 'alerts') renderAlerts();
    if (name === 'face') paintDesign();
  }
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => showTab(t.id.slice(2)));
    t.addEventListener('keydown', (e) => {
      const k = { ArrowRight: 1, ArrowLeft: -1, Home: -99, End: 99 }[e.key];
      if (!k) return;
      e.preventDefault();
      const j = k === -99 ? 0 : k === 99 ? tabs.length - 1 : (i + k + tabs.length) % tabs.length;
      showTab(tabs[j].id.slice(2), true);
    });
  });

  // ---------- Thumbnails ----------
  const SAMPLE_HIST = (() => {
    const out = {};
    for (let i = 0; i < 120; i++) {
      const t = D.target('hwy', i * 0.5, 0);
      Object.keys(t).forEach((k) => { (out[k] = out[k] || []).push(t[k] + Math.sin(i / 5 + k.length) * (t[k] * 0.02)); });
    }
    out.soot = Array.from({ length: 120 }, (_, i) => 48 - i * 0.04);
    for (let i = 0; i < 120; i++) { const t = D.desk.target('work', i * 0.5); Object.keys(t).forEach((k) => { (out[k] = out[k] || []).push(t[k]); }); }
    return out;
  })();
  const DESK_SAMPLE = () => Object.assign(D.desk.target('work', 12), D.desk.clock(0), { cpu: 34, gpu: 71, ram: 48, cput: 52, gput: 47, sec: 37 });
  function sampleSig(f) {
    if (f && f.desk) return DESK_SAMPLE();
    const s = D.target('hwy', 12, 0);
    s.soot = 46; s.regen = 0; s.econ = s.lph / s.spd * 100; s.trip = 132.4;
    profile.pids.forEach((p) => { s[p.id] = p.min + (p.max - p.min) * 0.45; });
    return s;
  }
  const LAUNCH_SAMPLE = { lrs: 1, lt: 4.21, l100: null, spd: 71, rpm: 5450 };
  function thumb(el, f) {
    const c = composed(f);
    el.innerHTML = f.template === 'launch' ? FACE.render(c, LAUNCH_SAMPLE, null, 0, { still: true })
      : FACE.render(c, timed(f) ? Object.assign(sampleSig(f), LAUNCH_SAMPLE) : sampleSig(f), SAMPLE_HIST, 3, { still: true });
  }

  // ---------- Face: layouts, colours, values ----------
  // The layouts to start from; picking one replaces the design on the canvas (Undo brings it back)
  function buildLayouts() {
    const g = $('tplGrid');
    g.textContent = '';
    Object.keys(TPL).filter((id) => id !== 'custom' && !(id === 'launch' && onDesk())).concat('blank').forEach((id) => {
      const t = id === 'blank' ? { name: 'Blank', about: 'Start from nothing' } : TPL[id], fc = h('span', { class: 'face', 'aria-hidden': 'true' });
      const inp = h('input', { type: 'radio', name: 'tpl', value: id, checked: face.template === id, onchange: () => startFrom(id) });
      g.append(h('label', { class: 'opt' }, [inp, fc, h('span', { class: 'name', text: t.name }), h('span', { class: 'about', text: t.about })]));
      thumb(fc, id === 'blank' ? { name: 'Blank', template: 'custom', palette: face.palette, cols: face.cols, bg: face.bg,
        els: [{ t: 'line', x: 203, x2: 263, w: 6 }, { t: 'line', x: 233, y: 203, x2: 233, y2: 263, w: 6 }] }
        : { name: t.name, template: id, palette: face.palette, cols: face.cols, bg: face.bg, slots: slotsFor(face)[id], shift: 6000, desk: face.desk });
    });
  }
  function buildPalettes() {
    const g = $('palRow');
    g.textContent = '';
    FACE.palettes.forEach((p) => {
      const fc = h('span', { class: 'face', 'aria-hidden': 'true' });
      const inp = h('input', { type: 'radio', name: 'pal', value: p, checked: face.palette === p, onchange: () => pickSet(p) });
      g.append(h('label', { class: 'opt' }, [inp, fc, h('span', { class: 'name', text: PAL_NAMES[p] || p })]));
      thumb(fc, Object.assign({}, face, { palette: p, cols: undefined }));   // each set as it comes, on your background
    });
    if (!$('ownGrid').children.length) buildOwn(); else paintOwn();
  }
  // A set replaces your own colours (the background stays yours); Undo brings them back
  function pickSet(p) {
    const was = { palette: face.palette, cols: face.cols };
    face.palette = p;
    delete face.cols;
    changed(); buildLayouts(); renderMine();
    if (was.cols) say('Now in ' + (PAL_NAMES[p] || p) + '’s colours, without your own.', '', { label: 'Undo', fn: () => { face.palette = was.palette; face.cols = was.cols; changed(); buildLayouts(); buildPalettes(); } });
  }

  // ---------- Face: your own colours ----------
  function buildOwn() {
    const g = $('ownGrid');
    g.textContent = '';
    OWN.forEach(([k, name]) => {
      const inp = h('input', { type: 'color', id: 'own-' + k, 'aria-describedby': 'ownHex-' + k,
        oninput: (e) => setOwn(k, e.target.value, true), onchange: (e) => setOwn(k, e.target.value) });
      g.append(h('label', { class: 'oc', id: 'oc-' + k }, [inp, h('span', { class: 'oc-t' }, [h('span', { class: 'oc-n', text: name }), h('span', { class: 'oc-h', id: 'ownHex-' + k })])]));
    });
    $('ownReset').addEventListener('click', () => {
      const was = face.cols;
      if (!was) return;
      delete face.cols;
      changed(); buildLayouts(); buildPalettes();
      say('Back to ' + (PAL_NAMES[face.palette] || face.palette) + '’s colours.', '', { label: 'Undo', fn: () => { face.cols = was; changed(); buildLayouts(); buildPalettes(); } });
    });
    paintOwn();
  }
  // Show the colours the face is drawn in; leave alone a picker that's open
  function paintOwn() {
    if (!$('ownGrid').children.length) return;
    const pal = FACE.palette(face), setName = PAL_NAMES[face.palette] || face.palette;
    let n = 0;
    OWN.forEach(([k, name]) => {
      const v = (k === 'bg' ? face.bg || '#000000' : pal[k]).toUpperCase();
      const own = k === 'bg' ? false : !!(face.cols && face.cols[k]);
      if (own) n++;
      const inp = $('own-' + k);
      if (document.activeElement !== inp && inp.value.toUpperCase() !== v) inp.value = v.toLowerCase();
      $('ownHex-' + k).textContent = v + (own ? ', yours' : '');
      $('oc-' + k).classList.toggle('is-own', own || (k === 'bg' && !!face.bg));
      inp.setAttribute('aria-label', name);
    });
    const st = document.querySelector('.own-state');
    st.hidden = !n;
    $('ownState').textContent = setName + '’s colours, with ' + n + ' of your own.';
    $('ownReset').textContent = 'Use ' + setName + '’s colours';
  }
  let ownT = 0;
  function setOwn(k, v, live) {
    v = String(v).toUpperCase();
    if (!/^#[0-9A-F]{6}$/.test(v)) return;
    if (k === 'bg') { if (v === '#000000') delete face.bg; else face.bg = v; }
    else {
      const set = FACE.colours[face.palette] || FACE.colours.ink, cols = Object.assign({}, face.cols);
      if (v === set[k].toUpperCase()) delete cols[k]; else cols[k] = v;
      if (Object.keys(cols).length) face.cols = cols; else delete face.cols;
    }
    paintOwn();
    clearTimeout(ownT);
    if (live) { tickOnce(true); ownT = setTimeout(() => changed(), 500); return; }   // while a picker is open, just redraw
    changed(); buildLayouts(); buildPalettes();
  }
  // Start again from a layout, or from nothing. The design you had is one Undo away.
  function startFrom(id) {
    const had = isCustom() && els().length;
    remember();
    if (id === 'blank') face = Object.assign({}, face, { template: 'custom', els: [], slots: [] });
    else {
      const n = TPL[id].slots.length, def = slotsFor(face)[id] || [], pool = (face.slots || []).filter((x) => { const m = metric(x); return m && !m.kind; });
      const slots = [];
      for (let i = 0; i < n; i++) slots.push(pool[i] || def[i] || null);
      face = Object.assign({}, face, { template: id, slots: slots });
      delete face.els;
      if (id === 'launch') { face.shift = face.shift || 6000; face.lightsFrom = face.lightsFrom || 3300; }
    }
    selSet = []; sel = -1; layoutDirty = true;
    commit();
    buildPalettes();
    if (had) say('Started again from ' + (id === 'blank' ? 'a blank face' : TPL[id].name) + '.', '', { label: 'Undo', fn: undo });
  }
  function valueOptions(sel, current, optional) {
    sel.textContent = '';
    if (optional) sel.append(h('option', { value: '', text: 'Nothing' }));
    groupsOf(face).forEach((g) => {
      const og = h('optgroup', { label: g[0] });
      g[1].forEach((id) => og.append(h('option', { value: id, text: CAT[id].name + (CAT[id].unit ? ' (' + CAT[id].unit + ')' : '') })));
      sel.append(og);
    });
    if (profile.pids.length && !onDesk()) {
      const og = h('optgroup', { label: 'From ' + profile.name });
      profile.pids.forEach((p) => og.append(h('option', { value: p.id, text: p.name + (p.unit ? ' (' + p.unit + ')' : '') })));
      sel.append(og);
    }
    if (current && !Array.from(sel.options).some((o) => o.value === current)) {
      const m = face.metrics && face.metrics[current];
      sel.append(h('option', { value: current, text: (m ? m.name : current) + ' (not in your car profile)' }));
    }
    sel.value = current || '';
  }
  // The values a design's parts show, to swap one for another everywhere at once
  const partValues = () => uniq([].concat.apply([], els().map((e) => [e.id, e.id2, e.wid])));
  function swapValue(from, to) {
    if (!to || to === from) return;
    edit();
    els().forEach((e) => ['id', 'id2', 'wid'].forEach((k) => { if (e[k] === from) e[k] = to; }));
    commit();
    say('Swapped ' + nameOf(from) + ' for ' + nameOf(to) + ' across the face.', '', { label: 'Undo', fn: undo });
  }
  function buildSlots() {
    const box = $('slots'), act = document.activeElement, had = act && box.contains(act) ? act.id : '';
    box.textContent = '';
    $('launchBox').hidden = !hasShift(face);
    if (hasShift(face)) { $('fShift').value = face.shift || 6000; $('fLights').value = face.lightsFrom || 3300; }
    designSide();
    if (isCustom()) {
      const ids = partValues();
      $('slotBox').hidden = !ids.length;
      ids.forEach((id, i) => {
        const n = els().filter((e) => e.id === id || e.id2 === id || e.wid === id).length;
        const s = h('select', { id: 'swap' + i, onchange: (ev) => swapValue(id, ev.target.value) });
        valueOptions(s, id, false);
        box.append(h('label', { class: 'field' }, [h('span', { text: n === 1 ? 'Shown by 1 part' : 'Shown by ' + n + ' parts' }), s]));
      });
      $('slotHint').textContent = 'Swap a value for another and every part showing it follows.';
    } else {
      const t = TPL[face.template];
      $('slotBox').hidden = !t.slots.length;
      t.slots.forEach((label, i) => {
        const optional = i >= t.need, s = h('select', { id: 'slot' + i, onchange: (e) => { remember(); face.slots[i] = e.target.value || null; changed(); } });
        valueOptions(s, face.slots[i], optional);
        box.append(h('label', { class: 'field' }, [h('span', { text: label + (optional ? ', optional' : '') }), s]));
      });
      $('slotHint').textContent = { graph: 'The graph shows the last minute of its value.', tilt: 'Pitch and roll come from the pod’s own motion sensor.', buddy: 'Mate’s eyes fill with the two values, and Mate reacts to the whole car.', needle: 'The needle’s scale follows the value’s range.',
        ball: 'The heading comes from the pod’s own compass. The ball stays level as the car tilts, like a real one.',
        dial: 'The heading comes from the pod’s own compass. The ring turns so the way you’re heading is at the top.' }[face.template] || '';
    }
    if (had && $(had)) $(had).focus({ preventScroll: true });
  }
  $('fName').addEventListener('input', (e) => { face.name = e.target.value.slice(0, 24) || 'My face'; saveFace(); $('nowFace').textContent = face.name; });
  $('fName').addEventListener('blur', (e) => { e.target.value = face.name; });
  // A layout takes the values that place has; a design keeps its parts, and Values swaps them
  function setDesk(on) {
    if (!!face.desk === on) return;
    if (on && face.template === 'launch') { say('Launch needs a car. Start from another layout first.', 'bad'); return; }
    remember();
    if (on) face.desk = true; else delete face.desk;
    if (!isCustom()) { const def = slotsFor(face)[face.template] || []; face.slots = (face.slots || []).map((id, i) => def[i] || id); }
    layoutDirty = true;
    commit();
    const away = isCustom() && els().some((e) => (e.id && CAT[e.id] && groupsOf(face).every((g) => g[1].indexOf(e.id) < 0)));
    say((on ? 'This face now shows on a desk.' : 'This face now shows in the car.') + (away ? ' Swap its values in Values below.' : ''), '', { label: 'Undo', fn: undo });
  }
  document.querySelectorAll('#fFor button').forEach((b) => b.addEventListener('click', () => setDesk(b.dataset.for === 'desk')));
  function launchField(key, el) {
    el.addEventListener('change', () => {
      remember();
      face = F.cleanFace(Object.assign({}, face, { [key]: +el.value }));
      $('fShift').value = face.shift; $('fLights').value = face.lightsFrom;
      changed();
    });
  }
  launchField('shift', $('fShift'));
  launchField('lightsFrom', $('fLights'));

  // Something about the face changed: keep it, redraw what shows it
  function changed(layout) {
    saveFace();
    if (layout) buildLayouts();
    if (layout || isCustom()) buildSlots(); else designSide();
    paintOwn();
    buildPins();
    markStop();
    tickOnce(true);
  }
  function loadFace(f, id) {
    face = F.cleanFace(f);
    currentId = id || null;
    resetDesign();
    $('fName').value = face.name;
    saveFace();
    buildLayouts(); buildPalettes(); buildSlots(); buildPins(); markStop(); renderMine(); tickOnce(true);
  }

  // ---------- Face: the editor ----------
  // Every face opens on the canvas as parts (the format is in docs/face-files.md). A built-in layout stays a layout,
  // small and drawn by the pod itself, until a part on the canvas changes: then it becomes your own design, made of
  // the same parts and drawn the same (OBDFace.toParts), and Undo takes it back. Every edit ends in commit(), which
  // cleans the face as a file is cleaned.
  const EL = F.EL, PALS = FACE.colours, SVGNS = 'http://www.w3.org/2000/svg';
  const dflt = (s) => (s[0] === 'n' ? s[3] : s[0] === 'b' || s[0] === 'c' ? s[1] : s[0] === 'e' || s[0] === 's' ? s[2] : null);
  const PART = { value: 'Number', label: 'Label', arc: 'Arc', bar: 'Bar', needle: 'Needle', ticks: 'Scale', graph: 'Graph', lamp: 'Light',
    text: 'Text', ctext: 'Curved text', clock: 'Clock', circle: 'Circle', rect: 'Box', line: 'Line', icon: 'Icon',
    mate: 'Mate', tilt: 'Tilt', compass: 'Compass', shift: 'Shift lights', timer: 'Launch timer' };
  const ADD = [['Values', ['value', 'label', 'arc', 'bar', 'needle', 'ticks', 'graph', 'lamp']], ['Words', ['text', 'ctext', 'clock']],
    ['Shapes', ['circle', 'rect', 'line', 'icon']], ['Characters and gauges', ['mate', 'tilt', 'compass', 'shift', 'timer']]];
  const GLYPH = {
    value: '<text x="12" y="17.5" text-anchor="middle" stroke="none" fill="currentColor" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="15">88</text>',
    label: '<text x="12" y="15.5" text-anchor="middle" stroke="none" fill="currentColor" font-family="Barlow, Arial, sans-serif" font-weight="600" font-size="8.5" letter-spacing="0.6">ECT</text>',
    text: '<path d="M6 6 h12 M12 6 v13"/>',
    ctext: '<path d="M4.5 18 A8.5 8.5 0 0 1 19.5 18" opacity=".45"/><path d="M8.5 8.5 h7 M12 8.5 v7.5"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5 v4.5 l3 2"/>',
    arc: '<path d="M6.3 17.7 A8 8 0 1 1 17.7 17.7"/>',
    bar: '<path d="M4 12 h16" opacity=".35" stroke-width="4"/><path d="M4 12 h9" stroke-width="4"/>',
    needle: '<path d="M6.3 17.7 A8 8 0 1 1 17.7 17.7" opacity=".45"/><path d="M12 12 L16.5 6.5"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/>',
    ticks: '<path d="M4 12 h3 M6.3 6.3 l2.1 2.1 M12 4 v3 M17.7 6.3 l-2.1 2.1 M20 12 h-3"/>',
    graph: '<path d="M3 17 L8 11 L12 14 L16 7 L21 10"/>',
    lamp: '<circle cx="12" cy="12" r="4.2" fill="currentColor"/><path d="M12 3 v2 M12 19 v2 M3 12 h2 M19 12 h2"/>',
    icon: '<path d="' + ((FACE.icons && FACE.icons.bolt) || '') + '"/>',
    compass: '<circle cx="12" cy="12" r="8.5"/><path d="M12 6.5 L14.2 12 L12 17.5 L9.8 12 Z" fill="currentColor" stroke-width="1"/>',
    circle: '<circle cx="12" cy="12" r="7.5"/>',
    rect: '<rect x="4.5" y="7" width="15" height="10" rx="2.5"/>',
    line: '<path d="M5 18 L19 6"/>',
    mate: '<circle cx="8" cy="10" r="3.3"/><circle cx="16" cy="10" r="3.3"/><path d="M8.5 16.5 q3.5 2.6 7 0"/>',
    tilt: '<path d="M4 18.5 h16" opacity=".45"/><path d="M5.5 15.5 l1 -4 l3 -3.4 l7.4 1.9 l1.4 4.7 Z M8.5 15.9 v1.4 M15.8 17.8 v-1.3" transform="rotate(-8 12 13)"/>',
    shift: '<path d="M4.6 14 A8 8 0 0 1 6.6 8.8 M8.6 6.6 A8 8 0 0 1 11 5.9 M13 5.9 A8 8 0 0 1 15.4 6.6 M17.4 8.8 A8 8 0 0 1 19.4 14" stroke-width="2.6"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5 V9.5 M10 3.5 h4 M12 3.5 v2.5"/>'
  };
  const UI = {                                               // toolbar and layer icons, on the same 24 grid
    add: '<path d="M12 5 v14 M5 12 h14"/>',
    minus: '<path d="M5 12 h14"/>',
    undo: '<path d="M9 6 L4 11 L9 16 M4 11 h9.5 a5.5 5.5 0 0 1 0 11 H11"/>',
    redo: '<path d="M15 6 L20 11 L15 16 M20 11 h-9.5 a5.5 5.5 0 0 0 0 11 H13"/>',
    dup: '<path d="M8.5 8.5 h11 v11 h-11 Z M5 15.5 V5 h10.5"/>',
    del: '<path d="M4 7 h16 M9 7 V4.5 h6 V7 M6.5 7 l1 13 h9 l1 -13 M10 11 v6 M14 11 v6"/>',
    fwd: '<path d="M12 19 V7 M7 12 l5 -5 l5 5 M5 4 h14"/>',
    back: '<path d="M12 5 v12 M7 12 l5 5 l5 -5 M5 20 h14"/>',
    align: '<path d="M12 3 v18 M6 7 h12 v4 H6 Z M8.5 13 h7 v4 h-7 Z"/>',
    eye: '<path d="M2.5 12 C5 7.5 8.4 5.5 12 5.5 s7 2 9.5 6.5 C19 16.5 15.6 18.5 12 18.5 S5 16.5 2.5 12 Z"/><circle cx="12" cy="12" r="2.8"/>',
    eyeOff: '<path d="M2.5 12 C5 7.5 8.4 5.5 12 5.5 s7 2 9.5 6.5 C19 16.5 15.6 18.5 12 18.5 S5 16.5 2.5 12 Z" opacity=".45"/><path d="M4 20 L20 4"/>',
    lock: '<path d="M7.5 11 V8 a4.5 4.5 0 0 1 9 0 v3 M5.5 11 h13 v9 h-13 Z"/>',
    unlock: '<path d="M7.5 11 V8 a4.5 4.5 0 0 1 8.7 -1.6 M5.5 11 h13 v9 h-13 Z" opacity=".45"/>',
    grip: '<path d="M9 6 h.01 M15 6 h.01 M9 12 h.01 M15 12 h.01 M9 18 h.01 M15 18 h.01" stroke-width="3"/>',
    left: '<path d="M4 3 v18 M7 7 h12 v4 H7 Z M7 13 h7 v4 H7 Z"/>',
    hcentre: '<path d="M12 3 v18 M6 7 h12 v4 H6 Z M8.5 13 h7 v4 h-7 Z"/>',
    right: '<path d="M20 3 v18 M5 7 h12 v4 H5 Z M10 13 h7 v4 h-7 Z"/>',
    top: '<path d="M3 4 h18 M7 7 v12 h4 V7 Z M13 7 v7 h4 V7 Z"/>',
    vcentre: '<path d="M3 12 h18 M7 6 v12 h4 V6 Z M13 8.5 v7 h4 v-7 Z"/>',
    bottom: '<path d="M3 20 h18 M7 5 v12 h4 V5 Z M13 10 v7 h4 v-7 Z"/>',
    hdist: '<path d="M4 4 v16 M20 4 v16 M9.5 8 h5 v8 h-5 Z"/>',
    vdist: '<path d="M4 4 h16 M4 20 h16 M8 9.5 v5 h8 v-5 Z"/>'
  };
  const ORDER = {
    value: ['id', 'hd', 'fs', 'fw', 'ff', 'a', 'ls', 'u', 'deg', 'pre', 'fit', 'c', 'al', 'o', 'x', 'y', 'rot'],
    label: ['id', 'what', 'fs', 'fw', 'ff', 'a', 'ls', 'c', 'o', 'x', 'y', 'rot'],
    text: ['s', 'fs', 'fw', 'ff', 'a', 'ls', 'c', 'o', 'x', 'y', 'rot'],
    ctext: ['s', 'fs', 'fw', 'ff', 'ls', 'r', 'at', 'inv', 'c', 'o', 'x', 'y'],
    clock: ['fmt', 'fs', 'fw', 'ff', 'a', 'ls', 'c', 'o', 'x', 'y', 'rot'],
    arc: ['id', 'r', 'w', 'a0', 'sw', 'seg', 'gap', 'cap', 'v', 'tr', 'z', 'c', 'al', 'tc', 'o', 'x', 'y'],
    bar: ['id', 'l', 'w', 'rot', 'seg', 'gap', 'cap', 'tr', 'z', 'c', 'al', 'tc', 'o', 'x', 'y'],
    needle: ['id', 'r', 'w', 'tail', 'hub', 'a0', 'sw', 'c', 'al', 'o', 'x', 'y'],
    ticks: ['id', 'auto', 'nums', 'r', 'n', 'maj', 'l', 'ml', 'w', 'mw', 'nfs', 'nr', 'a0', 'sw', 'c', 'mc', 'o', 'x', 'y'],
    graph: ['id', 'wd', 'ht', 'lw', 'fill', 'grid', 'lims', 'c', 'al', 'o', 'x', 'y'],
    lamp: ['id', 'ic', 'r', 'c', 'off', 'o', 'x', 'y'],
    icon: ['ic', 'id', 's', 'rot', 'c', 'al', 'o', 'x', 'y'],
    compass: ['st', 'r', 'c', 'mc', 'o', 'x', 'y'],
    circle: ['r', 'w', 'c', 'o', 'x', 'y'],
    rect: ['wd', 'ht', 'rr', 'w', 'rot', 'c', 'o', 'x', 'y'],
    line: ['w', 'cap', 'dash', 'c', 'o', 'x', 'y', 'x2', 'y2'],
    mate: ['id', 'id2', 's', 'c', 'o', 'x', 'y'],
    tilt: ['st', 's', 'nums', 'c', 'mc', 'al', 'o', 'x', 'y'],
    shift: ['n', 'r', 'w', 'a0', 'sw', 'gap', 'fl', 'o', 'x', 'y'],
    timer: ['s', 'c', 'mc', 'o', 'x', 'y']
  };
  const LABEL = { id: 'Value', what: 'Shows', s: 'Text', x: 'X', y: 'Y', x2: 'End X', y2: 'End Y', fs: 'Size', fw: 'Weight', ff: 'Type', a: 'Align', ls: 'Spacing',
    u: 'Show the unit', fit: 'Shrink long numbers', r: 'Radius', w: 'Thickness', a0: 'Starts at, °', sw: 'Sweep, °', tr: 'Track', z: 'Warning bands', v: 'Fill to the value',
    cap: 'Ends', c: 'Colour', tc: 'Track colour', al: 'Amber and red past its levels', o: 'Opacity', rot: 'Rotation, °', l: 'Length', tail: 'Tail', hub: 'Hub',
    auto: 'Marks from its range', nums: 'Numbers', n: 'Marks', maj: 'Long mark every', ml: 'Long mark length', mw: 'Long mark thickness', nfs: 'Number size',
    nr: 'Number radius', mc: 'Long mark colour', wd: 'Width', ht: 'Height', lw: 'Line', fill: 'Shade under the line', grid: 'Grid lines', ic: 'Icon',
    off: 'Colour when off', rr: 'Corners', dash: 'Dashed', hd: 'Heading as', deg: 'Degree sign after it', pre: 'Its label in front',
    seg: 'Lights, 0 for a smooth fill', gap: 'Gap between lights, °', lims: 'Highest and lowest beside it', at: 'Centred at, °', inv: 'Reads along the bottom',
    fmt: 'Shows', id2: 'Second value', st: 'Style', fl: 'Flash at the shift point' };
  const LABEL_BY = { bar: { rot: 'Angle, °', gap: 'Gap between lights' }, lamp: { r: 'Size', c: 'Colour when on' }, icon: { id: 'Colours from', s: 'Size' }, needle: { r: 'Length' },
    compass: { r: 'Size', c: 'Marks colour', mc: 'North colour' },
    circle: { w: 'Outline, 0 fills it' }, rect: { w: 'Outline, 0 fills it' }, line: { x: 'Start X', y: 'Start Y' },
    ticks: { id: 'Numbers from', l: 'Mark length', w: 'Mark thickness', c: 'Mark colour' },
    mate: { id: 'Left eye', id2: 'Right eye', s: 'Size', c: 'Eyes and mouth' }, tilt: { st: 'Shows', s: 'Size', nums: 'Angle and its name', c: 'Car colour', mc: 'Pointer colour' },
    shift: { n: 'Lights', gap: 'Gap, °' }, timer: { s: 'Size', c: 'Numbers colour', mc: 'Results colour' }, ctext: { s: 'Text' } };
  const ENUM = {
    fw: [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Heavy']],
    ff: [['c', 'Condensed'], ['b', 'Standard']],
    a: [['middle', 'Centre'], ['start', 'Left'], ['end', 'Right']],
    cap: [['round', 'Round'], ['butt', 'Square']],
    what: [['lab', 'Short label'], ['unit', 'Unit'], ['ku', 'Unit, ×1000 when large'], ['name', 'Full name'], ['min', 'Lowest'], ['max', 'Highest']],
    hd: [['no', 'Number'], ['deg', 'Degrees'], ['card', 'Compass point'], ['both', 'Point and degrees']],
    fmt: [['hm', 'Time, 24-hour'], ['hm12', 'Time, 12-hour'], ['hms', 'Time with seconds'], ['ampm', 'AM or PM'], ['date', 'Day and date'], ['dm', 'Date'], ['day', 'Day of the week']],
    when: [['always', 'Always'], ['on', 'While a value is on'], ['off', 'While a value is off'], ['warn', 'At a value’s warning level'], ['alarm', 'At a value’s alarm level']]
  };
  const ENUM_BY = { compass: { st: [['ring', 'Ring round the edge'], ['ball', 'Floating ball']] }, tilt: { st: [['pitch', 'Pitch, from the side'], ['roll', 'Roll, from behind']] } };
  const WHEN_SHORT = { on: 'while on', off: 'while off', warn: 'at warning', alarm: 'in alarm' };
  const ICON_NAMES = { none: 'No icon', temp: 'Temperature', fuel: 'Fuel', battery: 'Battery', drop: 'Oil', turbo: 'Turbo', engine: 'Engine', warn: 'Warning',
    speed: 'Speed', mountain: 'Hills', clock: 'Clock', bolt: 'Charge', fan: 'Fan', flag: 'Flag', gear: 'Gear', leaf: 'Eco', snow: 'Cold', car: 'Car' };
  const ROLE = { fg: 'Main', dim: 'Soft', faint: 'Faint', acc: 'Accent', warn: 'Warning', alarm: 'Alarm', cold: 'Cold', go: 'Good', bg: 'Background' };
  const STEP = { o: 0.05, w: 0.5, mw: 0.5, lw: 0.5, ls: 0.5 }, STEP_BY = { mate: { s: 0.1 }, tilt: { s: 0.1 }, timer: { s: 0.1 }, shift: { gap: 0.1 } };
  const NEW_PART = { value: { y: 250 }, label: { y: 160 }, text: { y: 330 }, ctext: {}, clock: {}, ticks: { auto: true, nums: true }, lamp: { y: 100, ic: 'warn' }, icon: { y: 120 }, circle: { r: 40 } };
  // What grows when a part is resized from a corner (positions scale too, about the opposite corner)
  const SIZE_KEYS = { value: ['fs', 'ls'], label: ['fs', 'ls'], text: ['fs', 'ls'], ctext: ['fs', 'r', 'ls'], clock: ['fs', 'ls'], arc: ['r', 'w'], bar: ['l', 'w'],
    needle: ['r', 'tail', 'hub', 'w'], ticks: ['r', 'l', 'ml', 'w', 'mw', 'nfs', 'nr'], graph: ['wd', 'ht', 'lw'], lamp: ['r'], icon: ['s'], compass: ['r'],
    circle: ['r', 'w'], rect: ['wd', 'ht', 'rr', 'w'], mate: ['s'], tilt: ['s'], shift: ['r', 'w'], timer: ['s'] };
  const ROUND = { arc: 1, needle: 1, ticks: 1, shift: 1 };   // parts drawn round a centre, with a handle at each end

  const stage = $('dzStage'), dzFace = $('dzFace'), dzOver = $('dzOver'), canvasBox = $('edCanvas'), typer = $('edType');
  let selSet = [], sel = -1, drag = null, commitT = 0, lastKey = '', lastAt = 0, zoom = 1, partClip = null, pasteN = 0, layoutDirty = false;
  let viewKey = '', viewFace = null, marquee = null;
  const undoS = [], redoS = [], guides = [];
  const isCustom = () => face.template === 'custom';
  const els = () => face.els || (face.els = []);
  // A layout as the parts that draw it, worked out again only when the layout or its values change
  function parted() {
    const k = JSON.stringify([face.template, face.slots, face.shift, face.lightsFrom]);
    if (k !== viewKey) { viewKey = k; viewFace = FACE.toParts(face); }
    return viewFace;
  }
  // The face as parts: your design, or the layout's
  const vels = () => (isCustom() ? els() : parted().els);
  const view = () => (isCustom() ? face : Object.assign({}, face, { template: 'custom', els: parted().els, slots: parted().slots }));
  const spec = (e) => EL[e.t] || {};
  const get = (e, k) => (e[k] != null ? e[k] : spec(e)[k] ? dflt(spec(e)[k]) : null);
  const clampK = (e, k, v) => { const s = spec(e)[k]; return s && s[0] === 'n' ? Math.round(Math.max(s[1], Math.min(s[2], v)) * 10) / 10 : v; };
  function glyph(t, path) {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'g'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = path != null ? path : GLYPH[t] || '';
    return s;
  }

  // Undo keeps whole designs, the layout with them (colours have their own Undo); edits to one setting within a
  // moment count as one step
  const snapshot = () => JSON.stringify({ template: face.template, slots: face.slots || [], els: isCustom() ? els() : null, shift: face.shift || null, lightsFrom: face.lightsFrom || null, desk: !!face.desk });
  function remember(key) {
    const now = Date.now();
    if (key && key === lastKey && now - lastAt < 1500) { lastAt = now; return; }
    lastKey = key || ''; lastAt = now;
    undoS.push(snapshot()); if (undoS.length > 100) undoS.shift();
    redoS.length = 0;
    edTools();
  }
  // Before a part changes: keep an undo step, and turn a layout into its parts
  function edit(key) {
    remember(key);
    if (isCustom()) return;
    face = FACE.toParts(face);
    viewKey = '';
    layoutDirty = true;
  }
  function restore(s) {
    const o = JSON.parse(s);
    face = Object.assign({}, face, { template: o.template, slots: o.slots || [] });
    if (o.els) face.els = o.els; else delete face.els;
    if (o.shift) face.shift = o.shift; else delete face.shift;
    if (o.lightsFrom) face.lightsFrom = o.lightsFrom; else delete face.lightsFrom;
    if (o.desk) face.desk = true; else delete face.desk;
    lastKey = ''; layoutDirty = true; viewKey = '';
    commit();
  }
  function undo() { if (!undoS.length) return; typer.hidden = true; redoS.push(snapshot()); restore(undoS.pop()); }
  function redo() { if (!redoS.length) return; typer.hidden = true; undoS.push(snapshot()); restore(redoS.pop()); }
  function resetDesign() { selSet = []; sel = -1; drag = null; undoS.length = 0; redoS.length = 0; lastKey = ''; viewKey = ''; clearTimeout(commitT); commitT = 0; typer.hidden = true; }
  function commit() {
    clearTimeout(commitT); commitT = 0;
    face = F.cleanFace(face);
    const lay = layoutDirty;
    layoutDirty = false;
    changed(lay);
  }
  function commitSoon() { clearTimeout(commitT); commitT = setTimeout(commit, 450); }

  // ----- Selection -----
  function select(list, primary) {
    if (commitT) commit();
    selSet = uniq(list.map(String)).map(Number).filter((i) => i >= 0).sort((a, b) => a - b);
    sel = primary != null && selSet.indexOf(primary) >= 0 ? primary : selSet.length ? selSet[selSet.length - 1] : -1;
    designSide();
    drawOverlay();
  }
  const selectAll = () => select(vels().map((e, i) => i).filter((i) => !vels()[i].hid && !vels()[i].lk));
  function designSide() {
    const n = vels().length;
    selSet = selSet.filter((i) => i < n);
    if (selSet.indexOf(sel) < 0) sel = selSet.length ? selSet[selSet.length - 1] : -1;
    stage.classList.toggle('has-sel', selSet.length > 0);
    renderLayers(); buildInspector(); edTools();
  }
  function edTools() {
    const n = vels().length, has = selSet.length > 0, full = n >= F.MAX_ELS;
    $('edUndo').disabled = !undoS.length; $('edRedo').disabled = !redoS.length;
    $('edDup').disabled = !has || n + selSet.length > F.MAX_ELS; $('edDel').disabled = !has;
    $('edFwd').disabled = !has || selSet[selSet.length - 1] >= n - 1; $('edBack').disabled = !has || selSet[0] <= 0;
    $('edAlignBtn').disabled = !has;
    document.querySelectorAll('#edAdd button').forEach((b) => { b.disabled = full; });
    $('edZoom').textContent = Math.round(zoom * 100) + '%';
    $('edZoomOut').disabled = zoom <= 1; $('edZoomIn').disabled = zoom >= 3;
    document.querySelectorAll('#edAlign button').forEach((b) => { const need = +b.getAttribute('data-need'); b.disabled = selSet.length < need; });
  }

  // ----- The canvas: the face itself, drawn as the pod draws it, with boxes and handles over the selection -----
  function paintDesign() {
    if ($('p-face').hidden) return;
    const f = composed(view()), T = timed(face), now = performance.now();
    dzFace.innerHTML = FACE.render(f, T ? faceSig(face, now) : sig, hist, reduced ? 10 : T ? Math.floor(now / 60) : tick, { tag: true });
    drawOverlay();
  }
  function bboxOf(i) {
    const g = dzFace.querySelector('[data-i="' + i + '"]');
    if (!g) return null;
    try { const b = g.getBBox(); return b.width || b.height ? { x: b.x, y: b.y, width: b.width, height: b.height } : null; } catch (e) { return null; }
  }
  function unionBox(bs) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    bs.forEach((b) => { if (!b) return; x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height); });
    return x0 === Infinity ? null : { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
  }
  const ups = () => 466 / Math.max(1, stage.getBoundingClientRect().width);   // face units for one screen pixel
  function handles(e) {                                        // where a lone part's special handles sit
    const out = [], g = (k) => get(e, k);
    if (e.t === 'line') { out.push(['la', g('x'), g('y')], ['lb', g('x2'), g('y2')]); return out; }
    const rad = (a, r) => [g('x') + r * Math.cos(a * Math.PI / 180), g('y') + r * Math.sin(a * Math.PI / 180)];
    if (ROUND[e.t]) { const r = g('r'); out.push(['as'].concat(rad(g('a0'), r)), ['ae'].concat(rad(g('a0') + g('sw'), r))); }
    if (e.t === 'ctext') out.push(['at'].concat(rad(g('at'), g('r'))));
    return out;
  }
  function drawOverlay() {
    const a = vels(), u = ups(), n1 = (v) => Math.round(v * 10) / 10, pad = 5 * u;
    let s = '';
    const rect = (b, cls) => '<rect class="' + cls + '" x="' + n1(b.x - pad) + '" y="' + n1(b.y - pad) + '" width="' + n1(b.width + 2 * pad) + '" height="' + n1(b.height + 2 * pad) + '" rx="' + n1(4 * u) + '"/>';
    const dot = (x, y, k, cls) => '<circle class="hdl' + (cls ? ' ' + cls : '') + '" cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(5.5 * u) + '"/><circle class="hit ' + (cls || 'corner-' + k) + '" data-h="' + k + '" cx="' + n1(x) + '" cy="' + n1(y) + '" r="' + n1(15 * u) + '"/>';
    const boxes = selSet.map(bboxOf), locked = selSet.every((i) => a[i] && a[i].lk);
    selSet.forEach((i, j) => {
      const e = a[i];
      if (!e) return;
      if (boxes[j]) s += rect(boxes[j], 'box' + (e.lk ? ' locked' : '') + (selSet.length > 1 ? ' multi' : ''));
      else { const x = get(e, 'x'), y = get(e, 'y'), c = 12 * u; s += '<path class="cross" d="M' + n1(x - c) + ' ' + n1(y) + ' h' + n1(2 * c) + ' M' + n1(x) + ' ' + n1(y - c) + ' v' + n1(2 * c) + '"/>'; }
    });
    const G = unionBox(boxes), one = selSet.length === 1 ? a[sel] : null;
    if (G && !locked && !(one && one.t === 'line')) {
      if (selSet.length > 1) s += rect(G, 'group');
      [['tl', G.x, G.y], ['tr', G.x + G.width, G.y], ['bl', G.x, G.y + G.height], ['br', G.x + G.width, G.y + G.height]].forEach((c) => {
        s += dot(c[1] + (c[0].charAt(1) === 'l' ? -pad : pad), c[2] + (c[0].charAt(0) === 't' ? -pad : pad), c[0]);
      });
    }
    if (one && !one.lk) handles(one).forEach((hd) => { s += dot(hd[1], hd[2], hd[0], 'end'); });
    guides.forEach((gd) => { s += gd.axis === 'x' ? '<line class="guide" x1="' + n1(gd.v) + '" y1="-40" x2="' + n1(gd.v) + '" y2="506"/>' : '<line class="guide" x1="-40" y1="' + n1(gd.v) + '" x2="506" y2="' + n1(gd.v) + '"/>'; });
    if (marquee) s += '<rect class="marquee" x="' + n1(Math.min(marquee.x0, marquee.x1)) + '" y="' + n1(Math.min(marquee.y0, marquee.y1)) + '" width="' + n1(Math.abs(marquee.x1 - marquee.x0)) + '" height="' + n1(Math.abs(marquee.y1 - marquee.y0)) + '"/>';
    dzOver.innerHTML = s;
  }
  const toFace = (ev) => { const r = stage.getBoundingClientRect(); return { x: (ev.clientX - r.left) * 466 / r.width, y: (ev.clientY - r.top) * 466 / r.height }; };
  // The parts under the pointer, topmost first; locked parts let the pointer through
  function partsAt(ev) {
    const a = vels(), out = [];
    document.elementsFromPoint(ev.clientX, ev.clientY).forEach((n) => {
      const g = n.closest ? n.closest('[data-i]') : null, i = g && dzFace.contains(g) ? +g.getAttribute('data-i') : -1;
      if (i >= 0 && a[i] && !a[i].lk && out.indexOf(i) < 0) out.push(i);
    });
    return out;
  }
  // The part a click picks: the topmost it touches (Alt-click on the selected one picks the one underneath), else the
  // nearest within a few pixels, as thin lines and the rims of arcs are hard to hit. Empty face starts a selection box.
  function hitTest(ev) {
    const a = vels(), under = partsAt(ev), pick = (n) => {
      const g = n && n.closest ? n.closest('[data-i]') : null;
      if (!g || !dzFace.contains(g)) return -1;
      const i = +g.getAttribute('data-i');
      return a[i] && !a[i].lk ? i : -1;
    };
    if (under.length) return ev.altKey && selSet.length === 1 && under.indexOf(sel) >= 0 ? under[(under.indexOf(sel) + 1) % under.length] : under[0];
    for (let r = 3; r <= 9; r += 3) {
      for (let k = 0; k < 8; k++) {
        const i = pick(document.elementFromPoint(ev.clientX + r * Math.cos(k * Math.PI / 4), ev.clientY + r * Math.sin(k * Math.PI / 4)));
        if (i >= 0) return i;
      }
    }
    return -1;
  }
  // Smart guides: the moving parts' edges and middles snap to the face's centre and to the other parts'
  function snapTargets(skip) {
    const t = { x: [233], y: [233] };
    vels().forEach((e, i) => {
      if (skip.indexOf(i) >= 0 || e.hid) return;
      const b = bboxOf(i);
      if (!b) return;
      t.x.push(b.x, b.x + b.width / 2, b.x + b.width); t.y.push(b.y, b.y + b.height / 2, b.y + b.height);
    });
    return t;
  }
  function snapAxis(vals, targets, tol) {
    let best = null;
    vals.forEach((v) => targets.forEach((tv) => { const d = tv - v; if (Math.abs(d) <= tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d: d, v: tv }; }));
    return best;
  }
  const q = (v) => (zoom >= 1.5 ? Math.round(v * 2) / 2 : Math.round(v));   // finer steps when zoomed in
  // Move a part from where it was: a drag lands on whole steps, a nudge or an alignment moves it exactly
  function moveBy(e, e0, dx, dy, exact) {
    const r = exact ? (v) => v : q;
    e.x = clampK(e, 'x', r(get(e0, 'x') + dx)); e.y = clampK(e, 'y', r(get(e0, 'y') + dy));
    if (e.t === 'line') { e.x2 = clampK(e, 'x2', r(get(e0, 'x2') + dx)); e.y2 = clampK(e, 'y2', r(get(e0, 'y2') + dy)); }
  }
  // Scale a part about a point: kx and ky apart for boxes and graphs, else the same both ways
  function scalePart(e, e0, an, kx, ky) {
    const g0 = (k) => get(e0, k), uni = Math.sqrt(Math.abs(kx * ky));
    e.x = clampK(e, 'x', an.x + (g0('x') - an.x) * kx); e.y = clampK(e, 'y', an.y + (g0('y') - an.y) * ky);
    if (e.t === 'line') { e.x2 = clampK(e, 'x2', an.x + (g0('x2') - an.x) * kx); e.y2 = clampK(e, 'y2', an.y + (g0('y2') - an.y) * ky); return; }
    if ((e.t === 'rect' || e.t === 'graph') && kx !== ky) {
      e.wd = clampK(e, 'wd', g0('wd') * Math.abs(kx)); e.ht = clampK(e, 'ht', g0('ht') * Math.abs(ky));
      return;
    }
    (SIZE_KEYS[e.t] || []).forEach((k) => { const v = g0(k); if (v) e[k] = clampK(e, k, v * uni); });
  }
  const unwrap = (a, ref) => a + 360 * Math.round((ref - a) / 360);
  stage.addEventListener('pointerdown', (ev) => {
    if ((ev.pointerType === 'mouse' && ev.button !== 0) || ev.target === typer) return;
    if (commitT) commit();
    typerDone(true);
    const p = toFace(ev), hk = ev.target.closest ? ev.target.closest('[data-h]') : null, add = ev.shiftKey || ev.ctrlKey || ev.metaKey || several;
    const a = vels();
    if (hk && selSet.length) {
      const k = hk.getAttribute('data-h'), boxes = selSet.map(bboxOf), G = unionBox(boxes), e = a[sel];
      drag = { kind: k, p0: p, e0: selSet.map((i) => clone(a[i])), G0: G, moved: false,
        ang: k === 'as' ? get(e, 'a0') : k === 'ae' ? get(e, 'a0') + get(e, 'sw') : k === 'at' ? get(e, 'at') : 0 };
    } else {
      const i = hitTest(ev);
      if (i < 0) {
        if (!add) select([]);
        if (ev.pointerType === 'touch') return;               // a finger on empty face scrolls the page
        marquee = { x0: p.x, y0: p.y, x1: p.x, y1: p.y };
        drag = { kind: 'marquee', base: add ? selSet.slice() : [], moved: false, p0: p };
      } else if (add) { select(selSet.indexOf(i) >= 0 ? selSet.filter((x) => x !== i) : selSet.concat(i), i); return; }
      else {
        const had = selSet.indexOf(i) >= 0;
        if (!had) select([i], i); else { sel = i; buildInspector(); renderLayers(); }
        if (ev.pointerType === 'touch' && !had) return;         // a first tap only selects, so a finger can still scroll the page
        const mv = selSet.filter((j) => !a[j].lk);
        if (!mv.length) return;
        drag = { kind: 'move', p0: p, idx: mv, e0: mv.map((j) => clone(a[j])), G0: unionBox(mv.map(bboxOf)), targets: snapTargets(mv), moved: false,
          hit: i, inGroup: had && selSet.length > 1, retap: had && ev.pointerType === 'touch' };   // a click without a drag on one of several picks just that one
      }
    }
    drag.id = ev.pointerId;
    try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* the drag still works without capture */ }
  });
  stage.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const p = toFace(ev), u = ups();
    let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
    if (drag.kind === 'marquee') {
      marquee.x1 = p.x; marquee.y1 = p.y;
      const x0 = Math.min(marquee.x0, p.x), x1 = Math.max(marquee.x0, p.x), y0 = Math.min(marquee.y0, p.y), y1 = Math.max(marquee.y0, p.y);
      const inside = vels().map((e, i) => i).filter((i) => { const e = vels()[i], b = bboxOf(i); return b && !e.lk && b.x < x1 && b.x + b.width > x0 && b.y < y1 && b.y + b.height > y0; });
      selSet = uniq(drag.base.concat(inside).map(String)).map(Number).sort((m, n) => m - n);
      sel = selSet.length ? selSet[selSet.length - 1] : -1;
      drawOverlay();
      return;
    }
    if (!drag.moved) { if (Math.hypot(dx, dy) < 3 * u) return; drag.moved = true; edit(); }
    const a = els();
    guides.length = 0;
    if (drag.kind === 'move') {
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      if (!ev.altKey && drag.G0) {                             // Alt moves freely
        const G = drag.G0, tol = 6 * u;
        const sx = snapAxis([G.x + dx, G.x + G.width / 2 + dx, G.x + G.width + dx], drag.targets.x, tol);
        const sy = snapAxis([G.y + dy, G.y + G.height / 2 + dy, G.y + G.height + dy], drag.targets.y, tol);
        if (sx) { dx += sx.d; guides.push({ axis: 'x', v: sx.v }); }
        if (sy) { dy += sy.d; guides.push({ axis: 'y', v: sy.v }); }
      }
      drag.idx.forEach((j, k) => moveBy(a[j], drag.e0[k], dx, dy));
    } else if (drag.kind === 'la' || drag.kind === 'lb') {
      const e = a[sel], kx = drag.kind === 'la' ? 'x' : 'x2', ky = drag.kind === 'la' ? 'y' : 'y2';
      let x = p.x, y = p.y;
      if (Math.abs(x - 233) < 6 * u) { x = 233; guides.push({ axis: 'x', v: 233 }); }
      if (Math.abs(y - 233) < 6 * u) { y = 233; guides.push({ axis: 'y', v: 233 }); }
      e[kx] = clampK(e, kx, q(x)); e[ky] = clampK(e, ky, q(y));
    } else if (drag.kind === 'as' || drag.kind === 'ae' || drag.kind === 'at') {
      // An end of an arc, a scale, a needle's sweep or the shift lights, or where curved text sits: the angle follows
      // the pointer round without jumping at a full turn; Shift snaps it to 15°
      const e = a[sel], e0 = drag.e0[0];
      drag.ang = unwrap(Math.atan2(p.y - get(e0, 'y'), p.x - get(e0, 'x')) * 180 / Math.PI, drag.ang);
      const ang = ev.shiftKey ? Math.round(drag.ang / 15) * 15 : Math.round(drag.ang);
      if (drag.kind === 'at') e.at = clampK(e, 'at', ((ang % 360) + 540) % 360 - 180);
      else if (drag.kind === 'as') { const end = get(e0, 'a0') + get(e0, 'sw'); e.a0 = clampK(e, 'a0', ang); e.sw = clampK(e, 'sw', end - ang); }
      else e.sw = clampK(e, 'sw', ang - get(e0, 'a0'));
    } else if (drag.G0) {                                      // a corner: scale about the opposite one
      const G = drag.G0, k = drag.kind, an = { x: k.charAt(1) === 'l' ? G.x + G.width : G.x, y: k.charAt(0) === 't' ? G.y + G.height : G.y };
      const c0 = { x: k.charAt(1) === 'l' ? G.x : G.x + G.width, y: k.charAt(0) === 't' ? G.y : G.y + G.height };
      let kx = (p.x - an.x) / ((c0.x - an.x) || 1), ky = (p.y - an.y) / ((c0.y - an.y) || 1);
      const lone = selSet.length === 1 ? drag.e0[0] : null, free = lone && (lone.t === 'rect' || lone.t === 'graph') && !get(lone, 'rot') && !ev.shiftKey;
      if (!free) { const vx = c0.x - an.x, vy = c0.y - an.y; kx = ky = ((p.x - an.x) * vx + (p.y - an.y) * vy) / ((vx * vx + vy * vy) || 1); }
      kx = Math.max(0.05, kx); ky = Math.max(0.05, ky);
      selSet.forEach((j, n) => { if (!drag.e0[n].lk) scalePart(a[j], drag.e0[n], an, kx, ky); });
    }
    paintDesign();
    fillInspector();
  });
  const endDrag = (ev) => {
    if (!drag || (ev && ev.pointerId !== drag.id)) return;
    const d = drag;
    drag = null; guides.length = 0;
    if (d.kind === 'marquee') { marquee = null; select(selSet, sel); return; }
    if (d.moved) commit();
    else if (d.inGroup) select([d.hit], d.hit);
    else if (d.retap) typeInto(d.hit);                         // on a phone, tapping a picked text types into it
    else drawOverlay();
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  // A double-click types into a text, even one under other parts
  stage.addEventListener('dblclick', (ev) => {
    const t = partsAt(ev).filter((i) => vels()[i].t === 'text' || vels()[i].t === 'ctext'), i = t.length ? t[0] : hitTest(ev);
    if (i >= 0) { select([i], i); typeInto(i); }
  });
  stage.addEventListener('wheel', (ev) => {
    if (!(ev.ctrlKey || ev.metaKey)) return;                   // Ctrl and the wheel zoom the canvas, as in drawing apps
    ev.preventDefault();
    setZoom(zoom * (ev.deltaY < 0 ? 1.25 : 0.8), ev);
  }, { passive: false });
  function setZoom(z, at) {
    const old = zoom, r = canvasBox.getBoundingClientRect();
    zoom = Math.max(1, Math.min(3, Math.round(z * 4) / 4));
    if (zoom === old) return;
    const ax = at ? at.clientX - r.left : r.width / 2, ay = at ? at.clientY - r.top : r.height / 2;
    const fx = (canvasBox.scrollLeft + ax) / old, fy = (canvasBox.scrollTop + ay) / old;
    stage.style.width = zoom * 100 + '%';
    canvasBox.scrollLeft = fx * zoom - ax; canvasBox.scrollTop = fy * zoom - ay;
    edTools(); drawOverlay();
  }
  $('edZoomIn').addEventListener('click', () => setZoom(zoom + 0.5));
  if (window.matchMedia && matchMedia('(pointer: coarse)').matches) {
    $('dzHelp').textContent = 'Tap a part to pick it, then drag it, or drag a corner to resize it. Tap a picked text to type into it. Turn on Pick several to change more than one part at once.';
  }
  // Pick several: taps and clicks add parts to the selection or take them out, as Shift does (phones have no Shift)
  let several = false;
  $('edSeveral').addEventListener('click', () => { several = !several; $('edSeveral').setAttribute('aria-pressed', String(several)); });
  $('edZoomOut').addEventListener('click', () => setZoom(zoom - 0.5));

  // ----- Typing straight onto the face: double-click a text, or press Enter with it selected -----
  function typeInto(i) {
    const e = vels()[i];
    if (!e || (e.t !== 'text' && e.t !== 'ctext') || e.lk) return;
    const b = bboxOf(i) || { x: get(e, 'x') - 60, y: get(e, 'y') - 24, width: 120, height: 30 }, r = stage.getBoundingClientRect(), k = r.width / 466;
    const w = Math.max(140, b.width * k + 24);
    typer.style.left = Math.max(0, (b.x + b.width / 2) * k - w / 2) + 'px';
    typer.style.top = Math.max(0, (b.y + b.height / 2) * k - 20) + 'px';
    typer.style.width = w + 'px';
    typer.maxLength = spec(e).s[1];
    typer.value = get(e, 's');
    typer.dataset.i = i;
    typer.dataset.was = typer.value;
    typer.hidden = false;
    typer.focus(); typer.select();
  }
  // Done typing: keep the text (or put back what was there), on the part being typed into
  function typerDone(keep) {
    if (typer.hidden) return;
    const i = +typer.dataset.i, v = keep ? typer.value.trim() : typer.dataset.was;
    typer.hidden = true;
    setMany([i], 's', v || null);
  }
  typer.addEventListener('input', () => setMany([+typer.dataset.i], 's', typer.value, true));
  typer.addEventListener('keydown', (ev) => {
    ev.stopPropagation();
    if (ev.key !== 'Enter' && ev.key !== 'Escape') return;
    ev.preventDefault();
    typerDone(ev.key === 'Enter');
    stage.focus({ preventScroll: true });
  });
  typer.addEventListener('blur', () => typerDone(true));

  // ----- Keys: on the canvas, and in the parts list -----
  function keys(ev) {
    const mod = ev.ctrlKey || ev.metaKey, k = ev.key;
    if (ev.target && ev.target.matches && ev.target.matches('input, select, textarea')) return;
    if (mod && (k === 'z' || k === 'Z')) { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
    if (mod && (k === 'y' || k === 'Y')) { ev.preventDefault(); redo(); return; }
    if (mod && (k === 'a' || k === 'A')) { ev.preventDefault(); selectAll(); return; }
    if (mod && (k === 'v' || k === 'V')) { ev.preventDefault(); pasteParts(); return; }
    if (!selSet.length) return;
    if (mod && (k === 'c' || k === 'C')) { ev.preventDefault(); copyParts(); return; }
    if (mod && (k === 'x' || k === 'X')) { ev.preventDefault(); copyParts(); delParts(true); return; }
    if (mod && (k === 'd' || k === 'D')) { ev.preventDefault(); dupParts(); return; }
    if (mod && k === ']') { ev.preventDefault(); orderParts(ev.shiftKey ? 'top' : 1); return; }
    if (mod && k === '[') { ev.preventDefault(); orderParts(ev.shiftKey ? 'bottom' : -1); return; }
    if (k === 'Delete' || k === 'Backspace') { ev.preventDefault(); delParts(); return; }
    if (k === 'Escape') { select([]); return; }
    if (k === 'Enter' && ev.currentTarget === stage && selSet.length === 1) { ev.preventDefault(); typeInto(sel); return; }
    const st = ev.shiftKey ? 10 : zoom >= 1.5 ? 0.5 : 1, mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[k];
    if (mv && ev.currentTarget === stage) {
      ev.preventDefault();
      const idx = selSet.filter((i) => !vels()[i].lk);
      if (!idx.length) return;
      edit('nudge' + idx.join('.'));
      const a = els();
      idx.forEach((i) => moveBy(a[i], clone(a[i]), mv[0], mv[1], true));
      paintDesign(); fillInspector(); commitSoon();
    }
  }
  stage.addEventListener('keydown', keys);
  $('dzLayers').addEventListener('keydown', keys);

  // ----- Adding, copying, ordering, aligning and removing parts -----
  const firstValues = () => { const ids = (face.slots || []).filter((id) => { const m = metric(id); return m && !m.kind; }); return ids.length ? ids : onDesk() ? ['cpu', 'gpu'] : ['spd', 'rpm']; };
  function addPart(t) {
    if (vels().length >= F.MAX_ELS) { say('A face holds up to ' + F.MAX_ELS + ' parts.', 'bad'); return; }
    edit();
    const e = Object.assign({ t: t }, NEW_PART[t] || {}), v = firstValues();
    if (EL[t].id) e.id = v[0];                                 // a scale numbered from it, an icon coloured by it
    if (t === 'mate') e.id2 = v[1] || v[0];
    els().push(e);
    selSet = [els().length - 1]; sel = selSet[0];
    $('edAdd').hidden = true; $('edAddBtn').setAttribute('aria-expanded', 'false');
    commit();
    stage.focus({ preventScroll: true });
  }
  function copyParts() {
    partClip = selSet.map((i) => clone(vels()[i]));
    pasteN = 0;
    store.set('clip', partClip);
    say(partClip.length === 1 ? 'Copied the ' + PART[partClip[0].t].toLowerCase() + '.' : 'Copied ' + partClip.length + ' parts.');
  }
  function placeCopies(list, off) {
    return list.map((e) => {
      const c = clone(e);
      delete c.lk; delete c.hid;
      c.x = get(e, 'x') + off; c.y = get(e, 'y') + off;
      if (e.t === 'line') { c.x2 = get(e, 'x2') + off; c.y2 = get(e, 'y2') + off; }
      return c;
    });
  }
  function pasteParts() {
    const c = partClip || store.get('clip', null);
    if (!Array.isArray(c) || !c.length) return;
    if (vels().length + c.length > F.MAX_ELS) { say('A face holds up to ' + F.MAX_ELS + ' parts.', 'bad'); return; }
    edit();
    pasteN++;
    const a = els(), start = a.length;
    placeCopies(c, 14 * pasteN).forEach((e) => a.push(e));
    selSet = a.map((e, i) => i).filter((i) => i >= start); sel = selSet[selSet.length - 1];
    commit();
  }
  function dupParts() {
    if (!selSet.length || vels().length + selSet.length > F.MAX_ELS) return;
    edit();
    const a = els(), top = selSet[selSet.length - 1], copies = placeCopies(selSet.map((i) => a[i]), 14);
    a.splice.apply(a, [top + 1, 0].concat(copies));
    selSet = copies.map((c, n) => top + 1 + n); sel = selSet[selSet.length - 1];
    commit();
  }
  // Forward (1) or back (-1) one step, or all the way to the top or the bottom, keeping the selection's own order
  function orderParts(d) {
    if (!selSet.length) return;
    edit();
    const a = els(), picked = selSet.map((i) => a[i]);
    if (d === 'top' || d === 'bottom') {
      const rest = a.filter((e, i) => selSet.indexOf(i) < 0);
      face.els = d === 'top' ? rest.concat(picked) : picked.concat(rest);
    } else {
      const order = d > 0 ? selSet.slice().reverse() : selSet.slice();
      order.forEach((i) => { const j = i + d; if (j < 0 || j >= a.length || selSet.indexOf(j) >= 0) return; const t = a[i]; a[i] = a[j]; a[j] = t; });
    }
    selSet = picked.map((e) => face.els.indexOf(e)).sort((m, n) => m - n); sel = selSet[selSet.length - 1];
    commit();
  }
  function delParts(cut) {
    if (!selSet.length) return;
    edit();
    const n = selSet.length, first = els()[selSet[0]];
    face.els = els().filter((e, i) => selSet.indexOf(i) < 0);
    selSet = []; sel = -1;
    commit();
    say((cut ? 'Cut ' : 'Deleted ') + (n === 1 ? 'the ' + PART[first.t].toLowerCase() : n + ' parts') + '.', '', { label: 'Undo', fn: undo });
    stage.focus({ preventScroll: true });
  }
  // Align: one part on the face's centre lines; several to each other; three or more spaced evenly
  const ALIGNS = [['left', 'Align left edges', 2], ['hcentre', 'Centre across', 1], ['right', 'Align right edges', 2], ['top', 'Align tops', 2],
    ['vcentre', 'Centre up and down', 1], ['bottom', 'Align bottoms', 2], ['hdist', 'Space evenly across', 3], ['vdist', 'Space evenly up and down', 3]];
  function alignParts(how) {
    const idx = selSet.filter((i) => !vels()[i].lk), bs = idx.map(bboxOf);
    if (!idx.length || bs.some((b) => !b)) return;
    const G = idx.length === 1 ? { x: 0, y: 0, width: 466, height: 466 } : unionBox(bs);
    edit();
    const a = els(), order = idx.map((i, n) => n);
    const moveTo = (n, dx, dy) => moveBy(a[idx[n]], clone(a[idx[n]]), dx, dy, true);
    if (how === 'hdist' || how === 'vdist') {
      const hz = how === 'hdist', c = (b) => (hz ? b.x + b.width / 2 : b.y + b.height / 2);
      order.sort((m, n) => c(bs[m]) - c(bs[n]));
      const c0 = c(bs[order[0]]), c1 = c(bs[order[order.length - 1]]);
      order.forEach((n, k) => { const d = c0 + (c1 - c0) * k / (order.length - 1) - c(bs[n]); moveTo(n, hz ? d : 0, hz ? 0 : d); });
    } else {
      bs.forEach((b, n) => {
        const dx = how === 'left' ? G.x - b.x : how === 'right' ? G.x + G.width - b.x - b.width : how === 'hcentre' ? G.x + G.width / 2 - b.x - b.width / 2 : 0;
        const dy = how === 'top' ? G.y - b.y : how === 'bottom' ? G.y + G.height - b.y - b.height : how === 'vcentre' ? G.y + G.height / 2 - b.y - b.height / 2 : 0;
        moveTo(n, dx, dy);
      });
    }
    commit();
  }
  // The toolbar
  ADD.forEach((grp) => {
    const row = h('div', { class: 'ed-addrow' });
    grp[1].forEach((t) => row.append(h('button', { type: 'button', 'data-t': t, onclick: () => addPart(t) }, [glyph(t), h('span', { text: PART[t] })])));
    $('edAdd').append(h('div', { class: 'ed-addgrp', role: 'group', 'aria-label': grp[0] }, [h('h4', { text: grp[0] }), row]));
  });
  ALIGNS.forEach((x) => $('edAlign').append(h('button', { type: 'button', 'data-need': x[2], title: x[1], 'aria-label': x[1], onclick: () => { alignParts(x[0]); closeMenus(); } }, [glyph(null, UI[x[0]])])));
  const MENUS = [['edAdd', 'edAddBtn'], ['edAlign', 'edAlignBtn']];
  function closeMenus(but) { MENUS.forEach((x) => { if (x[0] === but) return; $(x[0]).hidden = true; $(x[1]).setAttribute('aria-expanded', 'false'); }); }
  function toggleMenu(btn, box) {
    const open = box.hidden;
    closeMenus(box.id);
    box.hidden = !open; btn.setAttribute('aria-expanded', String(open));
    if (open) { const f = box.querySelector('button:not(:disabled)'); if (f) f.focus(); }
  }
  $('edAddBtn').addEventListener('click', () => toggleMenu($('edAddBtn'), $('edAdd')));
  $('edAlignBtn').addEventListener('click', () => toggleMenu($('edAlignBtn'), $('edAlign')));
  MENUS.forEach((x) => $(x[0]).addEventListener('keydown', (ev) => { if (ev.key === 'Escape') { closeMenus(); $(x[1]).focus(); } }));
  document.addEventListener('pointerdown', (ev) => {               // a click anywhere else closes an open menu
    MENUS.forEach((x) => { if (!$(x[0]).hidden && !$(x[0]).contains(ev.target) && !$(x[1]).contains(ev.target)) { $(x[0]).hidden = true; $(x[1]).setAttribute('aria-expanded', 'false'); } });
  });
  [['edAddBtn', UI.add], ['edUndo', UI.undo], ['edRedo', UI.redo], ['edDup', UI.dup], ['edDel', UI.del], ['edAlignBtn', UI.align], ['edFwd', UI.fwd], ['edBack', UI.back],
    ['edZoomOut', UI.minus], ['edZoomIn', UI.add]].forEach((x) => $(x[0]).prepend(glyph(null, x[1])));
  $('edUndo').addEventListener('click', undo);
  $('edRedo').addEventListener('click', redo);
  $('edDup').addEventListener('click', dupParts);
  $('edDel').addEventListener('click', () => delParts());
  $('edFwd').addEventListener('click', () => orderParts(1));
  $('edBack').addEventListener('click', () => orderParts(-1));

  // ----- The parts list, top first: pick (Shift or Ctrl adds), hide, lock, drag to reorder -----
  function partDetail(e) {
    const g = (k) => get(e, k);
    let d;
    switch (e.t) {
      case 'text': case 'ctext': d = '“' + g('s') + '”'; break;
      case 'label': d = nameOf(g('id')) + ', ' + (ENUM.what.find((w) => w[0] === g('what')) || ['', ''])[1].toLowerCase(); break;
      case 'value': d = nameOf(g('id')) + (g('id') === 'hdg' && g('hd') !== 'no' ? ', ' + (ENUM.hd.find((w) => w[0] === g('hd')) || ['', ''])[1].toLowerCase() : ''); break;
      case 'clock': d = (ENUM.fmt.find((w) => w[0] === g('fmt')) || ['', ''])[1]; break;
      case 'icon': d = ICON_NAMES[g('ic')] + (g('id') ? ', ' + nameOf(g('id')) : ''); break;
      case 'ticks': d = g('id') ? nameOf(g('id')) : g('n') + ' marks'; break;
      case 'compass': d = g('st') === 'ball' ? 'Floating ball' : 'Ring round the edge'; break;
      case 'circle': d = 'Radius ' + g('r'); break;
      case 'rect': d = g('wd') + ' × ' + g('ht'); break;
      case 'line': d = 'Length ' + Math.round(Math.hypot(g('x2') - g('x'), g('y2') - g('y'))); break;
      case 'mate': d = nameOf(g('id')) + ' and ' + nameOf(g('id2')); break;
      case 'tilt': d = g('st') === 'roll' ? 'Roll' : 'Pitch'; break;
      case 'shift': d = g('n') + ' lights'; break;
      case 'timer': d = '0–100 and ¼ mile'; break;
      default: d = nameOf(g('id'));
    }
    return e.when ? d + ', ' + WHEN_SHORT[e.when] : d;
  }
  function pickLayer(i, ev) {
    if (several || (ev && (ev.shiftKey || ev.ctrlKey || ev.metaKey))) select(selSet.indexOf(i) >= 0 ? selSet.filter((x) => x !== i) : selSet.concat(i), i);
    else select([i], i);
  }
  function toggleFlag(i, k) {
    edit();
    const e = els()[i];
    if (e[k]) delete e[k]; else e[k] = true;
    if (k === 'hid' && e.hid) { selSet = selSet.filter((x) => x !== i); }
    commit();
  }
  function renderLayers() {
    const ol = $('dzLayers'), a = vels(), act = document.activeElement, had = act && ol.contains(act) ? act.id : '';
    ol.textContent = '';
    $('dzCount').textContent = a.length + (a.length === 1 ? ' part' : ' parts') + (a.length >= F.MAX_ELS ? ', the most a face holds' : '');
    if (!a.length) ol.append(h('li', { class: 'none', text: 'Nothing on the face yet. Add a part to start.' }));
    for (let i = a.length - 1; i >= 0; i--) {
      const e = a[i], on = selSet.indexOf(i) >= 0, nm = PART[e.t];
      ol.append(h('li', { class: 'ly' + (on ? ' on' : '') + (e.hid ? ' is-hid' : '') + (e.lk ? ' is-lk' : ''), 'data-i': i }, [
        h('span', { class: 'grip', title: 'Drag to move it up or down', 'aria-hidden': 'true' }, [glyph(null, UI.grip)]),
        h('button', { type: 'button', class: 'pick', id: 'dzL' + i, 'aria-pressed': String(on), onclick: (ev) => pickLayer(i, ev) },
          [glyph(e.t), h('span', { class: 'n', text: nm }), h('span', { class: 'd', text: partDetail(e) })]),
        h('button', { type: 'button', class: 'ico', id: 'dzH' + i, 'aria-pressed': String(!!e.hid), 'aria-label': 'Hide the ' + nm.toLowerCase(), title: e.hid ? 'Hidden: show it' : 'Hide it', onclick: () => toggleFlag(i, 'hid') }, [glyph(null, e.hid ? UI.eyeOff : UI.eye)]),
        h('button', { type: 'button', class: 'ico', id: 'dzK' + i, 'aria-pressed': String(!!e.lk), 'aria-label': 'Lock the ' + nm.toLowerCase(), title: e.lk ? 'Locked: unlock it' : 'Lock it', onclick: () => toggleFlag(i, 'lk') }, [glyph(null, e.lk ? UI.lock : UI.unlock)])
      ]));
    }
    if (had && $(had)) $(had).focus({ preventScroll: true });
    const on = sel >= 0 ? $('dzL' + sel) : null;
    if (on && !drag) {
      const li = on.parentNode;
      if (li.offsetTop < ol.scrollTop) ol.scrollTop = li.offsetTop;
      else if (li.offsetTop + li.offsetHeight > ol.scrollTop + ol.clientHeight) ol.scrollTop = li.offsetTop + li.offsetHeight - ol.clientHeight;
    }
  }
  // Drag a row by its grip to move the part up or down the stack
  let lyDrag = null;
  $('dzLayers').addEventListener('pointerdown', (ev) => {
    const g = ev.target.closest('.grip');
    if (!g) return;
    ev.preventDefault();
    const li = g.closest('li');
    lyDrag = { from: +li.getAttribute('data-i'), id: ev.pointerId, to: null };
    li.classList.add('lifting');
    try { $('dzLayers').setPointerCapture(ev.pointerId); } catch (e) { /* fine without */ }
  });
  $('dzLayers').addEventListener('pointermove', (ev) => {
    if (!lyDrag || ev.pointerId !== lyDrag.id) return;
    const rows = Array.from($('dzLayers').querySelectorAll('li.ly'));
    rows.forEach((r) => r.classList.remove('drop-above', 'drop-below'));
    let best = null;
    rows.forEach((r) => { const b = r.getBoundingClientRect(); if (ev.clientY >= b.top && ev.clientY < b.bottom) best = { r: r, above: ev.clientY < b.top + b.height / 2 }; });
    if (!best && rows.length) { const b0 = rows[0].getBoundingClientRect(); best = ev.clientY < b0.top ? { r: rows[0], above: true } : { r: rows[rows.length - 1], above: false }; }
    if (!best) return;
    best.r.classList.add(best.above ? 'drop-above' : 'drop-below');
    const j = +best.r.getAttribute('data-i');
    lyDrag.to = best.above ? j + 1 : j;                        // rows run top first, so above a row is after it in the stack
  });
  const lyEnd = (ev) => {
    if (!lyDrag || ev.pointerId !== lyDrag.id) return;
    const d = lyDrag;
    lyDrag = null;
    document.querySelectorAll('#dzLayers li').forEach((r) => r.classList.remove('drop-above', 'drop-below', 'lifting'));
    if (d.to == null) return;
    const to = d.from < d.to ? d.to - 1 : d.to;
    if (to === d.from) return;
    edit();
    const a = els(), e = a.splice(d.from, 1)[0];
    a.splice(to, 0, e);
    selSet = [to]; sel = to;
    commit();
  };
  $('dzLayers').addEventListener('pointerup', lyEnd);
  $('dzLayers').addEventListener('pointercancel', lyEnd);

  // ----- The inspector: the selected part's settings, what several parts share, or the face's own -----
  function setMany(idx, k, v, live) {
    edit('f' + idx.join('.') + k);
    const a = els();
    idx.forEach((i) => { const e = a[i]; if (!e || !spec(e)[k]) return; if (v == null || v === '') delete e[k]; else e[k] = v; });
    if (live) paintDesign(); else commit();
  }
  const setPart = (k, v, live) => setMany([sel], k, v, live);
  function hiddenField(e, k) {
    const g = (x) => get(e, x);
    if (e.t === 'ticks') {
      if ((k === 'auto' || k === 'nums') && !g('id')) return true;
      if ((k === 'n' || k === 'maj') && g('auto') && g('id')) return true;
      if ((k === 'nfs' || k === 'nr') && !(g('nums') && g('id'))) return true;
    }
    if (e.t === 'value') {
      if (k === 'hd' && g('id') !== 'hdg') return true;
      if ((k === 'u' || k === 'deg' || k === 'fit') && g('id') === 'hdg' && g('hd') !== 'no') return true;
    }
    if ((e.t === 'arc' || e.t === 'bar') && k === 'gap' && g('seg') < 2) return true;
    if ((e.t === 'arc' || e.t === 'bar') && k === 'tc' && !g('tr')) return true;
    return e.t === 'icon' && k === 'al' && !g('id');
  }
  function colourField(k, v, label, set) {
    const pal = FACE.palette(face), own = typeof v === 'string' && v.charAt(0) === '#', row = h('div', { class: 'sws' });
    F.COLOURS.concat('bg').forEach((c) => row.append(h('button', { type: 'button', class: 'sw' + (c === 'bg' ? ' bgsw' : ''), style: 'background:' + (c === 'bg' ? face.bg || '#000000' : pal[c]), title: ROLE[c], 'aria-label': ROLE[c], 'aria-pressed': String(v === c), onclick: () => set(c) })));
    const pick = h('input', { type: 'color', id: 'dz-' + k, value: own ? v.toLowerCase() : '#ffffff', 'aria-label': label + ', your own colour' });
    pick.addEventListener('input', () => set(pick.value.toUpperCase(), true));
    pick.addEventListener('change', () => set(pick.value.toUpperCase()));
    row.append(h('label', { class: 'sw own' + (own ? ' on' : ''), title: 'Your own colour', style: own ? 'background:' + v : null }, [pick]));
    return h('div', { class: 'dz-c wide', role: 'group', 'aria-label': label }, [h('span', { text: label }), row]);
  }
  function iconField(e, k, v, label) {
    const row = h('div', { class: 'dz-icons' });
    (e.t === 'lamp' ? ['none'].concat(F.ICONS) : F.ICONS).forEach((ic) => row.append(h('button', { type: 'button', title: ICON_NAMES[ic], 'aria-label': ICON_NAMES[ic], 'aria-pressed': String(v === ic), onclick: () => setPart(k, ic) },
      [glyph(null, ic === 'none' ? '<circle cx="12" cy="12" r="8" opacity=".5"/><path d="M6.5 17.5 L17.5 6.5" opacity=".5"/>' : '<path d="' + (FACE.icons[ic] || '') + '"/>')])));
    return h('div', { class: 'dz-i wide', role: 'group', 'aria-label': label }, [h('span', { text: label }), row]);
  }
  function numField(e, k, label, set) {
    const s = spec(e)[k], v = get(e, k), id = 'dz-' + k, step = (STEP_BY[e.t] && STEP_BY[e.t][k]) || STEP[k] || 1;
    const num = h('input', { type: 'number', id: id, 'data-k': k, min: s[1], max: s[2], step: step, value: v, inputmode: 'decimal' });
    const rng = h('input', { type: 'range', 'data-k': k, min: s[1], max: s[2], step: step, value: v, tabindex: '-1', 'aria-hidden': 'true' });
    num.addEventListener('input', () => { const n = parseFloat(num.value); if (isFinite(n)) { rng.value = n; set(n, true); } });
    num.addEventListener('change', () => { const n = parseFloat(num.value); set(isFinite(n) ? n : null); });
    rng.addEventListener('input', () => { num.value = rng.value; set(+rng.value, true); });
    rng.addEventListener('change', () => set(+rng.value));
    return h('div', { class: 'dz-f' }, [h('label', { for: id, text: label }), num, rng]);
  }
  function field(e, k) {
    const s = spec(e)[k];
    if (!s || hiddenField(e, k)) return null;
    const v = get(e, k), id = 'dz-' + k, label = (LABEL_BY[e.t] && LABEL_BY[e.t][k]) || LABEL[k] || k, set = (x, live) => setPart(k, x, live);
    if (s[0] === 'n') return numField(e, k, label, set);
    if (s[0] === 'b') return h('label', { class: 'dz-k' }, [h('input', { type: 'checkbox', id: id, checked: !!v, onchange: (ev) => setPart(k, ev.target.checked) }), label]);
    if (s[0] === 'c') return colourField(k, v, label, set);
    if (k === 'ic') return iconField(e, k, v, label);
    if (s[0] === 's') {
      const inp = h('input', { type: 'text', id: id, maxlength: s[1], value: v, autocomplete: 'off', spellcheck: 'false' });
      inp.addEventListener('input', () => setPart(k, inp.value, true));
      inp.addEventListener('change', () => setPart(k, inp.value.trim() || null));
      return h('label', { class: 'dz-e wide' }, [h('span', { text: label }), inp]);
    }
    if (s[0] === 'id' || s[0] === 'ido') {
      const menu = h('select', { id: id, onchange: (ev) => setPart(k, ev.target.value || null) });
      valueOptions(menu, v, s[0] === 'ido');
      return h('label', { class: 'dz-e' }, [h('span', { text: label }), menu]);
    }
    const opts = (ENUM_BY[e.t] && ENUM_BY[e.t][k]) || ENUM[k] || s[1].map((x) => [x, String(x)]);
    const menu = h('select', { id: id, onchange: (ev) => { const o = opts.find((x) => String(x[0]) === ev.target.value); setPart(k, o ? o[0] : null); } });
    opts.forEach((o) => menu.append(h('option', { value: String(o[0]), text: o[1], selected: o[0] === v })));
    return h('label', { class: 'dz-e' }, [h('span', { text: label }), menu]);
  }
  // When a part shows: always, or only while a value is on, off, warning or in alarm (a REGEN badge, a cold warning)
  function showsFields(e, idx) {
    // With several parts picked, a setting they don't share shows as Mixed until it's set for all of them
    const all = idx.map((i) => vels()[i]), many = all.length > 1, same = (k, d) => uniq(all.map((x) => String(get(x, k) || d)));
    const whens = same('when', 'always'), w = whens.length === 1 ? whens[0] : '', box = h('div', { class: 'ed-shows wide' });
    const own = all.every((x) => !!(spec(x).id && x.id));
    const whenSel = h('select', { id: 'dz-when', onchange: (ev) => {
      const v = ev.target.value;
      edit();
      idx.forEach((i) => {
        const x = els()[i];
        if (v === 'always') { delete x.when; delete x.wid; return; }
        x.when = v;
        if (!x.wid && !(spec(x).id && x.id)) x.wid = v === 'on' || v === 'off' ? 'regen' : firstValues()[0];
      });
      commit();
    } });
    if (!w) whenSel.append(h('option', { value: '', text: 'Mixed', selected: true, disabled: true }));
    ENUM.when.forEach((o) => whenSel.append(h('option', { value: o[0], text: o[1], selected: o[0] === w })));
    box.append(h('label', { class: 'dz-e' }, [h('span', { text: 'Shows' }), whenSel]));
    if (w && w !== 'always') {
      const wids = same('wid', ''), menu = h('select', { id: 'dz-wid', onchange: (ev) => setMany(idx, 'wid', ev.target.value || null) });
      valueOptions(menu, wids.length === 1 ? wids[0] : '', own);
      if (own) menu.options[0].text = many ? 'Each part’s own value' : 'Its own value, ' + nameOf(e.id);
      if (wids.length > 1) { menu.prepend(h('option', { value: '', text: 'Mixed', disabled: true })); menu.selectedIndex = 0; }
      box.append(h('label', { class: 'dz-e' }, [h('span', { text: 'The value' }), menu]));
    }
    const bls = same('bl', ''), blink = h('input', { type: 'checkbox', id: 'dz-bl', checked: bls.length === 1 && bls[0] === 'true', onchange: (ev) => setMany(idx, 'bl', ev.target.checked || null) });
    blink.indeterminate = bls.length > 1;
    box.append(h('label', { class: 'dz-k' }, [blink, 'Blinks']));
    return h('div', { class: 'ed-sec' }, [h('h4', { text: 'When it shows' }), box]);
  }
  function buildInspector() {
    const box = $('dzInsp'), act = document.activeElement, had = act && box.contains(act) ? act.id : '';
    box.textContent = '';
    const a = vels(), tpl = !isCustom() ? TPL[face.template].name : '';
    if (!selSet.length) {
      box.append(h('p', { class: 'hint', text: a.length ? 'Select a part on the face or in the list to change it. Shift-click or drag round parts to pick several.' : 'Add a part to start your face.' }));
      if (tpl) box.append(h('p', { class: 'hint', text: 'This is the ' + tpl + ' layout. Change any part and it becomes your own design; Undo turns it back.' }));
      const acts = h('div', { class: 'dz-tools' }, [h('button', { type: 'button', class: 'btn', text: 'Select all', disabled: !a.length, onclick: selectAll }),
        h('button', { type: 'button', class: 'btn quiet-btn', text: 'Clear the face', disabled: !a.length, onclick: () => { edit(); face.els = []; selSet = []; sel = -1; commit(); say('Cleared the face.', '', { label: 'Undo', fn: undo }); } })]);
      box.append(acts);
      return;
    }
    if (selSet.length > 1) { buildMulti(box, a); if (had && $(had)) $(had).focus({ preventScroll: true }); return; }
    const e = a[sel], grid = h('div', { class: 'dz-grid' });
    (ORDER[e.t] || []).forEach((k) => { const f = field(e, k); if (f) grid.append(f); });
    box.append(h('h3', null, [glyph(e.t), PART[e.t], e.lk ? h('span', { class: 'tag', text: 'Locked' }) : null, e.hid ? h('span', { class: 'tag', text: 'Hidden' }) : null]));
    if (tpl) box.append(h('p', { class: 'hint', text: 'Part of the ' + tpl + ' layout. Change it and the face becomes your own design; Undo turns it back.' }));
    box.append(grid, showsFields(e, [sel]));
    if (had && $(had)) $(had).focus({ preventScroll: true });
  }
  // Several parts: line them up, colour them, fade them, or show them together
  function buildMulti(box, a) {
    const idx = selSet.slice(), withC = idx.filter((i) => spec(a[i]).c), first = a[idx[0]];
    box.append(h('h3', { text: idx.length + ' parts' }));
    const row = h('div', { class: 'ed-alignrow', role: 'group', 'aria-label': 'Line them up' });
    ALIGNS.forEach((x) => row.append(h('button', { type: 'button', class: 'ico', title: x[1], 'aria-label': x[1], disabled: idx.length < x[2], onclick: () => alignParts(x[0]) }, [glyph(null, UI[x[0]])])));
    const grid = h('div', { class: 'dz-grid' });
    if (withC.length) {
      const cs = uniq(withC.map((i) => String(get(a[i], 'c')))), v = cs.length === 1 ? cs[0] : null;
      grid.append(colourField('c', v, 'Colour' + (withC.length < idx.length ? ', for the ' + withC.length + ' that have one' : ''), (x, live) => setMany(withC, 'c', x, live)));
    }
    const op = numField(first, 'o', 'Opacity', (x, live) => setMany(idx, 'o', x, live));
    if (uniq(idx.map((i) => get(a[i], 'o'))).length > 1) { const n = op.querySelector('input[type=number]'); n.value = ''; n.placeholder = 'Mixed'; }
    grid.append(op);
    box.append(row, grid, showsFields(first, idx));
    const flags = h('div', { class: 'dz-tools' }, [
      h('button', { type: 'button', class: 'btn', text: idx.every((i) => a[i].lk) ? 'Unlock them' : 'Lock them', onclick: () => { const on = !idx.every((i) => a[i].lk); edit(); idx.forEach((i) => { if (on) els()[i].lk = true; else delete els()[i].lk; }); commit(); } }),
      h('button', { type: 'button', class: 'btn', text: 'Hide them', onclick: () => { edit(); idx.forEach((i) => { els()[i].hid = true; }); selSet = []; commit(); } })
    ]);
    box.append(flags);
  }
  function fillInspector() {
    if (selSet.length !== 1) return;
    const e = vels()[sel];
    if (!e) return;
    document.querySelectorAll('#dzInsp input[data-k]').forEach((inp) => {
      if (inp === document.activeElement) return;
      const v = get(e, inp.getAttribute('data-k'));
      if (v != null) inp.value = v;
    });
  }

  // ---------- Your faces ----------
  function renderMine() {
    const ul = $('mine');
    ul.textContent = '';
    $('mineEmpty').hidden = mine.length > 0; ul.hidden = !mine.length;
    mine.forEach((x) => {
      const fc = h('span', { class: 'face', 'aria-hidden': 'true' });
      thumb(fc, x.face);
      ul.append(h('li', { class: 'card' + (x.id === currentId ? ' current' : '') }, [fc, h('span', { class: 'name', text: x.face.name }),
        h('span', { class: 'about', text: TPL[x.face.template].name + (x.face.desk ? ', for the desk' : '') + (x.id === currentId ? ', open now' : '') }),
        h('span', { class: 'acts' }, [
          h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + x.face.name, onclick: () => { loadFace(x.face, x.id); say('Opened “' + x.face.name + '”.'); } }),
          h('button', { type: 'button', class: 'btn', text: 'Remove', 'aria-label': 'Remove ' + x.face.name, onclick: () => removeMine(x.id) })
        ])]));
    });
  }
  function removeMine(id) {
    const i = mine.findIndex((x) => x.id === id);
    if (i < 0) return;
    const gone = mine.splice(i, 1)[0];
    if (currentId === id) { currentId = null; saveFace(); }
    store.set('faces', mine); renderMine();
    say('Removed “' + gone.face.name + '” from your faces.', '', { label: 'Undo', fn: () => { mine.splice(i, 0, gone); store.set('faces', mine); renderMine(); } });
  }
  $('aSave').addEventListener('click', () => {
    const f = forFile(face);
    const at = mine.findIndex((x) => x.id === currentId);
    if (at >= 0) mine[at] = { id: currentId, face: f, saved: Date.now() };
    else { currentId = newId(); mine.unshift({ id: currentId, face: f, saved: Date.now() }); }
    if (store.set('faces', mine)) { saveFace(); renderMine(); say('Saved “' + f.name + '” to your faces.'); }
  });

  // ---------- Share: a file, a link, the gallery ----------
  function download(name, text) {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'application/json' })), download: name });
    document.body.append(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  $('aFile').addEventListener('click', () => {
    const f = forFile(face);
    download((slug(f.name) || 'face') + '.obdface', F.faceFile(f));
    say('Downloaded “' + f.name + '” as a face file. Send it to anyone with a pod.');
  });
  $('aLink').addEventListener('click', async () => {
    const f = forFile(face), url = location.origin + location.pathname + F.linkHash(f);
    try { await navigator.clipboard.writeText(url); say('Copied a link to “' + f.name + '”. Anyone who opens it gets the face in Face Studio.'); }
    catch (e) { say('Copy this link: ' + url); }
  });
  // Publishing to the shared gallery (obdbuddy.app/api, written up in docs/gallery-api.md). A face goes up at once;
  // the key that comes back stays in this browser, and lets it take the face down again.
  const API = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? 'http://127.0.0.1:8787/api' : '/api';
  async function api(method, path, body, headers) {
    let r;
    try { r = await fetch(API + path, { method: method, headers: Object.assign(body !== undefined ? { 'Content-Type': 'application/json' } : {}, headers || {}), body: body !== undefined ? JSON.stringify(body) : undefined }); }
    catch (e) { throw new Error('The gallery didn’t answer. Check the connection and try again.'); }
    let j = null;
    try { j = await r.json(); } catch (e) { /* not JSON: the gallery isn't there */ }
    if (!r.ok || !j) throw new Error((j && j.error) || 'The gallery didn’t answer. Try again in a minute.');
    return j;
  }
  const published = {                                        // faces this browser published: [{ id, key, name, template, date }]
    list() { return store.get('published', []); },
    add(x) { store.set('published', [x].concat(this.list()).slice(0, 100)); },
    remove(id) { store.set('published', this.list().filter((x) => x.id !== id)); },
    key(id) { const x = this.list().find((y) => y.id === id); return x ? x.key : null; }
  };
  const liked = { has: (id) => store.get('liked', []).indexOf(id) >= 0, add: (id) => store.set('liked', [id].concat(store.get('liked', [])).slice(0, 500)) };
  $('aPub').addEventListener('click', () => {
    const form = $('pubForm'), open = form.hidden;
    form.hidden = !open;
    $('aPub').setAttribute('aria-expanded', String(open));
    if (open) { $('pubAbout').value = face.about || ''; $('pubBy').value = store.get('author', ''); $('pubBy').focus(); }
  });
  $('pubCancel').addEventListener('click', () => { $('pubForm').hidden = true; $('aPub').setAttribute('aria-expanded', 'false'); $('aPub').focus(); });
  async function publishFace(f, by, about) {
    const out = F.cleanFace(Object.assign({}, f, { author: by || undefined, about: about || f.about || undefined }));
    const r = await api('POST', '/faces', { face: out, website: $('pubWebsite').value });
    published.add({ id: r.id, key: r.key, name: out.name, template: out.template, date: new Date(r.created || Date.now()).toISOString() });
    galleryLoaded = false; shared.length = 0;
    return out;
  }
  $('pubForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const by = $('pubBy').value.trim(), go = $('pubGo');
    go.disabled = true; go.textContent = 'Publishing…';
    try {
      const out = await publishFace(forFile(face), by, $('pubAbout').value.trim());
      if (by) store.set('author', by);
      $('pubForm').hidden = true; $('aPub').setAttribute('aria-expanded', 'false');
      say('Published “' + out.name + '”. Everyone can see it in the gallery now.', '', { label: 'See it', fn: () => showTab('gallery', true) });
    } catch (err) { say(err.message, 'bad'); }
    finally { go.disabled = false; go.textContent = 'Publish'; }
  });

  // Open a face or a profile from a file
  async function openFile(file) {
    if (!file) return;
    if (/^audio\//.test(file.type)) { showTab('alerts'); openClip(file); return; }
    if (file.size > 512000) { say('That file is too big to be a face or a car profile.', 'bad'); return; }
    try {
      const r = F.read(await file.text());
      if (r.kind === 'face') { loadFace(r.face); showTab('face'); say('Opened “' + r.face.name + '”. Save it to keep it.'); }
      else {
        say('“' + r.profile.name + '” is a car profile. Use it in place of “' + profile.name + '”?', '', { label: 'Use it', fn: () => useProfile(r.profile) });
      }
    } catch (err) { say(err instanceof F.FileError ? err.message : 'That file couldn’t be opened.', 'bad'); }
  }
  $('fileIn').addEventListener('change', (e) => { openFile(e.target.files[0]); e.target.value = ''; });
  let dragDepth = 0;
  document.addEventListener('dragenter', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types).indexOf('Files') >= 0) { dragDepth++; $('drop').classList.add('over'); } });
  document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; $('drop').classList.remove('over'); } });
  document.addEventListener('dragover', (e) => { if (e.dataTransfer && Array.from(e.dataTransfer.types).indexOf('Files') >= 0) e.preventDefault(); });
  document.addEventListener('drop', (e) => {
    if (!e.dataTransfer || !e.dataTransfer.files.length) return;
    e.preventDefault(); dragDepth = 0; $('drop').classList.remove('over');
    openFile(e.dataTransfer.files[0]);
  });

  // ---------- Sounds ----------
  const decoded = {};                                         // my_ sound id -> AudioBuffer
  async function playSound(id) {
    if (!id || id === 'none') return;
    if (D.sounds.names.indexOf(id) >= 0) { D.sounds.play(id); return; }
    const c = D.sounds.context();
    if (!c) return;
    try {
      if (!decoded[id]) {
        const b64 = store.get('sound.' + id, null);
        if (!b64) { D.sounds.play('chime'); return; }
        decoded[id] = await c.ac.decodeAudioData(b64ToBytes(b64).buffer);
      }
      const src = c.ac.createBufferSource(); src.buffer = decoded[id]; src.connect(c.out); src.start();
    } catch (e) { D.sounds.play('chime'); }
  }
  function soundSelect(value, onchange, label) {
    const sel = h('select', { 'aria-label': label, onchange: (e) => onchange(e.target.value) });
    const lib = h('optgroup', { label: 'Library' });
    D.sounds.names.forEach((n) => lib.append(h('option', { value: n, text: D.sounds.labels[n] })));
    sel.append(lib);
    if (mySounds.length) {
      const og = h('optgroup', { label: 'Your sounds' });
      mySounds.forEach((s) => og.append(h('option', { value: s.id, text: s.name })));
      sel.append(og);
    }
    sel.append(h('option', { value: 'none', text: 'No sound' }));
    sel.value = Array.from(sel.options).some((o) => o.value === value) ? value : 'chime';
    return sel;
  }
  const SPEAKER = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 8 h3 l4 -3.5 v11 l-4 -3.5 h-3 Z" fill="currentColor"/><path d="M13 7 q2 3 0 6 M15.5 5 q3.6 5 0 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  function playBtn(get, label) {
    const b = h('button', { type: 'button', class: 'btn', 'aria-label': label, onclick: () => playSound(get()) });
    b.innerHTML = SPEAKER;
    return b;
  }
  D.sounds.names.forEach((n) => {
    const b = h('button', { type: 'button', class: 'btn', onclick: () => playSound(n) });
    b.innerHTML = SPEAKER; b.append(D.sounds.labels[n]);
    $('tones').append(b);
  });

  // ---------- Alerts ----------
  function levelsOf(id) { const m = metric(id) || {}; return { w: m.w, a: m.a, wl: m.wl, al: m.al }; }
  function setLevel(id, key, value) {
    const p = pidOf(id);
    if (p) { if (value == null) delete p[key]; else p[key] = value; }
    else {
      const l = Object.assign({}, profile.limits[id] || {});
      if (value == null) delete l[key]; else l[key] = value;
      if (Object.keys(l).length) profile.limits[id] = l; else delete profile.limits[id];
      const back = document.querySelector('#alerts [data-reset="' + id + '"]');
      if (back) back.hidden = !profile.limits[id];
    }
    saveProfile(); buildPins(); tickOnce(true);
  }
  function renderAlerts() {
    const ul = $('alerts');
    ul.textContent = '';
    Object.keys(profile.alerts).forEach((id) => {
      const a = profile.alerts[id], m = metric(id);
      if (!m) return;
      const low = lowSide(m), lv = levelsOf(id), base = pidOf(id) ? {} : (CAT[id] || {});
      const unit = m.unit ? ', ' + m.unit : '';
      const lvl = (key, label) => {
        const inp = h('input', { type: 'number', step: 'any', value: lv[key] != null ? lv[key] : '', placeholder: base[key] != null ? String(base[key]) : 'none',
          onchange: (e) => { const v = e.target.value.trim(); setLevel(id, key, v === '' ? null : +v); } });
        return h('label', { class: 'field' }, [h('span', { text: label + unit }), inp]);
      };
      const set = (k, v) => { a[k] = v; saveProfile(); };
      const card = h('li', { class: 'alert' + (a.on ? '' : ' off') }, [
        h('div', { class: 'alert-head' }, [
          h('h3', { text: m.name }),
          h('label', null, [h('input', { type: 'checkbox', checked: a.on, onchange: (e) => { set('on', e.target.checked); card.classList.toggle('off', !e.target.checked); buildPins(); } }), 'Watch it']),
          h('button', { type: 'button', class: 'btn quiet-btn', text: 'Remove', 'aria-label': 'Stop watching ' + m.name, onclick: () => { delete profile.alerts[id]; saveProfile(); renderAlerts(); buildPins(); } })
        ]),
        low ? lvl('wl', 'Warn below') : lvl('w', 'Warn above'),
        low ? lvl('al', 'Alarm below') : lvl('a', 'Alarm above'),
        h('div', { class: 'field' }, [h('span', { text: 'Warning sound' }), h('div', { class: 'sound' }, [soundSelect(a.warn, (v) => { set('warn', v); playSound(v); }, m.name + ' warning sound'), playBtn(() => a.warn, 'Play the warning sound')])]),
        h('div', { class: 'field' }, [h('span', { text: 'Alarm sound' }), h('div', { class: 'sound' }, [soundSelect(a.alarm, (v) => { set('alarm', v); playSound(v); }, m.name + ' alarm sound'), playBtn(() => a.alarm, 'Play the alarm sound')])]),
        h('div', { class: 'alert-foot' }, [
          h('label', { class: 'switch' }, [h('input', { type: 'checkbox', checked: a.takeover, onchange: (e) => set('takeover', e.target.checked) }), 'In an alarm, the face hands over to it']),
          pidOf(id) ? null : h('button', { type: 'button', class: 'btn quiet-btn', 'data-reset': id, hidden: !profile.limits[id], text: 'Back to the standard levels', onclick: () => { delete profile.limits[id]; saveProfile(); renderAlerts(); buildPins(); tickOnce(true); } })
        ])
      ]);
      ul.append(card);
    });
    const add = $('alertAdd');
    add.textContent = '';
    add.append(h('option', { value: '', text: 'Choose a value' }));
    GROUPS.forEach((g) => {
      const og = h('optgroup', { label: g[0] });
      g[1].forEach((id) => { if (!profile.alerts[id] && CAT[id].kind !== 'state') og.append(h('option', { value: id, text: CAT[id].name })); });
      if (og.children.length) add.append(og);
    });
    const own = profile.pids.filter((p) => !profile.alerts[p.id]);
    if (own.length) { const og = h('optgroup', { label: 'From ' + profile.name }); own.forEach((p) => og.append(h('option', { value: p.id, text: p.name }))); add.append(og); }
  }
  $('alertAdd').addEventListener('change', (e) => {
    const id = e.target.value;
    if (!id) return;
    profile.alerts[id] = Object.assign({}, NEW_ALERT);
    saveProfile(); renderAlerts(); buildPins();
    say('The pod now watches ' + nameOf(id).toLowerCase() + '.');
  });

  // Your own sounds: decode, trim to 3 s at most, make 16 kHz mono WAV, keep in this browser
  let clip = null;
  const MAX_CLIP = 3;
  async function openClip(file) {
    if (!file) return;
    if (file.size > 20e6) { say('That file is over 20 MB. Choose a shorter clip.', 'bad'); return; }
    const c = D.sounds.context();
    if (!c) { say('This browser can’t play sounds.', 'bad'); return; }
    try {
      const buf = await c.ac.decodeAudioData(await file.arrayBuffer());
      clip = { buf: buf, start: 0, end: Math.min(buf.duration, MAX_CLIP) };
      const t1 = $('tStart'), t2 = $('tEnd');
      [t1, t2].forEach((r) => { r.max = buf.duration.toFixed(2); });
      t1.value = 0; t2.value = clip.end.toFixed(2);
      $('clipName').value = file.name.replace(/\.[a-z0-9]+$/i, '').slice(0, 24);
      $('trimTitle').textContent = 'Trim “' + file.name.slice(0, 40) + '”';
      $('trim').hidden = false;
      drawWave(); trimText();
      $('tStart').focus();
    } catch (err) { say('That file isn’t a sound this browser can read. Try an MP3, WAV, OGG or M4A file.', 'bad'); }
  }
  $('clipIn').addEventListener('change', (e) => { openClip(e.target.files[0]); e.target.value = ''; });
  function trimText() {
    $('tStartOut').textContent = clip.start.toFixed(2) + ' s';
    $('tEndOut').textContent = clip.end.toFixed(2) + ' s';
    $('trimLen').textContent = 'Keeps ' + (clip.end - clip.start).toFixed(2) + ' s of ' + clip.buf.duration.toFixed(2) + ' s. Up to ' + MAX_CLIP + ' s.';
  }
  function moveTrim(which) {
    const d = clip.buf.duration, min = Math.min(0.1, d);       // keeps 0.1 s to 3 s, whichever handle moves
    let s = Math.max(0, +$('tStart').value), e = Math.min(d, +$('tEnd').value);
    if (which === 'start') { e = Math.min(Math.max(e, s + min), s + MAX_CLIP, d); s = Math.min(s, e - min); }
    else { s = Math.max(Math.min(s, e - min), e - MAX_CLIP, 0); e = Math.max(e, s + min); }
    clip.start = s; clip.end = e;
    $('tStart').value = clip.start; $('tEnd').value = clip.end;
    drawWave(); trimText();
  }
  $('tStart').addEventListener('input', () => moveTrim('start'));
  $('tEnd').addEventListener('input', () => moveTrim('end'));
  function drawWave() {
    const cv = $('wave'), dpr = window.devicePixelRatio || 1, w = cv.clientWidth || 600, hgt = cv.clientHeight || 120;
    cv.width = Math.round(w * dpr); cv.height = Math.round(hgt * dpr);
    const g = cv.getContext('2d'), buf = clip.buf, d = buf.getChannelData(0), n = cv.width, per = Math.max(1, Math.floor(d.length / n));
    g.clearRect(0, 0, cv.width, cv.height);
    const x0 = clip.start / buf.duration * n, x1 = clip.end / buf.duration * n;
    g.fillStyle = 'rgba(255, 106, 26, 0.18)'; g.fillRect(x0, 0, x1 - x0, cv.height);
    for (let x = 0; x < n; x++) {
      let lo = 1, hi = -1;
      for (let i = x * per, end = Math.min(d.length, i + per); i < end; i += 4) { const v = d[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
      g.fillStyle = x >= x0 && x <= x1 ? '#19191B' : '#A39E95';
      const mid = cv.height / 2;
      g.fillRect(x, mid - hi * mid * 0.92, 1, Math.max(1, (hi - lo) * mid * 0.92));
    }
    g.fillStyle = '#FF6A1A';
    g.fillRect(x0 - dpr, 0, 2 * dpr, cv.height); g.fillRect(x1 - dpr, 0, 2 * dpr, cv.height);
  }
  $('clipPlay').addEventListener('click', () => {
    const c = D.sounds.context();
    if (!c || !clip) return;
    const src = c.ac.createBufferSource(); src.buffer = clip.buf; src.connect(c.out);
    src.start(0, clip.start, clip.end - clip.start);
  });
  $('clipCancel').addEventListener('click', () => { clip = null; $('trim').hidden = true; });
  async function renderClip(buf, start, end) {
    const rate = 16000, dur = end - start, len = Math.ceil(dur * rate);
    const off = new OfflineAudioContext(1, len, rate), src = off.createBufferSource(), g = off.createGain();
    src.buffer = buf;
    g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(1, 0.01);
    g.gain.setValueAtTime(1, Math.max(0.011, dur - 0.03)); g.gain.linearRampToValueAtTime(0, dur);
    src.connect(g).connect(off.destination); src.start(0, start, dur);
    const d = (await off.startRendering()).getChannelData(0);
    let peak = 0; for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    const k = peak > 0.001 ? 0.89 / peak : 1;                   // to -1 dBFS
    const out = new DataView(new ArrayBuffer(44 + d.length * 2)), str = (o, s) => { for (let i = 0; i < s.length; i++) out.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); out.setUint32(4, 36 + d.length * 2, true); str(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true);
    out.setUint16(22, 1, true); out.setUint32(24, rate, true); out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true);
    str(36, 'data'); out.setUint32(40, d.length * 2, true);
    for (let i = 0; i < d.length; i++) out.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(d[i] * k * 32767))), true);
    return new Uint8Array(out.buffer);
  }
  $('clipSave').addEventListener('click', async () => {
    if (!clip) return;
    const name = $('clipName').value.trim() || 'My sound';
    let id = 'my_' + (slug(name).replace(/-/g, '_') || 'sound').slice(0, 20), k = 2;
    while (mySounds.some((s) => s.id === id)) id = id.replace(/_\d+$/, '') + '_' + k++;
    const wav = await renderClip(clip.buf, clip.start, clip.end);
    if (!store.set('sound.' + id, bytesToB64(wav))) return;
    mySounds.push({ id: id, name: name.slice(0, 24), bytes: wav.length });
    store.set('sounds', mySounds);
    clip = null; $('trim').hidden = true;
    renderSounds(); renderAlerts();
    say('Saved “' + name + '”. Pick it as an alert sound above.');
  });
  function renderSounds() {
    const ul = $('mySounds'); ul.hidden = !mySounds.length;
    ul.textContent = '';
    mySounds.forEach((s) => {
      ul.append(h('li', null, [
        h('span', { class: 'what' }, [h('b', { text: s.name }), h('span', { text: ((s.bytes - 44) / 32000).toFixed(1) + ' s, ' + Math.round(s.bytes / 1024) + ' kB' })]),
        h('button', { type: 'button', class: 'btn', text: 'Play', 'aria-label': 'Play ' + s.name, onclick: () => playSound(s.id) }),
        h('button', { type: 'button', class: 'btn', text: 'Remove', 'aria-label': 'Remove ' + s.name, onclick: () => removeSound(s.id) })
      ]));
    });
  }
  function removeSound(id) {
    const s = mySounds.find((x) => x.id === id);
    mySounds = mySounds.filter((x) => x.id !== id);
    store.set('sounds', mySounds); store.del('sound.' + id); delete decoded[id];
    let n = 0;
    Object.keys(profile.alerts).forEach((k) => ['warn', 'alarm'].forEach((lv) => { if (profile.alerts[k][lv] === id) { profile.alerts[k][lv] = 'chime'; n++; } }));
    saveProfile(); renderSounds(); renderAlerts();
    say('Removed “' + (s ? s.name : id) + '”.' + (n ? ' Alerts that used it play the chime now.' : ''));
  }

  // ---------- Car profile ----------
  function useProfile(p) {
    profile = F.cleanProfile(p);
    saveProfile(); renderCar(); renderAlerts(); buildSlots(); buildPins(); tickOnce(true);
    say('Using the car profile “' + profile.name + '”.');
  }
  $('cName').addEventListener('change', (e) => { profile.name = e.target.value.trim().slice(0, 32) || 'My car'; e.target.value = profile.name; saveProfile(); buildSlots(); });
  $('cCar').addEventListener('change', (e) => { profile.car = e.target.value.trim().slice(0, 60); saveProfile(); });
  function renderCar() {
    $('cName').value = profile.name; $('cCar').value = profile.car || '';
    const ul = $('pids');
    ul.textContent = '';
    $('pidsEmpty').hidden = profile.pids.length > 0; ul.hidden = !profile.pids.length;
    profile.pids.forEach((p) => {
      ul.append(h('li', null, [
        h('span', { class: 'what' }, [h('b', { text: p.name }), h('span', { text: p.lab + (p.unit ? ', ' + p.unit : '') + '. Mode ' + p.mode + ', PID ' + p.pid + ' at ' + p.header + ': ' + p.formula })]),
        h('button', { type: 'button', class: 'btn', text: 'Edit', 'aria-label': 'Edit ' + p.name, onclick: () => editPid(p.id) })
      ]));
    });
  }
  let editing = null;                                         // the id of the value in the form, or '' for a new one
  const PF = { name: 'pName', lab: 'pLab', unit: 'pUnit', header: 'pHeader', mode: 'pMode', pid: 'pPid', every: 'pEvery', formula: 'pFormula', min: 'pMin', max: 'pMax', dp: 'pDp' };
  function editPid(id) {
    const p = id ? pidOf(id) : { name: '', lab: '', unit: '', header: '7E0', mode: '22', pid: '', every: 1, formula: 'A', min: 0, max: 100, dp: 0 };
    editing = id || '';
    Object.keys(PF).forEach((k) => { $(PF[k]).value = p[k] != null ? p[k] : ''; });
    const low = p.wl != null || p.al != null;
    $('pSide').value = low ? 'lo' : 'hi';
    $('pWarn').value = low ? (p.wl != null ? p.wl : '') : (p.w != null ? p.w : '');
    $('pAlarm').value = low ? (p.al != null ? p.al : '') : (p.a != null ? p.a : '');
    $('pidTitle').textContent = id ? 'Edit “' + p.name + '”' : 'New value';
    $('pDel').hidden = !id;
    $('pErr').textContent = '';
    $('pBytes').value = '';
    $('pidForm').hidden = false;
    $('pAsk').hidden = !link;
    testFormula();
    $('pName').focus();
  }
  function formPid() {
    const o = { id: editing || undefined };
    Object.keys(PF).forEach((k) => { o[k] = $(PF[k]).value.trim(); });
    ['min', 'max', 'dp', 'every'].forEach((k) => { o[k] = o[k] === '' ? null : +o[k]; });
    const w = $('pWarn').value.trim(), a = $('pAlarm').value.trim(), low = $('pSide').value === 'lo';
    if (w !== '') o[low ? 'wl' : 'w'] = +w;
    if (a !== '') o[low ? 'al' : 'a'] = +a;
    if (!o.lab) o.lab = o.name.split(/\s+/)[0] || 'VALUE';
    return o;
  }
  function testFormula() {
    const out = $('pResult');
    try {
      const fn = F.compile($('pFormula').value || 'A'), bytes = $('pBytes').value.trim() ? F.hexBytes($('pBytes').value) : null;
      if (!bytes) { out.textContent = '–'; return; }
      const v = fn(bytes), unit = $('pUnit').value.trim();
      out.textContent = isNaN(v) ? 'Not enough bytes' : '= ' + (Math.round(v * 100) / 100) + (unit ? ' ' + unit : '');
    } catch (e) { out.textContent = e.message; }
  }
  ['pFormula', 'pBytes', 'pUnit'].forEach((id) => $(id).addEventListener('input', testFormula));
  $('pidAdd').addEventListener('click', () => editPid(null));
  $('pCancel').addEventListener('click', () => { $('pidForm').hidden = true; editing = null; $('pidAdd').focus(); });
  $('pidForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const o = formPid(), others = profile.pids.filter((p) => p.id !== editing);
    let clean;
    try { clean = F.cleanProfile(Object.assign({}, profile, { pids: others.concat([o]) })); }
    catch (err) { $('pErr').textContent = err instanceof F.FileError ? err.message : 'That value can’t be saved.'; return; }
    const saved = clean.pids[clean.pids.length - 1];
    if (editing) profile.pids = profile.pids.map((p) => (p.id === editing ? saved : p)); else profile.pids.push(saved);
    saveProfile();
    $('pidForm').hidden = true; editing = null;
    renderCar(); buildSlots(); renderAlerts(); buildPins(); tickOnce(true);
    say('Saved “' + saved.name + '”. Faces can show it now: pick it in a value slot.');
  });
  $('pDel').addEventListener('click', () => {
    const p = pidOf(editing);
    if (!p) return;
    profile.pids = profile.pids.filter((x) => x.id !== p.id);
    delete profile.alerts[p.id]; delete profile.limits[p.id];
    saveProfile(); $('pidForm').hidden = true; editing = null;
    renderCar(); buildSlots(); renderAlerts(); buildPins(); tickOnce(true);
    say('Removed “' + p.name + '” from the car profile.');
  });
  $('pAsk').addEventListener('click', async () => {
    if (!link) return;
    const o = formPid();
    try {
      const r = await link.request('pid.test', { pid: { header: o.header, mode: o.mode, pid: o.pid, formula: o.formula || 'A' } }, 6000);
      $('pBytes').value = r.bytes.map((b) => b.toString(16).toUpperCase().padStart(2, '0')).join(' ');
      testFormula();
    } catch (err) { $('pResult').textContent = err.message; }
  });
  $('cFile').addEventListener('click', () => {
    download((slug(profile.name) || 'car') + '.obdprofile', F.profileFile(profile));
    say('Downloaded the car profile “' + profile.name + '”.' + (Object.keys(profile.alerts).some((k) => [profile.alerts[k].warn, profile.alerts[k].alarm].some((s) => /^my_/.test(s))) ? ' Your own sounds stay here; on another pod those alerts play the chime.' : ''));
  });

  // ---------- Gallery: faces from owners (the shared gallery), yours, and ours ----------
  let galleryLoaded = false, built = [], galFilter = 'all', galSort = 'new', galNext = null, galReq = 0;
  const shared = [];                                          // faces from owners shown so far: [{ id, likes, opens, face }]
  let builtReq = null;
  function loadBuilt() {
    if (!builtReq) builtReq = fetch('faces/index.json', { cache: 'no-cache' }).then((r) => r.json()).then((j) => { built = j.faces.map((x) => ({ file: x.file, face: F.cleanFace(x.face) })); })
      .catch((e) => { builtReq = null; throw e; });
    return builtReq;
  }
  async function loadGallery() {
    if (galleryLoaded) return;
    galleryLoaded = true;
    if (!built.length) {
      try { await loadBuilt(); }
      catch (e) { $('galBuilt').textContent = 'Our faces couldn’t load. Check the connection and open the tab again.'; }
    }
    renderGallery();
    loadShared(true);
    loadMine();
  }
  const openFace = (f, id) => () => {
    loadFace(Object.assign({}, f, { author: undefined }), null);
    showTab('face', true);
    say('Opened “' + f.name + '”. Change it, then save it as yours.');
    if (id) api('POST', '/faces/' + id + '/opened', {}).catch(() => {});
  };
  function galCard(f, acts, extra) {
    const fc = h('span', { class: 'face', 'aria-hidden': 'true' });
    thumb(fc, f);
    return h('li', { class: 'card', 'data-tpl': f.template }, [fc, h('span', { class: 'name', text: f.name }), h('span', { class: 'about', text: f.about || TPL[f.template].about }),
      f.author ? h('span', { class: 'by', text: 'By ' + f.author }) : null, extra || null, h('span', { class: 'acts' }, acts)]);
  }
  const HEART = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 17 C3 12 1.5 9 1.5 6.5 A4 4 0 0 1 10 4.6 A4 4 0 0 1 18.5 6.5 C18.5 9 17 12 10 17 Z" fill="currentColor"/></svg>';
  function likeButton(x) {
    const b = h('button', { type: 'button', class: 'btn like', 'aria-pressed': String(liked.has(x.id)), 'aria-label': 'Like ' + x.face.name + ', ' + x.likes + (x.likes === 1 ? ' like' : ' likes') });
    const show = () => { b.innerHTML = HEART + '<span>' + x.likes + '</span>'; };
    show();
    b.addEventListener('click', async () => {
      if (liked.has(x.id)) { say('You like “' + x.face.name + '”.'); return; }
      try { const r = await api('POST', '/faces/' + x.id + '/like', {}); liked.add(x.id); x.likes = r.likes; b.setAttribute('aria-pressed', 'true'); b.setAttribute('aria-label', 'Like ' + x.face.name + ', ' + x.likes + (x.likes === 1 ? ' like' : ' likes')); show(); }
      catch (err) { say(err.message, 'bad'); }
    });
    return b;
  }
  function reportButton(x) {                                    // asks once more before it counts
    let armed = 0;
    const b = h('button', { type: 'button', class: 'btn report', text: 'Report' });
    b.addEventListener('click', async () => {
      if (!armed) { b.textContent = 'Report it?'; armed = setTimeout(() => { armed = 0; b.textContent = 'Report'; }, 4000); return; }
      clearTimeout(armed); armed = 0;
      try { await api('POST', '/faces/' + x.id + '/report', {}); b.textContent = 'Reported'; b.disabled = true; say('Reported “' + x.face.name + '”. A face that several people report is hidden until we look at it.'); }
      catch (err) { b.textContent = 'Report'; say(err.message, 'bad'); }
    });
    return b;
  }
  async function loadShared(fresh) {
    const my = ++galReq;                                         // a newer load (another filter, say) makes this one stale
    const note = $('galSharedNote'), more = $('galMore');
    if (fresh) { shared.length = 0; galNext = null; $('galShared').textContent = ''; note.textContent = 'Loading the gallery…'; note.hidden = false; }
    more.hidden = true;
    try {
      const q = '?sort=' + galSort + (galFilter !== 'all' ? '&template=' + galFilter : '') + (galNext ? '&cursor=' + galNext : '');
      const r = await api('GET', '/faces' + q);
      if (my !== galReq) return;
      const add = [];
      r.faces.forEach((x) => { try { add.push({ id: x.id, likes: x.likes, opens: x.opens, face: F.cleanFace(x.face) }); } catch (e) { /* a layout this version doesn't know */ } });
      shared.push(...add);
      galNext = r.next;
      const ul = $('galShared');
      add.forEach((x) => ul.append(galCard(x.face, [
        h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + x.face.name, onclick: openFace(x.face, x.id) }), likeButton(x), reportButton(x)])));
      note.hidden = shared.length > 0;
      note.textContent = galFilter === 'all' ? 'Be the first: publish a face from the Face tab and it shows here for everyone.' : 'No ' + TPL[galFilter].name + ' faces from owners yet.';
      more.hidden = !galNext;
    } catch (err) {
      if (my !== galReq) return;
      note.hidden = false; note.textContent = err.message;
      if (!shared.length) galleryLoaded = false;                 // try again next time the tab opens
    }
  }
  $('galMore').addEventListener('click', () => loadShared(false));
  Array.from($('galSort').children).forEach((b) => b.addEventListener('click', () => {
    galSort = b.dataset.sort;
    Array.from($('galSort').children).forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    loadShared(true);
  }));
  // Yours: faces this browser published. Each shows its likes, and whether reports have hidden it.
  async function loadMine() {
    const list = published.list(), old = store.get('gallery', []), ul = $('galMine');
    $('galMineHead').hidden = ul.hidden = !list.length && !old.length;
    const got = await Promise.all(list.slice(0, 30).map((x) => api('GET', '/faces/' + x.id, undefined, { 'X-Face-Key': x.key }).then((info) => ({ x, info }), (e) => ({ x, gone: /isn’t in the gallery/.test(e.message) }))));
    ul.textContent = '';
    // Faces published before the shared gallery opened stayed in this browser: offer to publish them now
    old.forEach((o) => {
      let f; try { f = F.cleanFace(o.face); } catch (e) { return; }
      ul.append(galCard(f, [
        h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + f.name, onclick: openFace(f) }),
        h('button', { type: 'button', class: 'btn', text: 'Publish', 'aria-label': 'Publish ' + f.name + ' for everyone', onclick: async () => {
          try { await publishFace(f, f.author, f.about); store.set('gallery', store.get('gallery', []).filter((y) => y.id !== o.id)); say('Published “' + f.name + '”. Everyone can see it in the gallery now.'); galleryLoaded = false; loadGallery(); }
          catch (err) { say(err.message, 'bad'); } } }),
        h('button', { type: 'button', class: 'btn', text: 'Remove', 'aria-label': 'Remove ' + f.name + ' from this list', onclick: () => { store.set('gallery', store.get('gallery', []).filter((y) => y.id !== o.id)); loadMine(); } })
      ], h('span', { class: 'state', text: 'Only in this browser, not published yet.' })));
    });
    for (const { x, info, gone } of got) {
      if (gone) { published.remove(x.id); continue; }
      const f = info ? F.cleanFace(info.face) : { name: x.name, template: x.template, palette: 'ink', slots: [] };
      const state = !info ? 'Couldn’t check it just now.' : info.hidden ? 'Hidden after reports. We’ll look at it.' : info.likes + (info.likes === 1 ? ' like' : ' likes') + ', opened ' + info.opens + (info.opens === 1 ? ' time' : ' times');
      ul.append(galCard(f, [
        h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + f.name, onclick: openFace(f) }),
        h('button', { type: 'button', class: 'btn', text: 'Copy link', 'aria-label': 'Copy a link to ' + f.name, onclick: () => copyGalleryLink(x.id, f.name) }),
        h('button', { type: 'button', class: 'btn', text: 'Unpublish', 'aria-label': 'Unpublish ' + f.name, onclick: () => unpublish(x, f.name) })
      ], h('span', { class: 'state', text: state })));
    }
    $('galMineHead').hidden = ul.hidden = !ul.children.length;
    filterGallery();
  }
  async function copyGalleryLink(id, name) {
    const url = location.origin + location.pathname + '?g=' + id;
    try { await navigator.clipboard.writeText(url); say('Copied a link to “' + name + '” in the gallery.'); }
    catch (e) { say('Copy this link: ' + url); }
  }
  async function unpublish(x, name) {
    try {
      await api('DELETE', '/faces/' + x.id, undefined, { 'X-Face-Key': x.key });
      published.remove(x.id);
      say('Took “' + name + '” out of the gallery.');
      galleryLoaded = false; loadGallery();
    } catch (err) { say(err.message, 'bad'); }
  }
  function renderGallery() {
    const chips = $('galFilter');
    if (!chips.children.length) {
      ['all'].concat(Object.keys(TPL)).forEach((t) => chips.append(h('button', { type: 'button', 'aria-pressed': String(t === galFilter), text: t === 'all' ? 'All' : TPL[t].name,
        onclick: () => { galFilter = t; Array.from(chips.children).forEach((b, i) => b.setAttribute('aria-pressed', String(i === 0 ? t === 'all' : Object.keys(TPL)[i - 1] === t))); filterGallery(); loadShared(true); } })));
    }
    const a = $('galBuilt'); a.textContent = '';
    built.filter((x) => !x.face.desk).forEach((x) => a.append(galCard(x.face, [h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + x.face.name, onclick: openFace(x.face) })])));
    filterGallery();
  }
  // The Desk tab: our desk faces, and a blank one to start from
  async function renderDesk() {
    const ul = $('deskBuilt');
    if (!built.length) {
      try { await loadBuilt(); } catch (e) { ul.textContent = 'The desk faces couldn’t load. Check the connection and open the tab again.'; return; }
    }
    ul.textContent = '';
    built.filter((x) => x.face.desk).forEach((x) => ul.append(galCard(x.face, [h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + x.face.name, onclick: openFace(x.face) })])));
    const mineDesk = mine.filter((x) => x.face.desk), um = $('deskMine');
    um.textContent = '';
    $('deskMineHead').hidden = um.hidden = !mineDesk.length;
    mineDesk.forEach((x) => um.append(galCard(x.face, [h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + x.face.name, onclick: () => { loadFace(x.face, x.id); showTab('face', true); say('Opened “' + x.face.name + '”.'); } })])));
  }
  $('deskBlank').addEventListener('click', () => {
    loadFace({ name: 'My desk face', template: 'custom', palette: face.palette, cols: face.cols, bg: face.bg, desk: true, els: [] }, null);
    showTab('face', true);
    say('A blank desk face. Add parts from Add a part; its values come from the computer.');
  });
  function filterGallery() { document.querySelectorAll('#galBuilt .card, #galMine .card').forEach((c) => { c.hidden = galFilter !== 'all' && c.dataset.tpl !== galFilter; }); }

  // ---------- The pod ----------
  let link = null, mock = null, podFaces = [], podActive = 0, podStatus = null;
  const serialOK = P.SerialTransport.available(), bleOK = P.BleTransport.available();
  $('cUsb').disabled = !serialOK; $('cBle').disabled = !bleOK;
  $('podSupport').textContent = serialOK && bleOK ? 'Nothing to install: the browser asks which pod to connect to.'
    : (!serialOK ? 'USB needs Chrome or Edge on a computer. ' : '') + (!bleOK ? 'Bluetooth needs Chrome or Edge on a computer or an Android phone. ' : '') + 'The virtual pod works anywhere.';
  async function connect(kind) {
    let t;
    if (kind === 'usb') t = new P.SerialTransport();
    else if (kind === 'ble') t = new P.BleTransport();
    else {
      if (!mock) {
        mock = new P.MockPod({ faces: [{ name: 'Mate', template: 'buddy', palette: 'ink', slots: ['ect', 'atf'] }, { name: 'Cruise', template: 'hero', palette: 'ink', slots: ['spd', 'econ'] }, { name: 'Tow', template: 'trio', palette: 'ink', slots: ['atf', 'ect', 'boost'] }] });
      }
      t = new P.MockTransport(mock);
    }
    const l = new P.PodLink(t);
    l.on('live', (m) => { liveSig = m.sig || {}; });
    l.on('face', (m) => { podActive = m.slot; renderPod(); });
    l.on('close', () => {
      if (link !== l) return;
      link = null; liveOn = false; liveSig = {}; $('pLive').checked = false; $('liveBadge').hidden = true;
      $('podOn').hidden = true; $('podOff').hidden = false; $('pAsk').hidden = true;
      say('The pod disconnected.');
    });
    try {
      const hi = await l.connect('Face Studio');
      link = l;
      podStatus = hi;
      $('podOff').hidden = true; $('podOn').hidden = false; $('podHw').hidden = kind !== 'sim';
      $('pAsk').hidden = $('pidForm').hidden;
      await refreshPod();
      say('Connected to ' + (hi.name || 'the pod') + (kind === 'sim' ? '. It answers like a real pod, from this page.' : '.'));
    } catch (e) {
      if (e && e.name === 'NotFoundError') say('No pod was chosen.');
      else say((e && e.message) || 'The pod couldn’t connect.', 'bad');
      try { await l.close(); } catch (x) { /* never opened */ }
    }
  }
  $('cUsb').addEventListener('click', () => connect('usb'));
  $('cBle').addEventListener('click', () => connect('ble'));
  $('cSim').addEventListener('click', () => connect('sim'));
  $('pOff').addEventListener('click', async () => { if (link) await link.close(); });
  $('podHw').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && mock) mock.press(b.dataset.b); });
  async function refreshPod() {
    if (!link) return;
    const [fs, st] = await Promise.all([link.request('faces'), link.request('status')]);
    podFaces = fs.faces; podActive = fs.active; podStatus = Object.assign({}, podStatus, st);
    if (mock && link.t instanceof P.MockTransport) podFaces = podFaces.map((x, i) => Object.assign({}, x, { face: mock.faces[i] }));
    else podFaces = await Promise.all(podFaces.map((x) => link.request('face.get', { slot: x.slot }).then((r) => Object.assign({}, x, { face: r.face }), () => x)));
    renderPod();
  }
  function renderPod() {
    if (!link) return;
    const st = podStatus || {}, used = st.store ? st.store.used : 0, size = st.store ? st.store.size : 1;
    const dl = $('podInfo');
    dl.textContent = '';
    [['Pod', st.name || 'OBDbuddy'], ['Software', st.fw || '–'], ['Connected', link.t.label], ['Car link', (st.car && st.car.proto) || 'Not plugged in']].forEach((r) => dl.append(h('dt', { text: r[0] }), h('dd', { text: r[1] })));
    dl.append(h('dt', { text: 'Space' }), h('dd', null, [Math.round(used / 1024) + ' kB of ' + Math.round(size / 1024) + ' kB used', h('div', { class: 'meter', role: 'img', 'aria-label': Math.round(used / size * 100) + '% used' }, [h('i', { style: 'width:' + Math.min(100, used / size * 100).toFixed(1) + '%' })])]));
    const ol = $('podFaces');
    ol.textContent = '';
    podFaces.forEach((x) => {
      const fc = h('span', { class: 'face', 'aria-hidden': 'true' });
      if (x.face) thumb(fc, x.face);
      ol.append(h('li', { class: x.slot === podActive ? 'on' : '' }, [fc,
        h('span', { class: 'what' }, [h('b', { text: x.name }), h('span', { text: (TPL[x.template] ? TPL[x.template].name : x.template) + ', slot ' + (x.slot + 1) })]),
        h('button', { type: 'button', class: 'btn', text: 'Show it', disabled: x.slot === podActive, 'aria-label': 'Show ' + x.name + ' on the pod', onclick: () => podDo('face.show', { slot: x.slot }) }),
        h('button', { type: 'button', class: 'btn', text: 'Remove', 'aria-label': 'Remove ' + x.name + ' from the pod', onclick: () => podDo('face.del', { slot: x.slot }, 'Removed “' + x.name + '” from the pod.') })
      ]));
    });
    paintPod();
  }
  async function podDo(op, args, done) {
    try { await link.request(op, args); await refreshPod(); if (done) say(done); }
    catch (e) { say(e.message, 'bad'); }
  }
  function paintPod() {
    if (!link) return;
    const x = podFaces[podActive], el = $('podFace');
    if (!x || !x.face) { el.textContent = ''; return; }
    const carSig = mock && link.t instanceof P.MockTransport ? Object.assign({}, mock.drive.sig) : onDesk() ? Object.assign({}, drive.sig) : sig;
    const s = x.face.desk ? (onDesk() ? sig : Object.assign({ sec: new Date().getSeconds() }, desk.sig)) : carSig;
    const now = performance.now();
    el.innerHTML = x.face.template === 'launch' ? FACE.render(composed(x.face), launch.sig(now), null, 0, { still: true })
      : FACE.render(composed(x.face), timed(x.face) ? Object.assign({}, s, launch.sig(now)) : s, hist, reduced ? 10 : tick);
    el.setAttribute('aria-label', 'On the pod: ' + x.name);
  }
  async function sendFace() {
    if (!link) { showTab('pod', true); say('Connect your pod first, or try the virtual pod.'); return; }
    const f = forFile(face);
    try {
      const r = await link.request('face.put', { slot: null, face: f });
      await refreshPod();
      say('Sent “' + f.name + '” to the pod.', '', { label: 'Show it on the pod', fn: () => podDo('face.show', { slot: r.slot }) });
    } catch (e) { say(e.message, 'bad'); }
  }
  $('aSend').addEventListener('click', sendFace);
  $('pSendFace').addEventListener('click', sendFace);
  async function sendProfile() {
    if (!link) { showTab('pod', true); say('Connect your pod first, or try the virtual pod.'); return; }
    const ids = uniq([].concat.apply([], Object.keys(profile.alerts).map((k) => [profile.alerts[k].warn, profile.alerts[k].alarm])).filter((s) => /^my_/.test(s)));
    let n = 0;
    try {
      for (const id of ids) { const b = store.get('sound.' + id, null); if (b) { await link.putSound(id, b64ToBytes(b)); n++; } }
      const r = await link.request('profile.put', { profile: F.cleanProfile(profile) }, 8000);
      await refreshPod();
      say('Sent the car profile “' + profile.name + '”' + (r.pids ? ' with ' + r.pids + (r.pids === 1 ? ' value' : ' values') : '') + (n ? ' and ' + n + (n === 1 ? ' sound' : ' sounds') : '') + ' to the pod.');
    } catch (e) { say(e.message, 'bad'); }
  }
  $('pSendCar').addEventListener('click', sendProfile);
  $('cSend').addEventListener('click', sendProfile);
  $('pLive').addEventListener('change', async (e) => {
    if (!link) return;
    const on = e.target.checked;
    try {
      await link.request('live', { on: on, ids: on ? uniq(Object.keys(CAT).concat(profile.pids.map((p) => p.id))) : [] });
      liveOn = on; liveSig = {};
      $('liveBadge').hidden = !on;
      tickOnce(true);
    } catch (err) { e.target.checked = false; say(err.message, 'bad'); }
  });

  // ---------- Start ----------
  try {
    const shared = F.fromHash(location.hash);
    if (shared) {
      face = shared; currentId = null; saveFace();
      history.replaceState(null, '', location.pathname + location.search);
      setTimeout(() => say('Opened the shared face “' + shared.name + '”. Save it to keep it.'), 0);
    }
  } catch (e) { setTimeout(() => say(e.message, 'bad'), 0); }
  const gid = new URLSearchParams(location.search).get('g');   // studio.html?g=<id>: a face from the gallery
  if (gid) {
    history.replaceState(null, '', location.pathname + location.hash);
    if (/^[a-z2-9]{8}$/.test(gid)) api('GET', '/faces/' + gid).then((r) => {
      const f = F.cleanFace(Object.assign({}, r.face, { author: undefined }));
      loadFace(f, null); showTab('face');
      say('Opened “' + f.name + '” from the gallery' + (r.face.author ? ', by ' + r.face.author : '') + '. Change it, then save it as yours.');
      api('POST', '/faces/' + gid + '/opened', {}).catch(() => {});
    }, (e) => say(e.message, 'bad'));
  }
  $('fName').value = face.name;
  buildLayouts(); buildPalettes(); buildSlots(); renderMine(); renderSounds(); renderCar(); renderAlerts(); buildPins(); markStop();
  const startTab = new URLSearchParams(location.search).get('tab');   // studio.html?tab=desk: open on that tab
  if (startTab && !gid && tabs.some((t) => t.id === 't-' + startTab)) showTab(startTab);
  // On phones the tabs stick right under the pod bar, whatever height its note gives it
  const liveBar = document.querySelector('.live');
  if (liveBar && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--live-h', liveBar.offsetHeight + 'px')).observe(liveBar);
  for (let i = 0; i < 6; i++) drive = D.advance(drive);
  tickOnce(true);
  setInterval(() => { if (!document.hidden) tickOnce(); }, 250);
  setInterval(() => { if (!document.hidden && timed(face)) { paintLaunch(); paintDesign(); } }, 50);
  window.addEventListener('resize', () => { if (clip && !$('trim').hidden) drawWave(); });
})();
