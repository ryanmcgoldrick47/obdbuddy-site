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
  function idsShown(f) {
    if (f.template === 'launch') return [];
    return uniq((f.template === 'tilt' ? ['pitch', 'roll'] : COMPASS[f.template] ? ['hdg'] : []).concat(f.slots || []));
  }

  // ---------- The drive, the signals and the alerts ----------
  let drive = D.start('hwy');
  const launch = D.launch();
  let tick = 0, sig = {}, hist = {};
  const pins = {};                                            // values held by a Try slider
  let liveOn = false, liveSig = {};
  const alertState = {};
  let takeover = null, ack = false, soundOn = false;

  function signals() {
    const s = Object.assign({}, drive.sig);
    profile.pids.forEach((p, i) => {                           // a profile's own values wander about mid-range here
      s[p.id] = p.min + (p.max - p.min) * (0.4 + 0.15 * Math.sin(drive.t / (6 + i * 1.7) + i));
    });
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
  const takeoverNow = () => (!ack && takeover && face.template !== 'buddy' && face.template !== 'launch' ? takeover : null);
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
    const f = composed(face), ids = uniq(Object.keys(profile.alerts).filter((id) => profile.alerts[id].on).concat(idsShown(face)));
    let worst = null, rank = { ok: 0, cold: 1, warn: 2, alarm: 3 };
    ids.forEach((id) => {
      const m = FACE.metric(f, id);
      if (!m) return;
      const st = FACE.stateOf(m, sig[id]);
      if (!worst || rank[st] > rank[worst.st]) worst = { id: id, st: st, m: m };
    });
    const where = liveOn ? 'Live from your pod' : D.stops[drive.scen].name + ', simulated';
    if (!worst || worst.st === 'ok') return [where + '. Everything in its normal band.', ''];
    const val = FACE.format(worst.m, sig[worst.id]) + (worst.m.unit ? ' ' + worst.m.unit : '');
    if (worst.st === 'cold') return [where + '. ' + worst.m.name + ' is still cold, ' + val + '.', ''];
    if (worst.st === 'warn') return [worst.m.name + ' is past its warning level, ' + val + '.', 'warn'];
    return [worst.m.name + ' is past its alarm level, ' + val + '.', 'alarm'];
  }
  function paint() {
    const f = composed(face);
    $('nowFace').textContent = face.name;
    if (f.template === 'launch') { paintLaunch(); $('quiet').hidden = true; setNote('A standing start at the drag strip, on its own clock.', ''); return; }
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
    const now = performance.now(), s = launch.sig(now);
    stageFace.innerHTML = FACE.render(composed(face), s, null, reduced ? 10 : Math.floor(now / 60), { still: reduced });
    stageFace.setAttribute('aria-label', face.name + ' face: ' + FACE.describe(face, s));
  }
  $('quiet').addEventListener('click', () => { ack = true; paint(); });
  $('soundOn').addEventListener('change', (e) => { soundOn = e.target.checked; if (soundOn) D.sounds.context(); });

  // The drive's stops
  Object.keys(D.stops).forEach((id) => {
    const b = h('button', { type: 'button', 'data-stop': id, onclick: () => { drive = D.start(id); hist = {}; Object.keys(alertState).forEach((k) => delete alertState[k]); ack = false; markStop(); tickOnce(); } },
      [h('span', { class: 'dot' }), D.stops[id].name]);
    $('trip').append(h('li', null, [b]));
  });
  function markStop() {
    const isL = face.template === 'launch';
    document.querySelectorAll('#trip button').forEach((b) => {
      b.disabled = isL;
      if (b.dataset.stop === drive.scen && !isL) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    $('tripNote').hidden = !isL;
  }

  // Try values: a slider for each value on the face and each value the pod watches
  function buildPins() {
    const box = $('pins'), ids = face.template === 'launch' ? [] : uniq(idsShown(face).concat(Object.keys(profile.alerts).filter((id) => profile.alerts[id].on)));
    Object.keys(pins).forEach((id) => { if (ids.indexOf(id) < 0) delete pins[id]; });
    box.textContent = '';
    if (!ids.length) { box.append(h('p', { text: 'Launch runs on its own, so there’s nothing to hold here.' })); return; }
    ids.forEach((id) => {
      const m = metric(id);
      if (!m || m.kind === 'state') return;
      const span = m.max - m.min, step = m.dp ? Math.pow(10, -m.dp) : span > 1000 ? 10 : 1;
      const out = h('output', { id: 'pinOut-' + id });
      const r = h('input', { type: 'range', id: 'pin-' + id, min: m.min, max: m.max, step: step, value: sig[id] != null ? sig[id] : m.min,
        oninput: (e) => { pins[id] = +e.target.value; row.classList.add('pinned'); follow.hidden = false; tickOnce(true); } });
      const follow = h('button', { type: 'button', class: 'follow', hidden: !(id in pins), text: 'Follow the drive', onclick: () => { delete pins[id]; row.classList.remove('pinned'); follow.hidden = true; tickOnce(true); } });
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
    if (!noAdvance && face.template !== 'launch' && !liveOn) drive = D.advance(drive);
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
    return out;
  })();
  function sampleSig() {
    const s = D.target('hwy', 12, 0);
    s.soot = 46; s.regen = 0; s.econ = s.lph / s.spd * 100; s.trip = 132.4;
    profile.pids.forEach((p) => { s[p.id] = p.min + (p.max - p.min) * 0.45; });
    return s;
  }
  const LAUNCH_SAMPLE = { lrs: 1, lt: 4.21, l100: null, spd: 71, rpm: 5450 };
  function thumb(el, f) {
    const c = composed(f);
    el.innerHTML = f.template === 'launch' ? FACE.render(c, LAUNCH_SAMPLE, null, 0, { still: true }) : FACE.render(c, sampleSig(), SAMPLE_HIST, 3, { still: true });
  }

  // ---------- Face: layout, colours, values ----------
  function buildLayouts() {
    const g = $('tplGrid');
    g.textContent = '';
    Object.keys(TPL).forEach((id) => {
      const t = TPL[id], fc = h('span', { class: 'face', 'aria-hidden': 'true' });
      const inp = h('input', { type: 'radio', name: 'tpl', value: id, checked: face.template === id, onchange: () => setTemplate(id) });
      g.append(h('label', { class: 'opt' }, [inp, fc, h('span', { class: 'name', text: t.name }), h('span', { class: 'about', text: t.about })]));
      thumb(fc, id === 'custom' ? customPreview() : { name: t.name, template: id, palette: face.palette, cols: face.cols, bg: face.bg, slots: DEFAULT_SLOTS[id], shift: 6000 });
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
  function setTemplate(id) {
    if (id === 'custom') {                                    // your earlier design if there is one, else this face as parts
      const c = face.els && face.els.length ? { els: face.els, bg: face.bg } : toCustom(face);
      face = F.cleanFace(Object.assign({}, face, { template: 'custom', els: c.els, bg: c.bg || face.bg }));
      resetDesign();
      changed(true);
      buildPalettes();
      return;
    }
    const n = TPL[id].slots.length, def = DEFAULT_SLOTS[id] || [];
    const slots = [];
    for (let i = 0; i < n; i++) slots.push(face.slots[i] || def[i] || null);
    face = Object.assign({}, face, { template: id, slots: slots });
    if (id === 'launch') { face.shift = face.shift || 6000; face.lightsFrom = face.lightsFrom || 3300; }
    changed(true);
    buildPalettes();
  }
  function valueOptions(sel, current, optional) {
    sel.textContent = '';
    if (optional) sel.append(h('option', { value: '', text: 'Nothing' }));
    GROUPS.forEach((g) => {
      const og = h('optgroup', { label: g[0] });
      g[1].forEach((id) => og.append(h('option', { value: id, text: CAT[id].name + (CAT[id].unit ? ' (' + CAT[id].unit + ')' : '') })));
      sel.append(og);
    });
    if (profile.pids.length) {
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
  function buildSlots() {
    const t = TPL[face.template], box = $('slots');
    box.textContent = '';
    $('slotBox').hidden = !t.slots.length;
    $('launchBox').hidden = face.template !== 'launch';
    $('designBox').hidden = face.template !== 'custom';
    if (face.template === 'custom') designSide();
    t.slots.forEach((label, i) => {
      const optional = i >= t.need, sel = h('select', { id: 'slot' + i, onchange: (e) => { face.slots[i] = e.target.value || null; changed(); } });
      valueOptions(sel, face.slots[i], optional);
      box.append(h('label', { class: 'field' }, [h('span', { text: label + (optional ? ', optional' : '') }), sel]));
    });
    $('slotHint').textContent = { graph: 'The graph shows the last minute of its value.', tilt: 'Pitch and roll come from the pod’s own motion sensor.', buddy: 'Mate’s eyes fill with the two values, and Mate reacts to the whole car.', needle: 'The needle’s scale follows the value’s range.',
      ball: 'The heading comes from the pod’s own compass. The ball stays level as the car tilts, like a real one.',
      dial: 'The heading comes from the pod’s own compass. The ring turns so the way you’re heading is at the top.' }[face.template] || '';
    if (face.template === 'launch') { $('fShift').value = face.shift; $('fLights').value = face.lightsFrom; }
  }
  $('fName').addEventListener('input', (e) => { face.name = e.target.value.slice(0, 24) || 'My face'; saveFace(); $('nowFace').textContent = face.name; });
  $('fName').addEventListener('blur', (e) => { e.target.value = face.name; });
  function launchField(key, el) {
    el.addEventListener('change', () => {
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
    if (layout) { buildLayouts(); buildSlots(); } else if (isCustom()) designSide();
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

  // ---------- Face: the designer, for Custom faces ----------
  // A custom face is a list of parts drawn in order, the last on top (the format is in docs/face-files.md).
  // The canvas redraws with the drive, as the pod does. Every edit ends in commit(), which cleans the face as a file is cleaned.
  const EL = F.EL, PALS = FACE.colours, SVGNS = 'http://www.w3.org/2000/svg';
  const dflt = (s) => (s[0] === 'n' ? s[3] : s[0] === 'b' || s[0] === 'c' ? s[1] : s[0] === 'e' || s[0] === 's' ? s[2] : null);
  const PART = { value: 'Number', label: 'Label', text: 'Text', arc: 'Arc', bar: 'Bar', needle: 'Needle', ticks: 'Scale', graph: 'Graph', lamp: 'Light', icon: 'Icon', compass: 'Compass', circle: 'Circle', rect: 'Box', line: 'Line' };
  const GLYPH = {
    value: '<text x="12" y="17.5" text-anchor="middle" stroke="none" fill="currentColor" font-family="Barlow Condensed, Arial Narrow, sans-serif" font-weight="700" font-size="15">88</text>',
    label: '<text x="12" y="15.5" text-anchor="middle" stroke="none" fill="currentColor" font-family="Barlow, Arial, sans-serif" font-weight="600" font-size="8.5" letter-spacing="0.6">ECT</text>',
    text: '<path d="M6 6 h12 M12 6 v13"/>',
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
    line: '<path d="M5 18 L19 6"/>'
  };
  const ORDER = {
    value: ['id', 'fs', 'fw', 'ff', 'a', 'ls', 'u', 'fit', 'c', 'al', 'o', 'x', 'y', 'rot'],
    label: ['id', 'what', 'fs', 'fw', 'ff', 'a', 'ls', 'c', 'o', 'x', 'y', 'rot'],
    text: ['s', 'fs', 'fw', 'ff', 'a', 'ls', 'c', 'o', 'x', 'y', 'rot'],
    arc: ['id', 'r', 'w', 'a0', 'sw', 'cap', 'v', 'tr', 'z', 'c', 'al', 'tc', 'o', 'x', 'y'],
    bar: ['id', 'l', 'w', 'rot', 'cap', 'tr', 'z', 'c', 'al', 'tc', 'o', 'x', 'y'],
    needle: ['id', 'r', 'w', 'tail', 'hub', 'a0', 'sw', 'c', 'al', 'o', 'x', 'y'],
    ticks: ['id', 'auto', 'nums', 'r', 'n', 'maj', 'l', 'ml', 'w', 'mw', 'nfs', 'nr', 'a0', 'sw', 'c', 'mc', 'o', 'x', 'y'],
    graph: ['id', 'wd', 'ht', 'lw', 'fill', 'grid', 'c', 'al', 'o', 'x', 'y'],
    lamp: ['id', 'ic', 'r', 'c', 'off', 'o', 'x', 'y'],
    icon: ['ic', 'id', 's', 'rot', 'c', 'al', 'o', 'x', 'y'],
    compass: ['st', 'r', 'c', 'mc', 'o', 'x', 'y'],
    circle: ['r', 'w', 'c', 'o', 'x', 'y'],
    rect: ['wd', 'ht', 'rr', 'w', 'rot', 'c', 'o', 'x', 'y'],
    line: ['w', 'cap', 'dash', 'c', 'o', 'x', 'y', 'x2', 'y2']
  };
  const LABEL = { id: 'Value', what: 'Shows', s: 'Text', x: 'X', y: 'Y', x2: 'End X', y2: 'End Y', fs: 'Size', fw: 'Weight', ff: 'Type', a: 'Align', ls: 'Spacing',
    u: 'Show the unit', fit: 'Shrink long numbers', r: 'Radius', w: 'Thickness', a0: 'Starts at, °', sw: 'Sweep, °', tr: 'Track', z: 'Warning bands', v: 'Fill to the value',
    cap: 'Ends', c: 'Colour', tc: 'Track colour', al: 'Amber and red past its levels', o: 'Opacity', rot: 'Rotation, °', l: 'Length', tail: 'Tail', hub: 'Hub',
    auto: 'Marks from its range', nums: 'Numbers', n: 'Marks', maj: 'Long mark every', ml: 'Long mark length', mw: 'Long mark thickness', nfs: 'Number size',
    nr: 'Number radius', mc: 'Long mark colour', wd: 'Width', ht: 'Height', lw: 'Line', fill: 'Shade under the line', grid: 'Grid lines', ic: 'Icon',
    off: 'Colour when off', rr: 'Corners', dash: 'Dashed' };
  const LABEL_BY = { bar: { rot: 'Angle, °' }, lamp: { r: 'Size', c: 'Colour when on' }, icon: { id: 'Colours from', s: 'Size' }, needle: { r: 'Length' },
    compass: { st: 'Style', r: 'Size', c: 'Marks colour', mc: 'North colour' },
    circle: { w: 'Outline, 0 fills it' }, rect: { w: 'Outline, 0 fills it' }, line: { x: 'Start X', y: 'Start Y' },
    ticks: { id: 'Numbers from', l: 'Mark length', w: 'Mark thickness', c: 'Mark colour' } };
  const ENUM = {
    fw: [[300, 'Light'], [400, 'Regular'], [500, 'Medium'], [600, 'Semibold'], [700, 'Bold'], [800, 'Heavy']],
    ff: [['c', 'Condensed'], ['b', 'Standard']],
    a: [['middle', 'Centre'], ['start', 'Left'], ['end', 'Right']],
    cap: [['round', 'Round'], ['butt', 'Square']],
    what: [['lab', 'Short label'], ['unit', 'Unit'], ['name', 'Full name'], ['min', 'Lowest'], ['max', 'Highest']],
    st: [['ring', 'Ring round the edge'], ['ball', 'Floating ball']]
  };
  const ICON_NAMES = { none: 'No icon', temp: 'Temperature', fuel: 'Fuel', battery: 'Battery', drop: 'Oil', turbo: 'Turbo', engine: 'Engine', warn: 'Warning',
    speed: 'Speed', mountain: 'Hills', clock: 'Clock', bolt: 'Charge', fan: 'Fan', flag: 'Flag', gear: 'Gear', leaf: 'Eco', snow: 'Cold', car: 'Car' };
  const ROLE = { fg: 'Main', dim: 'Soft', faint: 'Faint', acc: 'Accent', warn: 'Warning', alarm: 'Alarm', cold: 'Cold', go: 'Good' };
  const STEP = { o: 0.05, w: 0.5, mw: 0.5, lw: 0.5, ls: 0.5 };
  const NEW_PART = { value: { y: 250 }, label: { y: 160 }, text: { y: 330 }, ticks: { auto: true, nums: true }, lamp: { y: 100 }, icon: { y: 120 }, circle: { r: 40 } };
  const SIZE_KEYS = { value: ['fs'], label: ['fs'], text: ['fs'], arc: ['r'], bar: ['l'], needle: ['r', 'tail', 'hub'], ticks: ['r', 'nr'], lamp: ['r'], icon: ['s'], compass: ['r'], circle: ['r'] };

  const stage = $('dzStage'), dzFace = $('dzFace'), dzOver = $('dzOver');
  let sel = -1, drag = null, commitT = 0, lastKey = '', lastAt = 0;
  const undoS = [], redoS = [], guide = { x: false, y: false };
  const isCustom = () => face.template === 'custom';
  const els = () => face.els || (face.els = []);
  const spec = (e) => EL[e.t] || {};
  const get = (e, k) => (e[k] != null ? e[k] : spec(e)[k] ? dflt(spec(e)[k]) : null);
  const clampK = (e, k, v) => { const s = spec(e)[k]; return s && s[0] === 'n' ? Math.round(Math.max(s[1], Math.min(s[2], v)) * 10) / 10 : v; };
  function glyph(t, path) {
    const s = document.createElementNS(SVGNS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'g'); s.setAttribute('aria-hidden', 'true');
    s.innerHTML = path != null ? path : GLYPH[t] || '';
    return s;
  }

  // A built-in layout as parts, placed where that layout draws them, so Custom starts from the face you have
  function toCustom(f) {
    const tpl = TPL[f.template] ? f.template : 'hero', def = DEFAULT_SLOTS[tpl] || [], E = [], given = (i) => (f.slots && f.slots[i]) || null;
    const s = (i) => given(i) || def[i] || 'spd';
    const lab = (id, x, y, fs, ls, o) => Object.assign({ t: 'label', id: id, x: x, y: y, fs: fs, ls: ls }, o);
    const unit = (id, x, y, fs) => ({ t: 'label', id: id, what: 'unit', x: x, y: y, fs: fs, fw: 500, ls: 0 });
    const val = (id, x, y, fs, o) => Object.assign({ t: 'value', id: id, x: x, y: y, fs: fs }, o);
    const scale = (a0, sw, n, maj, ml) => ({ t: 'ticks', a0: a0, sw: sw, n: n, maj: maj, r: 188, l: 8, ml: ml, w: 3, mw: 3, c: 'dim', mc: 'dim', o: 0.7 });
    const line = (x, y, x2, y2) => ({ t: 'line', x: x, y: y, x2: x2, y2: y2, w: 2 });
    const small = (id, x, y, o) => { o = o || {}; E.push(lab(id, x, y - (o.lgap || 44), o.lfs || 17, 3), val(id, x, y, o.fs || 54), unit(id, x, y + (o.ugap || 24), o.ufs || 17)); };
    if (tpl === 'duo') {
      [[0, 120, 120, 148], [1, 60, -120, 318]].forEach((c) => { const id = s(c[0]); E.push({ t: 'arc', id: id, a0: c[1], sw: c[2] }, scale(c[1], c[2], 8, 4, 16), lab(id, c[3], 176, 19, 3), val(id, c[3], 262, 96), unit(id, c[3], 296, 22)); });
      E.push(line(233, 150, 233, 316));
    } else if (tpl === 'trio') {
      const id = s(0);
      E.push({ t: 'arc', id: id, a0: 200, sw: 140 }, scale(200, 140, 14, 7, 16), lab(id, 233, 112, 21, 4), val(id, 233, 214, 118), unit(id, 233, 250, 23), line(110, 286, 356, 286), line(233, 302, 233, 404));
      small(s(1), 163, 362); small(s(2), 303, 362);
    } else if (tpl === 'quad') {
      E.push(line(233, 124, 233, 404), line(96, 266, 370, 266));
      [[163, 200, 190], [303, 200, 280], [163, 334, 100], [303, 334, 10]].forEach((q, i) => {
        const id = s(i);
        E.push({ t: 'arc', id: id, r: 214, w: 9, a0: q[2], sw: 70, z: false });
        small(id, q[0], q[1], { fs: 60, lgap: 46, ugap: 25, lfs: 16, ufs: 16 });
      });
    } else if (tpl === 'needle') {
      const id = s(0), m = metric(id) || {}, kilo = m.max >= 1000;
      E.push({ t: 'arc', id: id, r: 205, w: 9, a0: 150, sw: 240, tr: false, v: false }, { t: 'ticks', id: id, auto: true, nums: true, w: 2.5, nfs: 30 }, lab(id, 233, 300, 21, 4),
        kilo ? { t: 'text', s: ('×1000 ' + (m.unit || '')).trim(), y: 326, fs: 17, fw: 500, ls: 0, c: 'dim' } : unit(id, 233, 326, 17), val(id, 233, 398, 50, { fit: false }));
      if (given(1)) E.push(lab(given(1), 226, 436, 20, 1, { a: 'end' }), val(given(1), 240, 436, 20, { a: 'start', ff: 'b', u: true, fit: false, c: 'dim', ls: 1 }));
      E.push({ t: 'needle', id: id, r: 196 });
    } else if (tpl === 'graph') {
      const id = s(0);
      E.push(lab(id, 233, 104, 21, 4), val(id, 233, 190, 100), unit(id, 233, 222, 21), { t: 'graph', id: id, y: 294 },
        { t: 'text', s: '−60 s', x: 70, y: 364, a: 'start', fs: 15, fw: 500, ls: 0, c: 'dim' }, { t: 'text', s: 'now', x: 396, y: 364, a: 'end', fs: 15, fw: 500, ls: 0, c: 'dim' });
      if (given(1)) E.push(lab(given(1), 226, 408, 16, 3, { a: 'end' }), val(given(1), 240, 410, 30, { a: 'start', u: true, fit: false }));
    } else if (tpl === 'ball') {
      E.push({ t: 'circle', y: 200, r: 182, w: 14, c: '#1A1A1D' }, { t: 'compass', st: 'ball', y: 200, r: 168 }, val('hdg', 233, 418, 34, { u: true, fit: false }));
      if (given(0)) E.push(lab(given(0), 226, 449, 17, 1, { a: 'end' }), val(given(0), 240, 449, 17, { a: 'start', ff: 'b', u: true, fit: false, c: 'dim', ls: 1 }));
    } else if (tpl === 'dial') {
      E.push({ t: 'compass' }, val('hdg', 233, 262, 96, { fit: false }), lab('hdg', 233, 168, 20, 4));
      const a = given(0), b = given(1), sm = { fs: 38, lgap: 30, ugap: 20, lfs: 13, ufs: 13 };
      if (a && b) { small(a, 186, 340, sm); small(b, 280, 340, sm); } else if (a || b) small(a || b, 233, 340, sm);
    } else {                                                  // Hero; the other layouts start from it too
      const id = given(0) || 'spd', r = 168 * Math.SQRT1_2;   // r: where the hero arc's ends sit, at 135° and 45°
      E.push({ t: 'arc', id: id }, scale(135, 270, 20, 5, 18),
        { t: 'label', id: id, what: 'min', x: 233 - r + 4, y: 233 + r + 26, fs: 20, fw: 500, ff: 'c', ls: 0 },
        { t: 'label', id: id, what: 'max', x: 233 + r - 4, y: 233 + r + 26, fs: 20, fw: 500, ff: 'c', ls: 0 },
        lab(id, 233, 148, 24, 5), val(id, 233, 282, 156), unit(id, 233, 322, 28));
      if (tpl === 'hero' && given(1)) E.push(lab(given(1), 233, 384, 15, 3), val(given(1), 233, 422, 36, { u: true, fit: false }));
    }
    return { els: E.map(F.cleanEl).filter(Boolean), bg: null };
  }
  function customPreview() {
    const c = isCustom() || (face.els && face.els.length) ? { els: els(), bg: face.bg } : toCustom(face);
    return { name: 'Custom', template: 'custom', palette: face.palette, els: c.els, bg: c.bg || undefined };
  }
  function customThumb() { const fc = document.querySelector('#tplGrid input[value="custom"] + .face'); if (fc) thumb(fc, customPreview()); }

  // Undo keeps whole designs; edits to one setting within a moment count as one step
  const snapshot = () => JSON.stringify({ els: els(), bg: face.bg || null });
  function remember(key) {
    const now = Date.now();
    if (key && key === lastKey && now - lastAt < 1500) { lastAt = now; return; }
    lastKey = key || ''; lastAt = now;
    undoS.push(snapshot()); if (undoS.length > 100) undoS.shift();
    redoS.length = 0;
    dzTools();
  }
  function restore(s) {
    const o = JSON.parse(s);
    face.els = o.els; if (o.bg) face.bg = o.bg; else delete face.bg;
    if (sel >= face.els.length) sel = face.els.length - 1;
    lastKey = '';
    commit();
  }
  function undo() { if (!undoS.length) return; redoS.push(snapshot()); restore(undoS.pop()); }
  function redo() { if (!redoS.length) return; undoS.push(snapshot()); restore(redoS.pop()); }
  function resetDesign() { sel = -1; drag = null; undoS.length = 0; redoS.length = 0; lastKey = ''; clearTimeout(commitT); commitT = 0; }
  function commit() {
    clearTimeout(commitT); commitT = 0;
    if (!isCustom()) return;
    face = F.cleanFace(face);
    changed();
    customThumb();
  }
  function commitSoon() { clearTimeout(commitT); commitT = setTimeout(commit, 450); }

  function select(i) {
    if (commitT) commit();
    sel = i;
    designSide();
    drawOverlay();
  }
  function designSide() {
    if (!isCustom()) return;
    if (sel >= els().length) sel = -1;
    stage.classList.toggle('has-sel', sel >= 0);
    renderLayers(); buildInspector(); dzTools();
    $('dzBg').value = (face.bg || '#000000').toLowerCase();
  }
  function dzTools() {
    const n = els().length, has = sel >= 0 && sel < n;
    $('dzUndo').disabled = !undoS.length; $('dzRedo').disabled = !redoS.length;
    $('dzDup').disabled = !has || n >= F.MAX_ELS; $('dzUp').disabled = !has || sel >= n - 1; $('dzDown').disabled = !has || sel <= 0;
    $('dzDel').disabled = !has; $('dzClear').disabled = !n;
    document.querySelectorAll('#dzAdd button').forEach((b) => { b.disabled = n >= F.MAX_ELS; });
  }

  // The canvas: the face itself, with a box round the selected part and a dot to resize it
  function paintDesign() {
    if (!isCustom() || $('p-face').hidden) return;
    dzFace.innerHTML = FACE.render(composed(face), sig, hist, reduced ? 10 : tick, { tag: true });
    drawOverlay();
  }
  function bboxOf(i) {
    const g = dzFace.querySelector('[data-i="' + i + '"]');
    if (!g) return null;
    try { const b = g.getBBox(); return b.width || b.height ? b : null; } catch (e) { return null; }
  }
  function drawOverlay() {
    let s = '';
    const e = sel >= 0 ? els()[sel] : null, n1 = (v) => Math.round(v * 10) / 10;
    const dot = (x, y, k, end) => '<circle class="hdl" cx="' + n1(x) + '" cy="' + n1(y) + '" r="10"/><circle class="hit' + (end ? ' end' : '') + '" data-h="' + k + '" cx="' + n1(x) + '" cy="' + n1(y) + '" r="26"/>';
    if (e) {
      const b = bboxOf(sel), p = 7;
      if (b) s += '<rect class="box" x="' + n1(b.x - p) + '" y="' + n1(b.y - p) + '" width="' + n1(b.width + 2 * p) + '" height="' + n1(b.height + 2 * p) + '" rx="8"/>';
      else { const x = get(e, 'x'), y = get(e, 'y'); s += '<path class="cross" d="M' + (x - 14) + ' ' + y + ' h28 M' + x + ' ' + (y - 14) + ' v28"/>'; }
      if (e.t === 'line') s += dot(get(e, 'x'), get(e, 'y'), 'a', true) + dot(get(e, 'x2'), get(e, 'y2'), 'b', true);
      else if (b) s += dot(b.x + b.width + p, b.y + b.height + p, 'size');
    }
    if (guide.x) s += '<line class="guide" x1="233" y1="-40" x2="233" y2="506"/>';
    if (guide.y) s += '<line class="guide" x1="-40" y1="233" x2="506" y2="233"/>';
    dzOver.innerHTML = s;
  }
  const toFace = (ev) => { const r = stage.getBoundingClientRect(); return { x: (ev.clientX - r.left) * 466 / r.width, y: (ev.clientY - r.top) * 466 / r.height }; };
  // The part under the pointer: one it touches, else the smallest whose box it is in (thin lines and empty arcs are hard to hit)
  function hitTest(ev, p) {
    const g = ev.target && ev.target.closest ? ev.target.closest('[data-i]') : null;
    if (g && dzFace.contains(g)) return +g.getAttribute('data-i');
    let best = -1, area = Infinity;
    dzFace.querySelectorAll('[data-i]').forEach((n) => {
      let b;
      try { b = n.getBBox(); } catch (e) { return; }
      const pad = 10;
      if (p.x < b.x - pad || p.x > b.x + b.width + pad || p.y < b.y - pad || p.y > b.y + b.height + pad) return;
      const a = (b.width + pad) * (b.height + pad);
      if (a < area) { area = a; best = +n.getAttribute('data-i'); }
    });
    return best;
  }
  function snapC(v, axis) { if (Math.abs(v - 233) < 5) { guide[axis] = true; return 233; } return Math.round(v); }
  // Resizing scales with the dot's distance from the box's far corner, so a part grows as its box would
  function resizePart(e, e0, p, p0, far) {
    if (e.t === 'rect' || e.t === 'graph') {
      e.wd = clampK(e, 'wd', Math.round(get(e0, 'wd') + 2 * (p.x - p0.x)));
      e.ht = clampK(e, 'ht', Math.round(get(e0, 'ht') + 2 * (p.y - p0.y)));
      return;
    }
    const c = far || { x: get(e0, 'x'), y: get(e0, 'y') }, k = Math.hypot(p.x - c.x, p.y - c.y) / Math.max(6, Math.hypot(p0.x - c.x, p0.y - c.y));
    (SIZE_KEYS[e.t] || []).forEach((key) => { e[key] = clampK(e, key, Math.round(get(e0, key) * k)); });
  }
  stage.addEventListener('pointerdown', (ev) => {
    if (!isCustom() || (ev.pointerType === 'mouse' && ev.button !== 0)) return;
    if (commitT) commit();
    const p = toFace(ev), hk = ev.target.closest ? ev.target.closest('[data-h]') : null, had = sel >= 0;
    if (hk && had) {
      const b = bboxOf(sel);
      drag = { kind: hk.getAttribute('data-h'), p0: p, e0: clone(els()[sel]), moved: false, far: b ? { x: b.x - 7, y: b.y - 7 } : null };
    } else {
      const i = hitTest(ev, p);
      if (i !== sel) select(i);
      if (i < 0 || (ev.pointerType === 'touch' && !had)) return;   // a first tap only selects, so a finger can still scroll the page
      drag = { kind: 'move', p0: p, e0: clone(els()[i]), moved: false };
    }
    drag.id = ev.pointerId;
    try { stage.setPointerCapture(ev.pointerId); } catch (e) { /* the drag still works without capture */ }
  });
  stage.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const e = els()[sel], e0 = drag.e0, p = toFace(ev);
    let dx = p.x - drag.p0.x, dy = p.y - drag.p0.y;
    if (!e) return;
    if (!drag.moved) { if (Math.hypot(dx, dy) < 3) return; drag.moved = true; remember(); }
    guide.x = guide.y = false;
    if (drag.kind === 'move') {
      if (ev.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const nx = snapC(get(e0, 'x') + dx, 'x'), ny = snapC(get(e0, 'y') + dy, 'y');
      e.x = clampK(e, 'x', nx); e.y = clampK(e, 'y', ny);
      if (e.t === 'line') { e.x2 = clampK(e, 'x2', get(e0, 'x2') + nx - get(e0, 'x')); e.y2 = clampK(e, 'y2', get(e0, 'y2') + ny - get(e0, 'y')); }
    } else if (drag.kind === 'a' || drag.kind === 'b') {
      const kx = drag.kind === 'a' ? 'x' : 'x2', ky = drag.kind === 'a' ? 'y' : 'y2';
      e[kx] = clampK(e, kx, snapC(p.x, 'x')); e[ky] = clampK(e, ky, snapC(p.y, 'y'));
    } else resizePart(e, e0, p, drag.p0, drag.far);
    paintDesign();
    fillInspector();
  });
  const endDrag = (ev) => {
    if (!drag || (ev && ev.pointerId !== drag.id)) return;
    const moved = drag.moved;
    drag = null; guide.x = guide.y = false;
    if (moved) commit(); else drawOverlay();
  };
  stage.addEventListener('pointerup', endDrag);
  stage.addEventListener('pointercancel', endDrag);
  stage.addEventListener('dblclick', () => { const e = els()[sel]; if (e && e.t === 'text' && $('dz-s')) { $('dz-s').focus(); $('dz-s').select(); } });
  function keys(ev) {
    const mod = ev.ctrlKey || ev.metaKey, k = ev.key;
    if (mod && (k === 'z' || k === 'Z')) { ev.preventDefault(); if (ev.shiftKey) redo(); else undo(); return; }
    if (mod && (k === 'y' || k === 'Y')) { ev.preventDefault(); redo(); return; }
    if (sel < 0) return;
    if (ev.currentTarget !== stage && (!document.activeElement || document.activeElement.id !== 'dzL' + sel)) return;   // in the list, keys act on the selected row
    if (mod && (k === 'd' || k === 'D')) { ev.preventDefault(); dupPart(); return; }
    if (k === 'Delete' || (k === 'Backspace' && ev.currentTarget === stage)) { ev.preventDefault(); delPart(); return; }
    if (ev.currentTarget !== stage) return;
    const st = ev.shiftKey ? 10 : 1, mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[k];
    if (mv) {
      ev.preventDefault();
      remember('nudge' + sel);
      const e = els()[sel];
      e.x = clampK(e, 'x', get(e, 'x') + mv[0]); e.y = clampK(e, 'y', get(e, 'y') + mv[1]);
      if (e.t === 'line') { e.x2 = clampK(e, 'x2', get(e, 'x2') + mv[0]); e.y2 = clampK(e, 'y2', get(e, 'y2') + mv[1]); }
      paintDesign(); fillInspector(); commitSoon();
    } else if (k === 'Escape') select(-1);
  }
  stage.addEventListener('keydown', keys);
  $('dzLayers').addEventListener('keydown', keys);

  // Adding, copying, ordering and removing parts
  function addPart(t) {
    if (els().length >= F.MAX_ELS) { say('A face holds up to ' + F.MAX_ELS + ' parts.', 'bad'); return; }
    remember();
    const e = Object.assign({ t: t }, NEW_PART[t] || {}), first = (face.slots || []).find((id) => id) || 'spd';
    if (EL[t].id) e.id = first;
    if (t === 'lamp') e.ic = 'warn';
    face.els.push(e);
    sel = face.els.length - 1;
    commit();
  }
  function dupPart() {
    const e = els()[sel];
    if (!e || els().length >= F.MAX_ELS) return;
    remember();
    const c = clone(e);
    c.x = get(e, 'x') + 14; c.y = get(e, 'y') + 14;
    if (e.t === 'line') { c.x2 = get(e, 'x2') + 14; c.y2 = get(e, 'y2') + 14; }
    face.els.splice(sel + 1, 0, c);
    sel++;
    commit();
  }
  function movePart(d) {
    const a = els(), j = sel + d;
    if (sel < 0 || j < 0 || j >= a.length) return;
    remember();
    const t = a[sel]; a[sel] = a[j]; a[j] = t; sel = j;
    commit();
  }
  function delPart() {
    const e = els()[sel];
    if (!e) return;
    remember();
    face.els.splice(sel, 1);
    sel = -1;
    commit();
    say('Deleted the ' + PART[e.t].toLowerCase() + '.', '', { label: 'Undo', fn: undo });
    stage.focus({ preventScroll: true });
  }
  Object.keys(PART).forEach((t) => $('dzAdd').append(h('button', { type: 'button', onclick: () => addPart(t) }, [glyph(t), h('span', { text: PART[t] })])));
  $('dzUndo').addEventListener('click', undo);
  $('dzRedo').addEventListener('click', redo);
  $('dzDup').addEventListener('click', dupPart);
  $('dzUp').addEventListener('click', () => movePart(1));
  $('dzDown').addEventListener('click', () => movePart(-1));
  $('dzDel').addEventListener('click', delPart);
  $('dzClear').addEventListener('click', () => {
    if (!els().length) return;
    remember(); face.els = []; sel = -1; commit();
    say('Cleared the face.', '', { label: 'Undo', fn: undo });
  });
  $('dzBg').addEventListener('input', (ev) => { remember('bg'); face.bg = ev.target.value.toUpperCase(); paintDesign(); });
  $('dzBg').addEventListener('change', commit);
  $('dzBgReset').addEventListener('click', () => { if (!face.bg) return; remember(); delete face.bg; commit(); });

  // The parts list, top first
  function partDetail(e) {
    const g = (k) => get(e, k);
    switch (e.t) {
      case 'text': return '“' + g('s') + '”';
      case 'label': return nameOf(g('id')) + ', ' + (ENUM.what.find((w) => w[0] === g('what')) || ['', ''])[1].toLowerCase();
      case 'icon': return ICON_NAMES[g('ic')] + (g('id') ? ', ' + nameOf(g('id')) : '');
      case 'ticks': return g('id') ? nameOf(g('id')) : g('n') + ' marks';
      case 'compass': return g('st') === 'ball' ? 'Floating ball' : 'Ring round the edge';
      case 'circle': return 'Radius ' + g('r');
      case 'rect': return g('wd') + ' × ' + g('ht');
      case 'line': return 'Length ' + Math.round(Math.hypot(g('x2') - g('x'), g('y2') - g('y')));
      default: return nameOf(g('id'));
    }
  }
  function renderLayers() {
    const ol = $('dzLayers'), a = els(), act = document.activeElement, had = act && ol.contains(act) ? act.id : '';
    ol.textContent = '';
    $('dzCount').textContent = a.length + (a.length === 1 ? ' part' : ' parts') + (a.length >= F.MAX_ELS ? ', the most a face holds' : '');
    if (!a.length) ol.append(h('li', { class: 'none', text: 'Nothing on the face yet. Add a part to start.' }));
    for (let i = a.length - 1; i >= 0; i--) {
      ol.append(h('li', null, [h('button', { type: 'button', id: 'dzL' + i, 'aria-pressed': String(i === sel), onclick: () => select(i) },
        [glyph(a[i].t), h('span', { class: 'n', text: PART[a[i].t] }), h('span', { class: 'd', text: partDetail(a[i]) })])]));
    }
    if (had && $(had)) $(had).focus({ preventScroll: true });
    const on = sel >= 0 ? $('dzL' + sel) : null;
    if (on) {
      const li = on.parentNode;
      if (li.offsetTop < ol.scrollTop) ol.scrollTop = li.offsetTop;
      else if (li.offsetTop + li.offsetHeight > ol.scrollTop + ol.clientHeight) ol.scrollTop = li.offsetTop + li.offsetHeight - ol.clientHeight;
    }
  }

  // The selected part's settings
  function setPart(k, v, live) {
    const e = els()[sel];
    if (!e) return;
    remember('f' + sel + k);
    if (v == null || v === '') delete e[k]; else e[k] = v;
    if (live) paintDesign(); else commit();
  }
  function hiddenField(e, k) {
    const g = (x) => get(e, x);
    if (e.t === 'ticks') {
      if ((k === 'auto' || k === 'nums') && !g('id')) return true;
      if ((k === 'n' || k === 'maj') && g('auto') && g('id')) return true;
      if ((k === 'nfs' || k === 'nr') && !(g('nums') && g('id'))) return true;
    }
    if ((e.t === 'arc' || e.t === 'bar') && k === 'tc' && !g('tr')) return true;
    return e.t === 'icon' && k === 'al' && !g('id');
  }
  function colourField(k, v, label) {
    const pal = PALS[face.palette] || PALS.ink, own = typeof v === 'string' && v.charAt(0) === '#', row = h('div', { class: 'sws' });
    F.COLOURS.forEach((c) => row.append(h('button', { type: 'button', class: 'sw', style: 'background:' + pal[c], title: ROLE[c], 'aria-label': ROLE[c], 'aria-pressed': String(v === c), onclick: () => setPart(k, c) })));
    const pick = h('input', { type: 'color', id: 'dz-' + k, value: own ? v.toLowerCase() : '#ffffff', 'aria-label': label + ', your own colour' });
    pick.addEventListener('input', () => setPart(k, pick.value.toUpperCase(), true));
    pick.addEventListener('change', () => setPart(k, pick.value.toUpperCase()));
    row.append(h('label', { class: 'sw own' + (own ? ' on' : ''), title: 'Your own colour', style: own ? 'background:' + v : null }, [pick]));
    return h('div', { class: 'dz-c wide', role: 'group', 'aria-label': label }, [h('span', { text: label }), row]);
  }
  function iconField(e, k, v, label) {
    const row = h('div', { class: 'dz-icons' });
    (e.t === 'lamp' ? ['none'].concat(F.ICONS) : F.ICONS).forEach((ic) => row.append(h('button', { type: 'button', title: ICON_NAMES[ic], 'aria-label': ICON_NAMES[ic], 'aria-pressed': String(v === ic), onclick: () => setPart(k, ic) },
      [glyph(null, ic === 'none' ? '<circle cx="12" cy="12" r="8" opacity=".5"/><path d="M6.5 17.5 L17.5 6.5" opacity=".5"/>' : '<path d="' + (FACE.icons[ic] || '') + '"/>')])));
    return h('div', { class: 'dz-i wide', role: 'group', 'aria-label': label }, [h('span', { text: label }), row]);
  }
  function field(e, k) {
    const s = spec(e)[k];
    if (!s || hiddenField(e, k)) return null;
    const v = get(e, k), id = 'dz-' + k, label = (LABEL_BY[e.t] && LABEL_BY[e.t][k]) || LABEL[k] || k;
    if (s[0] === 'n') {
      const step = STEP[k] || 1;
      const num = h('input', { type: 'number', id: id, 'data-k': k, min: s[1], max: s[2], step: step, value: v, inputmode: 'decimal' });
      const rng = h('input', { type: 'range', 'data-k': k, min: s[1], max: s[2], step: step, value: v, tabindex: '-1', 'aria-hidden': 'true' });
      num.addEventListener('input', () => { const n = parseFloat(num.value); if (isFinite(n)) { rng.value = n; setPart(k, n, true); } });
      num.addEventListener('change', () => { const n = parseFloat(num.value); setPart(k, isFinite(n) ? n : null); });
      rng.addEventListener('input', () => { num.value = rng.value; setPart(k, +rng.value, true); });
      rng.addEventListener('change', () => setPart(k, +rng.value));
      return h('div', { class: 'dz-f' }, [h('label', { for: id, text: label }), num, rng]);
    }
    if (s[0] === 'b') return h('label', { class: 'dz-k' }, [h('input', { type: 'checkbox', id: id, checked: !!v, onchange: (ev) => setPart(k, ev.target.checked) }), label]);
    if (s[0] === 'c') return colourField(k, v, label);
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
    const opts = ENUM[k] || s[1].map((x) => [x, String(x)]);
    const menu = h('select', { id: id, onchange: (ev) => { const o = opts.find((x) => String(x[0]) === ev.target.value); setPart(k, o ? o[0] : null); } });
    opts.forEach((o) => menu.append(h('option', { value: String(o[0]), text: o[1], selected: o[0] === v })));
    return h('label', { class: 'dz-e' }, [h('span', { text: label }), menu]);
  }
  function buildInspector() {
    const box = $('dzInsp'), act = document.activeElement, had = act && box.contains(act) ? act.id : '';
    box.textContent = '';
    const e = sel >= 0 ? els()[sel] : null;
    if (!e) { box.append(h('p', { class: 'hint', text: els().length ? 'Select a part on the face or in the list to change it.' : 'Add a part above to start your face.' })); return; }
    const grid = h('div', { class: 'dz-grid' });
    (ORDER[e.t] || []).forEach((k) => { const f = field(e, k); if (f) grid.append(f); });
    box.append(h('h3', null, [glyph(e.t), PART[e.t]]), grid);
    if (had && $(had)) $(had).focus({ preventScroll: true });
  }
  function fillInspector() {
    const e = sel >= 0 ? els()[sel] : null;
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
        h('span', { class: 'about', text: TPL[x.face.template].name + (x.id === currentId ? ', open now' : '') }),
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
  async function loadGallery() {
    if (galleryLoaded) return;
    galleryLoaded = true;
    if (!built.length) {
      try { const r = await fetch('faces/index.json', { cache: 'no-cache' }); built = (await r.json()).faces.map((x) => ({ file: x.file, face: F.cleanFace(x.face) })); }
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
      note.textContent = galFilter === 'all' ? 'No faces from owners yet. Publish one from the Face tab and everyone sees it here.' : 'No ' + TPL[galFilter].name + ' faces from owners yet.';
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
    built.forEach((x) => a.append(galCard(x.face, [h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + x.face.name, onclick: openFace(x.face) })])));
    filterGallery();
  }
  function filterGallery() { document.querySelectorAll('#galBuilt .card, #galMine .card').forEach((c) => { c.hidden = galFilter !== 'all' && c.dataset.tpl !== galFilter; }); }

  // ---------- The pod ----------
  let link = null, mock = null, podFaces = [], podActive = 0, podStatus = null;
  const serialOK = P.SerialTransport.available(), bleOK = P.BleTransport.available();
  $('cUsb').disabled = !serialOK; $('cBle').disabled = !bleOK;
  $('podSupport').textContent = serialOK && bleOK ? 'Nothing to install: the browser asks which pod to connect to.'
    : (!serialOK ? 'USB needs Chrome or Edge on a computer. ' : '') + (!bleOK ? 'Bluetooth needs Chrome or Edge on a computer or an Android phone. ' : '') + 'The simulated pod works anywhere.';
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
    const s = mock && link.t instanceof P.MockTransport ? Object.assign({}, mock.drive.sig) : sig;
    el.innerHTML = x.face.template === 'launch' ? FACE.render(composed(x.face), launch.sig(performance.now()), null, 0, { still: true }) : FACE.render(composed(x.face), s, hist, reduced ? 10 : tick);
    el.setAttribute('aria-label', 'On the pod: ' + x.name);
  }
  async function sendFace() {
    if (!link) { showTab('pod', true); say('Connect your pod first, or try the simulated pod.'); return; }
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
    if (!link) { showTab('pod', true); say('Connect your pod first, or try the simulated pod.'); return; }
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
  // On phones the tabs stick right under the pod bar, whatever height its note gives it
  const liveBar = document.querySelector('.live');
  if (liveBar && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--live-h', liveBar.offsetHeight + 'px')).observe(liveBar);
  for (let i = 0; i < 6; i++) drive = D.advance(drive);
  tickOnce(true);
  setInterval(() => { if (!document.hidden) tickOnce(); }, 250);
  setInterval(() => { if (!document.hidden && face.template === 'launch') paintLaunch(); }, 50);
  window.addEventListener('resize', () => { if (clip && !$('trim').hidden) drawWave(); });
})();
