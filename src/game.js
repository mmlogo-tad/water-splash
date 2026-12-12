// 通常のスクリプト（ES モジュールではない）。Claude の Android アプリはモジュールを読み込めないため。
(function () {
'use strict';
const WSM = window.WSM;
const { makeCreature, makeOak, makePalm, makeBush, makeRock, makeForestTree, makeItem, ITEM_COLORS, setFlash } = window.WSM;

const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
const lerpAngle = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + d * t; };
const UP = new THREE.Vector3(0, 1, 0);

// ================= 設定（バランス調整はここ） =================
const CFG = { laneHalf: 8.8, scroll: 4.2, stageLen: 85, diveY: -1.5, alertGrace: 2.5, alertRise: 16, alertDecay: 22, relMin: -16, relMax: 3, aimRecenter: 2.5 };

// speed＝水面での速さ / diveSpeed＝潜っているときの速さ / weapon＝メイン武器（キャラ固定）。ボムは全キャラ共通のサブ攻撃
const CHARS = {
  octopus: { name: 'タコ', color: 0xff7a59, speed: 6.5, diveSpeed: 6.2, tankMax: 120, hp: 120, weapon: 'rapid', special: 'octorush', specialName: 'タコ足ラッシュ' },
  squid:   { name: 'イカ', color: 0xf4f0ff, speed: 7.8, diveSpeed: 8.4, tankMax: 100, hp: 100, weapon: 'beam', special: 'megabeam', specialName: 'メガインクビーム' },
  fish:    { name: 'サカナ', color: 0x4fc3ff, speed: 8.0, diveSpeed: 12.5, tankMax: 90, hp: 90, weapon: 'pistol', special: 'barrier', specialName: 'バブルバリア' },
};
const WEAPONS = {
  rapid:  { name: '水弾連射', cost: 1.6, rate: 0.055, dmg: 0.9, speed: 26, spread: 0.07, size: 0.12, color: 0xffb08f },
  pistol: { name: '水弾', cost: 2.5, rate: 0.13, dmg: 1.3, speed: 26, spread: 0.03, size: 0.14, color: 0x8fe9ff },
  beam:   { name: 'ビーム', cost: 5, rate: 0.26, dmg: 2.6, speed: 42, len: 2.2, pierce: true, color: 0xb8f6ff }, // 光の線を撃つ。敵を貫通
  bomb:   { name: 'ボム', cost: 16, rate: 0.55, dmg: 9, radius: 3.2, maxDist: 15 },
};
const STAGES = [
  { enemies: ['fish'], cap: 1, wave: 1, gap: 34, fixedLanes: [0, -3, 3] },
  { enemies: ['fish'], cap: 1, wave: 1, gap: 30, fixedLanes: [-4, 0, 4] },
  { enemies: ['starfish', 'fish'], cap: 2, wave: 1, gap: 30 },
  { enemies: ['school', 'fish', 'starfish'], cap: 2, wave: 1, gap: 28 },
  { enemies: ['puffer', 'fish', 'school'], cap: 2, wave: 1, gap: 28, boss: 'whale' },
  { enemies: ['squid', 'school', 'starfish'], cap: 3, wave: 2, gap: 28 },
  { enemies: ['tonbi', 'fish', 'puffer'], cap: 3, wave: 2, gap: 27 },
  { enemies: ['squid', 'school', 'tonbi'], cap: 3, wave: 2, gap: 26 },
  { enemies: ['octopus', 'puffer', 'starfish'], cap: 4, wave: 2, gap: 25 },
  { enemies: ['octopus', 'school', 'tonbi'], cap: 4, wave: 2, gap: 25, boss: 'shark' },
  { enemies: ['squid', 'puffer', 'tonbi'], cap: 4, wave: 2, gap: 24 },
  { enemies: ['octopus', 'school', 'starfish'], cap: 5, wave: 2, gap: 24 },
  { enemies: ['squid', 'puffer', 'school', 'tonbi'], cap: 5, wave: 3, gap: 24 },
  { enemies: ['octopus', 'squid', 'starfish', 'tonbi'], cap: 6, wave: 3, gap: 23 },
  { enemies: ['octopus', 'puffer', 'school', 'tonbi'], cap: 6, wave: 3, gap: 23, boss: 'ray' },
];
CFG.stageLength = CFG.stageLen * STAGES.length;
const ENEMY = {
  fish:    { name: 'サカナ', color: 0xff4d6d, hp: 5, speed: 9, radius: 0.8, score: 100 },
  squid:   { name: 'イカ', color: 0xa070ff, hp: 8, speed: 5, radius: 0.85, score: 150 },
  octopus: { name: 'タコ', color: 0x9b3b8c, hp: 13, speed: 3, radius: 0.95, score: 200 },
  puffer:  { name: 'フグ', color: 0xffc93c, hp: 16, speed: 2.5, radius: 1.0, score: 250 },
  school: { name: '魚の群れ', color: 0xff8c55, hp: 9, speed: 4.5, radius: 0.9, score: 170 },
  starfish: { name: 'ヒトデ', color: 0xff8c66, hp: 8, speed: 2.3, radius: 0.8, score: 150 },
  tonbi: { name: 'トンビ', color: 0xbc936f, hp: 10, speed: 5.5, radius: 0.95, score: 220 },
};
const BOSSES = {
  whale: { name: 'クジラ', color: 0x4ea8e6, hp: 95, speed: 2.6, radius: 0.56, scale: 3.6, score: 2500,
    phases: ['spread', 'bombs'], shots: 3, bombs: 1, sweep: 2.5 },
  shark: { name: 'サメ', color: 0x638dd0, hp: 155, speed: 5, radius: 0.57, scale: 3.3, score: 4200,
    phases: ['spread', 'beam', 'spread', 'summon'], shots: 5, bombs: 0, sweep: 5 },
  ray: { name: 'エイ', color: 0x8c71dd, hp: 220, speed: 4.1, radius: 0.67, scale: 3.6, score: 6500,
    phases: ['bombs', 'spread', 'beam', 'summon'], shots: 7, bombs: 3, sweep: 4.5 },
};
const SP_GAIN = 0.55;
// アイテム：倒した敵・木から落ちる。time＝効果時間（秒）
const ITEMS = {
  heal:   { weight: 3, amount: 0.35 },   // HP を最大値の 35% 回復
  double: { weight: 2, time: 10 },       // メイン武器が 2 連射
  speed:  { weight: 2, time: 10, mul: 1.7 }, // 弾の速さ 1.7 倍
  shield: { weight: 1.5, time: 5 },      // バリア
};
const ITEM_DROP = { enemy: 0.18, tree: 0.12 };
// 難易度カーブ：進行度 0→1 で攻撃間隔が 1.8倍 → 1.0倍 に縮む
const prog = () => Math.min(1, state.dist / CFG.stageLength);
const cdr = (a, b) => rand(a, b) * (1.8 - 0.8 * prog());

// ================= Three.js 基本 =================
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fdcff);
scene.fog = new THREE.Fog(0x9fdcff, 40, 90);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 200);
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setSize(innerWidth, innerHeight);
});

scene.add(new THREE.HemisphereLight(0xe8f8ff, 0x2a6f8f, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -28, right: 28, top: 34, bottom: -34, near: 1, far: 90 });
sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);

// ================= 景色（海・砂浜・草地）=================
// 画像素材は使わず、シェーダーで手続き的に描く（波・深さによる色・白波・空の映り込み・海底の光の網目・草のそよぎ）
const env = { time: WSM.envTime };
// 波：[x 方向の波数, z 方向の波数, 速さ, 高さ]。キャラの上下（waveY）と水面のシェーダーで同じ式を使う
const WAVES = [[0.55, 0, 1.6, 0.16], [0, 0.45, -1.3, 0.14], [1.2, 1.2, 2.4, 0.07], [1.9, -1.1, 3.1, 0.035], [-1.4, 2.2, 2.7, 0.025]];
const waveY = (x, z, t) => { let h = 0; for (const [kx, kz, w, a] of WAVES) h += a * Math.sin(kx * x + kz * z + w * t); return h; };
const fl = n => n.toFixed(4);
const GLSL = `
uniform float uTime;
varying vec3 vWPos;
float hash21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y); }
float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
float waveH(vec2 p, out vec2 g) { float h = 0.0, s; g = vec2(0.0);
  ${WAVES.map(([kx, kz, w, a]) => `s = ${fl(kx)} * p.x + ${fl(kz)} * p.y + ${fl(w)} * uTime; h += ${fl(a)} * sin(s); g += ${fl(a)} * cos(s) * vec2(${fl(kx)}, ${fl(kz)});`).join('\n  ')}
  return h; }
// 海底〜砂浜の高さ：川の中央は深さ 3.4、岸に向かって上がり、|x|≈11 で水面に出る。岸の線は z でゆるく曲がる
float bedY(vec2 p) {
  float ax = abs(p.x) + 0.32 * sin(p.y * 0.21) + 0.2 * sin(p.y * 0.53 + 1.7);
  return -3.4 + 4.0 * smoothstep(7.0, 12.3, ax);
}
float bedH(vec2 p) { return bedY(p) + 0.22 * (vnoise(p * 0.35) - 0.5) * (1.0 - smoothstep(10.8, 12.2, abs(p.x))); }
// 水の底でゆらめく光の網目（コースティクス）
float caustic(vec2 p, float t) {
  vec2 q = mod(p * 6.2831853, 6.2831853) - 250.0, i = q; float c = 1.0;
  for (int n = 0; n < 4; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = q + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(q.x / (sin(i.x + tt) / 0.005), q.y / (cos(i.y + tt) / 0.005)));
  }
  c = 1.17 - pow(c / 4.0, 1.4);
  return pow(abs(c), 8.0);
}
`;
// three.js の標準マテリアルの一部を差し替える（影・霧・ライトはそのまま使える）
function patch(m, vert, frag) {
  m.onBeforeCompile = sh => {
    sh.uniforms.uTime = env.time;
    sh.vertexShader = GLSL + sh.vertexShader;
    sh.fragmentShader = GLSL + sh.fragmentShader;
    for (const k in vert) sh.vertexShader = sh.vertexShader.replace(`#include <${k}>`, vert[k]);
    for (const k in frag) sh.fragmentShader = sh.fragmentShader.replace(`#include <${k}>`, frag[k]);
  };
  const key = 'env' + (++patch.n); m.customProgramCacheKey = () => key; // 差し替え内容ごとに別のシェーダーとして扱わせる
  return m;
}
patch.n = 0;
const worldPosV = { begin_vertex: '#include <begin_vertex>\nvWPos = (modelMatrix * vec4(position, 1.0)).xyz;' };

// 海面：浅い所はエメラルド・深い所は青、岸と波の山に白波、斜めから見るほど空が映る
const waterMat = patch(new THREE.MeshPhongMaterial({ color: 0x1597d4, specular: 0xffffff, shininess: 180, transparent: true }), {
  begin_vertex: `vec3 transformed = vec3(position);
    vec4 wp0 = modelMatrix * vec4(position, 1.0); vec2 g0; float h0 = waveH(wp0.xz, g0);
    transformed.z += h0; vWPos = wp0.xyz + vec3(0.0, h0, 0.0);`,
}, {
  color_fragment: `
    vec2 wg; float wh = waveH(vWPos.xz, wg);
    float depth = wh - bedY(vWPos.xz);
    diffuseColor.rgb = mix(vec3(0.03, 0.52, 0.50), vec3(0.01, 0.18, 0.40), smoothstep(0.0, 3.0, depth)); // 水は光をあまり返さないので暗めの色にする
    diffuseColor.a = mix(0.1, 0.55, smoothstep(0.0, 2.6, depth));
    float fn = fbm(vWPos.xz * vec2(0.9, 0.6) + vec2(0.0, uTime * 0.35));
    float shore = smoothstep(0.6, 0.0, depth + (fn - 0.5) * 0.6) * smoothstep(0.3, 0.55, fn + 0.25 * sin(depth * 14.0 - uTime * 3.0));
    float crest = smoothstep(0.26, 0.4, wh) * smoothstep(0.6, 0.78, fbm(vWPos.xz * vec2(3.2, 1.6) - uTime * 0.3));
    float foam = clamp(shore + crest * 0.55, 0.0, 1.0);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.97, 0.99, 1.0), foam);
    diffuseColor.a = max(diffuseColor.a, foam * 0.95);`,
  normal_fragment_maps: `
    vec2 rg = wg, q = vWPos.xz;
    rg += 0.03 * cos(dot(q, vec2(3.1, 1.7)) + uTime * 4.1) * vec2(3.1, 1.7);
    rg += 0.025 * cos(dot(q, vec2(-2.3, 3.6)) + uTime * 3.7) * vec2(-2.3, 3.6);
    rg += 0.015 * cos(dot(q, vec2(5.3, -4.1)) + uTime * 5.3) * vec2(5.3, -4.1);
    vec2 nq = q * 1.4 + vec2(uTime * 0.5, -uTime * 0.7);
    float n0 = vnoise(nq), nx = vnoise(nq + vec2(0.06, 0.0)), nz = vnoise(nq + vec2(0.0, 0.06));
    rg += vec2(nx - n0, nz - n0) / 0.06 * 0.07;
    vec3 nW = normalize(mix(normalize(vec3(-rg.x, 1.0, -rg.y)), vec3(0.0, 1.0, 0.0), foam * 0.7));
    normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);`,
  opaque_fragment: `
    vec3 vdW = normalize(cameraPosition - vWPos);
    float fres = 0.04 + 0.96 * pow(1.0 - max(dot(nW, vdW), 0.0), 5.0);
    vec3 rd = reflect(-vdW, nW);
    float cloud = smoothstep(0.45, 0.8, fbm(rd.xz / max(rd.y, 0.2) * 0.6 + vWPos.xz * 0.012 + vec2(0.0, uTime * 0.02)));
    vec3 sky = mix(vec3(0.45, 0.72, 0.98), vec3(1.0), cloud * 0.8);
    outgoingLight = mix(outgoingLight, sky, clamp(fres * 1.2, 0.0, 0.4) * (1.0 - foam));
    diffuseColor.a = max(diffuseColor.a, fres);
    #include <opaque_fragment>`,
});
const water = new THREE.Mesh(new THREE.PlaneGeometry(26, 130, 26, 130), waterMat);
water.rotation.x = -Math.PI / 2; water.receiveShadow = true; water.renderOrder = 2; water.frustumCulled = false; scene.add(water);
function updateWater(t) { water.position.z = state.camZ - 35; env.time.value = t; }

// 岸（カメラ追従）。川底から砂浜までは 1 枚の地面で、形は bedH（シェーダー）が決める
const banks = new THREE.Group(); scene.add(banks);
const bedMat = patch(new THREE.MeshStandardMaterial({ color: 0xe8d39c, roughness: 0.95 }), {
  beginnormal_vertex: `vec4 bw = modelMatrix * vec4(position, 1.0);
    float by = bedH(bw.xz), bdx = bedH(bw.xz + vec2(0.1, 0.0)) - by, bdz = bedH(bw.xz + vec2(0.0, 0.1)) - by;
    vec3 objectNormal = normalize(vec3(-bdx / 0.1, bdz / 0.1, 1.0));`,
  begin_vertex: `vec3 transformed = vec3(position); transformed.z = by; vWPos = vec3(bw.x, by, bw.z);`,
}, {
  color_fragment: `
    vec2 p = vWPos.xz; float y = vWPos.y;
    float n1 = fbm(p * 0.35), n2 = vnoise(p * 3.0);
    vec3 dry = mix(vec3(0.90, 0.80, 0.56), vec3(0.98, 0.90, 0.68), n1) * (0.93 + 0.1 * n2);
    vec3 wet = dry * vec3(0.70, 0.68, 0.62);
    vec3 sub = mix(vec3(0.82, 0.78, 0.60), vec3(0.50, 0.64, 0.56), smoothstep(-0.5, -3.0, y));
    float weed = smoothstep(0.55, 0.72, fbm(p * 0.18 + 7.0)) * smoothstep(-1.4, -2.8, y);
    sub = mix(sub, vec3(0.24, 0.42, 0.26), weed * 0.75);
    vec3 c = mix(sub, wet, smoothstep(-0.7, -0.05, y));
    c *= mix(vec3(1.0), vec3(0.32, 0.62, 0.68), smoothstep(0.0, 3.2, -y)); // 水の中は深いほど赤が吸われて青緑に
    diffuseColor.rgb = mix(c, dry, smoothstep(0.05, 0.4, y));`,
  normal_fragment_maps: `
    float ph = p.x * 0.6 + p.y * 2.6 + fbm(p * 0.4) * 5.0;
    vec2 rgr = cos(ph) * vec2(0.6, 2.6) * 0.06 * (1.0 - smoothstep(-0.4, 0.1, y));
    normal = normalize(normal + (viewMatrix * vec4(-rgr.x, 0.0, -rgr.y, 0.0)).xyz);`,
  emissivemap_fragment: `#include <emissivemap_fragment>
    float cd = clamp(-y, 0.0, 4.0);
    totalEmissiveRadiance += vec3(0.6, 0.9, 1.0) * caustic(p * 0.15, uTime * 0.5) * 0.45 * smoothstep(0.0, 0.6, cd) * (1.0 - cd * 0.13);`,
});
const bed = new THREE.Mesh(new THREE.PlaneGeometry(26.8, 140, 80, 140), bedMat);
bed.rotation.x = -Math.PI / 2; bed.receiveShadow = true; bed.frustumCulled = false; banks.add(bed);

// 草地：色ムラ・乾いた所・小さな花。砂浜との境目はぼかす
const grassMat = patch(new THREE.MeshStandardMaterial({ color: 0x6cc24a, roughness: 0.95 }), worldPosV, {
  color_fragment: `
    vec2 p = vWPos.xz;
    float g1 = fbm(p * 0.12), g2 = fbm(p * 0.6 + 3.0), g3 = vnoise(p * 4.0);
    vec3 c = mix(vec3(0.25, 0.52, 0.18), vec3(0.46, 0.70, 0.26), g1);
    c = mix(c, vec3(0.58, 0.62, 0.32), smoothstep(0.6, 0.75, g2) * 0.6);
    c *= 0.86 + 0.22 * g3;
    vec2 cell = floor(p * 3.0); float fl = step(0.988, hash21(cell));
    c = mix(c, mix(vec3(1.0, 0.95, 0.55), vec3(1.0, 0.65, 0.85), hash21(cell + 3.0)), fl * 0.85);
    c = mix(vec3(0.88, 0.79, 0.55), c, smoothstep(13.4, 14.6 + 0.8 * vnoise(p * 0.5), abs(p.x)));
    diffuseColor.rgb = c;`,
});
for (const s of [-1, 1]) {
  // 砂浜（|x| 13.4 まで）の外側に草地
  const grass = new THREE.Mesh(new THREE.BoxGeometry(22, 1.4, 140), grassMat);
  grass.position.set(s * 24.4, -0.12, 0); grass.receiveShadow = true; banks.add(grass);
}

// 草：小さな草の束をたくさん並べ、風でそよがせる。カメラについて回り、遠ざかった束は前に回す
{
  const blade = [], col = [], dark = new THREE.Color(0x2f6b22), light = new THREE.Color(0x9bd25a);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI + Math.random() * 0.6, h = 0.3 + Math.random() * 0.3, w = 0.05;
    const lx = Math.cos(a) * 0.12, lz = Math.sin(a) * 0.12, dx = Math.cos(a + 1.57) * w, dz = Math.sin(a + 1.57) * w;
    blade.push(lx - dx, 0, lz - dz, lx + dx, 0, lz + dz, lx * 2.2, h, lz * 2.2);
    col.push(dark.r, dark.g, dark.b, dark.r, dark.g, dark.b, light.r, light.g, light.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(blade, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(blade.map((_, i) => i % 3 === 1 ? 1 : 0), 3));
  const m = patch(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), {
    project_vertex: `
      vec4 ip = instanceMatrix * vec4(transformed, 1.0);
      float bz = instanceMatrix[3][2], cz = modelMatrix[3][2];
      ip.z += mod(bz - cz + 70.0, 140.0) - 70.0 - bz;
      float wz = ip.z + cz, hh = position.y;
      ip.x += hh * hh * 2.2 * (0.3 * sin(uTime * 2.1 + ip.x * 0.4 + wz * 0.3) + 0.15 * sin(uTime * 3.7 + wz * 0.9));
      vec4 mvPosition = modelViewMatrix * ip;
      gl_Position = projectionMatrix * mvPosition;
      vWPos = vec3(ip.x, ip.y, wz);`,
  }, {});
  const N = matchMedia('(pointer: coarse)').matches ? 3200 : 5200, tufts = new THREE.InstancedMesh(g, m, N), o = new THREE.Object3D();
  for (let i = 0; i < N; i++) {
    const s = i % 2 ? 1 : -1;
    o.position.set(s * (13.8 + Math.pow(Math.random(), 1.3) * 16), 0.58, Math.random() * 140);
    o.rotation.y = Math.random() * 6.28; o.scale.setScalar(0.7 + Math.random() * 0.8); o.updateMatrix();
    tufts.setMatrixAt(i, o.matrix);
  }
  tufts.frustumCulled = false; banks.add(tufts);
}

// ================= 状態 =================
const state = {
  mode: 'title', t: 0, camZ: 0, dist: 0, scroll: 0, score: 0, shake: 0,
  stage: 0, bossPhase: false, boss: null, waveIndex: 0, nextWave: 0, nextTree: 0, nextDecor: 0, playT: 0, clearT: -1,
};
const world = { enemies: [], trees: [], bullets: [], bombs: [], fx: [], decor: [], items: [] };
let player = null;
const targets = () => world.enemies.concat(world.trees);

// ================= 入力 =================
let debugAim = null;
const keys = {}; const mouse = new THREE.Vector2(0, 0.3); let firing = false, rightBomb = false, bombPressed = false;
const aim = new THREE.Vector3();
const raycaster = new THREE.Raycaster(); const aimPlane = new THREE.Plane(UP, -0.5);
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (e.code === 'Space') e.preventDefault();
  if (e.code === 'Escape') { menuOpen ? closeMenu() : openMenu(); return; }
  if (menuOpen) return;
  if (state.mode !== 'play') return;
  if (e.code === 'KeyE') trySpecial();
  if (e.code === 'KeyQ') bombPressed = true;
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('mousemove', e => { mouse.set(e.clientX / innerWidth * 2 - 1, -(e.clientY / innerHeight) * 2 + 1); });
renderer.domElement.addEventListener('mousedown', e => { initAudio(); if (touchMode) return; if (e.button === 0) firing = true; if (e.button === 2) rightBomb = bombPressed = true; });
addEventListener('mouseup', e => { if (e.button === 0) firing = false; if (e.button === 2) rightBomb = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('blur', () => { firing = false; rightBomb = bombPressed = false; for (const k in keys) keys[k] = false; if (typeof touch !== 'undefined') touch.bomb = false; });

// ---------- スマホ：画面のどこでもタッチした所を中心に十字操作。「撃つ」⇔「潜る」は切り替え式
// （浮いている間は撃ち続け、潜っている間は撃たない）。右下に「ボム」、SP 満タンで「SP」 ----------
const touchMode = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const touch = { id: null, cx: 0, cy: 0, x: 0, y: 0, bomb: false, diveOn: false };
// スマホ操作の設定（メニューでそれぞれ個別に切り替え・端末に保存）
//   mode：'tap'＝画面に触れるたびに撃つ⇔潜る（ボタンなし） / 'btn'＝画面は移動だけ。切替ボタンで撃つ⇔潜る
//   aim ：'tilt'＝スマホの傾き / 'auto'＝近くの敵を自動で狙う
const touchOpt = Object.assign({ mode: 'tap', aim: 'tilt' }, (() => { try { return JSON.parse(localStorage.getItem('ws.touchOpt')) || {}; } catch { return {}; } })());
if (touchOpt.mode !== 'btn') touchOpt.mode = 'tap';
delete touchOpt.dive; delete touchOpt.fire; // 古い設定
function applyTouchOpt() {
  document.body.classList.toggle('opt-btn', touchOpt.mode === 'btn');
  document.body.classList.toggle('opt-aimAuto', touchOpt.aim === 'auto');
  document.querySelectorAll('#touchOpts [data-k]').forEach(b => b.classList.toggle('sel', touchOpt[b.dataset.k] === b.dataset.v));
  localStorage.setItem('ws.touchOpt', JSON.stringify(touchOpt));
  touch.diveOn = false; showLatch();
}
// 切替ボタン：押すと次になる動きを表示（浮いている＝「潜る」、潜っている＝「撃つ」）
function showLatch() {
  const b = $('btnSwitch'); b.textContent = touch.diveOn ? '撃つ' : '潜る'; b.classList.toggle('diving', touch.diveOn);
}
const STICK_R = 55;
if (touchMode) {
  document.body.classList.add('touch');
  // 親ページ（Artifact の外枠）にスクロールやジェスチャーを奪われないようにする
  const guard = e => { if (!e.target.closest('#menu .sheet')) e.preventDefault(); };
  document.addEventListener('touchmove', guard, { passive: false });
  $('touchUI').addEventListener('touchstart', e => e.preventDefault(), { passive: false });
  const left = $('touchLeft'), stick = $('stick'), knob = $('stickKnob');
  const moveKnob = () => {
    const d = Math.hypot(touch.x, touch.y), k = d > STICK_R ? STICK_R / d : 1;
    knob.style.transform = `translate(${touch.x * k}px, ${touch.y * k}px)`;
  };
  left.addEventListener('pointerdown', e => {
    if (touchOpt.aim === 'tilt' && tilt === null) enableTilt(); // iPhone は画面に触れた操作の中でないと傾きの許可を求められない
    if (touchOpt.mode === 'tap' && state.mode === 'play' && !menuOpen) { touch.diveOn = !touch.diveOn; showLatch(); } // 触れるたびに撃つ⇔潜る
    try { left.setPointerCapture(e.pointerId); } catch {}
    if (touch.id !== null) return;
    touch.id = e.pointerId; touch.cx = e.clientX; touch.cy = e.clientY; touch.x = touch.y = 0;
    stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('show'); moveKnob();
  });
  left.addEventListener('pointermove', e => {
    if (e.pointerId !== touch.id) return; touch.x = e.clientX - touch.cx; touch.y = e.clientY - touch.cy; moveKnob();
  });
  const endFinger = e => {
    if (e.pointerId !== touch.id) return;
    touch.id = null; touch.x = touch.y = 0; stick.classList.remove('show');
  };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) left.addEventListener(t, endFinger);
  const bb = $('btnBomb');
  bb.addEventListener('pointerdown', e => { e.preventDefault(); try { bb.setPointerCapture(e.pointerId); } catch {} touch.bomb = bombPressed = true; bb.classList.add('on'); });
  const up = () => { touch.bomb = false; bb.classList.remove('on'); };
  bb.addEventListener('pointerup', up); bb.addEventListener('pointercancel', up); bb.addEventListener('lostpointercapture', up);
  $('btnSp').addEventListener('pointerdown', e => { e.preventDefault(); trySpecial(); });
  const sw = $('btnSwitch');
  sw.addEventListener('pointerdown', e => {
    e.preventDefault(); if (state.mode !== 'play') return;
    touch.diveOn = !touch.diveOn; showLatch(); sw.classList.add('on'); setTimeout(() => sw.classList.remove('on'), 120);
  });
  document.querySelectorAll('#touchOpts [data-k]').forEach(b => b.addEventListener('click', () => {
    touchOpt[b.dataset.k] = b.dataset.v; applyTouchOpt();
    if (b.dataset.k === 'aim' && b.dataset.v === 'tilt') { enableTilt(); tiltBase = null; checkTilt(); }
  }));
  applyTouchOpt();
  $('btnAim').addEventListener('pointerdown', e => { e.preventDefault(); tiltBase = null; $('btnAim').classList.add('on'); setTimeout(() => $('btnAim').classList.remove('on'), 300); });
}

// ---------- ゲームコントローラー（Gamepad API・標準配置） ----------
// 左スティック/十字キー：移動　右スティック：照準（離すと自動照準）　RT/A：撃つ　LT/B：潜る　RB/X：ボム　Y/LB：スペシャル　START：メニュー
const pad = { active: false, mx: 0, mz: 0, rx: 0, ry: 0, fire: false, dive: false, bomb: false, prev: [], sel: 0, rsel: 0 };
const dz = v => Math.abs(v) < 0.2 ? 0 : v;
// ---------- Switch Pro コントローラーのジャイロ（WebHID・Chrome / Edge） ----------
// 通常の Gamepad API ではジャイロが読めないので、HID で直接つないで入力レポート 0x30 を読む。
// つないでいる間はボタン・スティックもここから読み、標準配置の並びに直して pollPad に渡す。
const HID_FILTER = [{ vendorId: 0x057e, productId: 0x2009 }];
const GYRO_DPS = 0.061; // 生値 1 あたりの角速度（度/秒）
const hidPad = { dev: null, gp: null, yaw: 0, bias: 0, biasN: 0, cnt: 0, lastRep: 0, initing: false, last: null };
// ジャイロ感度：×1.0 で 25° 向けると照準が端（±75°）まで行く。メニューのスライダーで ×0.5〜×3 に変えられ、端末に保存する
const GYRO_FULL = 25;
let gyroSens = clamp(parseFloat(localStorage.getItem('ws.gyroSens')) || 1, 0.5, 3);
const gyroLimit = () => GYRO_FULL / gyroSens; // 照準が端に着くときの角度（度）
const wait = ms => new Promise(r => setTimeout(r, ms));
async function hidSub(id, args) {
  const d = new Uint8Array(48);
  d[0] = hidPad.cnt++ & 0xf; d.set([0x00, 0x01, 0x40, 0x40, 0x00, 0x01, 0x40, 0x40], 1); d[9] = id; d.set(args, 10);
  try { await hidPad.dev.sendReport(0x01, d); } catch {}
  await wait(60);
}
async function hidOpen(dev) {
  if (hidPad.dev === dev && dev.opened) { hidInit(); return; } // 接続済みならセンサーの設定だけやり直す
  try { if (!dev.opened) await dev.open(); }
  catch (e) { window.__showErr && __showErr('コントローラーを開けません（前のタブや Steam などがつかんでいたら閉じてください）: ' + e.message); return; }
  hidPad.dev = dev; hidPad.last = dev; hidPad.yaw = 0; hidPad.biasN = 0; hidPad.lastRep = performance.now();
  dev.removeEventListener('inputreport', hidReport); dev.addEventListener('inputreport', hidReport);
  await hidInit();
}
async function hidInit() {
  const dev = hidPad.dev; if (!dev || hidPad.initing) return;
  hidPad.initing = true;
  // USB 接続のときの初期化（Bluetooth では失敗するが無視してよい）
  for (const c of [0x02, 0x03, 0x02, 0x04]) { try { await dev.sendReport(0x80, new Uint8Array([c])); } catch {} await wait(40); }
  await hidSub(0x03, [0x30]); // 標準フル入力モード（60Hz）
  await hidSub(0x40, [0x01]); // ジャイロ・加速度センサー ON
  hidPad.initing = false;
}
async function hidClose() {
  const dev = hidPad.dev; hidPad.dev = hidPad.gp = null; document.body.classList.remove('gyro');
  if (dev) { dev.removeEventListener('inputreport', hidReport); try { await dev.close(); } catch {} }
}
// 見ていないタブ・閉じるタブはコントローラーを手放す。戻ってきたらつなぎ直す（タブを開き直しても取り合いにならない）
addEventListener('pagehide', () => { hidClose(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) hidClose();
  else if (hidPad.last) hidOpen(hidPad.last);
});
// 1 秒以上データが届かなければ、センサーの設定を送り直す
setInterval(() => {
  if (!hidPad.dev || document.hidden) return;
  if (performance.now() - hidPad.lastRep > 1000) { document.body.classList.remove('gyro'); hidInit(); }
}, 1000);
function hidReport(e) {
  if (e.reportId !== 0x30) return;
  hidPad.lastRep = performance.now(); document.body.classList.add('gyro'); // データが届いている間だけ ✓ を出す
  const d = e.data, u = i => d.getUint8(i);
  // ボタン（Switch の配置 → 標準配置：下=B 右=A 左=Y 上=X）
  const b0 = u(2), b1 = u(3), b2 = u(4), btn = new Array(17).fill(false);
  btn[0] = !!(b0 & 0x04); btn[1] = !!(b0 & 0x08); btn[2] = !!(b0 & 0x01); btn[3] = !!(b0 & 0x02);
  btn[4] = !!(b2 & 0x40); btn[5] = !!(b0 & 0x40); btn[6] = !!(b2 & 0x80); btn[7] = !!(b0 & 0x80);
  btn[8] = !!(b1 & 0x01); btn[9] = !!(b1 & 0x02); btn[10] = !!(b1 & 0x08); btn[11] = !!(b1 & 0x04);
  btn[12] = !!(b2 & 0x02); btn[13] = !!(b2 & 0x01); btn[14] = !!(b2 & 0x08); btn[15] = !!(b2 & 0x04); btn[16] = !!(b1 & 0x10);
  const stick = o => { const x = u(o) | ((u(o + 1) & 0xf) << 8), y = (u(o + 1) >> 4) | (u(o + 2) << 4); return [clamp((x - 2048) / 1500, -1, 1), clamp(-(y - 2048) / 1500, -1, 1)]; };
  const [lx, ly] = stick(5), [rx, ry] = stick(8);
  hidPad.gp = { connected: true, axes: [lx, ly, rx, ry], buttons: btn.map(v => ({ pressed: v, value: v ? 1 : 0 })) };
  // ジャイロ：1 レポートに 5ms ごとのサンプルが 3 つ。上下軸まわり（Z）の回転＝左右に向きを変える
  let gz = 0; for (let i = 0; i < 3; i++) gz += d.getInt16(12 + i * 12 + 10, true) * GYRO_DPS;
  gz /= 3;
  if (hidPad.biasN < 40) { if (Math.abs(gz) < 6) { hidPad.bias += (gz - hidPad.bias) / (++hidPad.biasN); } return; } // つないだ直後に静止時のずれを測る
  let w = gz - hidPad.bias;
  if (Math.abs(w) < 0.6) { hidPad.bias += w * 0.01; w = 0; } // 止まっているときはずれを少しずつ補正
  if (Math.abs(w) > 20 && !pad.active) { pad.active = true; mouseMoved = 0; } // コントローラーを振ったらコントローラー操作に戻す
  const lim = gyroLimit();
  hidPad.yaw = clamp(hidPad.yaw + w * 0.015, -lim, lim); // 端を越えて回した分は捨てる（戻せばすぐ反応する）
}
// 接続できない理由は画面下のエラー表示で知らせる（原因を伝えるための表示なので CLAUDE.md のルールの対象外）
async function hidConnect() {
  const err = m => window.__showErr && __showErr(m);
  pad.active = true; mouseMoved = 0;
  if (hidPad.last && !hidPad.dev) { await hidOpen(hidPad.last); if (hidPad.dev) return; }
  if (!navigator.hid) { err('このブラウザはコントローラーのジャイロに対応していません（PC の Chrome / Edge で開いてください）'); return; }
  let dev;
  try { [dev] = await navigator.hid.requestDevice({ filters: HID_FILTER }); }
  catch (e) {
    err(window.top !== window ? 'この画面ではコントローラーに接続できません（GitHub Pages 版で開いてください）' : 'コントローラーに接続できません: ' + e.message);
    return;
  }
  if (dev) await hidOpen(dev);
}
if (navigator.hid) {
  document.body.classList.add('hid');
  navigator.hid.getDevices().then(ds => { const d = ds.find(x => x.vendorId === 0x057e); if (d) { hidPad.last = d; if (!document.hidden) hidOpen(d); } }).catch(() => {});
  navigator.hid.addEventListener('connect', e => { if (e.device.vendorId === 0x057e) { hidPad.last = e.device; if (!document.hidden) hidOpen(e.device); } });
  navigator.hid.addEventListener('disconnect', e => { if (e.device === hidPad.dev) { hidPad.dev = hidPad.gp = null; document.body.classList.remove('gyro'); } });
}

function pollPad() {
  const gp = hidPad.gp || (navigator.getGamepads ? [...navigator.getGamepads()].find(g => g && g.connected) : null);
  if (!gp) { pad.fire = pad.dive = pad.bomb = false; pad.mx = pad.mz = pad.rx = pad.ry = 0; return; }
  const B = i => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.4));
  const now = gp.buttons.map((_, i) => B(i));
  const prev = pad.prev; pad.prev = now;
  const hit = i => now[i] && !prev[i]; // 押した瞬間
  const ax = gp.axes;
  pad.mx = clamp(dz(ax[0] || 0) + (B(15) ? 1 : 0) - (B(14) ? 1 : 0), -1, 1);
  pad.mz = clamp(dz(ax[1] || 0) + (B(13) ? 1 : 0) - (B(12) ? 1 : 0), -1, 1);
  pad.rx = dz(ax[2] || 0); pad.ry = dz(ax[3] || 0);
  pad.fire = B(7) || B(0); pad.dive = B(6) || B(1); pad.bomb = B(5) || B(2);
  if (now.some(Boolean) || pad.mx || pad.mz || pad.rx || pad.ry) { mouseMoved = 0; if (!pad.active) { pad.active = true; initAudio(); } }
  const left = hit(14) || (pad.mx < -0.5 && !pad.heldX), right = hit(15) || (pad.mx > 0.5 && !pad.heldX);
  pad.heldX = Math.abs(pad.mx) > 0.5;
  if (hit(9)) { menuOpen ? closeMenu() : openMenu(); return; }
  if (menuOpen) { if (hit(0) || hit(1)) closeMenu(); return; }
  if (state.mode === 'title') {
    const ks = Object.keys(CHARS);
    if (left) pad.sel = (pad.sel + ks.length - 1) % ks.length;
    if (right) pad.sel = (pad.sel + 1) % ks.length;
    hoverKey = ks[pad.sel];
    document.querySelectorAll('.card').forEach((el, i) => el.classList.toggle('padsel', i === pad.sel));
    if (hit(0) || hit(7) || hit(9)) startGame(ks[pad.sel]);
  } else if (state.mode === 'play') {
    if (hit(3) || hit(4)) trySpecial();
    if (hit(11)) hidPad.yaw = 0; // 右スティック押し込みで照準を正面に戻す
  } else if (state.mode === 'result' && $('result').classList.contains('show')) {
    if (left || right) pad.rsel = 1 - pad.rsel;
    $('retry').classList.toggle('padsel', pad.rsel === 0); $('toTitle').classList.toggle('padsel', pad.rsel === 1);
    if (hit(0)) (pad.rsel === 0 ? $('retry') : $('toTitle')).click();
  }
}
// マウスに切り替えるのは、プレイ中にマウスをはっきり動かしたときだけ（メニュー操作や手が当たった程度では切り替えない）
let mouseMoved = 0;
addEventListener('mousemove', e => {
  if (!pad.active || menuOpen || state.mode !== 'play') return;
  mouseMoved += Math.abs(e.movementX) + Math.abs(e.movementY);
  if (mouseMoved < 60) return;
  pad.active = false; mouseMoved = 0; document.querySelectorAll('.padsel').forEach(el => el.classList.remove('padsel'));
});

// ---------- 傾きセンサーで照準（左右に傾けると弾の向きが変わる） ----------
let tilt = null, tiltBase = null, aimAngle = 0;
// 傾き感度：×1 で ±35° 傾けると照準が端（左右 ±70°）に着く。×2 なら ±17.5° で端まで
const TILT_FULL = 35;
let tiltSens = clamp(parseFloat(localStorage.getItem('ws.tiltSens')) || 1, 0.5, 3);
addEventListener('deviceorientation', e => {
  if (e.gamma == null || e.beta == null) return;
  const ang = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
  tilt = ang === 90 ? e.beta : (ang === -90 || ang === 270) ? -e.beta : e.gamma;
  document.body.classList.add('tilt'); document.body.classList.remove('noTilt');
});
// 傾きセンサーが届いているか確かめ、届かなければ理由を表示する（Claude アプリ内の表示などでは使えない）
let tiltCheckT = 0;
function checkTilt() {
  clearTimeout(tiltCheckT);
  tiltCheckT = setTimeout(() => {
    const ng = touchMode && touchOpt.aim === 'tilt' && tilt === null;
    document.body.classList.toggle('noTilt', ng);
    if (ng) { const el = $('tiltErr'); el.classList.remove('show'); void el.offsetWidth; el.classList.add('show'); }
  }, 1500);
}
function enableTilt() {
  // iOS は許可ダイアログが必要（タップ操作の中で呼ぶ）
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    try { DeviceOrientationEvent.requestPermission().catch(() => {}); } catch {}
  }
}

// ================= サウンド（WebAudio 合成） =================
let ac = null, master, noiseBuf;
function initAudio() {
  if (ac) return;
  ac = new (window.AudioContext || window.webkitAudioContext)();
  master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate * 0.8, ac.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
function tone(type, f0, f1, dur, vol) {
  const o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime;
  o.type = type; o.frequency.setValueAtTime(f0, n); o.frequency.exponentialRampToValueAtTime(f1, n + dur);
  g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.001, n + dur);
  o.connect(g).connect(master); o.start(n); o.stop(n + dur);
}
function noise(dur, vol, freq, type = 'lowpass') {
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), n = ac.currentTime;
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq;
  g.gain.setValueAtTime(vol, n); g.gain.exponentialRampToValueAtTime(0.001, n + dur);
  s.connect(f).connect(g).connect(master); s.start(n); s.stop(n + dur);
}
const SFX = {
  shoot: () => tone('square', 900, 420, 0.05, 0.03),
  zap: () => tone('sawtooth', 1800, 500, 0.12, 0.05),
  throw: () => tone('triangle', 300, 600, 0.15, 0.08),
  boom: () => { noise(0.5, 0.35, 700); tone('sine', 120, 40, 0.4, 0.3); },
  splash: () => noise(0.25, 0.12, 2500, 'bandpass'),
  hurt: () => tone('sawtooth', 260, 90, 0.25, 0.12),
  hit: () => tone('square', 1400, 900, 0.04, 0.03),
  empty: () => tone('square', 200, 180, 0.06, 0.04),
  special: () => { tone('sawtooth', 200, 1200, 0.6, 0.1); noise(0.6, 0.1, 3000, 'highpass'); },
  kill: () => tone('triangle', 700, 1400, 0.15, 0.08),
  charge: () => tone('sine', 300, 900, 0.9, 0.05),
  item: () => { tone('triangle', 660, 1320, 0.1, 0.08); setTimeout(() => tone('triangle', 990, 1980, 0.14, 0.07), 80); },
};
let lastSfx = {};
function sfx(n) { if (!ac) return; const now = performance.now(); if (now - (lastSfx[n] || 0) < 40) return; lastSfx[n] = now; SFX[n](); }

// ================= 共通オブジェクト =================
const sphereGeo = new THREE.SphereGeometry(1, 10, 8);
const matCache = {};
const basic = (c, o = {}) => { const k = c + JSON.stringify(o); return matCache[k] || (matCache[k] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.3, ...o })); };
const cylGeo = new THREE.CylinderGeometry(1, 1, 1, 14, 1, true);
const ringGeos = {};
const ringGeo = r => ringGeos[r] || (ringGeos[r] = new THREE.RingGeometry(r * 0.86, r, 40));
const circleGeo = new THREE.CircleGeometry(1, 32);
const mouthPos = new THREE.Vector3();
const shotDir = new THREE.Vector3();
const BOMB_CHARGE = 0.38;
const MOUTH_OPEN_TIME = 0.45; // GLB の射撃クリップで口が最も大きく開く時刻

function mouthPosition(obj) {
  return obj.userData.mouth.getWorldPosition(mouthPos);
}

function bombMouthTime(source, dt) {
  return source.bombCharge ? MOUTH_OPEN_TIME * clamp(1 + (source.bombCharge.t + dt) / BOMB_CHARGE, 0, 1) : undefined;
}

function placeBeam(mesh, ox, oy, oz, dir, len, width) {
  mesh.position.set(ox + dir.x * len / 2, oy, oz + dir.z * len / 2);
  mesh.quaternion.setFromUnitVectors(UP, dir);
  mesh.scale.set(width, len, width); mesh.visible = true;
}
function makeBeamMesh(color, opacity) {
  const m = new THREE.Mesh(cylGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.visible = false; m.renderOrder = 5; scene.add(m); return m;
}

// パーティクル（しぶき）
function burst(x, y, z, n, color, spd = 4, size = 0.12, life = 0.7) {
  const m = basic(color);
  for (let i = 0; i < n; i++) {
    const mesh = new THREE.Mesh(sphereGeo, m); const s = size * rand(0.6, 1.3);
    mesh.scale.setScalar(s); mesh.position.set(x, y, z); scene.add(mesh);
    const a = Math.random() * Math.PI * 2, h = rand(0.3, 1);
    const v = new THREE.Vector3(Math.cos(a) * spd * rand(0.3, 1), spd * h * 1.3, Math.sin(a) * spd * rand(0.3, 1));
    let l = life * rand(0.7, 1.2); const max = l;
    world.fx.push({ obj: mesh, update(dt) { v.y -= 14 * dt; mesh.position.addScaledVector(v, dt); l -= dt; mesh.scale.setScalar(s * Math.max(0.05, l / max)); return l > 0; } });
  }
}
function explosionFx(x, z, r, color) {
  const dome = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.7, roughness: 0.2, depthWrite: false }));
  dome.position.set(x, 0, z); scene.add(dome); let t = 0;
  world.fx.push({ obj: dome, update(dt) { t += dt; const k = t / 0.45; dome.scale.set(r * Math.min(1, k * 1.6), r * 0.8 * Math.sin(Math.min(1, k) * Math.PI) + 0.1, r * Math.min(1, k * 1.6)); dome.material.opacity = 0.7 * (1 - k); return k < 1; } });
  const ring = new THREE.Mesh(ringGeo(1), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.3, z); scene.add(ring); let t2 = 0;
  world.fx.push({ obj: ring, update(dt) { t2 += dt; ring.scale.setScalar(0.3 + t2 * r * 3); ring.material.opacity = 0.9 * (1 - t2 / 0.4); return t2 < 0.4; } });
  burst(x, 0.3, z, 14 + Math.floor(r * 4), 0xdff6ff, 4 + r * 1.2, 0.18, 0.9);
}

// ================= デコ・木 =================
function spawnDecor(z) {
  for (const s of [-1, 1]) {
    if (Math.random() < 0.55) {
      const o = Math.random() < 0.7 ? makeBush() : makeRock();
      o.position.set(s * rand(14.2, 25), 0.58, z + rand(-1, 1)); o.rotation.y = rand(0, 6); scene.add(o);
      world.decor.push({ obj: o, z: o.position.z });
    }
    if (Math.random() < 0.6) { // 奥の森（顔のない木）
      const o = makeForestTree();
      o.position.set(s * rand(16, 30), 0.58, z + rand(-1, 1)); o.rotation.y = rand(0, 6); scene.add(o);
      world.decor.push({ obj: o, z: o.position.z });
    }
  }
}
function updateDecor() {
  while (-state.camZ + 75 >= state.nextDecor) { spawnDecor(-state.nextDecor); state.nextDecor += 2.2; }
  for (const d of world.decor) if (d.z > state.camZ + 18) { scene.remove(d.obj); d.dead = true; }
  world.decor = world.decor.filter(d => !d.dead);
}

function spawnTree() {
  const palm = state.stage >= 6 && Math.random() < 0.35;
  const side = Math.random() < 0.5 ? -1 : 1;
  const obj = palm ? makePalm() : makeOak(); scene.add(obj);
  const tr = { kind: 'tree', type: palm ? 'palm' : 'oak', obj, x: side * rand(12.2, 13.8), z: state.camZ - 62, y: 0.6,
    hp: palm ? 8 : 11, radius: 1.1, cd: rand(0.5, 1.5), burst: 0, burstCd: 0, flash: 0, score: palm ? 120 : 100, t: rand(0, 9) };
  obj.position.set(tr.x, tr.y, tr.z); world.trees.push(tr);
}

// ================= 敵 =================
function spawnEnemy(species, opts = {}) {
  const d = ENEMY[species] ?? BOSSES[species];
  const sc = opts.scale ?? d.scale ?? 1;
  const obj = makeCreature(species, d.color, true); obj.scale.setScalar(sc); scene.add(obj);
  const e = {
    kind: 'enemy', species, d, obj, x: opts.x ?? rand(-7, 7), z: opts.z ?? state.camZ - 50, rel: opts.rel ?? rand(-21, -9),
    hp: opts.hp ?? d.hp, radius: d.radius * sc, cd: opts.fixed ? 2.6 : rand(1.0, 2.2), t: rand(0, 10), tx: rand(-7, 7), retarget: 0,
    burst: 0, burstCd: 0, shootT: 0, beamState: 'idle', beamT: 0, beamDir: new THREE.Vector3(0, 0, 1), beamW: opts.boss ? 1.3 : 0.6,
    boss: !!opts.boss, fixed: !!opts.fixed, life: opts.boss ? Infinity : opts.fixed ? 12 : 18,
    score: d.score, flash: 0, inflate: 0, phase: 0, phaseT: 3, scale: sc, seed: rand(0, 9), depth: 0, diveT: 0, diveCd: rand(0.5, 1.5),
  };
  e.maxHp = e.hp; e.obj.position.set(e.x, 0, e.z);
  world.enemies.push(e); return e;
}
function enemyPool() { return STAGES[state.stage].enemies; }
function spawnBoss(species) {
  clearThreats();
  state.bossPhase = true;
  state.boss = spawnEnemy(species, { boss: true, rel: -15, x: 0, z: state.camZ - 45 });
  $('bossName').textContent = 'ボス：' + state.boss.d.name;
  $('bossBar').classList.add('show');
  banner('BOSS!', 'boss');
}

function aimedShots(source, speed, count, spread, dmg, color, size = 0.2) {
  source.obj.userData.anim(source.t, 1.5, 'shoot', MOUTH_OPEN_TIME, true);
  const origin = mouthPosition(source.obj);
  const base = Math.atan2(player.x - origin.x, player.z - origin.z);
  for (let i = 0; i < count; i++) {
    const a = base + (count > 1 ? (i / (count - 1) - 0.5) * spread : 0);
    spawnBullet(origin, Math.sin(a) * speed, Math.cos(a) * speed, 'enemy', dmg, color, size);
  }
}
function ringShots(obj, n, speed, dmg, color) {
  const origin = mouthPosition(obj);
  const off = Math.random();
  for (let i = 0; i < n; i++) { const a = (i + off) / n * Math.PI * 2; spawnBullet(origin, Math.sin(a) * speed, Math.cos(a) * speed, 'enemy', dmg, color, 0.2); }
}
function lobAtPlayer(source, dmg, r, color, spreadR = 0) {
  const d = Math.hypot(player.x - source.x, player.z - source.z); const T = 1.0 + d * 0.035;
  const tx = clamp(player.x + player.vx * T * 0.7 + rand(-spreadR, spreadR), -CFG.laneHalf, CFG.laneHalf);
  const tz = player.z + player.vz * T * 0.9 + rand(-spreadR, spreadR);
  spawnBomb(source, tx, tz, 'enemy', dmg, r, { color, T });
}

function updateEnemyBeam(e, dt) {
  if (!e.beamMesh) { e.beamMesh = makeBeamMesh(0xc040ff, 0.75); }
  const origin = mouthPosition(e.obj), len = 28;
  if (e.beamState === 'charge') {
    e.beamT -= dt;
    placeBeam(e.beamMesh, origin.x, origin.y, origin.z, e.beamDir, len, 0.07 + Math.random() * 0.05);
    e.beamMesh.material.color.set(0xff2050); e.beamMesh.material.opacity = 0.4 + Math.random() * 0.4;
    if (e.beamT <= 0) { e.beamState = 'fire'; e.beamT = e.boss ? 2.4 : 0.8; }
  } else if (e.beamState === 'fire') {
    e.beamT -= dt;
    if (e.boss) { // 薙ぎ払い
      const want = Math.atan2(player.x - e.x, player.z - e.z), cur = Math.atan2(e.beamDir.x, e.beamDir.z);
      const a = cur + clamp(lerpAngle(cur, want, 1) - cur, -0.55 * dt, 0.55 * dt);
      e.beamDir.set(Math.sin(a), 0, Math.cos(a));
    }
    placeBeam(e.beamMesh, origin.x, origin.y, origin.z, e.beamDir, len, e.beamW * (0.9 + Math.random() * 0.2));
    e.beamMesh.material.color.set(0x9b30ff); e.beamMesh.material.opacity = 0.75;
    // 当たり判定（潜っていれば回避）
    const vx = player.x - origin.x, vz = player.z - origin.z, proj = vx * e.beamDir.x + vz * e.beamDir.z;
    if (proj > 0 && proj < len) {
      const perp = Math.hypot(vx - e.beamDir.x * proj, vz - e.beamDir.z * proj);
      if (perp < e.beamW + 0.4) {
        if (player.depth < 0.6) damagePlayerDps(30 * dt);
      }
    }
    if (e.beamT <= 0) { e.beamState = 'idle'; e.beamMesh.visible = false; e.cd = e.boss ? Infinity : cdr(3.5, 4.8); }
  }
}
function startBeam(e) {
  e.beamState = 'charge'; e.beamT = e.boss ? 1.3 : 1.0;
  e.beamDir.set(player.x - e.x, 0, player.z - e.z).normalize(); sfx('charge');
}

function updateEnemies(dt) {
  for (const e of world.enemies) {
    if (e.dead) continue;
    e.t += dt; e.cd -= dt;
    e.life -= dt;
    if (e.life <= 0) {
      e.dead = true;
      scene.remove(e.obj);
      if (e.beamMesh) scene.remove(e.beamMesh);
      continue;
    }
    const leaving = e.life < 2.5 && e.beamState === 'idle' && !e.bombCharge;
    const tz = state.camZ + (leaving ? 11 : e.rel); let spd = e.d.speed;
    if (e.boss) e.tx = Math.sin(e.t * 0.45) * e.d.sweep;
    else if (e.fixed) e.tx = e.x;
    else if (e.species === 'fish' || e.species === 'school') { if ((e.retarget -= dt) <= 0) { e.tx = rand(-7.5, 7.5); e.retarget = rand(0.8, 1.6); } }
    else if (e.species === 'squid') e.tx = clamp(-player.x * 0.6 + Math.sin(e.t * 0.7 + e.seed) * 4, -7.5, 7.5);
    else if (e.species === 'octopus') e.tx = clamp(player.x + Math.sin(e.t * 0.5) * 2, -7.5, 7.5);
    else e.tx = Math.sin(e.t * 0.4 + e.seed) * 6;
    if (e.beamState !== 'idle') spd = 0;
    e.x += clamp(e.tx - e.x, -spd * dt, spd * dt);
    e.z += (tz - e.z) * Math.min(1, dt * 1.2);
    // 敵同士の押し合い
    for (const o of world.enemies) if (o !== e && !o.dead) {
      const dx = e.x - o.x, dz = e.z - o.z, dd = Math.hypot(dx, dz), m = e.radius + o.radius;
      if (dd < m && dd > 0.001) { e.x += dx / dd * (m - dd) * 0.5; e.z += dz / dd * (m - dd) * 0.5; }
    }
    const yaw = Math.atan2(-(player.x - e.x), -(player.z - e.z));
    if (e.beamState === 'idle') e.obj.rotation.y = lerpAngle(e.obj.rotation.y, yaw, Math.min(1, dt * 5));
    else e.obj.rotation.y = Math.atan2(-e.beamDir.x, -e.beamDir.z);
    updateEnemyDive(e, dt);
    e.obj.position.set(e.x, (waveY(e.x, e.z, state.t) * 0.9 - 0.15 * e.scale) * (1 - e.depth) + (CFG.diveY - 0.3) * e.depth, e.z);
    e.shootT = Math.max(0, e.shootT - dt);
    const shooting = e.bombCharge || e.beamState === 'fire' || e.shootT > 0;
    e.obj.userData.anim(e.t, 1.5, e.depth > 0.3 ? 'swim' : shooting ? 'shoot' : 'idle', bombMouthTime(e, dt));
    if (e.flash > 0) { e.flash -= dt; setFlash(e.obj, e.flash > 0 ? 0.9 : 0); }

    if (leaving || e.z < state.camZ - 32) continue;
    if (e.beamState !== 'idle') { updateEnemyBeam(e, dt); continue; }

    if (e.boss) { updateBoss(e, dt); continue; }
    if (e.depth > 0.3) continue; // 潜っている間は撃たない
    switch (e.species) {
      case 'fish':
      case 'school':
        if (e.cd <= 0) {
          e.burst = e.fixed ? 1 : e.species === 'school' || state.stage >= 6 ? 3 : 2;
          e.cd = e.fixed ? 3.8 : cdr(1.8, 2.6);
        }
        if (e.burst > 0 && (e.burstCd -= dt) <= 0) {
          aimedShots(e, e.fixed ? 8 : 11, 1, 0, e.fixed ? 5 : 8, e.d.color);
          e.burst--; e.burstCd = 0.18; e.shootT = 0.24;
        }
        break;
      case 'squid':
      case 'tonbi':
        if (e.cd <= 0 && e.diveT <= 0) {
          lobAtPlayer(e, 16, 2.4, e.species === 'tonbi' ? 0x895332 : 0x3a1460); e.cd = cdr(2.6, 3.4);
        }
        break;
      case 'starfish':
        if (e.cd <= 0) {
          aimedShots(e, 8, 3, 0.56, 6, e.d.color); e.cd = cdr(2.8, 3.6);
        }
        break;
      case 'octopus':
        if (e.cd <= 0) startBeam(e);
        break;
      case 'puffer':
        if (e.cd <= 0 && e.inflate <= 0) { e.inflate = 0.7; e.cd = cdr(3, 4); }
        if (e.inflate > 0) {
          e.inflate -= dt; e.obj.scale.setScalar(1 + (0.7 - Math.max(0, e.inflate)) * 0.7);
          if (e.inflate <= 0) { ringShots(e.obj, 10, 6.5, 8, 0xffb020); e.obj.scale.setScalar(1); }
        }
        break;
    }
  }
}

// 潜水回避：自分に向かってくるプレイヤーの弾に気づくと、確率で潜ってかわす
function updateEnemyDive(e, dt) {
  e.depth += ((e.diveT > 0 ? 1 : 0) - e.depth) * Math.min(1, dt * 9);
  if (e.diveT > 0) {
    if ((e.diveT -= dt) <= 0) { burst(e.x, 0.2, e.z, 8, 0xdff6ff, 3, 0.12, 0.5); e.diveCd = rand(1.6, 3); }
    else if (Math.random() < dt * 8) burst(e.x + rand(-0.4, 0.4), -0.8, e.z, 1, 0xe0faff, 1.2, 0.09, 0.5);
    return;
  }
  const chance = clamp((state.stage - 3) * 0.04, 0, 0.44);
  if (!chance || e.boss || e.fixed || e.species === 'tonbi' || e.bombCharge || e.beamState !== 'idle' || e.inflate > 0 || state.mode !== 'play' || (e.diveCd -= dt) > 0) return;
  for (const b of world.bullets) {
    if (b.owner !== 'player') continue;
    const dx = e.x - b.x, dz = e.z - b.z, d = Math.hypot(dx, dz), v = Math.hypot(b.vx, b.vz) || 1;
    if (d > 7 || (dx * b.vx + dz * b.vz) / v < d * 0.85) continue; // 近くて、こちらへ向かっている弾だけ
    if (Math.random() < chance) { e.diveT = rand(0.8, 1.3); burst(e.x, 0.2, e.z, 10, 0xdff6ff, 3.5, 0.13, 0.6); sfx('splash'); }
    else e.diveCd = 0.7; // かわし損ねたら少しの間は判定しない
    return;
  }
}

function updateBoss(e, dt) {
  e.phaseT -= dt;
  const phases = e.d.phases;
  const ph = phases[e.phase % phases.length];
  if (e.cd <= 0) {
    switch (ph) {
      case 'spread':
        aimedShots(e, 9, e.d.shots, 1.1, 9, e.d.color, 0.26);
        e.cd = e.species === 'whale' ? 1.15 : 0.65;
        e.shootT = 0.24;
        break;
      case 'bombs':
        for (let i = 0; i < e.d.bombs; i++) lobAtPlayer(e, 18, 2.8, 0x3a1460, i === 0 ? 0 : 4);
        e.cd = Infinity;
        break;
      case 'beam':
        startBeam(e); e.cd = Infinity;
        break;
      case 'summon':
        for (const side of [-1, 1]) {
          if (world.enemies.length - 1 < STAGES[state.stage].cap) {
            spawnEnemy(pick(enemyPool()), { x: e.x + side * 3, z: e.z, rel: rand(-12, -6) });
          }
        }
        e.cd = Infinity;
        break;
    }
  }
  if (e.phaseT <= 0) {
    e.phase++;
    e.phaseT = phases[e.phase % phases.length] === 'beam' ? 1.3 : 3.2;
    e.cd = 0.4;
  }
}

function updateTrees(dt) {
  for (const tr of world.trees) {
    if (tr.dead) continue;
    tr.t += dt;
    if (tr.z > state.camZ + 16) { tr.dead = true; scene.remove(tr.obj); continue; }
    tr.obj.rotation.y = lerpAngle(tr.obj.rotation.y, Math.atan2(-(player.x - tr.x), -(player.z - tr.z)), Math.min(1, dt * 3));
    tr.obj.userData.anim(tr.t);
    if (tr.flash > 0) { tr.flash -= dt; setFlash(tr.obj, tr.flash > 0 ? 0.9 : 0); }
    if (tr.z < state.camZ - 34 || tr.z > state.camZ + 1) continue;
    tr.cd -= dt;
    if (tr.type === 'oak') {
      if (tr.cd <= 0) { tr.burst = prog() < 0.3 ? 2 : 3; tr.cd = cdr(2.3, 3.3); }
      if (tr.burst > 0 && (tr.burstCd -= dt) <= 0) { aimedShots(tr, 9, 1, 0, 9, 0xff8a3d); tr.burst--; tr.burstCd = 0.16; }
    } else if (tr.cd <= 0) {
      lobAtPlayer(tr, 18, 2.6, 0x5a3a1a); tr.cd = cdr(3, 4.2);
    }
  }
}

// ================= 弾・ボム =================
function spawnBullet(origin, vx, vz, owner, dmg, color, size = 0.18) {
  const mesh = new THREE.Mesh(sphereGeo, basic(color, owner === 'player' ? { emissive: 0x2288aa } : { emissive: 0x401000 }));
  mesh.scale.setScalar(size); mesh.position.copy(origin); scene.add(mesh);
  const b = { obj: mesh, x: origin.x, y: origin.y, z: origin.z, vx, vz, owner, dmg, r: size, life: 4, fresh: true };
  world.bullets.push(b); return b;
}
// ビームの弾：細長い光の線が飛んでいき、当たった敵を貫通する
const boltMat = new THREE.MeshBasicMaterial({ color: 0xb8f6ff, transparent: true, opacity: 0.95, depthWrite: false });
function spawnBolt(origin, dir, w, speed) {
  const g = new THREE.Group();
  const outer = new THREE.Mesh(cylGeo, boltMat); outer.scale.set(0.24, w.len, 0.24);
  const core = new THREE.Mesh(cylGeo, basic(0xffffff, { emissive: 0xffffff })); core.scale.set(0.1, w.len * 0.9, 0.1);
  g.add(outer, core); g.quaternion.setFromUnitVectors(UP, dir);
  g.position.copy(origin).addScaledVector(dir, w.len / 2); scene.add(g);
  world.bullets.push({ obj: g, x: g.position.x, y: origin.y, z: g.position.z, vx: dir.x * speed, vz: dir.z * speed, owner: 'player', dmg: w.dmg, r: 0.35, life: 0.6, pierce: new Set(), fresh: true });
}

function updateBullets(dt) {
  const tg = targets();
  for (const b of world.bullets) {
    if (b.fresh && !b.dead) { b.fresh = false; continue; } // 発射したフレームは口元から描く
    b.x += b.vx * dt; b.z += b.vz * dt; b.life -= dt;
    b.obj.position.set(b.x, b.y, b.z);
    if (b.owner === 'player') {
      for (const t of tg) {
        if (t.dead) continue;
        if (b.pierce && b.pierce.has(t)) continue;
        if (t.depth > 0.5) continue; // 潜った敵には弾が当たらない（ボムは当たる）
        if ((t.x - b.x) ** 2 + (t.z - b.z) ** 2 < (t.radius + b.r) ** 2) {
          damageTarget(t, b.dmg); burst(b.x, b.y, b.z, 4, 0xbff0ff, 2.5, 0.08, 0.4); sfx('hit');
          if (b.pierce) b.pierce.add(t); else { b.dead = true; break; }
        }
      }
    } else {
      const d = Math.hypot(player.x - b.x, player.z - b.z);
      if (player.barrierT > 0 && d < 1.9) { b.dead = true; burst(b.x, b.y, b.z, 4, 0x9fe8ff, 2, 0.08, 0.3); }
      else if (d < 0.6 + b.r && player.depth < 0.55 && state.mode === 'play') { damagePlayer(b.dmg); b.dead = true; }
    }
    if (b.life <= 0 || b.z > state.camZ + 14 || b.z < state.camZ - 75 || Math.abs(b.x) > 16) b.dead = true;
    if (b.dead) scene.remove(b.obj);
  }
  world.bullets = world.bullets.filter(b => !b.dead);
}

function spawnBomb(source, tx, tz, owner, dmg, radius, opts = {}) {
  const size = source.boss ? 0.58 : 0.42;
  const color = opts.color ?? (owner === 'player' ? 0x7fe3ff : 0x3a1460);
  const mesh = new THREE.Mesh(sphereGeo, basic(color, owner === 'player' ? { emissive: 0x1a6680, roughness: 0.16 } : { roughness: 0.16 }));
  mesh.scale.setScalar(0.05); scene.add(mesh);
  const mColor = owner === 'player' ? 0x40e0ff : 0xff2a4a;
  const marker = new THREE.Group();
  const ring = new THREE.Mesh(ringGeo(radius), new THREE.MeshBasicMaterial({ color: mColor, transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthTest: false }));
  const fill = new THREE.Mesh(circleGeo, new THREE.MeshBasicMaterial({ color: mColor, transparent: true, opacity: 0.15, side: THREE.DoubleSide, depthTest: false }));
  fill.scale.setScalar(0);
  ring.renderOrder = fill.renderOrder = 10; marker.add(ring, fill);
  marker.rotation.x = -Math.PI / 2; marker.position.set(tx, 0.3, tz); scene.add(marker);
  const bomb = { obj: mesh, marker, fill, source, size, tx, tz, T: opts.T, t: -BOMB_CHARGE, owner, dmg, radius };
  source.bombCharge = bomb;
  world.bombs.push(bomb);
}

function growBomb(b, dt) {
  const source = b.source;
  if (source.dead || state.mode !== 'play') {
    if (source.bombCharge === b) source.bombCharge = null;
    b.dead = true; scene.remove(b.obj, b.marker);
    return;
  }

  b.t = Math.min(0, b.t + dt);
  const k = 1 + b.t / BOMB_CHARGE;
  const size = 0.05 + (b.size - 0.05) * k * (2 - k);
  const yaw = source.obj.rotation.y;
  b.obj.scale.setScalar(size);
  b.obj.position.copy(mouthPosition(source.obj));
  b.obj.position.x -= Math.sin(yaw) * size * 0.85;
  b.obj.position.z -= Math.cos(yaw) * size * 0.85;
  if (b.t < 0) return;

  ({ x: b.fx, y: b.fy, z: b.fz } = b.obj.position);
  const dist = Math.hypot(b.tx - b.fx, b.tz - b.fz);
  b.T ??= 0.6 + dist * 0.04;
  b.h = 2.5 + dist * 0.25;
  b.source = null;
  if (source.bombCharge === b) {
    source.bombCharge = null;
    burst(b.fx, b.fy, b.fz, 5, b.owner === 'player' ? 0xbff0ff : 0x9967bf, 2.1, 0.065, 0.3);
    sfx('throw');
  }
}

function updateBombs(dt) {
  for (const b of world.bombs) {
    if (b.source) { growBomb(b, dt); continue; }
    b.t += dt; const k = Math.min(1, b.t / b.T);
    b.obj.position.set(b.fx + (b.tx - b.fx) * k, b.fy * (1 - k) + 4 * b.h * k * (1 - k), b.fz + (b.tz - b.fz) * k);
    b.obj.rotation.x += dt * 8;
    b.fill.scale.setScalar(b.radius * k);
    b.marker.children[0].material.opacity = 0.5 + 0.5 * Math.abs(Math.sin(b.t * 12));
    if (k >= 1) { explode(b); b.dead = true; scene.remove(b.obj, b.marker); }
  }
  world.bombs = world.bombs.filter(b => !b.dead);
}

function explode(b) {
  explosionFx(b.tx, b.tz, b.radius, b.owner === 'player' ? 0x9fefff : 0x7a40b0);
  state.shake = Math.max(state.shake, 0.25 + b.radius * 0.06); sfx('boom');
  if (b.owner === 'enemy') {
    if (state.mode !== 'play') return;
    if (Math.hypot(player.x - b.tx, player.z - b.tz) < b.radius + 0.35 && player.barrierT <= 0) {
      damagePlayer(b.dmg, true);
    }
  } else {
    for (const t of targets()) if (!t.dead && Math.hypot(t.x - b.tx, t.z - b.tz) < b.radius + t.radius) damageTarget(t, b.dmg);
    if (b.mega) for (const eb of world.bullets) if (eb.owner === 'enemy' && Math.hypot(eb.x - b.tx, eb.z - b.tz) < b.radius) { eb.dead = true; scene.remove(eb.obj); }
  }
}

// ================= ダメージ =================
function damageTarget(t, dmg) {
  if (t.dead) return;
  t.hp -= dmg; t.flash = 0.08;
  if (state.mode === 'play' && player.specialT <= 0) player.sp = Math.min(100, player.sp + dmg * SP_GAIN); // スペシャル中は SP が貯まらない
  if (t.hp <= 0) killTarget(t);
}
function killTarget(t) {
  t.dead = true; scene.remove(t.obj); if (t.beamMesh) scene.remove(t.beamMesh);
  state.score += t.score; sfx('kill');
  if (state.mode === 'play' && player.specialT <= 0) player.sp = Math.min(100, player.sp + 5);
  if (t.kind === 'tree') { burst(t.x, 2.5, t.z, 18, 0x3fae4a, 5, 0.2, 1); burst(t.x, 1, t.z, 8, 0x7a4b2a, 4, 0.18, 0.8); }
  else { explosionFx(t.x, t.z, t.boss ? 6 : 1.6, 0xffffff); burst(t.x, 0.8, t.z, t.boss ? 40 : 12, t.d.color, t.boss ? 9 : 5, 0.16, 1); }
  if (t.boss) {
    state.shake = 1.2; state.clearT = 1.8; $('bossBar').classList.remove('show');
    if (state.stage < STAGES.length - 1) spawnItem(t.x, t.z, 'heal');
  } else if (state.mode === 'play' && Math.random() < ITEM_DROP[t.kind]) {
    spawnItem(t.kind === 'tree' ? t.x - Math.sign(t.x) * 3.5 : t.x, t.z);
  }
}
function damagePlayer(dmg, ignoreInvuln = false) {
  if (state.mode !== 'play' || state.clearT > 0 || player.barrierT > 0 || (player.invuln > 0 && !ignoreInvuln)) return;
  player.hp -= dmg; player.invuln = 0.6; state.shake = Math.max(state.shake, 0.35);
  flashHurt(); sfx('hurt'); burst(player.x, 0.6, player.z, 8, 0xff6b6b, 3, 0.12, 0.5);
  if (player.hp <= 0) gameOver();
}
function damagePlayerDps(amount) {
  if (state.mode !== 'play' || state.clearT > 0 || player.barrierT > 0) return;
  player.hp -= amount; if (Math.random() < 0.2) flashHurt();
  if (player.hp <= 0) gameOver();
}
let hurtTimer = 0;
function flashHurt() { $('hurt').style.opacity = 1; hurtTimer = 0.15; }

// ================= プレイヤー =================
function createPlayer(type) {
  const c = CHARS[type]; const obj = makeCreature(type, c.color, false); scene.add(obj);
  const beam = makeBeamMesh(0x8ff0ff, 0.65), core = makeBeamMesh(0xffffff, 0.9); // スペシャルのメガビーム用
  const bubble = new THREE.Mesh(sphereGeo, new THREE.MeshStandardMaterial({ color: 0x9fe8ff, transparent: true, opacity: 0.3, emissive: 0x2a7a99, roughness: 0.1, depthWrite: false }));
  bubble.visible = false; scene.add(bubble);
  const reticle = makeReticle();
  return { type, c, obj, beam, core, bubble, reticle, aimDist: 10, lockOn: null, x: 0, z: state.camZ - 1, vx: 0, vz: 0, depth: 0, hp: c.hp, tank: c.tankMax, alert: 0, underT: 0,
    sp: 0, weapon: c.weapon, fireCd: 0, shootT: 0, bombCd: 0, invuln: 0, megaBeamT: 0, barrierT: 0, rushT: 0, rushCd: 0, rushA: 0, doubleT: 0, speedT: 0, healFx: 0, specialT: 0, dir: new THREE.Vector3(0, 0, -1), wasUnder: false, bubbleT: 0 };
}

// 的のような四角い照準（四隅のカギ＋中心の点）。水面に寝かせて表示
function makeReticle() {
  const g = new THREE.Group(); const m = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthTest: false });
  const h = 1.6, len = 0.8, w = 0.2;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const a = new THREE.Mesh(new THREE.PlaneGeometry(len, w), m); a.position.set(sx * (h - len / 2), sy * h, 0);
    const b = new THREE.Mesh(new THREE.PlaneGeometry(w, len), m); b.position.set(sx * h, sy * (h - len / 2), 0);
    g.add(a, b);
  }
  const dot = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.32), m); g.add(dot);
  g.children.forEach(c => { c.renderOrder = 12; });
  g.rotation.x = -Math.PI / 2; g.userData.mat = m; g.visible = false; scene.add(g);
  return g;
}
function autoTarget(p) {
  let best = null, bd = 1e9;
  for (const list of [world.enemies, world.trees]) {
    for (const t of list) {
      if (t.dead) continue;
      const dx = t.x - p.x, dz = t.z - p.z, d = Math.hypot(dx, dz);
      if (dz > -1 || d > 28 || Math.abs(Math.atan2(dx, -dz)) > 1.25) continue; // 前方 ±72° 以内
      if (d < bd) { bd = d; best = t; }
    }
    if (best) break; // 敵を優先し、いなければ木
  }
  return best;
}

function flashSlot(id) { const el = $(id); el.classList.add('active'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('active'), 160); }

function beamHit(ox, oz, dir, range, width, pierce) {
  const hits = [];
  for (const t of targets()) {
    if (t.dead) continue;
    const vx = t.x - ox, vz = t.z - oz, proj = vx * dir.x + vz * dir.z;
    if (proj <= 0 || proj > range + t.radius) continue;
    if (Math.hypot(vx - dir.x * proj, vz - dir.z * proj) < width + t.radius) hits.push({ t, proj });
  }
  hits.sort((a, b) => a.proj - b.proj);
  if (!pierce) return { hits: hits.slice(0, 1), len: hits.length ? hits[0].proj : range };
  return { hits, len: range };
}

function trySpecial() {
  if (player.sp < 100 || state.mode !== 'play') return;
  player.sp = 0; sfx('special'); banner(player.c.specialName + '！', 'special');
  const sp = player.c.special;
  const T = { megabeam: 3.2, barrier: 6, octorush: 3.5 }[sp];
  if (sp === 'megabeam') player.megaBeamT = T;
  if (sp === 'octorush') { player.rushT = T; player.rushCd = 0; }
  player.specialT = T; player.barrierT = Math.max(player.barrierT, T); // スペシャル中はどのキャラもバリアで攻撃を受けない
}

function updatePlayer(dt) {
  const p = player, c = p.c;
  const px = p.x, pz = p.z;
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let mz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  let len = Math.hypot(mx, mz) || 1;
  if (touch.id !== null) { // スティック：遊び 8px、STICK_R で最大速度
    const d = Math.hypot(touch.x, touch.y);
    if (d > 8) { const m = Math.min(1, (d - 8) / (STICK_R - 8)); mx = touch.x / d * m; mz = touch.y / d * m; len = 1; }
  }
  if (pad.mx || pad.mz) { mx = pad.mx; mz = pad.mz; len = Math.max(1, Math.hypot(mx, mz)); }
  const tDive = touchMode && !pad.active && touch.diveOn;
  const wantDive = keys.Space || keys.ShiftLeft || tDive || pad.dive;
  // スマホ：「撃つ」の状態（浮いている間）はずっと撃つ
  const autoFire = touchMode && !pad.active && !touch.diveOn;
  const fireOn = firing || autoFire || pad.fire;
  const bombOn = bombPressed || rightBomb || keys.KeyQ || touch.bomb || pad.bomb;
  bombPressed = false;
  p.depth += ((wantDive && !p.bombCharge ? 1 : 0) - p.depth) * Math.min(1, dt * 7);
  const under = p.depth > 0.6;
  const spd = (under ? c.diveSpeed : c.speed) * (p.megaBeamT > 0 ? 0.45 : 1);
  p.x = clamp(p.x + mx / len * spd * dt, -CFG.laneHalf, CFG.laneHalf);
  p.z = clamp(p.z + mz / len * spd * dt - state.scroll * dt, state.camZ + CFG.relMin, state.camZ + CFG.relMax);
  p.vx = (p.x - px) / dt; p.vz = (p.z - pz) / dt;

  // 警戒度：水の生き物なのでずっと潜れるが、潜りっぱなしだと敵が集まってくる
  if (under) {
    p.underT += dt;
    if (p.underT > CFG.alertGrace) p.alert += CFG.alertRise * dt;
  } else { p.underT = 0; p.alert = Math.max(0, p.alert - CFG.alertDecay * dt); }
  if (p.alert >= 100) {
    p.alert = 45;
    const stage = STAGES[state.stage];
    if (!state.bossPhase && world.enemies.length < stage.cap) spawnStageEnemy(stage);
    sfx('charge');
  }
  if (under) {
    p.tank = Math.min(c.tankMax, p.tank + c.tankMax * 0.5 * dt);
    if ((p.bubbleT -= dt) <= 0) { burst(p.x + rand(-0.3, 0.3), -0.8, p.z, 1, 0xe0faff, 1.2, 0.09, 0.5); p.bubbleT = 0.12; }
  }
  if (under !== p.wasUnder) { burst(p.x, 0.2, p.z, 10, 0xdff6ff, 3.5, 0.13, 0.6); sfx('splash'); p.wasUnder = under; }

  // 照準
  if (touchMode || pad.active) {
    // 照準の決め方（優先順）
    // 0. コントローラー：右スティック → ジャイロ（Pro コン）→ 正面。コントローラーでは自動照準しない
    // 1. 傾きセンサー（設定が「傾き」のとき）：基準（開始時・リセット時の傾き）から ±35° で左右 ±70° まで向ける
    // 3. 自動：前方のいちばん近い敵（いなければ木）に向ける。何もいなければ正面
    let target = 0, dist = 10; p.lockOn = null;
    // 潜っている間（撃たない間）は、今の持ち方を少しずつ「正面」にする。続けて遊ぶうちに傾き・ジャイロの基準がずれていくのを戻す
    if (under) {
      const k = 1 - Math.exp(-dt * CFG.aimRecenter);
      if (tilt !== null && tiltBase !== null) tiltBase += (tilt - tiltBase) * k;
      if (hidPad.dev) hidPad.yaw -= hidPad.yaw * k;
    }
    if (pad.active && Math.hypot(pad.rx, pad.ry) > 0.35) target = Math.atan2(pad.rx, -pad.ry);
    else if (pad.active && hidPad.dev) target = -hidPad.yaw / gyroLimit() * 1.3; // 右に向けると右を狙う
    else if (pad.active) target = 0;
    else if (touchOpt.aim === 'tilt' && tilt !== null) { if (tiltBase === null) tiltBase = tilt; target = clamp((tilt - tiltBase) / (TILT_FULL / tiltSens), -1, 1) * 1.22; }
    else {
      const t = autoTarget(p);
      if (t) { target = Math.atan2(t.x - p.x, -(t.z - p.z)); dist = Math.hypot(t.x - p.x, t.z - p.z); p.lockOn = t; }
    }
    aimAngle = lerpAngle(aimAngle, target, Math.min(1, dt * (pad.active && hidPad.dev ? 45 : 12))); // ジャイロはほぼ遅れなく追従
    p.aimDist += (dist - p.aimDist) * Math.min(1, dt * 10);
    aim.set(p.x + Math.sin(aimAngle) * p.aimDist, 0.5, p.z - Math.cos(aimAngle) * p.aimDist);
  } else {
    raycaster.setFromCamera(mouse, camera);
    raycaster.ray.intersectPlane(aimPlane, aim);
  }
  if (debugAim) aim.set(debugAim.x, 0.5, debugAim.z);
  const ax = aim.x - p.x, az = aim.z - p.z;
  if (Math.hypot(ax, az) > 0.3) p.dir.set(ax, 0, az).normalize();
  p.obj.rotation.y = lerpAngle(p.obj.rotation.y, Math.atan2(-p.dir.x, -p.dir.z), Math.min(1, dt * 14));
  const surfaceY = waveY(p.x, p.z, state.t) - 0.15;
  p.obj.position.set(p.x, surfaceY * (1 - p.depth) + CFG.diveY * p.depth, p.z);
  p.invuln -= dt;
  p.obj.visible = !(p.invuln > 0 && Math.floor(state.t * 20) % 2 === 0);

  // 射撃
  p.fireCd -= dt; p.bombCd -= dt;
  p.shootT = Math.max(0, p.shootT - dt);
  const canShoot = p.depth < 0.3;
  let beamOn = false;
  // サブ攻撃：口元でボムを膨らませ、向けた地点へ吐き出す。
  if (bombOn && canShoot && !wantDive && !p.bombCharge && p.bombCd <= 0) {
    const w = WEAPONS.bomb;
    if (p.tank >= w.cost) {
      p.tank -= w.cost; p.bombCd = w.rate; flashSlot('wBomb');
      const d = Math.hypot(ax, az), md = clamp(d, 2, w.maxDist);
      spawnBomb(p, p.x + p.dir.x * md, p.z + p.dir.z * md, 'player', w.dmg, w.radius);
    } else tankEmpty();
  }
  const w = WEAPONS[p.weapon];
  const trigger = fireOn && canShoot && !p.bombCharge && p.fireCd <= 0;
  const fire = trigger && p.tank >= w.cost;
  if (fire) p.shootT = Math.max(w.rate, 0.15);
  const shooting = p.bombCharge || (canShoot && p.shootT > 0) || p.megaBeamT > 0 || p.rushT > 0;
  p.obj.userData.anim(state.t, under ? 0.6 : 1.2, under ? 'swim' : shooting ? 'shoot' : 'idle',
    fire ? MOUTH_OPEN_TIME : bombMouthTime(p, dt), fire);
  const origin = mouthPosition(p.obj);
  if (fire) {
    p.tank -= w.cost; p.fireCd = w.rate; flashSlot('wMain');
    const speed = w.speed * (p.speedT > 0 ? ITEMS.speed.mul : 1);
    const angles = p.doubleT > 0 ? [-0.08, 0.08] : [0];
    const yaw = Math.atan2(p.dir.x, p.dir.z);
    for (const angle of angles) {
      if (p.weapon === 'beam') {
        shotDir.set(Math.sin(yaw + angle), 0, Math.cos(yaw + angle));
        spawnBolt(origin, shotDir, w, speed);
      } else {
        const a = yaw + angle + rand(-w.spread, w.spread);
        spawnBullet(origin, Math.sin(a) * speed, Math.cos(a) * speed, 'player', w.dmg, w.color, w.size);
      }
    }
    sfx(p.weapon === 'beam' ? 'zap' : 'shoot');
  } else if (trigger) tankEmpty(autoFire);
  // スペシャル：タコ足ラッシュ（8 方向に弾をばらまきながら回転）
  if (p.rushT > 0) {
    p.rushT -= dt;
    if ((p.rushCd -= dt) <= 0) {
      for (let i = 0; i < 8; i++) { const a = p.rushA + i * Math.PI / 4; spawnBullet(origin, Math.sin(a) * 22, Math.cos(a) * 22, 'player', 1.6, 0xff9a7a, 0.16); }
      p.rushA += 0.2; p.rushCd = 0.09; sfx('shoot');
    }
  }

  if (p.reticle) {
    const r = p.reticle; r.visible = (touchMode || pad.active) && p.depth < 0.3;
    r.position.set(aim.x, 0.45, aim.z);
    r.rotation.z += dt * (p.lockOn ? 3 : 0.8);
    r.scale.setScalar(p.lockOn ? 1 + Math.sin(state.t * 10) * 0.08 : 1);
    r.userData.mat.color.set(p.lockOn ? 0xff4d6d : 0xffffff);
  }

  // スペシャル：メガビーム
  if (p.megaBeamT > 0) {
    p.megaBeamT -= dt; beamOn = true;
    const { x: ox, y: oy, z: oz } = origin;
    const r = beamHit(ox, oz, p.dir, 32, 1.7, true);
    r.hits.forEach(h => damageTarget(h.t, 42 * dt));
    for (const b of world.bullets) if (b.owner === 'enemy') {
      const vx = b.x - ox, vz = b.z - oz, pr = vx * p.dir.x + vz * p.dir.z;
      if (pr > 0 && Math.hypot(vx - p.dir.x * pr, vz - p.dir.z * pr) < 1.8) { b.dead = true; scene.remove(b.obj); }
    }
    placeBeam(p.beam, ox, oy, oz, p.dir, 32, 1.4 + Math.random() * 0.2);
    placeBeam(p.core, ox, oy, oz, p.dir, 32, 0.6);
    state.shake = Math.max(state.shake, 0.12);
  }
  if (!beamOn) { p.beam.visible = false; p.core.visible = false; }

  // スペシャル：バリア
  if (p.barrierT > 0) {
    p.barrierT -= dt;
    p.bubble.visible = true; p.bubble.position.set(p.x, p.obj.position.y + 0.6, p.z);
    p.bubble.scale.setScalar(1.7 + Math.sin(state.t * 8) * 0.06);
    p.bubble.material.opacity = p.barrierT < 1.2 && Math.floor(state.t * 10) % 2 ? 0.1 : 0.3;
    for (const e of world.enemies) if (!e.dead && Math.hypot(e.x - p.x, e.z - p.z) < 1.8 + e.radius) damageTarget(e, 25 * dt);
  } else p.bubble.visible = false;
  p.doubleT = Math.max(0, p.doubleT - dt); p.speedT = Math.max(0, p.speedT - dt); p.specialT = Math.max(0, p.specialT - dt);
}

// ================= アイテム =================
function spawnItem(x, z, type) {
  if (!type) {
    let r = Math.random() * Object.values(ITEMS).reduce((a, b) => a + b.weight, 0);
    for (const [k, v] of Object.entries(ITEMS)) { type = k; if ((r -= v.weight) < 0) break; }
  }
  const obj = makeItem(type); obj.scale.setScalar(1.35); scene.add(obj);
  world.items.push({ type, obj, x: clamp(x, -CFG.laneHalf, CFG.laneHalf), z, t: rand(0, 6), life: 14 });
}
function updateItems(dt) {
  for (const it of world.items) {
    it.t += dt; it.life -= dt;
    it.obj.position.set(it.x, 1.0 + waveY(it.x, it.z, state.t) * 0.8 + Math.sin(it.t * 3) * 0.12, it.z);
    it.obj.userData.anim(it.t);
    it.obj.visible = it.life > 3 || Math.floor(it.t * 8) % 2 === 0; // 消える前に点滅
    if (player && state.mode === 'play' && player.depth < 0.4 && Math.hypot(player.x - it.x, player.z - it.z) < 1.4) { takeItem(it.type); it.dead = true; } // 潜っていると取れない
    if (it.life <= 0 || it.z > state.camZ + 14) it.dead = true;
    if (it.dead) scene.remove(it.obj);
  }
  world.items = world.items.filter(it => !it.dead);
}
function takeItem(type) {
  const p = player, I = ITEMS[type];
  if (type === 'heal') p.hp = Math.min(p.c.hp, p.hp + p.c.hp * I.amount);
  if (type === 'double') p.doubleT = I.time;
  if (type === 'speed') p.speedT = I.time;
  if (type === 'shield') p.barrierT = Math.max(p.barrierT, I.time);
  burst(p.x, 0.8, p.z, 16, ITEM_COLORS[type], 4, 0.14, 0.7); sfx('item');
  const el = $(type === 'heal' ? 'hpRow' : 'buff_' + type); el.classList.remove('got'); void el.offsetWidth; el.classList.add('got');
}
let emptyCd = 0;
function tankEmpty(quiet) {
  if (emptyCd > 0) return; emptyCd = 0.4; if (!quiet) sfx('empty'); // 自動射撃中は音を鳴らさずゲージの点滅だけ
  $('tankRow').classList.add('blink'); setTimeout(() => $('tankRow').classList.remove('blink'), 1200);
}

// ================= UI =================
function banner(text, cls = '') {
  const b = $('banner'); b.textContent = text; b.className = ''; void b.offsetWidth; b.className = 'show ' + cls;
}
const fill = (id, v) => { $(id).style.width = (clamp(v, 0, 1) * 100).toFixed(1) + '%'; };
function updateHUD(dt) {
  if (hurtTimer > 0 && (hurtTimer -= dt) <= 0) $('hurt').style.opacity = 0;
  emptyCd -= dt;
  if (!player || state.mode === 'title') return;
  const p = player;
  fill('hpFill', p.hp / p.c.hp); fill('tankFill', p.tank / p.c.tankMax); fill('spFill', p.sp / 100);
  $('hpTxt').textContent = Math.max(0, Math.ceil(p.hp)); $('tankTxt').textContent = Math.floor(p.tank);
  $('spRow').classList.toggle('ready', p.sp >= 100);
  for (const [k, T, max] of [['double', p.doubleT, ITEMS.double.time], ['speed', p.speedT, ITEMS.speed.time], ['shield', p.barrierT, Math.max(ITEMS.shield.time, 6)]]) {
    const el = $('buff_' + k); el.classList.toggle('on', T > 0); el.classList.toggle('ending', T > 0 && T < 2.5);
    el.querySelector('i').style.width = (clamp(T / max, 0, 1) * 100).toFixed(1) + '%';
  }
  document.body.classList.toggle('spReady', p.sp >= 100);
  $('underwater').style.opacity = (p.depth * 0.85).toFixed(2);
  fill('progFill', state.dist / CFG.stageLength);
  $('score').textContent = String(Math.floor(state.score)).padStart(7, '0');
  if (state.boss) fill('bossFill', state.boss.hp / state.boss.maxHp);
}

// ================= ゲーム進行 =================
const showcase = [];
function buildShowcase() {
  ['octopus', 'squid', 'fish'].forEach((k, i) => {
    const o = makeCreature(k, CHARS[k].color, false); o.userData.key = k; o.userData.baseX = (i - 1) * 4.2;
    o.scale.setScalar(1.3); scene.add(o); showcase.push(o);
  });
}
function clearThreats() {
  for (const list of ['enemies', 'trees', 'bullets', 'bombs']) {
    for (const e of world[list]) { scene.remove(e.obj); if (e.marker) scene.remove(e.marker); if (e.beamMesh) scene.remove(e.beamMesh); }
    world[list] = [];
  }
  if (player?.bombCharge) {
    player.tank = Math.min(player.c.tankMax, player.tank + WEAPONS.bomb.cost);
    player.bombCharge = null;
  }
}

function clearWorld() {
  clearThreats();
  for (const item of world.items) scene.remove(item.obj);
  world.items = [];
  if (player) { scene.remove(player.obj, player.beam, player.core, player.bubble); if (player.reticle) scene.remove(player.reticle); player = null; }
}

function enterStage(index) {
  Object.assign(state, { stage: index, waveIndex: 0, nextWave: state.dist + (index === 0 ? 12 : 14), nextTree: state.dist + 25 });
  $('progress').dataset.stage = (index + 1) + ' / ' + STAGES.length;
  banner('STAGE ' + (index + 1));
}

function spawnStageEnemy(stage) {
  const lanes = stage.fixedLanes;
  const waveIndex = state.waveIndex++;
  if (lanes) {
    const x = lanes[waveIndex % lanes.length];
    spawnEnemy(stage.enemies[0], { x, z: state.camZ - 38, rel: -12, fixed: true });
  } else {
    spawnEnemy(waveIndex === 0 ? stage.enemies[0] : pick(stage.enemies));
  }
}

function startGame(type) {
  if (touchMode) { enableTilt(); checkTilt(); }
  tiltBase = null; aimAngle = 0; hidPad.yaw = 0; touch.diveOn = false; if (touchMode) showLatch();
  bombPressed = false;
  initAudio(); clearWorld();
  showcase.forEach(o => scene.remove(o)); showcase.length = 0;
  player = createPlayer(type); $('wMainName').textContent = WEAPONS[CHARS[type].weapon].name;
  Object.assign(state, { mode: 'play', dist: 0, scroll: CFG.scroll, score: 0, bossPhase: false, boss: null, playT: 0, clearT: -1 });
  $('title').classList.add('hide'); $('result').classList.remove('show'); $('hud').classList.add('show'); document.body.classList.add('playing');
  $('bossBar').classList.remove('show');
  $('charName').textContent = CHARS[type].name;
  enterStage(0);
}
function gameOver() {
  if (state.mode !== 'play') return;
  state.mode = 'result'; player.hp = 0; sfx('boom');
  explosionFx(player.x, player.z, 2, 0xffffff); player.obj.visible = false;
  const fallen = player;
  setTimeout(() => { if (state.mode === 'result' && player === fallen) showResult(false); }, 1200);
}
function stageClear() {
  state.mode = 'result'; banner('STAGE CLEAR!', 'special');
  state.score += Math.floor(player.hp) * 50;
  const winner = player;
  setTimeout(() => { if (state.mode === 'result' && player === winner) showResult(true); }, 1600);
}
function showResult(win) {
  $('resultTitle').textContent = win ? 'STAGE CLEAR!' : 'GAME OVER';
  $('resultTitle').className = win ? 'win' : 'lose';
  $('resultScore').textContent = 'SCORE ' + Math.floor(state.score).toLocaleString();
  $('resultSub').textContent = win ? '' : `${Math.floor(state.dist / CFG.stageLength * 100)}%`;
  $('result').classList.add('show'); $('bossBar').classList.remove('show');
}
function toTitle() {
  clearWorld(); state.mode = 'title'; document.body.classList.remove('playing'); $('hud').classList.remove('show'); $('result').classList.remove('show'); $('title').classList.remove('hide');
  $('underwater').style.opacity = 0; buildShowcase();
}

function update(dt) {
  state.playT += dt;
  if (state.clearT > 0) {
    if (state.boss) { clearThreats(); state.boss = null; }
    state.clearT -= dt;
    if (state.clearT <= 0) {
      if (state.stage === STAGES.length - 1) { stageClear(); return; }
      state.bossPhase = false;
      enterStage(state.stage + 1);
    }
  }
  const target = state.bossPhase ? 0 : CFG.scroll;
  state.scroll += (target - state.scroll) * Math.min(1, dt * 1.5);
  state.camZ -= state.scroll * dt;
  if (!state.bossPhase) {
    const end = (state.stage + 1) * CFG.stageLen;
    state.dist = Math.min(end, state.dist + state.scroll * dt);
    if (state.dist === end) {
      const boss = STAGES[state.stage].boss;
      if (boss) spawnBoss(boss);
      else enterStage(state.stage + 1);
    } else {
      const stage = STAGES[state.stage];
      if (state.stage >= 3 && state.dist >= state.nextTree) { spawnTree(); state.nextTree += rand(17, 23) - prog() * 7; }
      if (state.dist >= state.nextWave) {
        const count = Math.min(stage.wave, stage.cap - world.enemies.length);
        for (let i = 0; i < count; i++) spawnStageEnemy(stage);
        state.nextWave += count > 0 ? stage.gap : 6;
      }
    }
  }
  updatePlayer(dt); updateEnemies(dt); updateTrees(dt);
  world.enemies = world.enemies.filter(e => !e.dead); world.trees = world.trees.filter(t => !t.dead);
}

function updateFx(dt) {
  for (const f of world.fx) if (!f.update(dt)) { f.dead = true; scene.remove(f.obj); }
  world.fx = world.fx.filter(f => !f.dead);
}

function updateCamera(dt) {
  state.shake = Math.max(0, state.shake - dt * 2.5);
  const s = state.shake * state.shake * 0.8;
  const cx = player && state.mode !== 'title' ? player.x * 0.22 : 0;
  const halfW = 20.4 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.aspect;
  const k = clamp(10.5 / halfW, 1, 2.3); // 縦長（スマホ縦持ち）ほどカメラを引いて川幅を見せる
  scene.fog.near = 40 * k; scene.fog.far = 90 * k;
  camera.position.set(cx + rand(-s, s), 16.5 * k + rand(-s, s), state.camZ + 12 * k);
  camera.lookAt(cx * 0.6, 0, state.camZ - 7);
  banks.position.z = state.camZ - 35;
  // 影のチラつき防止：光源の位置を影マップの 1 ピクセル単位にそろえて動かす
  const tx = 56 / 2048, sz = Math.round((state.camZ - 10) / tx) * tx;
  sun.position.set(10, 28, sz + 18); sun.target.position.set(0, 0, sz);
}

let last = performance.now();
function loop(now) {
  requestAnimationFrame(loop);
  if (window.__pause) { last = now; return; }
  const dt = Math.min(0.033, (now - last) / 1000); last = now;
  frame(dt);
}
function frame(dt) {
  pollPad();
  if (menuOpen && state.mode !== 'title') { renderer.render(scene, camera); return; } // メニュー中は一時停止
  state.t += dt;
  if (state.mode === 'title') {
    state.camZ -= 1.5 * dt;
    showcase.forEach((o, i) => {
      const hov = hoverKey === o.userData.key;
      o.position.set(o.userData.baseX, waveY(o.userData.baseX, state.camZ, state.t) - 0.1 + (hov ? 0.4 : 0), state.camZ - 9);
      o.rotation.y = Math.PI + (hov ? Math.sin(state.t * 3) * 0.3 : state.t * 0.8 + i * 0.3);
      o.scale.setScalar(hov ? 1.6 : 1.3); o.userData.anim(state.t, 1);
    });
  } else {
    if (state.mode === 'play' || state.clearT > 0) update(dt);
    if (state.mode !== 'title') { updateBullets(dt); updateBombs(dt); updateItems(dt); }
  }
  updateDecor(); updateWater(state.t); updateFx(dt); updateCamera(dt); updateHUD(dt);
  renderer.render(scene, camera);
}

// ================= タイトル画面 =================
let hoverKey = null;
const cards = $('cards');
for (const [k, c] of Object.entries(CHARS)) {
  const el = document.createElement('button'); el.className = 'card';
  const bar = (label, v) => `<div class="stat"><span>${label}</span><i style="width:${v * 100}%"></i></div>`;
  el.innerHTML = `<div class="cname" style="color:#${c.color.toString(16).padStart(6, '0')}">${c.name}</div>
    ${bar('スピード', c.speed / 10)}${bar('潜水', c.diveSpeed / 13)}${bar('HP', c.hp / 120)}
    <div class="csp">${WEAPONS[c.weapon].name}</div><div class="csp">SP：${c.specialName}</div>`;
  // スマホは最初のタップで確実に始まるよう pointerup でも開始する（iOS はホバー処理で click が遅れることがある）
  const go = () => { if (state.mode === 'title' && !menuOpen) startGame(k); };
  el.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') hoverKey = k; });
  el.addEventListener('pointerleave', () => { hoverKey = null; });
  // タッチは指が触れた瞬間に開始する。Artifact の枠内では指を離す前に親ページが
  // ジェスチャーを奪い（pointercancel）、pointerup / click が届かないことがあるため
  el.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse') { e.preventDefault(); go(); } });
  el.addEventListener('touchstart', e => { e.preventDefault(); go(); }, { passive: false });
  el.addEventListener('click', go);
  cards.appendChild(el);
}
$('retry').onclick = () => startGame(player ? player.type : 'octopus');
$('toTitle').onclick = toTitle;

// ================= メニュー（あそびかた・一時停止） =================
let menuOpen = false;
function openMenu() {
  menuOpen = true; $('menu').classList.add('show');
  firing = false; rightBomb = bombPressed = false; for (const k in keys) keys[k] = false;
  touch.bomb = false; touch.id = null; $('stick').classList.remove('show');
}
function closeMenu() { menuOpen = false; $('menu').classList.remove('show'); }
$('menuBtn').addEventListener('click', () => menuOpen ? closeMenu() : openMenu());
$('menuClose').addEventListener('click', closeMenu);
$('hidBtn').addEventListener('click', () => hidConnect());
const tsEl = $('tiltSens'), tsTxt = $('tiltSensTxt');
const showTiltSens = () => { tsEl.value = tiltSens; tsTxt.textContent = '×' + tiltSens.toFixed(1); };
tsEl.addEventListener('input', () => { tiltSens = +tsEl.value; localStorage.setItem('ws.tiltSens', tiltSens); showTiltSens(); });
showTiltSens();
const sensEl = $('gyroSens'), sensTxt = $('gyroSensTxt');
const showSens = () => { sensEl.value = gyroSens; sensTxt.textContent = '×' + gyroSens.toFixed(1); };
sensEl.addEventListener('input', () => { gyroSens = +sensEl.value; hidPad.yaw = clamp(hidPad.yaw, -gyroLimit(), gyroLimit()); localStorage.setItem('ws.gyroSens', gyroSens); showSens(); });
showSens();
$('menuQuit').addEventListener('click', () => { closeMenu(); toTitle(); });
$('menu').addEventListener('click', e => { if (e.target === $('menu')) closeMenu(); });

// デバッグ用（ブラウザのコンソールから状態確認）
window.__ws = { state, world, get player() { return player; }, CFG, keys, scene, camera, renderer, makeCreature, makeOak, makePalm,
  pad, pollPad, hidPad, hidReport, setFiring(v) { firing = v; }, setAim(p) { debugAim = p; }, trySpecial, spawnItem, spawnEnemy, setBomb(v) { rightBomb = v; }, step(sec) { for (let i = 0; i < sec * 60; i++) frame(1 / 60); } };

buildShowcase();
requestAnimationFrame(loop);
})();
