// キャラクター・木のモデル。前方は -Z。
// 通常のスクリプト（ES モジュールではない）。THREE はグローバル、公開関数は window.WSM に載せる。
(function () {
'use strict';

const geoCache = {};
const G = (k, f) => geoCache[k] || (geoCache[k] = f());
// ---------- アニメ調（トゥーン）：はっきりした 3 段の陰・つるっとした白いツヤ・ふちの明るさ・輪郭線 ----------
const toonRamp = (() => { const t = new THREE.DataTexture(new Uint8Array([120, 120, 120, 255, 200, 200, 200, 255, 255, 255, 255, 255]), 3, 1);
  t.minFilter = t.magFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; })();
const TOON_GLSL = `
varying vec3 vObj; varying vec3 vSuck;
`;
// o.gloss：ツヤの強さ（0〜1）/ o.suckers：タコの足の裏の吸盤を描く
function toon(color, o = {}) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: toonRamp });
  for (const k of ['emissive', 'emissiveIntensity', 'transparent', 'opacity', 'depthWrite', 'side']) if (o[k] !== undefined) m[k] = o[k];
  const gloss = o.gloss ?? (o.roughness !== undefined && o.roughness < 0.4 ? 0.9 : 0.55);
  m.defines = { GLOSS: gloss.toFixed(2) };
  if (o.suckers) m.defines.SUCKERS = '';
  m.onBeforeCompile = sh => {
    sh.vertexShader = TOON_GLSL + 'attribute vec3 aSuck;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vSuck = aSuck;');
    sh.fragmentShader = TOON_GLSL + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      #ifdef SUCKERS
        float rad = vSuck.z, spc = max(rad * 1.5, 0.045);
        float band = smoothstep(rad * 1.5, rad * 1.15, abs(vSuck.y));
        diffuseColor.rgb = mix(diffuseColor.rgb, mix(diffuseColor.rgb, vec3(1.0, 0.9, 0.95), 0.45), band);
        float d = length(vec2((fract(vSuck.x / spc) - 0.5) * spc, vSuck.y)), rr = spc * 0.42;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.87, 0.93), step(d, rr) * band);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.56, 0.68), step(d, rr * 0.52) * band);
      #endif`).replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec3 Vd = normalize(vViewPosition);
      #if NUM_DIR_LIGHTS > 0
        vec3 Hd = normalize(directionalLights[0].direction + Vd);
        float spec = smoothstep(0.975, 0.985, dot(normal, Hd)) + 0.18 * smoothstep(0.9, 0.91, dot(normal, Hd));
        totalEmissiveRadiance += vec3(spec * GLOSS);
      #endif
      totalEmissiveRadiance += diffuseColor.rgb * 0.3 * smoothstep(0.6, 0.72, 1.0 - abs(dot(normal, Vd)));`);
  };
  return m;
}
const mat = toon;
// 輪郭線：同じ形を少し太らせて裏側だけ濃い色で描く（形が変わるタコの足にもそのまま付いてくる）
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1d1633, side: THREE.BackSide });
outlineMat.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed = position + normal * 0.03;'); };

function finalize(g) {
  const mats = new Set(), meshes = [];
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; [].concat(o.material).forEach(m => mats.add(m)); meshes.push(o); } });
  for (const o of meshes) {
    if (o.userData.noLine) continue;
    const gm = o.geometry; if (!gm.boundingSphere) gm.computeBoundingSphere();
    if (gm.boundingSphere.radius < 0.12 || o.material.side === THREE.BackSide) continue; // 小さすぎる物（トゲ・目の光）は線なし
    const line = new THREE.Mesh(gm, outlineMat); line.raycast = () => {}; o.add(line);
  }
  g.userData.mats = [...mats];
  if (!g.userData.anim) g.userData.anim = () => {};
  return g;
}

function setFlash(g, f) {
  for (const m of g.userData.mats) if (m.emissive) {
    const base = m.userData.baseEmissive;
    m.emissive.setRGB((base?.r ?? 0) + f, (base?.g ?? 0) + f * 0.9, (base?.b ?? 0) + f * 0.9);
  }
}

// o.iris：黒目のまわりの色（茶色など）/ o.lid：まぶたの色（体の色）
function addEyes(g, y, z, spread, r, angry, o = {}) {
  const white = toon(0xffffff, { gloss: 0.4 });
  const black = toon(0x15122a, { gloss: 1 });
  const shine = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const browM = toon(0x2a1a2a, { gloss: 0.2 });
  const irisM = o.iris !== undefined ? toon(o.iris, { gloss: 1 }) : null, lidM = o.lid !== undefined ? toon(o.lid, { gloss: 0.6 }) : null;
  for (const s of [-1, 1]) {
    const w = new THREE.Mesh(G('eyeW' + r, () => new THREE.SphereGeometry(r, 28, 20)), white);
    w.position.set(s * spread, y, z); g.add(w);
    if (irisM) {
      const ir = new THREE.Mesh(G('eyeI' + r, () => new THREE.SphereGeometry(r * 0.66, 24, 16)), irisM);
      ir.position.set(s * spread, y - r * 0.05, z - r * 0.6); ir.scale.z = 0.7; g.add(ir);
    }
    const pr = irisM ? 0.36 : 0.6;
    const p = new THREE.Mesh(G('eyeP' + r + pr, () => new THREE.SphereGeometry(r * pr, 24, 16)), black);
    p.position.set(s * spread, y + (irisM ? -r * 0.05 : r * 0.05), z - r * (irisM ? 0.86 : 0.56)); p.scale.z = 0.85; g.add(p);
    const h = new THREE.Mesh(G('eyeH' + r, () => new THREE.SphereGeometry(r * 0.2, 12, 8)), shine);
    h.position.set(s * spread + r * 0.22, y + r * 0.22, z - r * (irisM ? 1.12 : 1.0)); g.add(h);
    if (lidM) { // 上まぶた：目の上側を体の色でおおう（怒っていると内側が下がる）
      const lid = new THREE.Mesh(G('lid' + r, () => new THREE.SphereGeometry(r * 1.08, 28, 12, 0, Math.PI * 2, 0, 0.85)), lidM);
      lid.position.set(s * spread, y, z); lid.rotation.set(angry ? -0.45 : -0.15, 0, angry ? -s * 0.45 : s * 0.12); lid.userData.noLine = true; g.add(lid);
    }
    if (angry && !lidM) {
      const b = new THREE.Mesh(G('brow' + r, () => new THREE.CapsuleGeometry(r * 0.2, r * 1.5, 6, 12)), browM);
      b.position.set(s * spread - s * r * 0.1, y + r * 1.05, z - r * 0.5);
      b.rotation.z = Math.PI / 2 + s * 0.5; g.add(b);
    }
  }
}

// 輪郭の点は上から下へ書く（面の表が外を向くよう、ここで下から上へ並べ直す）
const smoothLathe = (pts, n, seg) => new THREE.LatheGeometry(new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(n).reverse(), seg);

function addMouth(g, y, z) {
  const mouth = new THREE.Mesh(G('roundMouth', () => new THREE.SphereGeometry(0.11, 16, 10)), toon(0x4a1020));
  mouth.position.set(0, y, z); mouth.scale.z = 0.35; mouth.userData.noLine = true;
  g.add(mouth); g.userData.mouth = mouth;
}

// タコ：頭から足の付け根までを 1 つのなめらかな体にし、足は根元が太く先が細いチューブを毎フレーム曲げて動かす
const OT = { n: 8, seg: 32, ring: 10, len: 1.6 };
function makeOctoTentacles(m) {
  const per = (OT.seg + 1) * (OT.ring + 1), vc = OT.n * per;
  const geo = new THREE.BufferGeometry(), idx = [];
  for (let i = 0; i < OT.n; i++) for (let j = 0; j < OT.seg; j++) for (let k = 0; k < OT.ring; k++) {
    const a = i * per + j * (OT.ring + 1) + k, b = a + OT.ring + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  geo.setIndex(idx);
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vc * 3), 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(vc * 3), 3));
  geo.setAttribute('aSuck', new THREE.BufferAttribute(new Float32Array(vc * 3), 3));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.3, 0), 2.6);
  const mesh = new THREE.Mesh(geo, m);
  const phase = Array.from({ length: OT.n }, () => Math.random() * 6.28), curlK = Array.from({ length: OT.n }, () => 11 + Math.random() * 6);
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, S = geo.attributes.aSuck.array;
  const T = new THREE.Vector3(), B = new THREE.Vector3(), Nn = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  mesh.userData.update = (t, curl = 1) => {
    let o = 0;
    for (let i = 0; i < OT.n; i++) {
      const a = (i + 0.5) / OT.n * Math.PI * 2, dx = Math.cos(a), dz = Math.sin(a), ph = phase[i];
      p.set(dx * 0.36, 0.32, dz * 0.36);
      const ds = OT.len / OT.seg;
      for (let j = 0; j <= OT.seg; j++) {
        const s = j / OT.seg;
        // 先へ行くほど急に巻いて、うずまきになる
        const pitch = -0.42 + 0.55 * s + curlK[i] * curl * Math.max(0, s - 0.42) ** 2 + 0.22 * s * Math.sin(t * 3.2 + ph - s * 3);
        const yaw = 0.2 * s * Math.sin(t * 2.2 + ph * 1.7 - s * 2.4);
        const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
        // 外向き d と横向き side を yaw 回転した水平方向
        const hx = cy * dx - sy * dz, hz = cy * dz + sy * dx;
        T.set(cp * hx, sp, cp * hz);
        B.set(-hz, 0, hx); // 水平で T に垂直
        Nn.crossVectors(B, T).normalize();
        const r = 0.17 * Math.pow(1 - s, 0.8) + 0.02;
        for (let k = 0; k <= OT.ring; k++, o++) {
          const th = k / OT.ring * Math.PI * 2, c = Math.cos(th), sn = Math.sin(th);
          const nx = c * Nn.x + sn * B.x, ny = c * Nn.y + sn * B.y, nz = c * Nn.z + sn * B.z;
          P[o * 3] = p.x + nx * r; P[o * 3 + 1] = p.y + ny * r; P[o * 3 + 2] = p.z + nz * r;
          N[o * 3] = nx; N[o * 3 + 1] = ny; N[o * 3 + 2] = nz;
          S[o * 3] = s * OT.len; S[o * 3 + 1] = r * (th - Math.PI); S[o * 3 + 2] = r;
        }
        p.addScaledVector(T, ds);
      }
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true; geo.attributes.aSuck.needsUpdate = true;
  };
  mesh.userData.update(0);
  return mesh;
}

function makeProceduralOctopus(color, angry) {
  const g = new THREE.Group(); const m = toon(color, { gloss: 0.7 }), legM = toon(color, { gloss: 0.6, suckers: true });
  // 大きな丸い頭を少し後ろに傾け、顔（目と口）を前の下側に
  const headPiv = new THREE.Group(); headPiv.position.y = 0.4; headPiv.rotation.x = 0.3; g.add(headPiv);
  const head = new THREE.Mesh(G('octoBody2', () => smoothLathe(
    [[0, 1.78], [0.36, 1.7], [0.6, 1.5], [0.75, 1.22], [0.75, 0.95], [0.67, 0.72], [0.57, 0.55], [0.5, 0.42], [0.5, 0.32], [0.42, 0.24], [0.2, 0.2], [0, 0.2]], 48, 40)), m);
  head.position.y = -0.4; headPiv.add(head);
  const tents = makeOctoTentacles(legM); g.add(tents);
  addEyes(headPiv, 0.48, -0.6, 0.27, 0.2, angry, { iris: angry ? 0xd8b020 : 0x9a5a22, lid: color });
  // にっこり開いた口（舌と上の歯）
  const mouth = new THREE.Group(); mouth.position.set(0, 0.17, -0.56); mouth.rotation.x = -0.35; headPiv.add(mouth);
  const lip = new THREE.Mesh(G('octoMouth', () => new THREE.SphereGeometry(0.2, 28, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2)), toon(0x4a1020, { gloss: 0.3 }));
  lip.scale.set(angry ? 1.0 : 1.2, angry ? 0.5 : 0.72, 0.35); lip.userData.noLine = true; mouth.add(lip);
  const tongue = new THREE.Mesh(G('octoTongue', () => new THREE.SphereGeometry(0.09, 16, 10)), toon(0xff7f8f, { gloss: 0.5 }));
  tongue.scale.set(1.3, 0.55, 0.6); tongue.position.set(0, -0.09, -0.02); tongue.userData.noLine = true; mouth.add(tongue);
  const teeth = new THREE.Mesh(G('octoTeeth', () => new THREE.BoxGeometry(angry ? 0.3 : 0.32, 0.045, 0.05)), toon(0xffffff, { gloss: 0.3 }));
  teeth.position.set(0, -0.025, -0.03); teeth.userData.noLine = true; mouth.add(teeth);
  g.userData.mouth = mouth;
  g.userData.anim = (t) => {
    const br = 1 + Math.sin(t * 2.2) * 0.025; head.scale.set(br, 1 / br, br); // 息をするようにふくらむ
    tents.userData.update(t);
  };
  return finalize(g);
}

const creatureModels = {
  octopus: { file: 'octo_character', material: 'Octo', fallback: makeProceduralOctopus },
  squid: { file: 'squid_character', material: 'Squid', fallback: makeProceduralSquid },
  fish: { file: 'fish_character', material: 'Fish', fallback: makeProceduralFish, scale: 1.35, clipPrefix: 'Surface' },
  puffer: { file: 'puffer_character', fallback: makePuffer, scale: 1.5, mouth: 'PufferMouth_27' },
  school: { file: 'school_character', fallback: makeProceduralFish, scale: 1.25, mouthOffset: [0.01, 0.61, 0.46] },
  starfish: { file: 'starfish_character', fallback: makePuffer, mouth: 'StarMouth_27' },
  tonbi: { file: 'tonbi_character', fallback: makeProceduralFish, mouth: 'TonbiBeak_8' },
  whale: { file: 'whale_character', fallback: makeProceduralFish, mouthOffset: [0.02, 0.36, 0.85] },
  shark: { file: 'shark_character', fallback: makeProceduralFish, mouthOffset: [0.03, 0.39, 0.74] },
  ray: { file: 'ray_character', fallback: makeProceduralSquid, mouthOffset: [0.02, 0.41, 0.47] },
};
const creatureAssets = {};

function loadCreatures(embedded) {
  return Promise.all(Object.entries(creatureModels).map(async ([species, { file, mouth, mouthOffset }]) => {
    try {
      const asset = await loadCreature(file, embedded?.[file]);
      if (mouthOffset) {
        // 口の独立ノードがない GLB では、アニメーションするルートに発射点を置く。
        const anchor = new THREE.Object3D();
        anchor.name = 'Mouth';
        anchor.position.fromArray(mouthOffset);
        asset.scene.children[0].add(anchor);
      }
      if (!asset.scene.getObjectByName(mouth ?? 'Mouth')) throw new Error('口の位置が見つかりません');
      creatureAssets[species] = asset;
    } catch (err) {
      console.warn(file + '.glb を読み込めないため従来のモデルを使用します', err);
    }
  }));
}

async function loadCreature(file, encoded) {
  let timeout;
  const loader = new THREE.GLTFLoader();
  try {
    const model = encoded
      ? loader.parseAsync(Uint8Array.from(atob(encoded), char => char.charCodeAt(0)).buffer, '')
      : loader.loadAsync('glb/' + file + '.glb');
    return await Promise.race([
      model,
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error('モデルの読み込みがタイムアウトしました')), 5000);
      }),
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

function makeGLBCreature(asset, options, color, angry) {
  const g = new THREE.Group();
  const model = asset.scene.clone();
  // GLB の顔は +Z を向いているため、ゲーム内の正面（-Z）に合わせる。
  model.rotation.y = Math.PI;
  model.scale.setScalar(options.scale ?? 1);
  g.add(model);
  g.userData.mouth = model.getObjectByName(options.mouth ?? 'Mouth');

  // 敵ごとにマテリアルを分け、被弾時の発光を独立させる。
  const materials = new Map();
  model.traverse(o => {
    if (!o.isMesh) return;
    o.userData.noLine = true;
    if (!angry) return;
    const source = o.material;
    if (!materials.has(source)) {
      const m = source.clone();
      if (options.material) {
        if (m.name === options.material + 'Body') m.color.setHex(color);
        if (m.name === options.material + 'Fin') m.color.setHex(color).multiplyScalar(0.8);
        if (m.name === options.material + 'Spot') m.color.setHex(color).multiplyScalar(0.65);
      }
      if (m.emissive) m.userData.baseEmissive = m.emissive.clone();
      materials.set(source, m);
    }
    o.material = materials.get(source);
  });
  const mixer = new THREE.AnimationMixer(model);
  const prefix = options.clipPrefix ?? 'Stand';
  const clips = { idle: prefix + '_Idle', shoot: prefix + '_Shoot', swim: 'Swim_Loop' };
  const actions = new Map(asset.animations.map(clip => [clip.name, mixer.clipAction(clip)]));
  const idle = actions.get(clips.idle) ?? actions.get('Idle_Bob');
  let active, previousTime;
  g.userData.anim = (t, speed = 1, pose = 'idle', shootTime, instant = false) => {
    const next = actions.get(clips[pose]) ?? idle;
    const isShooting = next && next === actions.get(clips.shoot);
    if (next && next !== active) {
      if (active && instant) {
        active.stop();
        next.reset();
      } else if (active) {
        active.paused = false;
        const fade = isShooting ? 0.06 : 0.15;
        active.fadeOut(fade);
        next.reset().fadeIn(fade);
      }
      if (isShooting && shootTime === undefined) next.time = 0.4;
      active = next.play();
    }
    if (active) {
      active.paused = isShooting && shootTime !== undefined;
      if (active.paused) active.time = shootTime;
    }
    mixer.timeScale = speed;
    mixer.update(previousTime === undefined ? 0 : t - previousTime);
    previousTime = t;
  };
  return finalize(g);
}

function makeProceduralSquid(color, angry) {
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
  addMouth(g, 0.54, 0.26);
  g.userData.anim = (t) => tents.forEach((p, i) => { p.rotation.y = p.userData.base + Math.sin(t * 6 + i) * 0.18; });
  return finalize(g);
}

function makeProceduralFish(color, angry) {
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
  addMouth(g, 0.52, -0.77);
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
  g.userData.mouth = mouth;
  return finalize(g);
}

function makeCreature(sp, color, angry) {
  const options = creatureModels[sp], asset = creatureAssets[sp];
  return asset ? makeGLBCreature(asset, options, color, angry) : options.fallback(color, angry);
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
  g.userData.mouth = mouth;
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
  g.userData.mouth = mouth;
  g.userData.anim = (t) => { top.rotation.y = Math.sin(t * 0.8) * 0.15; };
  return finalize(g);
}

// ---------- 景色の木・草むら・岩（顔のない背景）----------
// パーツを 1 つのメッシュにまとめ（描く回数を減らしてスマホでも軽く）、頂点色で色ムラと下側の陰を付ける。風で葉が揺れる
const envTime = { value: 0 }; // game.js が毎フレーム時間を入れる
const hash3 = (x, y, z) => { const v = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453; return v - Math.floor(v); };
let seed = 7; const srand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const sr = (a, b) => a + srand() * (b - a);

// でこぼこの球（同じ位置の頂点は同じだけ動かすので割れ目ができない）
function lumpy(r, detail, amt, k) {
  const g = new THREE.IcosahedronGeometry(r, detail), P = g.attributes.position;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), f = 1 + amt * (hash3(x * 3.1 + k, y * 3.1, z * 3.1) - 0.5);
    P.setXYZ(i, x * f, y * f, z * f);
  }
  g.computeVertexNormals(); return g;
}

// parts: { geo, m: Matrix4, color, sway: 揺れるか, ao: [陰の始まる高さ, 明るくなる高さ], soft: 丸みのある陰の中心, jitter: 色ムラ }
function mergeParts(parts) {
  let n = 0;
  const geos = parts.map(p => { const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone(); g.applyMatrix4(p.m); n += g.attributes.position.count; return g; });
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3), sw = new Float32Array(n);
  const v = new THREE.Vector3(), c = new THREE.Color();
  let o = 0;
  geos.forEach((g, k) => {
    const p = parts[k], P = g.attributes.position, N = g.attributes.normal;
    c.set(p.color);
    for (let i = 0; i < P.count; i++, o++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      pos[o * 3] = x; pos[o * 3 + 1] = y; pos[o * 3 + 2] = z;
      v.set(N.getX(i), N.getY(i), N.getZ(i));
      if (p.soft) v.multiplyScalar(0.45).add(new THREE.Vector3(x - p.soft.x, y - p.soft.y, z - p.soft.z).normalize().multiplyScalar(0.55)).normalize();
      nor[o * 3] = v.x; nor[o * 3 + 1] = v.y; nor[o * 3 + 2] = v.z;
      const ao = p.ao ? Math.min(1, Math.max(0, (y - p.ao[0]) / (p.ao[1] - p.ao[0]))) : 1;
      const s = (0.5 + 0.5 * ao) * (1 + (hash3(x, y, z) - 0.5) * (p.jitter ?? 0.3));
      col[o * 3] = c.r * s; col[o * 3 + 1] = c.g * s; col[o * 3 + 2] = c.b * s;
      sw[o] = p.sway ? Math.max(0, y - (p.swayFrom || 0)) : 0;
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSway', new THREE.BufferAttribute(sw, 1));
  g.computeBoundingSphere();
  return g;
}

const envMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
envMat.onBeforeCompile = sh => {
  sh.uniforms.uTime = envTime;
  sh.vertexShader = 'uniform float uTime;\nattribute float aSway;\n' + sh.vertexShader.replace('#include <begin_vertex>', `
    vec3 transformed = vec3(position);
    vec3 wo = modelMatrix[3].xyz;
    float ph = uTime * 1.3 + wo.x * 0.31 + wo.z * 0.23;
    transformed.x += aSway * (0.035 * sin(ph) + 0.012 * sin(ph * 2.7 + position.y));
    transformed.z += aSway * 0.025 * sin(ph * 0.8 + 1.3);`);
};
const M4 = (x, y, z, sx = 1, sy = sx, sz = sx, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
const GREENS = [0x3d8a36, 0x4c9a3c, 0x33782f, 0x5aa444, 0x447f2e];

function buildBroadleaf(k) {
  const parts = [], h = sr(2.2, 3.0);
  parts.push({ geo: new THREE.CylinderGeometry(0.2, 0.34, h, 7), m: M4(0, h / 2, 0), color: 0x6b4a2e, ao: [0, h], jitter: 0.4 });
  for (let i = 0; i < 2; i++) parts.push({ geo: new THREE.CylinderGeometry(0.07, 0.12, 1.2, 5), m: M4(0, h * 0.75, 0, 1, 1, 1, sr(-0.3, 0.3), i * 2.4 + sr(0, 1), (i ? 1 : -1) * 0.9), color: 0x6b4a2e, ao: [0, h] });
  const cy = h + 1.0, rx = sr(1.3, 1.7), ry = sr(0.9, 1.2), base = GREENS[Math.floor(srand() * GREENS.length)];
  const center = new THREE.Vector3(0, cy, 0), n = 8 + Math.floor(srand() * 4);
  for (let i = 0; i < n; i++) {
    const a = srand() * Math.PI * 2, rr = Math.sqrt(srand()), y = sr(-1, 1);
    const r = sr(0.7, 1.15);
    const c = new THREE.Color(base).offsetHSL(sr(-0.02, 0.02), 0, sr(-0.05, 0.06));
    parts.push({ geo: lumpy(r, 1, 0.35, k * 10 + i), m: M4(Math.cos(a) * rr * rx, cy + y * ry, Math.sin(a) * rr * rx), color: c, sway: true, swayFrom: h * 0.6, ao: [cy - ry - 0.8, cy + ry + 0.6], soft: center, jitter: 0.35 });
  }
  return mergeParts(parts);
}
function buildConifer(k) {
  const parts = [], layers = 4 + Math.floor(srand() * 2), base = srand() < 0.5 ? 0x2e6b36 : 0x285e3a;
  parts.push({ geo: new THREE.CylinderGeometry(0.13, 0.22, 1.4, 6), m: M4(0, 0.7, 0), color: 0x5a3d26, ao: [0, 1.4] });
  const top = 1.0 + layers * 0.78 + 1.1;
  for (let i = 0; i < layers; i++) {
    const r = 1.55 - i * (1.0 / layers) * 1.1, y = 1.0 + i * 0.78;
    const g = new THREE.ConeGeometry(r, 1.7, 10, 1);
    const P = g.attributes.position; // ふちをギザギザに
    for (let j = 0; j < P.count; j++) if (P.getY(j) < 0) { const f = 0.85 + 0.3 * hash3(P.getX(j) + k, i, P.getZ(j)); P.setX(j, P.getX(j) * f); P.setZ(j, P.getZ(j) * f); P.setY(j, P.getY(j) - 0.15 * hash3(P.getZ(j), k, i)); }
    g.computeVertexNormals();
    parts.push({ geo: g, m: M4(0, y + 0.85, 0, 1, 1, 1, 0, sr(0, 3), 0), color: new THREE.Color(base).offsetHSL(0, 0, sr(-0.03, 0.04)), sway: true, swayFrom: 1, ao: [0.6, top], jitter: 0.3 });
  }
  return mergeParts(parts);
}
function buildBush(k) {
  const parts = [], base = GREENS[Math.floor(srand() * GREENS.length)], center = new THREE.Vector3(0, 0.3, 0);
  const n = 3 + Math.floor(srand() * 3);
  for (let i = 0; i < n; i++) {
    const r = sr(0.38, 0.62);
    parts.push({ geo: lumpy(r, 1, 0.35, k * 7 + i), m: M4(sr(-0.6, 0.6), r * 0.7, sr(-0.4, 0.4), 1, 0.85, 1), color: new THREE.Color(base).offsetHSL(0, 0, sr(-0.04, 0.05)), sway: true, ao: [-0.1, 1.0], soft: center });
  }
  if (srand() < 0.5) { // 小さな花
    const fc = [0xffffff, 0xffe066, 0xff9ec7][Math.floor(srand() * 3)];
    for (let i = 0; i < 6; i++) { const a = srand() * 6.28; parts.push({ geo: new THREE.IcosahedronGeometry(0.07, 0), m: M4(Math.cos(a) * sr(0.3, 0.7), sr(0.55, 0.85), Math.sin(a) * sr(0.2, 0.5)), color: fc, sway: true, jitter: 0.1 }); }
  }
  return mergeParts(parts);
}
function buildRock(k) {
  const parts = [], n = 1 + Math.floor(srand() * 2);
  for (let i = 0; i < n; i++) {
    const g = lumpy(sr(0.5, 0.8), 1, 0.55, k * 5 + i); g.computeVertexNormals();
    parts.push({ geo: g, m: M4(i * sr(0.6, 0.9), 0.1, sr(-0.3, 0.3), sr(1, 1.3), sr(0.5, 0.75), 1, 0, sr(0, 3), 0), color: new THREE.Color(0x9aa0a0).offsetHSL(0, 0, sr(-0.06, 0.04)), ao: [-0.3, 0.6], jitter: 0.45 });
  }
  return mergeParts(parts);
}
const variants = {};
function envObj(kind, build, count, scaleMin, scaleMax) {
  const vs = variants[kind] || (variants[kind] = Array.from({ length: count }, (_, i) => build(i + 1)));
  const mesh = new THREE.Mesh(vs[Math.floor(Math.random() * vs.length)], envMat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  const g = new THREE.Group(); g.add(mesh); g.scale.setScalar(scaleMin + Math.random() * (scaleMax - scaleMin));
  g.userData.mats = []; g.userData.anim = () => {};
  return g;
}
const makeForestTree = () => Math.random() < 0.45 ? envObj('conifer', buildConifer, 4, 0.85, 1.3) : envObj('broadleaf', buildBroadleaf, 5, 0.85, 1.25);
const makeBush = () => envObj('bush', buildBush, 5, 0.8, 1.3);
const makeRock = () => envObj('rock', buildRock, 4, 0.7, 1.2);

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

window.WSM = { mat, setFlash, loadCreatures, makePuffer, makeCreature, makeOak, makePalm, makeBush, makeRock, makeForestTree, envTime, makeCoral, makeItem, ITEM_COLORS };
})();
