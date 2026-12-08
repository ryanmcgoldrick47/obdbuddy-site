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

  // ---------- Alert sounds: pick one to hear it. All six are made in the browser (assets/drive.js); nothing is downloaded. ----------
  const play = OBDDrive.sounds.play;
  const toneBtns = document.querySelectorAll('.tones button');
  toneBtns.forEach((b) => b.addEventListener('click', () => {
    toneBtns.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    play(b.dataset.tone);
  }));

  // ---------- The clips (faces, build, mount, gauge pod): each plays while it's on screen; with reduced motion they wait for their controls ----------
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
    if (ack && !ALERT_IDS.some((k) => OBDFace.stateOf(OBDFace.cat[k], drive.sig[k]) === 'alarm')) ack = false;
    paint();
  }, 250);
  setInterval(() => {                 // Launch's shift lights and timer need a faster frame than the drive
    if (document.hidden || !launchOn) return;
    paintLaunch(performance.now());
  }, 50);
})();
