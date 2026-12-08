/* OBDbuddy site: one simulated drive that follows the page, shown on the live pod, then the pod on a desk. */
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
    { name: 'DPF', template: 'graph', palette: 'ink', slots: ['egt', 'soot'], about: 'Exhaust temperature, last minute' },
    { name: 'Dash ball', template: 'ball', palette: 'ink', slots: [], about: 'A compass ball floating in a dome' },
    { name: 'Bearing', template: 'dial', palette: 'green', slots: ['spd', 'ect'], about: 'A compass ring, in classic green' },
    { name: 'Overland', template: 'custom', palette: 'sand', slots: ['hdg', 'ect', 'atf', 'spd', 'regen'], about: 'Built from scratch in Face Studio', els: [
      { t: 'compass', c: 'dim' }, { t: 'arc', id: 'ect', r: 154, w: 9, a0: 160, sw: 70, tc: 'faint' }, { t: 'arc', id: 'atf', r: 154, w: 9, a0: 20, sw: -70, tc: 'faint' },
      { t: 'label', id: 'spd', y: 176, fs: 18, ls: 4 }, { t: 'value', id: 'spd', y: 262, fs: 110 }, { t: 'label', id: 'spd', what: 'unit', y: 296, fs: 20, fw: 500, ls: 0 },
      { t: 'label', id: 'ect', x: 168, y: 340, fs: 13, ls: 2 }, { t: 'value', id: 'ect', x: 168, y: 372, fs: 32, u: true, fit: false },
      { t: 'label', id: 'atf', x: 298, y: 340, fs: 13, ls: 2 }, { t: 'value', id: 'atf', x: 298, y: 372, fs: 32, u: true, fit: false },
      { t: 'lamp', id: 'regen', y: 128, r: 7, c: 'acc' }] }
  ];
  // On the desk (the last chapter) the pod is plugged into a computer and shows desk faces: the same as faces/*.obdface
  const DESK_FACES = [
    { name: 'Desk Mate', template: 'buddy', palette: 'ink', slots: ['cput', 'gput'], desk: true },
    { name: 'Desk clock', template: 'custom', palette: 'ink', slots: ['sec'], desk: true, els: [
      { t: 'ticks', l: 10, n: 60, maj: 5, ml: 20, a0: -90, sw: 360, c: '#55524E', mc: 'dim' },
      { t: 'arc', id: 'sec', r: 207, w: 10, a0: -90, sw: 360, tr: false, z: false, cap: 'butt', seg: 60 },
      { t: 'clock', y: 274, fs: 150 },
      { t: 'clock', fmt: 'date', y: 328, fs: 24, fw: 500, ff: 'b', ls: 4, c: 'dim' }] },
    { name: 'Focus', template: 'custom', palette: 'ink', slots: ['focus', 'rounds'], desk: true, els: [
      { t: 'arc', id: 'focus', r: 194, w: 24, a0: -90, sw: 360, z: false },
      { t: 'text', s: 'FOCUS', y: 168, fs: 22, fw: 500, ls: 6, c: 'dim' },
      { t: 'value', id: 'focus', y: 270, fs: 120, fit: false, al: false },
      { t: 'bar', id: 'rounds', y: 318, l: 96, w: 10, z: false, seg: 4, gap: 12 }] },
    { name: 'PC stats', template: 'custom', palette: 'ink', slots: ['cpu', 'gpu', 'ram', 'cput'], desk: true, els: [
      { t: 'arc', id: 'cpu', r: 204, z: false },
      { t: 'arc', id: 'gpu', r: 180, z: false, c: 'cold' },
      { t: 'arc', id: 'ram', r: 156, z: false, c: 'go' },
      { t: 'label', id: 'cpu', x: 160, y: 190, fs: 22, fw: 500, a: 'start', c: 'acc' },
      { t: 'value', id: 'cpu', x: 306, y: 194, fs: 46, a: 'end', u: true, fit: false },
      { t: 'label', id: 'gpu', x: 160, y: 244, fs: 22, fw: 500, a: 'start', c: 'cold' },
      { t: 'value', id: 'gpu', x: 306, y: 248, fs: 46, a: 'end', u: true, fit: false },
      { t: 'label', id: 'ram', x: 160, y: 298, fs: 22, fw: 500, a: 'start', c: 'go' },
      { t: 'value', id: 'ram', x: 306, y: 302, fs: 46, a: 'end', u: true, fit: false },
      { t: 'icon', id: 'cput', x: 212, y: 396, s: 28 },
      { t: 'value', id: 'cput', x: 228, y: 408, fs: 32, a: 'start', fit: false, deg: true }] },
    { name: 'Now playing', template: 'custom', palette: 'ink', slots: ['song', 'artist', 'tpos', 'tin', 'tleft'], desk: true, els: [
      { t: 'rect', y: 160, wd: 150, ht: 150, rr: 16, c: '#2F6A6E' },
      { t: 'circle', y: 152, r: 34, c: 'acc' },
      { t: 'rect', y: 211, wd: 150, ht: 48, rr: 16, c: '#173B40' },
      { t: 'rect', y: 199, wd: 150, ht: 24, rr: 0, c: '#173B40' },
      { t: 'line', x: 203, y: 200, x2: 263, y2: 200, w: 4, c: 'acc', o: 0.8 },
      { t: 'line', x: 213, y: 212, x2: 253, y2: 212, w: 4, c: 'acc', o: 0.6 },
      { t: 'line', x: 223, y: 224, x2: 243, y2: 224, w: 4, c: 'acc', o: 0.4 },
      { t: 'value', id: 'song', y: 290, fs: 32, ff: 'b' },
      { t: 'value', id: 'artist', y: 322, fs: 22, fw: 500, ff: 'b', ls: 1, c: 'dim' },
      { t: 'bar', id: 'tpos', y: 354, l: 220, w: 6, z: false },
      { t: 'value', id: 'tin', x: 123, y: 384, fs: 18, fw: 500, ff: 'b', a: 'start', fit: false, ls: 1, c: 'dim' },
      { t: 'value', id: 'tleft', x: 343, y: 384, fs: 18, fw: 500, ff: 'b', a: 'end', fit: false, ls: 1, c: 'dim' }] }
  ];
  // What the computer is doing (the desk's stops in assets/drive.js), as the pod's note tells it
  const DESK_NOTES = {
    idle: 'The computer’s idling, so Desk Mate dozes off.',
    work: 'A working day. The computer ticks over and Desk Mate is happy.',
    render: 'A long render. Every core works flat out, the processor heads past 85 °C, and Desk Mate breaks a sweat.',
    game: 'A game at lunch. The graphics card does the heavy lifting and warms past 83 °C.'
  };
  const SCENS = {
    cold: { face: 'Mate', start: 0, note: 'A winter morning. Temperatures show blue until they’re warm, and Mate shivers until the coolant passes 50 °C.' },
    hwy: { face: 'Cruise', start: 0, note: 'Steady highway cruising. Everything sits in its normal band, and Mate relaxes.' },
    tow: { face: 'Tow', start: 8, note: 'A long climb with a van behind. Gearbox oil passes 110 °C, then 120 °C, and cools again on the crest.' },
    regen: { face: 'DPF', start: 0, note: 'The particulate filter burns off. Exhaust temperature steps up, soot falls, and the REGEN tag shows until it finishes.' },
    crawl: { face: 'Trail', start: 0, note: 'A rocky climb in low range. Pitch and roll swing hard, and Mate leans with the car.' },
    park: { face: 'Mate', start: 0, note: 'Parked with the engine idling. Mate gets sleepy.' }
  };
  const LAUNCH_NOTE = 'A standing start at the drag strip. The shift lights fill with the revs and flash red at the shift point, and the pod times 0–100 km/h and the quarter mile.';
  const PALS = ['ink', 'sand', 'ice', 'night', 'green', 'amber'];
  const ALERT_IDS = ['atf', 'ect', 'egt', 'volt'];

  // ---------- The drive and the Launch run: the model is shared with Face Studio (assets/drive.js) ----------
  const advance = OBDDrive.advance;
  const run = OBDDrive.launch();
  const newRun = run.reset, launchSig = run.sig;
  const launchTick = (now) => (reduced ? 10 : Math.floor(now / 60));

  // ---------- State ----------
  let drive = OBDDrive.start('cold');
  let desk = OBDDrive.desk.start('work');   // the computer the pod sits beside in the last chapter
  let onDesk = false;               // the pod is on the desk: desk faces, the computer's values, no car alerts
  let faceIdx = 0;                  // in FACES on the drive, in DESK_FACES on the desk
  const palOf = {};                 // colour picked with Enter, per face
  let ack = false;                  // an alert dismissed with a button stays quiet until it clears
  let lockUntil = 0;                // a jump along the drive ignores the chapters it scrolls past
  let launchOn = false;             // the pod shows Launch, which runs its own drag-strip run
  const faces = () => (onDesk ? DESK_FACES : FACES);
  const noteNow = () => (onDesk ? DESK_NOTES[desk.scen] : SCENS[drive.scen].note);
  const faceByName = (n) => FACES.findIndex((f) => f.name === n);
  const withPal = (f) => Object.assign({}, f, { palette: palOf[f.name] || f.palette });

  // A stop on the drive, or the desk; each starts on its own face
  function setScen(id, fromUser) {
    const toDesk = id === 'desk';
    if (!toDesk && !SCENS[id]) return;
    if (!fromUser && (toDesk ? onDesk : !onDesk && drive.scen === id)) return;
    onDesk = toDesk;
    if (toDesk) faceIdx = 0;
    else {
      drive = Object.assign({}, drive, { scen: id, t: SCENS[id].start });
      if (id === 'regen' && drive.soot < 40) drive.soot = 62;
      faceIdx = Math.max(0, faceByName(SCENS[id].face));
    }
    ack = false;
    document.querySelectorAll('.trip button').forEach((b) => {
      if (b.dataset.go === id) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
    });
    $('nowNote').textContent = noteNow();
    paint();
  }

  // Launch takes the pod off the drive: its own note, no alerts, and a run that starts at the line.
  function syncMode() {
    const on = faces()[faceIdx].template === 'launch';
    if (on === launchOn) return;
    launchOn = on;
    if (on) newRun(performance.now() - 1200);
    $('nowNote').textContent = on ? LAUNCH_NOTE : noteNow();
  }

  // ---------- Drawing ----------
  const stageEl = $('stageFace');
  const driveTick = () => (reduced ? 10 : drive.tick);
  const tickNow = () => (reduced ? 10 : onDesk ? desk.tick : drive.tick);
  let galleryOn = false;

  function alertNow() {
    if (ack || onDesk) return null;
    const id = ALERT_IDS.find((k) => OBDFace.stateOf(OBDFace.cat[k], drive.sig[k]) === 'alarm');
    return id || null;
  }
  // An alert takes over every face except Mate (who reacts instead) and Launch (which isn't on this drive).
  const alertShown = () => (faces()[faceIdx].template === 'buddy' || faces()[faceIdx].template === 'launch' ? null : alertNow());

  function paintLaunch(now) {
    stageEl.innerHTML = OBDFace.render(withPal(faces()[faceIdx]), launchSig(now), null, launchTick(now), { still: reduced });
  }

  function paint() {
    syncMode();
    const now = performance.now(), base = withPal(faces()[faceIdx]);
    if (launchOn) {
      paintLaunch(now);
      stageEl.setAttribute('aria-label', base.name + ' face: ' + OBDFace.describe(base, launchSig(now)));
      $('nowFace').textContent = base.name;
    } else {
      const al = alertShown(), sig = onDesk ? desk.sig : drive.sig;
      const shown = al ? { name: 'Alert', template: 'hero', palette: base.palette, slots: [al] } : base;
      stageEl.innerHTML = OBDFace.render(shown, sig, onDesk ? null : drive.hist, tickNow());
      stageEl.setAttribute('aria-label', (al ? OBDFace.cat[al].name + ' alarm' : base.name + ' face') + ': ' + OBDFace.describe(shown, sig));
      $('nowFace').textContent = al ? OBDFace.cat[al].name + ', past its alarm level' : base.name;
    }
    if (galleryOn) {
      document.querySelectorAll('#faceList button').forEach((b, i) => {
        const f = withPal(FACES[i]), isLaunch = f.template === 'launch';
        b.querySelector('.face').innerHTML = isLaunch
          ? OBDFace.render(f, launchSig(now), null, 0, { still: true })
          : OBDFace.render(f, drive.sig, drive.hist, driveTick());
        b.setAttribute('aria-pressed', String(!onDesk && i === faceIdx));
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
    li.querySelector('button').addEventListener('click', () => {
      if (onDesk) setScen(drive.scen, true);      // a car face takes the pod back to the car
      faceIdx = i; ack = true; paint();
    });
    list.appendChild(li);
  });

  // ---------- The pod's buttons: back and next change the face, Enter changes its colours or quiets an alert ----------
  $('hwBack').addEventListener('click', () => { const n = faces().length; if (alertShown()) ack = true; else faceIdx = (faceIdx + n - 1) % n; paint(); });
  $('hwFwd').addEventListener('click', () => { if (alertShown()) ack = true; else faceIdx = (faceIdx + 1) % faces().length; paint(); });
  $('hwEnter').addEventListener('click', () => {
    if (alertShown()) { ack = true; paint(); return; }
    const f = faces()[faceIdx], cur = palOf[f.name] || f.palette;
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

  // ---------- Alert sounds: pick one to hear it. All six are made in the browser (assets/drive.js); nothing is downloaded. ----------
  const play = OBDDrive.sounds.play;
  const toneBtns = document.querySelectorAll('.tones button');
  toneBtns.forEach((b) => b.addEventListener('click', () => {
    toneBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    play(b.dataset.tone);
  }));

  // ---------- On the desk: pick what the computer is doing, and the pod (Desk Mate, PC stats) follows it ----------
  const deskBtns = document.querySelectorAll('.picks button[data-desk]');
  deskBtns.forEach((b) => b.addEventListener('click', () => {
    deskBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    desk = Object.assign({}, desk, { scen: b.dataset.desk, t: 0 });
    if (!onDesk) { setScen('desk', true); return; }
    $('nowNote').textContent = noteNow();
    paint();
  }));

  // ---------- The clips (faces, build, mount, gauge pod, desk): each plays while it's on screen; with reduced motion they wait for their controls ----------
  document.querySelectorAll('.clip video').forEach((clip) => {
    if (reduced || !('IntersectionObserver' in window)) { clip.controls = true; return; }
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting) clip.play().catch(() => { clip.controls = true; });  // autoplay refused (e.g. power saving)
      else clip.pause();
    }, { threshold: 0.4 }).observe(clip);
  });

  // ---------- Hear when it's ready: the sign-up goes to the gallery Worker (or the local one while testing) ----------
  const signup = $('signup');
  if (signup) {
    const API = /^(127\.0\.0\.1|localhost)$/.test(location.hostname) ? 'http://127.0.0.1:8787/api' : '/api';
    const f = signup.elements, status = signup.querySelector('.su-status'), btn = signup.querySelector('button[type=submit]');
    const OFFLINE = 'Couldn’t sign you up just now. Try again in a minute, or email hello@obdbuddy.app.';
    const say = (t, bad) => { status.textContent = t; status.classList.toggle('bad', !!bad); };
    f.email.addEventListener('input', () => f.email.removeAttribute('aria-invalid'));
    signup.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = f.email.value.trim();
      if (!email || !f.email.checkValidity()) {
        f.email.setAttribute('aria-invalid', 'true');
        say(email ? 'That email address doesn’t look right. Check it and try again.' : 'Enter your email address.', true);
        f.email.focus();
        return;
      }
      btn.disabled = true;
      say('Signing you up…');
      try {
        const r = await fetch(API + '/interest', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, car: f.car.value.trim(), website: f.website.value }) });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { say(j.error || OFFLINE, true); return; }
        signup.reset();
        say('You’re on the list. We’ll email you when orders open.');
      } catch (err) {
        say(OFFLINE, true);
      } finally {
        btn.disabled = false;
      }
    });
  }

  // ---------- Run ----------
  setScen('cold', true);
  setInterval(() => {
    if (document.hidden) return;
    drive = advance(drive);
    desk = OBDDrive.desk.advance(desk);
    if (ack && !ALERT_IDS.some((k) => OBDFace.stateOf(OBDFace.cat[k], drive.sig[k]) === 'alarm')) ack = false;
    paint();
  }, 250);
  setInterval(() => {                 // Launch's shift lights and timer need a faster frame than the drive
    if (document.hidden || !launchOn) return;
    paintLaunch(performance.now());
  }, 50);
})();
