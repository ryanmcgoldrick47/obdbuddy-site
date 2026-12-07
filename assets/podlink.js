/* OBDbuddy pod link: how Face Studio talks to a pod over USB (Web Serial) or Bluetooth (Web Bluetooth), and a
   simulated pod that answers the same way, for trying it without one. The protocol is in docs/pod-protocol.md:
   one JSON object per line each way; requests carry an "id", answers carry "re" (the request's id) and "ok". */
(function (root) {
  'use strict';
  const PROTOCOL = 1;
  const USB_VENDOR = 0x303A;                                   // Espressif: the pod's ESP32-S3 USB
  const BLE = {                                                // the pod's own GATT service: write lines to rx, get lines on tx
    service: '4f424462-7564-6479-0000-000000000001',
    rx: '4f424462-7564-6479-0000-000000000002',
    tx: '4f424462-7564-6479-0000-000000000003'
  };
  const enc = new TextEncoder(), dec = new TextDecoder();

  // Lines in, lines out: buffers partial reads into whole lines.
  function liner(onLine) {
    let buf = '';
    return (text) => {
      buf += text;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (line) onLine(line); }
      if (buf.length > 65536) buf = '';                        // a runaway line: drop it
    };
  }

  // ---------- Transports ----------
  class SerialTransport {
    static available() { return !!(root.navigator && navigator.serial); }
    get label() { return 'USB'; }
    async open(onLine, onClose) {
      this.port = await navigator.serial.requestPort({ filters: [{ usbVendorId: USB_VENDOR }] });
      await this.port.open({ baudRate: 115200 });
      this.writer = this.port.writable.getWriter();
      const push = liner(onLine);
      this.reading = (async () => {
        const reader = this.port.readable.getReader();
        this.reader = reader;
        try { for (;;) { const { value, done } = await reader.read(); if (done) break; push(dec.decode(value, { stream: true })); } }
        catch (e) { /* unplugged */ }
        finally { reader.releaseLock(); onClose(); }
      })();
    }
    async write(line) { await this.writer.write(enc.encode(line + '\n')); }
    async close() {
      try { if (this.reader) await this.reader.cancel(); } catch (e) { /* already gone */ }
      try { this.writer.releaseLock(); await this.port.close(); } catch (e) { /* already gone */ }
    }
  }

  class BleTransport {
    static available() { return !!(root.navigator && navigator.bluetooth); }
    get label() { return 'Bluetooth'; }
    async open(onLine, onClose) {
      this.device = await navigator.bluetooth.requestDevice({ filters: [{ services: [BLE.service] }] });
      this.device.addEventListener('gattserverdisconnected', onClose);
      const gatt = await this.device.gatt.connect(), svc = await gatt.getPrimaryService(BLE.service);
      this.rx = await svc.getCharacteristic(BLE.rx);
      const tx = await svc.getCharacteristic(BLE.tx), push = liner(onLine);
      tx.addEventListener('characteristicvaluechanged', (e) => push(dec.decode(e.target.value)));
      await tx.startNotifications();
    }
    async write(line) {                                         // 180-byte writes fit every phone's link
      const b = enc.encode(line + '\n');
      for (let i = 0; i < b.length; i += 180) await this.rx.writeValueWithoutResponse(b.slice(i, i + 180));
    }
    async close() { try { this.device.gatt.disconnect(); } catch (e) { /* already gone */ } }
  }

  class MockTransport {                                         // wires the client to a MockPod in this page
    constructor(pod) { this.pod = pod; }
    get label() { return 'Simulated pod'; }
    async open(onLine, onClose) { this.onClose = onClose; this.pod.attach((line) => setTimeout(() => onLine(line), 8 + Math.random() * 30)); }
    async write(line) { setTimeout(() => this.pod.receive(line), 8 + Math.random() * 30); }
    async close() { this.pod.detach(); if (this.onClose) this.onClose(); }
  }

  // ---------- The client ----------
  class PodLink {
    constructor(transport) { this.t = transport; this.seq = 0; this.wait = new Map(); this.handlers = {}; this.open = false; }
    on(ev, fn) { (this.handlers[ev] = this.handlers[ev] || []).push(fn); return this; }
    emit(ev, data) { (this.handlers[ev] || []).forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); }
    async connect(app) {
      await this.t.open((line) => this.line(line), () => this.closed());
      this.open = true;
      const hi = await this.request('hello', { v: PROTOCOL, app: app || 'Face Studio' });
      if (hi.v > PROTOCOL) throw new Error('This pod needs a newer Face Studio.');
      this.info = hi;
      return hi;
    }
    line(text) {
      let m;
      try { m = JSON.parse(text); } catch (e) { return; }      // boot messages and logs: not ours
      if (m.re != null && this.wait.has(m.re)) {
        const w = this.wait.get(m.re); this.wait.delete(m.re); clearTimeout(w.timer);
        if (m.ok) w.ok(m); else w.no(Object.assign(new Error(m.msg || 'The pod said no (' + (m.err || 'error') + ').'), { code: m.err }));
      } else if (m.ev) this.emit(m.ev, m);
    }
    request(op, args, ms) {
      if (!this.open) return Promise.reject(new Error('The pod isn’t connected.'));
      const id = ++this.seq, msg = Object.assign({ id: id, op: op }, args || {});
      return new Promise((ok, no) => {
        const timer = setTimeout(() => { this.wait.delete(id); no(new Error('The pod didn’t answer.')); }, ms || 4000);
        this.wait.set(id, { ok: ok, no: no, timer: timer });
        this.t.write(JSON.stringify(msg)).catch((e) => { clearTimeout(timer); this.wait.delete(id); no(e); });
      });
    }
    // A sound: begin, chunks of 2 kB, end with a CRC so the pod can check it arrived whole.
    async putSound(name, bytes) {
      await this.request('sound.begin', { name: name, bytes: bytes.length });
      for (let i = 0, seq = 0; i < bytes.length; i += 2048, seq++) await this.request('sound.data', { name: name, seq: seq, b64: b64(bytes.subarray(i, i + 2048)) });
      return this.request('sound.end', { name: name, crc32: crc32(bytes) });
    }
    closed() {
      if (!this.open) return;
      this.open = false;
      this.wait.forEach((w) => { clearTimeout(w.timer); w.no(new Error('The pod disconnected.')); });
      this.wait.clear();
      this.emit('close');
    }
    async close() { await this.t.close(); this.closed(); }
  }

  // ---------- Helpers ----------
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crc32(bytes) { let c = 0xFFFFFFFF; for (let i = 0; i < bytes.length; i++) c = CRC[(c ^ bytes[i]) & 255] ^ (c >>> 8); return ((c ^ 0xFFFFFFFF) >>> 0).toString(16).padStart(8, '0'); }
  function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s); }
  function unb64(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }

  // ---------- A simulated pod: the same answers as the real one, kept in memory ----------
  class MockPod {
    constructor(opts) {
      opts = opts || {};
      this.store = 1048576;                                    // 1 MB for faces and sounds
      this.slots = 16;
      this.faces = (opts.faces || []).map((f) => root.OBDFile.cleanFace(f));
      this.active = 0;
      this.profile = null;
      this.sounds = {};                                        // name -> bytes
      this.incoming = {};
      this.drive = root.OBDDrive.start('hwy');
      this.timer = null; this.liveIds = null; this.out = null;
      this.listeners = [];
    }
    attach(out) { this.out = out; this.tick(); }
    detach() { this.out = null; this.liveIds = null; clearInterval(this.timer); this.timer = null; }
    onChange(fn) { this.listeners.push(fn); }
    changed() { this.listeners.forEach((fn) => fn(this)); }
    send(o) { if (this.out) this.out(JSON.stringify(o)); }
    used() {
      let n = 0;
      this.faces.forEach((f) => { n += JSON.stringify(f).length; });
      Object.keys(this.sounds).forEach((k) => { n += this.sounds[k].length; });
      if (this.profile) n += JSON.stringify(this.profile).length;
      return n;
    }
    tick() {
      clearInterval(this.timer);
      this.timer = setInterval(() => {
        this.drive = root.OBDDrive.advance(this.drive);
        if (this.liveIds && this.out) {
          const sig = {};
          this.liveIds.forEach((id) => { if (this.drive.sig[id] != null) sig[id] = Math.round(this.drive.sig[id] * 100) / 100; });
          this.send({ ev: 'live', t: this.drive.t, sig: sig });
        }
        this.changed();
      }, 250);
    }
    // the pod's own buttons (the simulated pod has them too)
    press(b) {
      if (!this.faces.length) return;
      if (b === 'back') this.active = (this.active + this.faces.length - 1) % this.faces.length;
      if (b === 'fwd') this.active = (this.active + 1) % this.faces.length;
      this.send({ ev: 'face', slot: this.active });
      this.changed();
    }
    receive(line) {
      let m;
      try { m = JSON.parse(line); } catch (e) { return; }
      const ok = (o) => this.send(Object.assign({ re: m.id, ok: true }, o || {}));
      const no = (err, msg) => this.send({ re: m.id, ok: false, err: err, msg: msg });
      const F = root.OBDFile;
      try {
        switch (m.op) {
          case 'hello': return ok({ v: PROTOCOL, model: 'OBDbuddy', fw: '0.1.0-sim', name: 'Simulated pod', slots: this.slots, store: { used: this.used(), size: this.store }, active: this.active, car: { proto: 'ISO 15765-4 CAN 11/500 (simulated)' } });
          case 'status': return ok({ store: { used: this.used(), size: this.store }, active: this.active, faces: this.faces.length, slots: this.slots });
          case 'faces': return ok({ faces: this.faces.map((f, i) => ({ slot: i, name: f.name, template: f.template, size: JSON.stringify(f).length })), active: this.active });
          case 'face.get': return this.faces[m.slot] ? ok({ face: this.faces[m.slot] }) : no('slot', 'There’s no face in that slot.');
          case 'face.put': {
            const f = F.cleanFace(m.face), size = JSON.stringify(f).length;
            if (m.slot != null && this.faces[m.slot]) { this.faces[m.slot] = f; this.changed(); return ok({ slot: m.slot }); }
            if (this.faces.length >= this.slots) return no('full', 'The pod holds ' + this.slots + ' faces. Remove one first.');
            if (this.used() + size > this.store) return no('space', 'The pod is out of space.');
            this.faces.push(f); this.changed();
            return ok({ slot: this.faces.length - 1 });
          }
          case 'face.del':
            if (!this.faces[m.slot]) return no('slot', 'There’s no face in that slot.');
            if (this.faces.length === 1) return no('last', 'The pod keeps at least one face.');
            this.faces.splice(m.slot, 1);
            if (this.active >= this.faces.length) this.active = this.faces.length - 1;
            this.changed(); return ok();
          case 'face.show':
            if (!this.faces[m.slot]) return no('slot', 'There’s no face in that slot.');
            this.active = m.slot; this.changed(); return ok();
          case 'profile.get': return ok({ profile: this.profile });
          case 'profile.put': this.profile = F.cleanProfile(m.profile); this.changed(); return ok({ pids: this.profile.pids.length });
          case 'sound.begin':
            if (!/^my_[a-z0-9_]{1,24}$/.test(m.name)) return no('name', 'Sound names start with my_.');
            if (!(m.bytes > 0 && m.bytes <= 200000)) return no('size', 'Sounds can be up to 200 kB.');
            if (this.used() + m.bytes > this.store) return no('space', 'The pod is out of space.');
            this.incoming[m.name] = { bytes: m.bytes, parts: [] }; return ok();
          case 'sound.data': {
            const s = this.incoming[m.name];
            if (!s || m.seq !== s.parts.length) return no('seq', 'A piece of the sound went missing. Send it again.');
            s.parts.push(unb64(m.b64)); return ok();
          }
          case 'sound.end': {
            const s = this.incoming[m.name]; delete this.incoming[m.name];
            if (!s) return no('seq', 'That sound wasn’t started.');
            const all = new Uint8Array(s.bytes); let at = 0;
            s.parts.forEach((p) => { all.set(p, at); at += p.length; });
            if (at !== s.bytes || crc32(all) !== m.crc32) return no('crc', 'The sound arrived damaged. Send it again.');
            this.sounds[m.name] = all; this.changed(); return ok();
          }
          case 'sounds': return ok({ sounds: Object.keys(this.sounds).map((k) => ({ name: k, bytes: this.sounds[k].length })) });
          case 'sound.del': delete this.sounds[m.name]; this.changed(); return ok();
          case 'sound.play': return ok();
          case 'live':
            this.liveIds = m.on ? (Array.isArray(m.ids) ? m.ids.slice(0, 32) : Object.keys(this.drive.sig)) : null;
            return ok({ hz: 4 });
          case 'pid.test': {                                     // asks the car once; here, a made-up reply
            const p = m.pid || {};
            if (F.READ_MODES.indexOf(String(p.mode || '').toUpperCase()) < 0) return no('mode', 'The pod only sends reading requests.');
            const bytes = [100 + Math.floor(Math.random() * 40), Math.floor(Math.random() * 256)];
            let value = null;
            try { value = F.compile(p.formula || 'A')(bytes); } catch (e) { return no('formula', e.message); }
            return ok({ bytes: bytes, value: value });
          }
          default: return no('op', 'The pod doesn’t know “' + m.op + '”.');
        }
      } catch (e) { return no('bad', e.message); }
    }
  }

  root.OBDPod = { PROTOCOL, BLE, USB_VENDOR, PodLink, SerialTransport, BleTransport, MockTransport, MockPod, crc32 };
})(window);
