// プリミティブで組んだキャラクター・木のモデル。前方は -Z。
// 通常のスクリプト（ES モジュールではない）。THREE はグローバル、公開関数は window.WSM に載せる。
(function () {
'use strict';

const geoCache = {};
const G = (k, f) => geoCache[k] || (geoCache[k] = f());
const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.5, ...o });

function finalize(g) {
  const mats = new Set();
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; [].concat(o.material).forEach(m => mats.add(m)); } });
  g.userData.mats = [...mats];
  if (!g.userData.anim) g.userData.anim = () => {};
  return g;
}

function setFlash(g, f) {
  for (const m of g.userData.mats) if (m.emissive) m.emissive.setRGB(f, f * 0.9, f * 0.9);
}

function addEyes(g, y, z, spread, r, angry) {
  const white = mat(0xffffff, { roughness: 0.25 });
  const black = mat(0x111122, { roughness: 0.2 });
  const browM = mat(0x2a1a10);
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(G('eyeW' + r, () => new THREE.SphereGeometry(r, 14, 10)), white);
    w.position.set(s * spread, y, z); g.add(w);
    const p = new THREE.Mesh(G('eyeP' + r, () => new THREE.SphereGeometry(r * 0.58, 12, 8)), black);
    p.position.set(s * spread, y + r * 0.05, z - r * 0.55); g.add(p);
    const h = new THREE.Mesh(G('eyeH' + r, () => new THREE.SphereGeometry(r * 0.2, 8, 6)), white);
    h.position.set(s * spread + r * 0.2, y + r * 0.3, z - r * 1.05); g.add(h);
    if (angry) {
      const b = new THREE.Mesh(G('brow' + r, () => new THREE.BoxGeometry(r * 1.9, r * 0.38, r * 0.4)), browM);
      b.position.set(s * spread - s * r * 0.1, y + r * 1.05, z - r * 0.5);
      b.rotation.z = s * 0.5; g.add(b);
    }
  }
}

function addGun(g, x, y, z, enemy) {
  const m = mat(enemy ? 0x333344 : 0xffd23f, { roughness: 0.35 });
  const barrel = new THREE.Mesh(G('gun', () => new THREE.CylinderGeometry(0.09, 0.12, 0.6, 10)), m);
  barrel.rotation.x = Math.PI / 2; barrel.position.set(x, y, z); g.add(barrel);
  const tank = new THREE.Mesh(G('gunTank', () => new THREE.SphereGeometry(0.17, 10, 8)), mat(enemy ? 0x7a2040 : 0x4fd8ff));
  tank.position.set(x, y + 0.12, z + 0.3); g.add(tank);
}

function makeOctopus(color, angry) {
  const g = new THREE.Group(); const m = mat(color);
  const head = new THREE.Mesh(G('octoHead', () => new THREE.SphereGeometry(0.7, 20, 16)), m);
  head.scale.set(1, 1.1, 1.05); head.position.y = 0.8; g.add(head);
  const tents = [];
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2; const piv = new THREE.Group();
    piv.position.set(Math.cos(a) * 0.4, 0.35, Math.sin(a) * 0.4); piv.rotation.y = -a;
    const t = new THREE.Mesh(G('octoTent', () => new THREE.CapsuleGeometry(0.13, 0.75, 4, 8)), m);
    t.rotation.z = -Math.PI / 2; t.position.x = 0.45; piv.add(t); g.add(piv); tents.push(piv);
  }
  addEyes(g, 1.0, -0.62, 0.26, 0.17, angry);
  addGun(g, 0, 0.45, -0.85, angry);
  g.userData.anim = (t) => tents.forEach((p, i) => { p.rotation.z = -0.35 + Math.sin(t * 5 + i * 0.8) * 0.28; });
  return finalize(g);
}

function makeSquid(color, angry) {
  const g = new THREE.Group(); const m = mat(color);
  const m2 = mat(new THREE.Color(color).multiplyScalar(0.8));
  const mantle = new THREE.Mesh(G('sqMantle', () => new THREE.ConeGeometry(0.5, 1.7, 16)), m);
  mantle.rotation.x = -Math.PI / 2; mantle.position.set(0, 0.55, -0.35); g.add(mantle);
  for (const s of [-1, 1]) {
    const f = new THREE.Mesh(G('sqFin', () => new THREE.CylinderGeometry(0.45, 0.45, 0.05, 3)), m2);
    f.position.set(s * 0.32, 0.55, -0.85); f.rotation.y = s * Math.PI / 6 + Math.PI / 2; g.add(f);
  }
  const head = new THREE.Mesh(G('sqHead', () => new THREE.SphereGeometry(0.45, 16, 12)), m);
  head.position.set(0, 0.55, 0.75); g.add(head);
  const tents = [];
  for (let i = 0; i < 8; i++) {
    const piv = new THREE.Group(); piv.position.set((i - 3.5) * 0.09, 0.45, 1.05);
    const long = i === 1 || i === 6;
    const t = new THREE.Mesh(G(long ? 'sqTentL' : 'sqTent', () => new THREE.CapsuleGeometry(0.07, long ? 1.0 : 0.6, 4, 6)), m);
    t.rotation.x = Math.PI / 2; t.position.z = long ? 0.55 : 0.35; piv.add(t); g.add(piv);
    piv.userData.base = (i - 3.5) * 0.12; tents.push(piv);
  }
  addEyes(g, 0.86, 0.52, 0.3, 0.17, angry);
  addGun(g, 0, 0.4, -1.3, angry);
  g.userData.anim = (t) => tents.forEach((p, i) => { p.rotation.y = p.userData.base + Math.sin(t * 6 + i) * 0.18; });
  return finalize(g);
}

function makeFish(color, angry) {
  const g = new THREE.Group(); const m = mat(color);
  const belly = mat(new THREE.Color(color).lerp(new THREE.Color(0xffffff), 0.6));
  const body = new THREE.Mesh(G('fishBody', () => new THREE.SphereGeometry(0.6, 18, 14)), m);
  body.scale.set(0.8, 0.85, 1.3); body.position.y = 0.55; g.add(body);
  const b2 = new THREE.Mesh(G('fishBody', null), belly);
  b2.scale.set(0.72, 0.6, 1.18); b2.position.y = 0.42; g.add(b2);
  const tailPiv = new THREE.Group(); tailPiv.position.set(0, 0.55, 0.7); g.add(tailPiv);
  const tail = new THREE.Mesh(G('fishTail', () => new THREE.ConeGeometry(0.5, 0.75, 3)), m);
  tail.scale.set(0.25, 1, 1); tail.rotation.x = -Math.PI / 2; tail.position.z = 0.4; tailPiv.add(tail);
  const dorsal = new THREE.Mesh(G('fishTail', null), m);
  dorsal.scale.set(0.2, 0.7, 0.8); dorsal.position.set(0, 1.12, 0.15); dorsal.rotation.x = 0.5; g.add(dorsal);
  addEyes(g, 0.8, -0.55, 0.3, 0.19, angry);
  addGun(g, 0, 0.35, -0.95, angry);
  g.userData.anim = (t, s = 1) => { tailPiv.rotation.y = Math.sin(t * 10 * s) * 0.45; };
  return finalize(g);
}

function makePuffer(color, angry) {
  const g = new THREE.Group(); const m = mat(color); const sm = mat(0xfff3c4);
  const body = new THREE.Mesh(G('puffBody', () => new THREE.SphereGeometry(0.75, 18, 14)), m);
  body.position.y = 0.65; g.add(body);
  const ico = new THREE.IcosahedronGeometry(0.75, 1); const pos = ico.attributes.position; const seen = new Set();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pos.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(pos, i);
    const k = v.toArray().map(n => n.toFixed(2)).join(); if (seen.has(k)) continue; seen.add(k);
    if (v.z < -0.5 && Math.abs(v.x) < 0.5 && v.y > -0.2) continue; // 顔まわりは空ける
    const s = new THREE.Mesh(G('spike', () => new THREE.ConeGeometry(0.07, 0.28, 5)), sm);
    const n = v.clone().normalize(); s.position.copy(n.clone().multiplyScalar(0.8)).add(new THREE.Vector3(0, 0.65, 0));
    s.quaternion.setFromUnitVectors(up, n); g.add(s);
  }
  addEyes(g, 0.95, -0.6, 0.28, 0.17, angry);
  const mouth = new THREE.Mesh(G('puffMouth', () => new THREE.TorusGeometry(0.1, 0.04, 6, 12)), mat(0x552222));
  mouth.position.set(0, 0.55, -0.74); g.add(mouth);
  return finalize(g);
}

function makeCreature(sp, color, angry) {
  return { octopus: makeOctopus, squid: makeSquid, fish: makeFish, puffer: makePuffer }[sp](color, angry);
}

function makeOak() {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(G('oakTrunk', () => new THREE.CylinderGeometry(0.45, 0.7, 3.0, 10)), mat(0x7a4b2a));
  trunk.position.y = 1.5; g.add(trunk);
  const leafM = mat(0x3fae4a, { flatShading: true }), leaf2 = mat(0x2f8f3c, { flatShading: true });
  const leaves = new THREE.Group(); g.add(leaves);
  [[0, 3.6, 0.1, 1.5, leafM], [0.9, 3.2, 0.4, 1.1, leaf2], [-0.9, 3.3, 0.2, 1.15, leaf2], [0.1, 4.5, 0.2, 1.0, leafM]].forEach(([x, y, z, r, lm]) => {
    const l = new THREE.Mesh(G('leaf' + r, () => new THREE.IcosahedronGeometry(r, 0)), lm); l.position.set(x, y, z); leaves.add(l);
  });
  addEyes(g, 2.1, -0.5, 0.2, 0.15, true);
  const mouth = new THREE.Mesh(G('oakMouth', () => new THREE.CylinderGeometry(0.18, 0.18, 0.2, 12)), mat(0x2a1208));
  mouth.rotation.x = Math.PI / 2; mouth.position.set(0, 1.45, -0.56); g.add(mouth);
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(G('branch', () => new THREE.CylinderGeometry(0.1, 0.16, 1.1, 6)), mat(0x7a4b2a));
    arm.position.set(s * 0.8, 1.9, 0); arm.rotation.z = -s * 1.0; g.add(arm);
  }
  g.userData.anim = (t) => { leaves.rotation.z = Math.sin(t * 1.5) * 0.04; };
  return finalize(g);
}

function makePalm() {
  const g = new THREE.Group();
  const c1 = mat(0x9c6b3c), c2 = mat(0x8a5a30);
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Mesh(G('palmSeg' + i, () => new THREE.CylinderGeometry(0.3 - i * 0.025, 0.34 - i * 0.025, 0.9, 8)), i % 2 ? c2 : c1);
    s.position.set(i * i * 0.04, 0.45 + i * 0.85, 0); s.rotation.z = -i * 0.05; g.add(s);
  }
  const top = new THREE.Group(); top.position.set(0.68, 4.3, 0); g.add(top);
  const lm = mat(0x45b84f, { flatShading: true });
  for (let k = 0; k < 7; k++) {
    const piv = new THREE.Group(); piv.rotation.y = k / 7 * Math.PI * 2;
    const leaf = new THREE.Mesh(G('palmLeaf', () => new THREE.BoxGeometry(1.9, 0.06, 0.45)), lm);
    leaf.position.x = 0.95; piv.add(leaf); piv.rotation.z = -0.35; top.add(piv);
  }
  const cm = mat(0x5a3a1a);
  for (let k = 0; k < 3; k++) {
    const c = new THREE.Mesh(G('coco', () => new THREE.SphereGeometry(0.18, 10, 8)), cm);
    c.position.set(Math.cos(k * 2.1) * 0.22, -0.2, Math.sin(k * 2.1) * 0.22); top.add(c);
  }
  addEyes(g, 1.9, -0.32, 0.17, 0.13, true);
  const mouth = new THREE.Mesh(G('oakMouth', () => new THREE.CylinderGeometry(0.18, 0.18, 0.2, 12)), mat(0x2a1208));
  mouth.rotation.x = Math.PI / 2; mouth.scale.setScalar(0.7); mouth.position.set(0.04, 1.4, -0.33); g.add(mouth);
  g.userData.anim = (t) => { top.rotation.y = Math.sin(t * 0.8) * 0.15; };
  return finalize(g);
}

function makeBush() {
  const g = new THREE.Group();
  const m = mat(0x4cbf56, { flatShading: true });
  for (let i = 0; i < 3; i++) {
    const b = new THREE.Mesh(G('bush', () => new THREE.IcosahedronGeometry(0.6, 0)), m);
    b.position.set((i - 1) * 0.6, 0.4 + (i === 1 ? 0.2 : 0), 0); b.scale.setScalar(i === 1 ? 1.1 : 0.85); g.add(b);
  }
  return finalize(g);
}

function makeRock() {
  const r = new THREE.Mesh(G('rock', () => new THREE.DodecahedronGeometry(0.7, 0)), mat(0x9aa3a8, { flatShading: true }));
  r.scale.set(1.2, 0.7, 1); const g = new THREE.Group(); g.add(r); return finalize(g);
}

function makeCoral() {
  const g = new THREE.Group();
  const colors = [0xff7aa8, 0xffa24c, 0xc77dff, 0x55e0a0];
  const m = mat(colors[Math.floor(Math.random() * colors.length)]);
  for (let i = 0; i < 4; i++) {
    const c = new THREE.Mesh(G('coral', () => new THREE.CylinderGeometry(0.08, 0.14, 1.0, 6)), m);
    c.position.set((Math.random() - 0.5) * 0.6, 0.45, (Math.random() - 0.5) * 0.6);
    c.rotation.set((Math.random() - 0.5) * 0.8, 0, (Math.random() - 0.5) * 0.8); g.add(c);
  }
  return finalize(g);
}

// アイテム：色つきの泡の中に形で種類が分かるしるし（heal＝十字 / double＝玉2つ / speed＝矢印 / shield＝輪）
const ITEM_COLORS = { heal: 0xff5d8f, double: 0xffa62b, speed: 0x5dff9a, shield: 0x6fd6ff };
function makeItem(type) {
  const g = new THREE.Group(); const col = ITEM_COLORS[type];
  const m = mat(col, { emissive: col, emissiveIntensity: 0.55, roughness: 0.3 });
  const icon = new THREE.Group(); g.add(icon);
  if (type === 'heal') {
    icon.add(new THREE.Mesh(G('itBoxA', () => new THREE.BoxGeometry(0.75, 0.24, 0.24)), m));
    icon.add(new THREE.Mesh(G('itBoxB', () => new THREE.BoxGeometry(0.24, 0.75, 0.24)), m));
  } else if (type === 'double') {
    for (const s of [-1, 1]) { const b = new THREE.Mesh(G('itBall', () => new THREE.SphereGeometry(0.2, 12, 8)), m); b.position.x = s * 0.24; icon.add(b); }
  } else if (type === 'speed') {
    for (const y of [-0.12, 0.2]) { const c = new THREE.Mesh(G('itCone', () => new THREE.ConeGeometry(0.26, 0.3, 4)), m); c.position.y = y; icon.add(c); }
  } else {
    icon.add(new THREE.Mesh(G('itRing', () => new THREE.TorusGeometry(0.32, 0.08, 8, 20)), m));
  }
  const shell = new THREE.Mesh(G('itShell', () => new THREE.SphereGeometry(0.62, 18, 12)),
    new THREE.MeshStandardMaterial({ color: col, transparent: true, opacity: 0.28, roughness: 0.1, emissive: col, emissiveIntensity: 0.25, depthWrite: false }));
  g.add(shell);
  g.userData.anim = t => { icon.rotation.y = t * 2.4; shell.scale.setScalar(1 + Math.sin(t * 6) * 0.06); };
  return finalize(g);
}

window.WSM = { mat, setFlash, makeOctopus, makeSquid, makeFish, makePuffer, makeCreature, makeOak, makePalm, makeBush, makeRock, makeCoral, makeItem, ITEM_COLORS };
})();
