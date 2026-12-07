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
    ['Slope', ['pitch', 'roll']]
  ];
  const DEFAULT_SLOTS = { hero: ['spd', 'econ'], duo: ['ect', 'atf'], trio: ['atf', 'ect', 'boost'], quad: ['boost', 'egt', 'volt', 'lph'],
    needle: ['boost', 'egt'], graph: ['egt', 'soot'], tilt: ['spd'], buddy: ['ect', 'atf'], launch: [] };
  const NEW_FACE = { name: 'My face', template: 'trio', palette: 'ink', slots: ['atf', 'ect', 'boost'] };
  const NEW_ALERT = { on: true, warn: 'chime', alarm: 'beeps', takeover: true };
  const NEW_PROFILE = { name: 'My car', car: '', pids: [], limits: {},
    alerts: { atf: Object.assign({}, NEW_ALERT, { alarm: 'airhorn' }), ect: Object.assign({}, NEW_ALERT), egt: Object.assign({}, NEW_ALERT), volt: Object.assign({}, NEW_ALERT, { takeover: false }) } };
  const PAL_NAMES = { ink: 'Ink', sand: 'Sand', ice: 'Ice', night: 'Night' };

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
    return uniq((f.template === 'tilt' ? ['pitch', 'roll'] : []).concat(f.slots || []));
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
      thumb(fc, { name: t.name, template: id, palette: face.palette, slots: DEFAULT_SLOTS[id], shift: 6000 });
    });
  }
  function buildPalettes() {
    const g = $('palRow');
    g.textContent = '';
    FACE.palettes.forEach((p) => {
      const fc = h('span', { class: 'face', 'aria-hidden': 'true' });
      const inp = h('input', { type: 'radio', name: 'pal', value: p, checked: face.palette === p, onchange: () => { face.palette = p; changed(); buildLayouts(); renderMine(); } });
      g.append(h('label', { class: 'opt' }, [inp, fc, h('span', { class: 'name', text: PAL_NAMES[p] || p })]));
      thumb(fc, Object.assign({}, face, { palette: p }));
    });
  }
  function setTemplate(id) {
    const n = TPL[id].slots.length, def = DEFAULT_SLOTS[id];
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
    t.slots.forEach((label, i) => {
      const optional = i >= t.need, sel = h('select', { id: 'slot' + i, onchange: (e) => { face.slots[i] = e.target.value || null; changed(); } });
      valueOptions(sel, face.slots[i], optional);
      box.append(h('label', { class: 'field' }, [h('span', { text: label + (optional ? ', optional' : '') }), sel]));
    });
    $('slotHint').textContent = { graph: 'The graph shows the last minute of its value.', tilt: 'Pitch and roll come from the pod’s own motion sensor.', buddy: 'Mate’s eyes fill with the two values, and Mate reacts to the whole car.', needle: 'The needle’s scale follows the value’s range.' }[face.template] || '';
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
    if (layout) { buildLayouts(); buildSlots(); }
    buildPins();
    markStop();
    tickOnce(true);
  }
  function loadFace(f, id) {
    face = F.cleanFace(f);
    currentId = id || null;
    $('fName').value = face.name;
    saveFace();
    buildLayouts(); buildPalettes(); buildSlots(); buildPins(); markStop(); renderMine(); tickOnce(true);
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
  // Publishing: this version keeps published faces in this browser. The shared gallery's API is in docs/gallery-api.md.
  const gallery = {
    list() { return store.get('gallery', []); },
    publish(f, by, about) {
      const list = this.list(), item = { id: newId(), date: new Date().toISOString(), face: F.cleanFace(Object.assign({}, f, { author: by || undefined, about: about || f.about })) };
      list.unshift(item);
      return store.set('gallery', list.slice(0, 60)) ? item : null;
    },
    remove(id) { store.set('gallery', this.list().filter((x) => x.id !== id)); }
  };
  $('aPub').addEventListener('click', () => {
    const form = $('pubForm'), open = form.hidden;
    form.hidden = !open;
    $('aPub').setAttribute('aria-expanded', String(open));
    if (open) { $('pubAbout').value = face.about || ''; $('pubBy').focus(); }
  });
  $('pubCancel').addEventListener('click', () => { $('pubForm').hidden = true; $('aPub').setAttribute('aria-expanded', 'false'); $('aPub').focus(); });
  $('pubForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const item = gallery.publish(forFile(face), $('pubBy').value.trim(), $('pubAbout').value.trim());
    if (!item) return;
    $('pubForm').hidden = true; $('aPub').setAttribute('aria-expanded', 'false');
    galleryLoaded = false;
    say('Published “' + item.face.name + '” to the gallery in this browser.', '', { label: 'See it', fn: () => showTab('gallery', true) });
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

  // ---------- Gallery ----------
  let galleryLoaded = false, built = [], galFilter = 'all';
  async function loadGallery() {
    if (galleryLoaded) return;
    galleryLoaded = true;
    if (!built.length) {
      try { const r = await fetch('faces/index.json', { cache: 'no-cache' }); built = (await r.json()).faces.map((x) => ({ file: x.file, face: F.cleanFace(x.face) })); }
      catch (e) { $('galBuilt').textContent = 'The gallery couldn’t load. Check the connection and open the tab again.'; galleryLoaded = false; return; }
    }
    renderGallery();
  }
  function galCard(f, acts) {
    const fc = h('span', { class: 'face', 'aria-hidden': 'true' });
    thumb(fc, f);
    return h('li', { class: 'card', 'data-tpl': f.template }, [fc, h('span', { class: 'name', text: f.name }), h('span', { class: 'about', text: f.about || TPL[f.template].about }),
      f.author ? h('span', { class: 'by', text: 'By ' + f.author }) : null, h('span', { class: 'acts' }, acts)]);
  }
  function renderGallery() {
    const chips = $('galFilter');
    if (!chips.children.length) {
      ['all'].concat(Object.keys(TPL)).forEach((t) => chips.append(h('button', { type: 'button', 'aria-pressed': String(t === galFilter), text: t === 'all' ? 'All' : TPL[t].name,
        onclick: () => { galFilter = t; Array.from(chips.children).forEach((b, i) => b.setAttribute('aria-pressed', String(i === 0 ? t === 'all' : Object.keys(TPL)[i - 1] === t))); filterGallery(); } })));
    }
    const open = (f) => () => { loadFace(Object.assign({}, f, { author: undefined }), null); showTab('face', true); say('Opened “' + f.name + '”. Change it, then save it as yours.'); };
    const a = $('galBuilt'); a.textContent = '';
    built.forEach((x) => a.append(galCard(x.face, [h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + x.face.name, onclick: open(x.face) })])));
    const b = $('galLocal'); b.textContent = '';
    const local = gallery.list();
    $('galLocalEmpty').hidden = local.length > 0; b.hidden = !local.length;
    local.forEach((x) => b.append(galCard(x.face, [
      h('button', { type: 'button', class: 'btn', text: 'Open', 'aria-label': 'Open ' + x.face.name, onclick: open(x.face) }),
      h('button', { type: 'button', class: 'btn', text: 'Unpublish', 'aria-label': 'Unpublish ' + x.face.name, onclick: () => { gallery.remove(x.id); renderGallery(); say('Took “' + x.face.name + '” out of the gallery.'); } })
    ])));
    filterGallery();
  }
  function filterGallery() { document.querySelectorAll('#galBuilt .card, #galLocal .card').forEach((c) => { c.hidden = galFilter !== 'all' && c.dataset.tpl !== galFilter; }); }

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
  $('fName').value = face.name;
  buildLayouts(); buildPalettes(); buildSlots(); renderMine(); renderSounds(); renderCar(); renderAlerts(); buildPins(); markStop();
  for (let i = 0; i < 6; i++) drive = D.advance(drive);
  tickOnce(true);
  setInterval(() => { if (!document.hidden) tickOnce(); }, 250);
  setInterval(() => { if (!document.hidden && face.template === 'launch') paintLaunch(); }, 50);
  window.addEventListener('resize', () => { if (clip && !$('trim').hidden) drawWave(); });
})();
