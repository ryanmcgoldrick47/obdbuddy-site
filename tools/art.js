// Draws the site's pod illustrations as SVG files in ../assets. Run: node tools/art.js
// The pod and mount geometry is the concept's direction B, in millimetres (3.6 px per mm for the views).
const fs = require('fs');
const path = require('path');
const OUT = path.join(__dirname, '..', 'assets');
const n = (v) => { const r = Math.round(v * 10) / 10; return Object.is(r, -0) ? 0 : r; };
const at = (o) => Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== false).map(([k, v]) => `${k}="${v}"`).join(' ');
const E = (tag, o, inner = '') => `<${tag} ${at(o)}>${inner}</${tag}>`;
const C = (cx, cy, r, o = {}) => E('circle', Object.assign({ cx: n(cx), cy: n(cy), r: n(r) }, o));
const R = (x, y, w, h, rx, o = {}) => E('rect', Object.assign({ x: n(x), y: n(y), width: n(w), height: n(h), rx: rx ? n(rx) : undefined }, o));
const P = (d, o = {}) => E('path', Object.assign({ d: d }, o));
const poly = (pts) => 'M ' + pts.map((p) => n(p[0]) + ' ' + n(p[1])).join(' L ') + ' Z';
const seg = (x1, y1, x2, y2) => `M ${n(x1)} ${n(y1)} L ${n(x2)} ${n(y2)}`;
const rr4 = (x, y, w, h, tl, tr, br, bl) => `M ${n(x + tl)} ${n(y)} H ${n(x + w - tr)} A ${n(tr)} ${n(tr)} 0 0 1 ${n(x + w)} ${n(y + tr)} V ${n(y + h - br)} A ${n(br)} ${n(br)} 0 0 1 ${n(x + w - br)} ${n(y + h)} H ${n(x + bl)} A ${n(bl)} ${n(bl)} 0 0 1 ${n(x)} ${n(y + h - bl)} V ${n(y + tl)} A ${n(tl)} ${n(tl)} 0 0 1 ${n(x + tl)} ${n(y)} Z`;
const arc = (cx, cy, r, a0, a1) => {
  const k = Math.PI / 180;
  return `M ${n(cx + r * Math.cos(a0 * k))} ${n(cy + r * Math.sin(a0 * k))} A ${n(r)} ${n(r)} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${n(cx + r * Math.cos(a1 * k))} ${n(cy + r * Math.sin(a1 * k))}`;
};

const INK = '#1A1A1C', ORANGE = '#FF6A1A', GLASS = '#0A0A0B', EDGE = '#5A5A61', BTN = '#3C3C42', HEAD = '#56565D', CARD = '#FBFAF8';
const radial = (id) => `<radialGradient id="${id}" cx="0.4" cy="0.34" r="0.78"><stop offset="0" stop-color="#505057"></stop><stop offset="0.55" stop-color="#2D2D31"></stop><stop offset="1" stop-color="#1C1C1F"></stop></radialGradient>`;
const linear = (id) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#36363B"></stop><stop offset="0.22" stop-color="#55555C"></stop><stop offset="0.55" stop-color="#2B2B2F"></stop><stop offset="1" stop-color="#1A1A1D"></stop></linearGradient>`;
const shine = { fill: 'none', stroke: '#FFFFFF', 'stroke-opacity': 0.12, 'stroke-width': 2, 'stroke-linecap': 'round' };
const hidden = { fill: 'none', stroke: '#8C8C94', 'stroke-width': 1.2, 'stroke-dasharray': '4 3' };

function btn(cx, cy, r, icon) {
  let s = C(cx, cy, r, { fill: BTN, stroke: '#5E5E66', 'stroke-width': 1.2 });
  const u = r * 0.42, st = { fill: 'none', stroke: '#B0B0B8', 'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  if (icon === 'l') s += P(`M ${n(cx + u * 0.45)} ${n(cy - u)} L ${n(cx - u * 0.45)} ${n(cy)} L ${n(cx + u * 0.45)} ${n(cy + u)}`, st);
  if (icon === 'r') s += P(`M ${n(cx - u * 0.45)} ${n(cy - u)} L ${n(cx + u * 0.45)} ${n(cy)} L ${n(cx - u * 0.45)} ${n(cy + u)}`, st);
  if (icon === 'u') s += P(`M ${n(cx - u)} ${n(cy + u * 0.45)} L ${n(cx)} ${n(cy - u * 0.45)} L ${n(cx + u)} ${n(cy + u * 0.45)}`, st);
  if (icon === 'd') s += P(`M ${n(cx - u)} ${n(cy - u * 0.45)} L ${n(cx)} ${n(cy + u * 0.45)} L ${n(cx + u)} ${n(cy - u * 0.45)}`, st);
  if (icon === 'o') s += C(cx, cy, Math.max(2.2, r * 0.22), { fill: '#B0B0B8' });
  return s;
}
// ---------- Directions, drawn at 3.6 px per mm ----------
const S = 3.6;
// The pod is a plain cylinder, POD_R mm in radius: 52 mm across, the standard gauge size.
// With flatMm > 0 the body gets a flat of that half-width at the bottom (the 56 mm concept had one).
const POD_R = 26;
function puck(cx, cy, rMm, flatMm) {
  const r = rMm * S, h = flatMm * S, yF = cy + Math.sqrt(r * r - h * h);
  const d = h > 0
    ? `M ${n(cx - h)} ${n(yF)} A ${n(r)} ${n(r)} 0 1 1 ${n(cx + h)} ${n(yF)} Z`
    : `M ${n(cx - r)} ${n(cy)} A ${n(r)} ${n(r)} 0 1 1 ${n(cx + r)} ${n(cy)} A ${n(r)} ${n(r)} 0 1 1 ${n(cx - r)} ${n(cy)} Z`;
  return { d: d, yF: yF, top: cy - r };
}

function podViews() {
  const W = 568, Hd = 292, cy = 140, fx = 110, bx = 341.6, f = puck(fx, cy, POD_R, 0), b = puck(bx, cy, POD_R, 0);
  let s = `<defs>${radial('fB1')}${linear('fB2')}</defs>`;
  s += P(f.d, { fill: 'url(#fB1)', stroke: EDGE, 'stroke-width': 1.2 });
  s += C(fx, cy, 25 * S, { fill: GLASS }) + P(arc(fx, cy, 25 * S - 3, 200, 290), shine);
  s += P(b.d, { fill: 'url(#fB1)', stroke: EDGE, 'stroke-width': 1.2 });
  s += C(bx, cy, 24 * S, { fill: 'none', stroke: '#141416', 'stroke-width': 1.4 });
  const by = cy - 17 * S;
  s += btn(bx - 11 * S, by, 3.25 * S, 'l') + btn(bx, by, 4 * S, 'o') + btn(bx + 11 * S, by, 3.25 * S, 'r');
  const gcy = cy + 2 * S, p = 2.3;
  for (let j = -3; j <= 3; j++) for (let i = -4; i <= 4; i++) {
    const x = (i + (Math.abs(j) % 2 ? 0.5 : 0)) * p, y = j * p * 0.866;
    if (Math.hypot(x, y) <= 6.6) s += C(bx + x * S, gcy + y * S, 0.65 * S, { fill: '#0D0D0F' });
  }
  const uy = cy + 16 * S;
  s += R(bx - 16.2, uy - 6.1, 32.4, 12.2, 6.1, { fill: '#0D0D0F', stroke: '#4A4A50', 'stroke-width': 1 }) + R(bx - 9, uy - 1.5, 18, 3, 1.5, { fill: '#2E2E33' });
  // the dovetail slot, cut into the round bottom: 9.4 mm at the mouth, 12.4 mm at the roof, 3.2 mm deep
  const yO = cy + Math.sqrt(POD_R * POD_R - 4.7 * 4.7) * S, ty = yO - 3.2 * S, rP = POD_R * S;
  s += P(`M ${n(bx - 4.7 * S)} ${n(yO)} A ${n(rP)} ${n(rP)} 0 0 0 ${n(bx + 4.7 * S)} ${n(yO)} L ${n(bx + 6.2 * S)} ${n(ty)} L ${n(bx - 6.2 * S)} ${n(ty)} Z`, { fill: GLASS });
  const sx = 472.4, sw = 24 * S, h = f.yF - f.top;
  s += P(rr4(sx, f.top, sw, h, 1.5 * S, 4 * S, 4 * S, 1.5 * S), { fill: 'url(#fB2)', stroke: EDGE, 'stroke-width': 1.2 });
  s += R(sx - 2.2, cy - 25 * S, 2.2, 50 * S, 1, { fill: GLASS }) + R(sx + sw, by - 4 * S, 3.6, 8 * S, 1.6, { fill: BTN });
  s += R(sx + sw - 1.6, uy - 6.1, 1.6, 12.2, 0, { fill: '#0D0D0F' });
  s += P(`M ${n(sx + sw)} ${n(ty)} L ${n(sx + 3 * S)} ${n(ty)} L ${n(sx + 3 * S)} ${n(yO)}`, hidden);
  return { W: W, H: Hd, s: s };
}
// ---------- The mount, side on (y up, x towards the driver, origin at the dash crest) ----------
const dashY = (x) => Math.sqrt(250 * 250 - x * x) - 250;
function arrowH(x1, x2, y, w, hl, hw) {
  const d = Math.sign(x2 - x1);
  return P(seg(x1, y, x2 - d * hl, y), { stroke: INK, 'stroke-width': w, 'stroke-linecap': 'round' }) + P(poly([[x2, y], [x2 - d * hl, y - hw], [x2 - d * hl, y + hw]]), { fill: INK });
}
function arrowV(x, y1, y2, w, hl, hw) {
  const d = Math.sign(y2 - y1);
  return P(seg(x, y1, x, y2 - d * hl), { stroke: INK, 'stroke-width': w, 'stroke-linecap': 'round' }) + P(poly([[x, y2], [x - hw, y2 - d * hl], [x + hw, y2 - d * hl]]), { fill: INK });
}

function mount(X, Y, k, o) {
  const L = (x, y) => `${n(X(x))} ${n(Y(y))}`;
  let s = '';
  const pts = [];
  for (let x = o.x0; x <= o.x1 + 0.001; x += 1) pts.push([x, dashY(x)]);
  s += P(`M ${L(o.x0, o.y0)} ` + pts.map((p) => 'L ' + L(p[0], p[1])).join(' ') + ` L ${L(o.x1, o.y0)} Z`, { fill: o.main ? 'url(#fmDash)' : '#E4DED3' });
  s += P('M ' + pts.map((p) => L(p[0], p[1])).join(' L '), { fill: 'none', stroke: '#8a8378', 'stroke-width': o.main ? 2 : 1.4 });
  if (o.cable) s += P(o.cable, { fill: 'none', stroke: '#1C1C1F', 'stroke-width': n(2.8 * k) });
  const vb = [];
  for (let x = 17.5; x >= -17.501; x -= 2.5) vb.push([x, dashY(x)]);
  s += P(`M ${L(-17.5, 2.3)} L ${L(17.5, 2.3)} ` + vb.map((p) => 'L ' + L(p[0], p[1])).join(' ') + ' Z', { fill: '#6F6B64' });
  s += P(`M ${L(-17.5, 2.3)} L ${L(17.5, 2.3)} L ${L(17.5, 4.5)} Q ${L(17.5, 7)} ${L(15, 7)} L ${L(5.5, 7)} L ${L(5.5, 11)} A ${n(5.5 * k)} ${n(5.5 * k)} 0 0 0 ${L(-5.5, 11)} L ${L(-5.5, 7)} L ${L(-15, 7)} Q ${L(-17.5, 7)} ${L(-17.5, 4.5)} Z`, { fill: '#3B3B40' });
  // pod tint first, so the mount parts inside it stay crisp
  const pod = (dx) => o.crop
    ? `M ${L(-10 + dx, 50)} L ${L(-10 + dx, 20)} Q ${L(-10 + dx, 19)} ${L(-9 + dx, 19)} L ${L(13 + dx, 19)} Q ${L(14 + dx, 19)} ${L(14 + dx, 20)} L ${L(14 + dx, 50)}` +
      [[12, 50.8], [8, 49.2], [4, 50.8], [0, 49.2], [-4, 50.8], [-8, 49.2]].map((p) => ' L ' + L(p[0] + dx, p[1])).join('') + ' Z'
    : `M ${L(-10 + dx, 20)} Q ${L(-10 + dx, 19)} ${L(-9 + dx, 19)} L ${L(13 + dx, 19)} Q ${L(14 + dx, 19)} ${L(14 + dx, 20)} L ${L(14 + dx, 69.5)} Q ${L(14 + dx, 71)} ${L(12.5 + dx, 71)} L ${L(-6 + dx, 71)} Q ${L(-10 + dx, 71)} ${L(-10 + dx, 67)} Z`;
  const dx = o.dx || 0;
  if (o.ghost) s += P(pod(0), { fill: 'none', stroke: '#8a8378', 'stroke-width': 1.3, 'stroke-dasharray': '5 4' });
  s += P(pod(dx), { fill: '#2A2A2D', 'fill-opacity': 0.12 });
  if (o.main) s += P(poly([[X(-8.2), Y(22.6)], [X(-8.2), Y(24.2)], [X(-6), Y(24.2)], [X(-5), Y(22.6)]]), { fill: '#2A2A2D', 'fill-opacity': 0.45 });
  // head: hinge plate, neck, body and rail are one printed part
  s += C(X(0), Y(11), 6.5 * k, { fill: HEAD });
  s += P(poly([[X(-6.2), Y(13)], [X(6.2), Y(13)], [X(9.5), Y(14.8)], [X(-9.5), Y(14.8)]]), { fill: HEAD });
  s += P(rr4(X(-13), Y(21), 26 * k, 6.5 * k, 0, 1.2 * k, 1.2 * k, 1.2 * k), { fill: HEAD }); // the cradle's sides rise 2 mm up the round pod
  s += R(X(-13), Y(22.4), 24 * k, 3.4 * k, 0, { fill: HEAD });
  s += P(seg(X(-13), Y(22.4), X(11), Y(22.4)), { stroke: '#7A7A82', 'stroke-width': o.main ? 1.5 : 1 });
  // the latch finger is rooted near the screen end (x 11) and runs back to a tab behind the pod (x -17.5)
  s += R(X(-13), Y(18.8), 24 * k, 2.8 * k, 0, { fill: '#222226' }) + R(X(-8.4), Y(22.4), 5 * k, 3.6 * k, 0, { fill: '#222226' });
  let latch = P(`M ${L(11, 18.4)} L ${L(-16.5, 18.4)} Q ${L(-17.5, 18.4)} ${L(-17.5, 17.4)} L ${L(-17.5, 16.6)} Q ${L(-17.5, 15.6)} ${L(-16.5, 15.6)} L ${L(-13, 15.6)} L ${L(-13, 16.4)} L ${L(11, 16.4)} Z`, { fill: ORANGE });
  latch += P(poly([[X(-8), Y(18.4)], [X(-8), Y(23.8)], [X(-7), Y(23.8)], [X(-4), Y(18.4)]]), { fill: ORANGE });
  if (o.main) latch += [-14.2, -15.4, -16.6].map((x) => P(seg(X(x), Y(18.4), X(x), Y(17.6)), { stroke: '#B4470F', 'stroke-width': 1.5 })).join('');
  s += o.latchDeg ? `<g transform="rotate(${-o.latchDeg} ${n(X(11))} ${n(Y(17.4))})">${latch}</g>` : latch;
  s += C(X(0), Y(11), 3.4 * k, { fill: '#202024', stroke: '#6A6A72', 'stroke-width': o.main ? 1.5 : 1 });
  const hx = [];
  for (let i = 0; i < 6; i++) { const a = Math.PI / 3 * i + Math.PI / 6; hx.push([X(0) + 1.5 * k * Math.cos(a), Y(11) + 1.5 * k * Math.sin(a)]); }
  s += P(poly(hx), { fill: '#4E4E55' });
  // pod outline and details on top
  s += P(pod(dx), { fill: 'none', stroke: '#2A2A2D', 'stroke-width': o.main ? 2 : 1.4, 'stroke-linejoin': 'round' });
  const gTop = o.crop ? 50 : 70;
  s += R(X(14 + dx), Y(gTop), 0.6 * k, (gTop - 20) * k, 0, { fill: GLASS });
  if (!o.crop) s += R(X(-11 + dx), Y(66), 1 * k, 8 * k, 0.4 * k, { fill: BTN });
  if (o.main) s += P(`M ${L(-10, 22.6)} L ${L(-8.2, 22.6)} L ${L(-8.2, 24.2)} L ${L(-6, 24.2)} L ${L(-5, 22.6)} L ${L(11, 22.6)} L ${L(11, 19.4)}`, { fill: 'none', stroke: '#2A2A2D', 'stroke-width': 1.3, 'stroke-dasharray': '5 4' });
  if (o.plug !== undefined) {
    const p = o.plug;
    s += R(X(-23 + p), Y(33.3), 12.8 * k, 7 * k, 1.6 * k, { fill: '#1C1C1F' });
    s += P(poly([[X(-23 + p), Y(32.7)], [X(-27 + p), Y(31.2)], [X(-27 + p), Y(28.4)], [X(-23 + p), Y(26.9)]]), { fill: '#1C1C1F' });
  }
  return s;
}

function slideFrame(step) {
  const k = 2.4, W = 281, Hd = 211, X = (x) => 6 + (x + 34) * k, Y = (y) => 6 + (77 - y) * k, L = (x, y) => `${n(X(x))} ${n(Y(y))}`;
  const o = { x0: -34, x1: 78, y0: -6 };
  let s = '';
  if (step === 1) {
    o.plug = -5;
    o.cable = `M ${L(-32, 29.8)} C ${L(-34, 29.8)} ${L(-36, 26)} ${L(-36, 20)}`;
    s += mount(X, Y, k, o) + arrowH(X(-13), X(-27), Y(39), 2, 7, 4.5);
  } else if (step === 2) {
    o.latchDeg = 5.5;
    s += mount(X, Y, k, o) + arrowV(X(-15.3), Y(29), Y(16.2), 2, 7, 4.5);
  } else {
    o.dx = 38; o.ghost = true;
    s += mount(X, Y, k, o) + arrowH(X(21), X(36), Y(11), 2, 7, 4.5);
  }
  return { W: W, H: Hd, s: s };
}

// ---------- The live pod: front view on its mount, with room for the face ----------
function stagePod() {
  const W = 240, H = 292, cx = 120, cy = 112, f = puck(cx, cy, POD_R, 0);
  const dash = f.yF + 19 * S;                 // the pod's lowest point sits 19 mm above the dash
  const Ym = (mm) => dash - mm * S;           // a height above the dash, in px
  let s = '<defs>' + radial('sB1') +
    '<linearGradient id="sBar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5E5E65"></stop><stop offset="0.5" stop-color="#46464C"></stop><stop offset="1" stop-color="#303035"></stop></linearGradient>' +
    '<linearGradient id="sDash" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#CFC9BE" stop-opacity="0"></stop><stop offset="0.22" stop-color="#CFC9BE"></stop><stop offset="0.78" stop-color="#CFC9BE"></stop><stop offset="1" stop-color="#CFC9BE" stop-opacity="0"></stop></linearGradient>' +
    '<linearGradient id="sEdge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#9F978A" stop-opacity="0"></stop><stop offset="0.22" stop-color="#9F978A"></stop><stop offset="0.78" stop-color="#9F978A"></stop><stop offset="1" stop-color="#9F978A" stop-opacity="0"></stop></linearGradient>' +
    '<filter id="sBlur" x="-30%" y="-300%" width="160%" height="700%"><feGaussianBlur stdDeviation="3"></feGaussianBlur></filter></defs>';
  s += R(0, dash, W, H - dash, 0, { fill: 'url(#sDash)' });
  s += R(0, dash - 0.6, W, 1.2, 0, { fill: 'url(#sEdge)' });
  s += E('ellipse', { cx: cx, cy: n(dash + 1), rx: 58, ry: 4, fill: '#000000', 'fill-opacity': 0.25, filter: 'url(#sBlur)' });
  s += P(rr4(cx - 13 * S, Ym(5), 26 * S, 5 * S, 2.5 * S, 2.5 * S, 0, 0), { fill: '#36363B' });
  s += R(cx - 11.5 * S, Ym(5), 23 * S, 0.9, 0, { fill: '#FFFFFF', 'fill-opacity': 0.16 });
  s += R(cx - 5.5 * S, Ym(16), 11 * S, 11.5 * S, 2.6 * S, { fill: 'url(#sBar)' });
  // the head's top is a cradle that follows the pod 0.2 mm clear, 20 mm wide
  const rc = (POD_R + 0.2) * S, yC = cy + Math.sqrt((POD_R + 0.2) ** 2 - 100) * S, yB = Ym(14.4);
  s += P(`M ${n(cx - 10 * S)} ${n(yC)} A ${n(rc)} ${n(rc)} 0 0 0 ${n(cx + 10 * S)} ${n(yC)} L ${n(cx + 10 * S)} ${n(yB - 1.4 * S)} Q ${n(cx + 10 * S)} ${n(yB)} ${n(cx + 8.6 * S)} ${n(yB)} L ${n(cx - 8.6 * S)} ${n(yB)} Q ${n(cx - 10 * S)} ${n(yB)} ${n(cx - 10 * S)} ${n(yB - 1.4 * S)} Z`, { fill: HEAD });
  s += P(f.d, { fill: 'url(#sB1)', stroke: EDGE, 'stroke-width': 1.2 });
  s += C(cx, cy, 25 * S, { fill: GLASS }) + P(arc(cx, cy, 25 * S - 3, 200, 290), shine);
  return { W: W, H: H, s: s, face: { cx: cx, cy: cy, size: 160 } };
}

const svgFile = (o, label) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${o.W} ${o.H}" width="${o.W}" height="${o.H}" role="img" aria-label="${label}">${o.s}</svg>\n`;
const out = (name, o, label) => { fs.writeFileSync(path.join(OUT, name), svgFile(o, label)); console.log(name, o.W + 'x' + o.H, o.face ? 'face ' + JSON.stringify(o.face) : ''); };

out('pod-stage.svg', stagePod(), 'The pod from the front, on its mount');
out('pod-views.svg', podViews(), 'The pod from the front, the back and the side');
out('slide-1.svg', slideFrame(2), 'Side view: the tab behind the pod pressed down, so the latch lets go');
out('slide-2.svg', slideFrame(3), 'Side view: the pod slid off towards the driver, the mount left on the dash');
