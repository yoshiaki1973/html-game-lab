import * as THREE from "three";

// Neon Drift GP — 3Dドリフトレース
// ドリフトでブーストを溜め、3周のベストラップを狙う。

const ROAD_HALF = 7.5;      // 路面の半幅
const SAMPLES = 900;        // コース中心線のサンプル数
const TOTAL_LAPS = 3;
const SAMPLE_LEN = 0.68; // 中心線1サンプルあたりの距離（概算）

const canvas = document.getElementById("game");
const lapEl = document.getElementById("lap");
const posEl = document.getElementById("pos");
const timeEl = document.getElementById("time");
const bestEl = document.getElementById("best");
const speedEl = document.getElementById("speed");
const boostBar = document.getElementById("boostBar");
const countdownEl = document.getElementById("countdown");
const toast = document.getElementById("toast");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const startBtn = document.getElementById("startBtn");
const minimap = document.getElementById("minimap").getContext("2d");

// ---------- Renderer / Scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x27355e);
scene.fog = new THREE.Fog(0x27355e, 110, 320);
// 夕焼けグラデーションの空
{
  const skyGeo = new THREE.SphereGeometry(420, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x1b2a5e) },
      mid: { value: new THREE.Color(0x7a4a8a) },
      bot: { value: new THREE.Color(0xff9a5c) },
    },
    vertexShader: "varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: "varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;" +
      "void main(){ float h = normalize(vP).y;" +
      " vec3 c = h > 0.18 ? mix(mid, top, smoothstep(0.18, 0.65, h)) : mix(bot, mid, smoothstep(-0.05, 0.18, h));" +
      " gl_FragColor = vec4(c, 1.0); }",
  });
  scene.add(new THREE.Mesh(skyGeo, skyMat));
  // 太陽
  const sunBall = new THREE.Mesh(
    new THREE.CircleGeometry(26, 32),
    new THREE.MeshBasicMaterial({ color: 0xffc98a, fog: false })
  );
  sunBall.position.set(-260, 55, -300);
  sunBall.lookAt(0, 20, 0);
  scene.add(sunBall);
}

const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 500);

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

scene.add(new THREE.HemisphereLight(0xbdd2ff, 0x3a2a4a, 1.25));
const sun = new THREE.DirectionalLight(0xffe3c2, 2.0);
sun.position.set(60, 90, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
scene.add(sun);

// ---------- Track ----------
const controlPoints = [
  [0, -95], [55, -88], [92, -55], [88, -8], [55, 12], [62, 48],
  [30, 78], [-18, 70], [-38, 38], [-78, 42], [-98, 5], [-80, -42], [-42, -72],
].map(([x, z]) => new THREE.Vector3(x, 0, z));

const curve = new THREE.CatmullRomCurve3(controlPoints, true, "catmullrom", 0.6);
const centerPts = curve.getSpacedPoints(SAMPLES); // 閉曲線なので最後=最初
const tangents = [];
for (let i = 0; i < SAMPLES; i++) {
  tangents.push(curve.getTangentAt(i / SAMPLES).setY(0).normalize());
}

function ribbon(halfWidth, y, material, offset = 0) {
  const positions = [];
  const uvs = [];
  const indices = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const idx = i % SAMPLES;
    const p = centerPts[idx];
    const t = tangents[idx];
    const nx = -t.z, nz = t.x;
    const cx = p.x + nx * offset, cz = p.z + nz * offset;
    positions.push(cx - nx * halfWidth, y, cz - nz * halfWidth);
    positions.push(cx + nx * halfWidth, y, cz + nz * halfWidth);
    uvs.push(0, i / 6, 1, i / 6);
    if (i < SAMPLES) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

// 地面
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(240, 48),
  new THREE.MeshStandardMaterial({ color: 0x1d4034, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.08;
ground.receiveShadow = true;
scene.add(ground);

// 路面（アスファルト質感＋白線テクスチャ）と縁石ライン
{
  const c = document.createElement("canvas");
  c.width = 256; c.height = 256;
  const g = c.getContext("2d");
  g.fillStyle = "#2b2f3a"; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.16)";
    g.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  g.fillStyle = "#e8ecf4";
  g.fillRect(6, 0, 7, 256);
  g.fillRect(243, 0, 7, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  ribbon(ROAD_HALF, 0, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
}
// 赤白の縁石ブロック
{
  const curbGeo = new THREE.BoxGeometry(1.1, 0.22, 3.4);
  const curbRed = new THREE.MeshStandardMaterial({ color: 0xd63a4f, roughness: 0.7 });
  const curbWhite = new THREE.MeshStandardMaterial({ color: 0xf2f4f8, roughness: 0.7 });
  const count = Math.floor(SAMPLES / 7) * 2;
  const reds = new THREE.InstancedMesh(curbGeo, curbRed, count);
  const whites = new THREE.InstancedMesh(curbGeo, curbWhite, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let rn = 0, wn = 0, k = 0;
  for (let i = 0; i < SAMPLES; i += 7, k++) {
    const p = centerPts[i];
    const t = tangents[i];
    e.set(0, Math.atan2(t.x, t.z), 0);
    q.setFromEuler(e);
    for (const side of [-1, 1]) {
      m.compose(
        new THREE.Vector3(p.x - t.z * side * (ROAD_HALF + 0.55), 0.11, p.z + t.x * side * (ROAD_HALF + 0.55)),
        q, new THREE.Vector3(1, 1, 1)
      );
      if ((k + (side > 0 ? 0 : 1)) % 2 === 0) reds.setMatrixAt(rn++, m);
      else whites.setMatrixAt(wn++, m);
    }
  }
  reds.count = rn; whites.count = wn;
  reds.receiveShadow = whites.receiveShadow = true;
  scene.add(reds, whites);
}
ribbon(0.28, 0.03, new THREE.MeshStandardMaterial({ color: 0xff5f6d, emissive: 0xa11725, emissiveIntensity: 1.1 }), ROAD_HALF - 0.3);
ribbon(0.28, 0.03, new THREE.MeshStandardMaterial({ color: 0x4fc3ff, emissive: 0x145a8a, emissiveIntensity: 1.1 }), -(ROAD_HALF - 0.3));

// 中央の破線
{
  const dashGeo = new THREE.PlaneGeometry(0.35, 2.4);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xdfe8ff });
  const dashes = new THREE.InstancedMesh(dashGeo, dashMat, Math.floor(SAMPLES / 14));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  let n = 0;
  for (let i = 0; i < SAMPLES; i += 14) {
    const p = centerPts[i];
    e.set(-Math.PI / 2, 0, Math.atan2(tangents[i].x, tangents[i].z) + Math.PI);
    q.setFromEuler(e);
    m.compose(new THREE.Vector3(p.x, 0.02, p.z), q, new THREE.Vector3(1, 1, 1));
    dashes.setMatrixAt(n++, m);
  }
  dashes.count = n;
  scene.add(dashes);
}

// スタートライン
{
  const p = centerPts[0];
  const t = tangents[0];
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_HALF * 2, 2.2),
    new THREE.MeshBasicMaterial({ color: 0xffffff })
  );
  line.rotation.set(-Math.PI / 2, 0, Math.atan2(t.x, t.z) + Math.PI);
  line.position.set(p.x, 0.04, p.z);
  scene.add(line);

  // ゲート
  const gateMat = new THREE.MeshStandardMaterial({ color: 0xffb84f, emissive: 0x8a5200, emissiveIntensity: 1.0 });
  const nx = -t.z, nz = t.x;
  for (const side of [-1, 1]) {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 9, 12), gateMat);
    pole.position.set(p.x + nx * side * (ROAD_HALF + 1), 4.5, p.z + nz * side * (ROAD_HALF + 1));
    pole.castShadow = true;
    scene.add(pole);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry((ROAD_HALF + 1) * 2, 0.8, 0.8), gateMat);
  beam.position.set(p.x, 9, p.z);
  beam.rotation.y = Math.atan2(nx, nz) + Math.PI / 2;
  scene.add(beam);
}

// コース脇の光るポール＆ビル群
{
  const poleGeo = new THREE.CylinderGeometry(0.14, 0.14, 4.2, 8);
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, emissive: 0x2b7fc4, emissiveIntensity: 1.6 });
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, 72);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; i < SAMPLES && n < 72; i += 25) {
    const p = centerPts[i];
    const t = tangents[i];
    const side = (i / 25) % 2 === 0 ? 1 : -1;
    m.makeTranslation(p.x - t.z * side * (ROAD_HALF + 2.2), 2.1, p.z + t.x * side * (ROAD_HALF + 2.2));
    poles.setMatrixAt(n++, m);
  }
  poles.count = n;
  scene.add(poles);

  const buildingMat = new THREE.MeshStandardMaterial({ color: 0x141c33, roughness: 0.8, emissive: 0x0d1a38, emissiveIntensity: 0.7 });
  for (let i = 0; i < 70; i++) {
    const angle = Math.random() * Math.PI * 2;
    const r = 130 + Math.random() * 90;
    const h = 12 + Math.random() * 42;
    const b = new THREE.Mesh(new THREE.BoxGeometry(9 + Math.random() * 10, h, 9 + Math.random() * 10), buildingMat);
    b.position.set(Math.cos(angle) * r, h / 2, Math.sin(angle) * r);
    b.rotation.y = Math.random() * Math.PI;
    scene.add(b);
  }

  // 星
  const starPos = [];
  for (let i = 0; i < 800; i++) {
    const a = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.42;
    const r = 320;
    starPos.push(r * Math.sin(phi) * Math.cos(a), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(a));
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xbdd2ff, size: 1.6 })));
}


// 木々と観客席
{
  const trunkGeo = new THREE.CylinderGeometry(0.22, 0.3, 1.6, 8);
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3423, roughness: 1 });
  const leafGeo = new THREE.ConeGeometry(1.7, 4.6, 10);
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x1e6b4a, roughness: 0.9 });
  const N = 130;
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, N);
  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, N);
  const m = new THREE.Matrix4();
  let n = 0;
  for (let i = 0; i < N; i++) {
    const idx = Math.floor(Math.random() * SAMPLES);
    const p = centerPts[idx];
    const t = tangents[idx];
    const side = Math.random() < 0.5 ? -1 : 1;
    const off = ROAD_HALF + 6 + Math.random() * 26;
    const x = p.x - t.z * side * off;
    const z = p.z + t.x * side * off;
    const scale = 0.8 + Math.random() * 0.9;
    m.compose(new THREE.Vector3(x, 0.8 * scale, z), new THREE.Quaternion(), new THREE.Vector3(scale, scale, scale));
    trunks.setMatrixAt(n, m);
    m.compose(new THREE.Vector3(x, (1.6 + 2.3) * scale, z), new THREE.Quaternion(), new THREE.Vector3(scale, scale, scale));
    leaves.setMatrixAt(n, m);
    n++;
  }
  leaves.castShadow = true;
  scene.add(trunks, leaves);

  // スタート脇の観客席
  const p = centerPts[0];
  const t = tangents[0];
  const stand = new THREE.Group();
  const standMat = new THREE.MeshStandardMaterial({ color: 0x2a3350, roughness: 0.8 });
  for (let row = 0; row < 5; row++) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(34, 1.1, 2.2), standMat);
    bench.position.set(0, 1 + row * 1.15, -row * 2.1);
    stand.add(bench);
    // 観客（カラフルな点）
    for (let j = 0; j < 42; j++) {
      if (Math.random() < 0.25) continue;
      const fan = new THREE.Mesh(
        new THREE.SphereGeometry(0.34, 8, 6),
        new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(Math.random(), 0.75, 0.6), roughness: 0.8 })
      );
      fan.position.set(-16 + j * 0.78 + Math.random() * 0.3, 1.95 + row * 1.15, -row * 2.1);
      stand.add(fan);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(36, 0.4, 13),
    new THREE.MeshStandardMaterial({ color: 0xff5f6d, roughness: 0.5, emissive: 0x5a0d16, emissiveIntensity: 0.6 }));
  roof.position.set(0, 9.2, -4.5);
  roof.rotation.x = 0.16;
  stand.add(roof);
  stand.position.set(p.x - t.z * (ROAD_HALF + 13), 0, p.z + t.x * (ROAD_HALF + 13));
  stand.rotation.y = Math.atan2(t.x, t.z) + Math.PI / 2;
  scene.add(stand);
}

// ---------- Cars ----------
function makeCar(color, accent) {
  const group = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial({ color, roughness: 0.22, metalness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x141824, roughness: 0.35, metalness: 0.6 });
  const accentMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.3, metalness: 0.4, emissive: accent, emissiveIntensity: 0.35 });

  // 低くワイドなボディ（前が細い楔形）
  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-0.95, -2.05);
  bodyShape.lineTo(0.95, -2.05);
  bodyShape.lineTo(0.88, 0.9);
  bodyShape.lineTo(0.55, 2.45);
  bodyShape.lineTo(-0.55, 2.45);
  bodyShape.lineTo(-0.88, 0.9);
  bodyShape.closePath();
  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, { depth: 0.5, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.14, bevelSegments: 2 });
  const body = new THREE.Mesh(bodyGeo, paint);
  body.rotation.x = Math.PI / 2;
  body.position.y = 0.78;
  body.castShadow = true;
  group.add(body);

  // ストライプ
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.06, 4.3), accentMat);
  stripe.position.set(0, 0.86, 0.1);
  group.add(stripe);

  // キャノピー（コックピット）
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.72, 24, 18), dark);
  canopy.scale.set(1.05, 0.62, 1.9);
  canopy.position.set(0, 0.92, -0.35);
  canopy.castShadow = true;
  group.add(canopy);

  // フロントウイング＆リアウイング
  const frontWing = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.1, 0.55), dark);
  frontWing.position.set(0, 0.28, 2.45);
  group.add(frontWing);
  const rearWing = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.12, 0.6), accentMat);
  rearWing.position.set(0, 1.28, -2.05);
  rearWing.rotation.x = -0.18;
  rearWing.castShadow = true;
  group.add(rearWing);
  for (const side of [-0.75, 0.75]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.62, 0.34), dark);
    strut.position.set(side, 0.95, -2.05);
    group.add(strut);
    const endplate = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.42, 0.62), dark);
    endplate.position.set(side * 1.48, 1.28, -2.05);
    group.add(endplate);
  }

  // ライト
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2c2, emissive: 0xffdf8a, emissiveIntensity: 3.2 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2a3c, emissive: 0xd8001c, emissiveIntensity: 2.6 });
  for (const side of [-0.58, 0.58]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.16, 0.12), headMat);
    head.position.set(side, 0.62, 2.52);
    head.rotation.y = side * -0.25;
    group.add(head);
  }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.1), tailMat);
  tail.position.set(0, 0.78, -2.18);
  group.add(tail);

  // ホイール
  const carWheels = [];
  const wheelGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.42, 24);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x0c0e14, roughness: 0.95 });
  const rimMat = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.25, metalness: 0.8, emissive: accent, emissiveIntensity: 0.25 });
  for (const [x, z, front] of [[-1.0, 1.5, true], [1.0, 1.5, true], [-1.02, -1.5, false], [1.02, -1.5, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.46, z);
    const wheel = new THREE.Mesh(wheelGeo, tireMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.castShadow = true;
    const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.44, 16), rimMat);
    rim.rotation.z = Math.PI / 2;
    pivot.add(wheel, rim);
    group.add(pivot);
    carWheels.push({ pivot, wheel, hub: rim, front });
  }
  return { group, wheels: carWheels };
}

const playerCar = makeCar(0xff5f6d, 0xffd166);
const car = playerCar.group;
const wheels = playerCar.wheels;
const headlight = new THREE.SpotLight(0xffe9b8, 160, 55, 0.5, 0.45);
car.add(headlight);
headlight.position.set(0, 1.2, 2.4);
headlight.target.position.set(0, 0, 22);
car.add(headlight.target);
scene.add(car);

// ライバル車（コースに沿って走るAI）
const rivals = [];
{
  const liveries = [
    [0x2b7fff, 0xffffff], [0x22c58a, 0x083b2a], [0xffb020, 0x3a2400],
    [0x9b4fff, 0xffd6ff], [0xe8ecf4, 0xff5f6d],
  ];
  liveries.forEach(([color, accent], i) => {
    const rc = makeCar(color, accent);
    scene.add(rc.group);
    rivals.push({
      ...rc,
      progress: 0,                 // サンプル単位の進行
      speed: 0,
      baseSpeed: 25.5 + i * 1.15,  // 前の車ほど速い
      lateral: (i % 2 === 0 ? -2.6 : 2.6),
      phase: Math.random() * Math.PI * 2,
    });
  });
}

function rivalPose(r) {
  const idx = ((Math.floor(r.progress) % SAMPLES) + SAMPLES) % SAMPLES;
  const frac = r.progress - Math.floor(r.progress);
  const p0 = centerPts[idx];
  const p1 = centerPts[(idx + 1) % SAMPLES];
  const t = tangents[idx];
  const lat = r.lateral + Math.sin(r.progress * 0.012 + r.phase) * 1.6;
  r.group.position.set(
    p0.x + (p1.x - p0.x) * frac - t.z * lat,
    0,
    p0.z + (p1.z - p0.z) * frac + t.x * lat
  );
  r.group.rotation.y = Math.atan2(t.x, t.z);
}

// ドリフト煙パーティクル
const smokePool = [];
{
  const smokeGeo = new THREE.SphereGeometry(0.5, 10, 8);
  for (let i = 0; i < 90; i++) {
    const s = new THREE.Mesh(smokeGeo, new THREE.MeshBasicMaterial({ color: 0xcfd8ea, transparent: true, opacity: 0 }));
    s.visible = false;
    scene.add(s);
    smokePool.push({ mesh: s, life: 0 });
  }
}
let smokeIdx = 0;
function puff(x, y, z) {
  const s = smokePool[smokeIdx++ % smokePool.length];
  s.mesh.position.set(x + (Math.random() - 0.5) * 0.5, y, z + (Math.random() - 0.5) * 0.5);
  s.mesh.scale.setScalar(0.7 + Math.random() * 0.6);
  s.mesh.visible = true;
  s.life = 0.75;
}

// ---------- Sound ----------
let audio = null;
let muted = false;
function initAudio() {
  if (audio) { audio.ctx.resume(); return; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const engine = ctx.createOscillator();
  engine.type = "sawtooth";
  const engineGain = ctx.createGain();
  engineGain.gain.value = 0;
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 900;
  engine.connect(filter).connect(engineGain).connect(ctx.destination);
  engine.start();

  const noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuf;
  noise.loop = true;
  const noiseFilter = ctx.createBiquadFilter();
  noiseFilter.type = "bandpass";
  noiseFilter.frequency.value = 1100;
  const noiseGain = ctx.createGain();
  noiseGain.gain.value = 0;
  noise.connect(noiseFilter).connect(noiseGain).connect(ctx.destination);
  noise.start();

  audio = { ctx, engine, engineGain, noiseGain };
}

// ---------- Game state ----------
let state = "title"; // title | countdown | racing | finished
let heading = 0;
const velocity = new THREE.Vector3();
let steerVisual = 0;
let drifting = false;
let driftCharge = 0;     // 0..1
let boostTime = 0;
let nearestIdx = 0;
let progress = 0;        // 周回込みの進行（サンプル数）
let lap = 1;
let lapStart = 0;
let raceTime = 0;
let lastLapTime = null;
let bestLap = Number(localStorage.getItem("neon-drift-best-lap") || 0) || null;
let countdownT = 0;
let wrongWayTimer = 0;
let prevRank = 6;

function fmt(t) {
  if (t == null) return "--:--.--";
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}
bestEl.textContent = fmt(bestLap);

function showToast(text, ms = 1600) {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove("show"), ms);
}

function placeAtStart() {
  const p = centerPts[0];
  const t = tangents[0];
  car.position.set(p.x - t.x * 6, 0, p.z - t.z * 6);
  heading = Math.atan2(t.x, t.z);
  velocity.set(0, 0, 0);
  nearestIdx = SAMPLES - 14;
  progress = -14;
  driftCharge = 0;
  boostTime = 0;
  rivals.forEach((r, i) => {
    r.progress = -9 + i * 4.5;
    r.speed = 0;
    rivalPose(r);
  });
  prevRank = rivals.length + 1;
  if (posEl) posEl.textContent = `${prevRank}/${rivals.length + 1}`;
  updateCarVisual(0);
  snapCamera();
}

function startRace() {
  initAudio();
  placeAtStart();
  lap = 1;
  raceTime = 0;
  lapStart = 0;
  lastLapTime = null;
  lapEl.textContent = `1/${TOTAL_LAPS}`;
  timeEl.textContent = fmt(0);
  overlay.classList.add("hidden");
  state = "countdown";
  countdownT = 3.6;
}

function finishRace() {
  state = "finished";
  overlayTitle.textContent = "FINISH!";
  const finalRank = 1 + rivals.filter((r) => r.progress > progress).length;
  overlayText.innerHTML =
    `<strong style="font-size:1.6rem">${finalRank}位</strong> / ${rivals.length + 1}台<br>` +
    `総タイム <strong>${fmt(raceTime)}</strong><br>` +
    `ベストラップ <strong>${fmt(bestLap)}</strong>` +
    (lastLapTime != null ? `<br>最終ラップ ${fmt(lastLapTime)}` : "");
  startBtn.textContent = "もう一度レース";
  overlay.classList.remove("hidden");
}

startBtn.addEventListener("click", startRace);

// ---------- Input ----------
const keys = new Set();
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (k === " " && (state === "title" || state === "finished")) { startRace(); return; }
  if (k === "r" && state === "racing") resetToTrack();
  if (k === "m") { muted = !muted; showToast(muted ? "音 OFF" : "音 ON", 800); }
  keys.add(k);
});
window.addEventListener("keyup", (e) => {
  const k = e.key.toLowerCase();
  keys.delete(k);
  if (k === " ") releaseDrift();
});

const touch = { left: false, right: false, gas: false, drift: false };
function bindTouch(id, prop) {
  const el = document.getElementById(id);
  const on = (e) => { e.preventDefault(); touch[prop] = true; };
  const off = (e) => {
    e.preventDefault();
    touch[prop] = false;
    if (prop === "drift") releaseDrift();
  };
  el.addEventListener("pointerdown", on);
  el.addEventListener("pointerup", off);
  el.addEventListener("pointerleave", off);
  el.addEventListener("pointercancel", off);
}
bindTouch("touchLeft", "left");
bindTouch("touchRight", "right");
bindTouch("touchGas", "gas");
bindTouch("touchDrift", "drift");

function input() {
  return {
    gas: keys.has("w") || keys.has("arrowup") || touch.gas,
    brake: keys.has("s") || keys.has("arrowdown"),
    left: keys.has("a") || keys.has("arrowleft") || touch.left,
    right: keys.has("d") || keys.has("arrowright") || touch.right,
    drift: keys.has(" ") || touch.drift,
  };
}

function releaseDrift() {
  if (state !== "racing") { driftCharge = 0; return; }
  if (driftCharge > 0.28) {
    boostTime = 0.6 + driftCharge * 1.5;
    showToast(driftCharge > 0.85 ? "MAX BOOST!!" : "BOOST!", 900);
  }
  driftCharge = 0;
}

function resetToTrack() {
  const p = centerPts[nearestIdx];
  const t = tangents[nearestIdx];
  car.position.set(p.x, 0, p.z);
  heading = Math.atan2(t.x, t.z);
  velocity.set(t.x * 8, 0, t.z * 8);
  showToast("コースに復帰", 900);
}

// 最寄りの中心線サンプルを探し、進行度を更新
function updateProgress() {
  let best = Infinity;
  let bestIdx = nearestIdx;
  for (let d = -70; d <= 70; d++) {
    const idx = ((nearestIdx + d) % SAMPLES + SAMPLES) % SAMPLES;
    const p = centerPts[idx];
    const dist = (p.x - car.position.x) ** 2 + (p.z - car.position.z) ** 2;
    if (dist < best) { best = dist; bestIdx = idx; }
  }
  let delta = bestIdx - nearestIdx;
  if (delta > SAMPLES / 2) delta -= SAMPLES;
  if (delta < -SAMPLES / 2) delta += SAMPLES;
  progress += delta;
  nearestIdx = bestIdx;
  return Math.sqrt(best);
}

// ---------- Minimap ----------
const mapBounds = (() => {
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const p of centerPts) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
  }
  return { minX, maxX, minZ, maxZ };
})();
function drawMinimap() {
  const W = 170, H = 170, pad = 14;
  const sx = (W - pad * 2) / (mapBounds.maxX - mapBounds.minX);
  const sz = (H - pad * 2) / (mapBounds.maxZ - mapBounds.minZ);
  const s = Math.min(sx, sz);
  const toX = (x) => pad + (x - mapBounds.minX) * s;
  const toY = (z) => pad + (z - mapBounds.minZ) * s;
  minimap.clearRect(0, 0, W, H);
  minimap.beginPath();
  for (let i = 0; i <= SAMPLES; i += 6) {
    const p = centerPts[i % SAMPLES];
    if (i === 0) minimap.moveTo(toX(p.x), toY(p.z));
    else minimap.lineTo(toX(p.x), toY(p.z));
  }
  minimap.closePath();
  minimap.strokeStyle = "rgba(160,190,255,.85)";
  minimap.lineWidth = 5;
  minimap.lineJoin = "round";
  minimap.stroke();
  // スタート地点
  minimap.fillStyle = "#ffd166";
  minimap.beginPath();
  minimap.arc(toX(centerPts[0].x), toY(centerPts[0].z), 4, 0, Math.PI * 2);
  minimap.fill();
  // 自車
  minimap.fillStyle = "#ff5f6d";
  minimap.beginPath();
  minimap.arc(toX(car.position.x), toY(car.position.z), 5, 0, Math.PI * 2);
  minimap.fill();
  minimap.strokeStyle = "#fff";
  minimap.lineWidth = 1.5;
  minimap.stroke();
}

// ---------- Car visual / camera ----------
function updateCarVisual(dt) {
  car.position.y = 0;
  car.rotation.y = heading;
  // ドリフト時は車体を少し傾ける
  const lat = velocity.x * Math.cos(heading) - velocity.z * Math.sin(heading);
  car.rotation.z = THREE.MathUtils.clamp(lat * 0.012, -0.16, 0.16);
  car.rotation.x = boostTime > 0 ? -0.03 : 0;

  const speed = velocity.length();
  for (const w of wheels) {
    w.wheel.rotation.x += (speed * dt) / 0.42;
    w.hub.rotation.x = w.wheel.rotation.x;
    if (w.front) w.pivot.rotation.y = steerVisual * 0.45;
  }
}

function snapCamera() {
  const back = new THREE.Vector3(-Math.sin(heading), 0, -Math.cos(heading));
  camera.position.copy(car.position).addScaledVector(back, 11).add(new THREE.Vector3(0, 4.6, 0));
  camera.lookAt(car.position.x, 1.2, car.position.z);
}

let camPos = new THREE.Vector3(0, 30, 60);
function updateCamera(dt) {
  const back = new THREE.Vector3(-Math.sin(heading), 0, -Math.cos(heading));
  const desired = car.position.clone().addScaledVector(back, 10.2).add(new THREE.Vector3(0, 3.6, 0));
  camPos.lerp(desired, 1 - Math.exp(-4.5 * dt));
  camera.position.copy(camPos);
  const look = car.position.clone().add(new THREE.Vector3(Math.sin(heading) * 7, 1.3, Math.cos(heading) * 7));
  camera.lookAt(look);
  const targetFov = boostTime > 0 ? 72 : 62;
  camera.fov += (targetFov - camera.fov) * Math.min(1, 5 * dt);
  camera.updateProjectionMatrix();
  sun.position.set(car.position.x + 60, 90, car.position.z + 30);
  sun.target.position.copy(car.position);
}

// ---------- Update ----------
const clock = new THREE.Clock();

function update(dt) {
  const inp = input();
  const forward = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
  const right = new THREE.Vector3(forward.z, 0, -forward.x);
  let fSpeed = velocity.dot(forward);
  let latSpeed = velocity.dot(right);

  if (state === "countdown") {
    countdownT -= dt;
    const n = Math.ceil(countdownT - 0.6);
    countdownEl.textContent = countdownT <= 0.6 ? "GO!" : String(Math.max(1, n));
    if (countdownT <= 0) {
      countdownEl.textContent = "";
      state = "racing";
      lapStart = 0;
      raceTime = 0;
    }
  }

  const canDrive = state === "racing";
  const maxSpeed = boostTime > 0 ? 54 : 40;

  if (canDrive) {
    raceTime += dt;
    timeEl.textContent = fmt(raceTime - lapStart);

    if (inp.gas) fSpeed += (boostTime > 0 ? 30 : 21) * dt;
    if (inp.brake) fSpeed -= (fSpeed > 1 ? 34 : 12) * dt;
    if (boostTime > 0) {
      boostTime -= dt;
      fSpeed += 26 * dt;
      // ブーストの炎っぽい煙
      if (Math.random() < 0.7) {
        puff(car.position.x - forward.x * 2.4, 0.5, car.position.z - forward.z * 2.4);
      }
    }
  }

  // 抵抗と上限
  fSpeed -= fSpeed * 0.32 * dt;
  fSpeed = THREE.MathUtils.clamp(fSpeed, -13, maxSpeed);

  // ステアリング
  const steerInput = (inp.left ? 1 : 0) - (inp.right ? 1 : 0);
  steerVisual += (steerInput - steerVisual) * Math.min(1, 10 * dt);
  drifting = canDrive && inp.drift && Math.abs(fSpeed) > 11 && steerInput !== 0;
  if (canDrive && Math.abs(fSpeed) > 0.4) {
    const speedFactor = THREE.MathUtils.clamp(Math.abs(fSpeed) / 16, 0.25, 1.15);
    const turnRate = (drifting ? 2.35 : 1.55) * speedFactor;
    heading += steerInput * turnRate * dt * Math.sign(fSpeed);
  }

  // グリップ：横滑り成分を減衰（ドリフト時は弱く）
  const grip = drifting ? 1.5 : 8.5;
  latSpeed *= Math.exp(-grip * dt);

  // ドリフトでブーストチャージ
  if (drifting) {
    driftCharge = Math.min(1, driftCharge + dt * 0.55);
    const rearX = car.position.x - forward.x * 1.6;
    const rearZ = car.position.z - forward.z * 1.6;
    puff(rearX + right.x * 0.9, 0.35, rearZ + right.z * 0.9);
    puff(rearX - right.x * 0.9, 0.35, rearZ - right.z * 0.9);
  } else if (!inp.drift && driftCharge > 0 && state === "racing") {
    releaseDrift();
  }
  boostBar.style.width = `${Math.round((boostTime > 0 ? 1 : driftCharge) * 100)}%`;

  // 速度ベクトルを再構成（heading更新後の向きで）
  const f2 = new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading));
  const r2 = new THREE.Vector3(f2.z, 0, -f2.x);
  velocity.copy(f2).multiplyScalar(fSpeed).addScaledVector(r2, latSpeed);

  car.position.addScaledVector(velocity, dt);

  // コース外・壁判定
  const distToCenter = updateProgress();
  if (distToCenter > ROAD_HALF - 0.9) {
    const p = centerPts[nearestIdx];
    const dx = car.position.x - p.x;
    const dz = car.position.z - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const limit = ROAD_HALF - 0.9;
    car.position.x = p.x + (dx / d) * limit;
    car.position.z = p.z + (dz / d) * limit;
    // 壁に当たったら減速
    velocity.multiplyScalar(0.55);
    if (canDrive && Math.abs(fSpeed) > 14) showToast("壁に接触！", 700);
  }

  // ラップ判定
  if (state === "racing") {
    const lapProgress = progress - (lap - 1) * SAMPLES;
    if (lapProgress >= SAMPLES) {
      lastLapTime = raceTime - lapStart;
      lapStart = raceTime;
      const isBest = bestLap == null || lastLapTime < bestLap;
      if (isBest) {
        bestLap = lastLapTime;
        bestEl.textContent = fmt(bestLap);
        localStorage.setItem("neon-drift-best-lap", String(bestLap));
      }
      if (lap >= TOTAL_LAPS) {
        finishRace();
      } else {
        lap++;
        lapEl.textContent = `${lap}/${TOTAL_LAPS}`;
        showToast(
          lap === TOTAL_LAPS
            ? `FINAL LAP! 前周 ${fmt(lastLapTime)}${isBest ? " ベスト更新!" : ""}`
            : `LAP ${lap}  前周 ${fmt(lastLapTime)}${isBest ? " ベスト更新!" : ""}`,
          2400
        );
      }
    }

    // ライバル車の走行
    for (const r of rivals) {
      const idx = ((Math.floor(r.progress) % SAMPLES) + SAMPLES) % SAMPLES;
      const ahead = tangents[(idx + 46) % SAMPLES];
      const here = tangents[idx];
      const curveAngle = Math.acos(THREE.MathUtils.clamp(here.dot(ahead), -1, 1));
      let target = r.baseSpeed * THREE.MathUtils.clamp(1 - curveAngle * 0.5, 0.52, 1);
      // ゴムバンド：離れすぎたら少し調整して接戦に
      const gap = (r.progress - progress) * SAMPLE_LEN;
      target += THREE.MathUtils.clamp(-gap * 0.012, -1.6, 2.2);
      r.speed += THREE.MathUtils.clamp(target - r.speed, -18 * dt, 9 * dt);
      r.progress += (r.speed * dt) / SAMPLE_LEN;
      rivalPose(r);
      for (const w of r.wheels) w.wheel.rotation.x += (r.speed * dt) / 0.46;

      // 接触判定
      const dx = car.position.x - r.group.position.x;
      const dz = car.position.z - r.group.position.z;
      const d = Math.hypot(dx, dz);
      if (d < 2.7 && d > 0.01) {
        car.position.x = r.group.position.x + (dx / d) * 2.7;
        car.position.z = r.group.position.z + (dz / d) * 2.7;
        velocity.multiplyScalar(0.72);
        showToast("接触！", 700);
      }
    }
    // 順位
    const rank = 1 + rivals.filter((r) => r.progress > progress).length;
    if (posEl) posEl.textContent = `${rank}/${rivals.length + 1}`;
    if (rank < prevRank) showToast(`${rank}位に浮上！`, 1200);
    prevRank = rank;

    // 逆走警告
    const t = tangents[nearestIdx];
    if (velocity.dot(t) < -6 && velocity.length() > 8) {
      wrongWayTimer += dt;
      if (wrongWayTimer > 1.2) showToast("逆走しています！ Rで復帰", 900);
    } else {
      wrongWayTimer = 0;
    }
  }

  // 煙の更新
  for (const s of smokePool) {
    if (s.life <= 0) continue;
    s.life -= dt;
    s.mesh.position.y += dt * 1.6;
    s.mesh.scale.multiplyScalar(1 + dt * 1.8);
    s.mesh.material.opacity = Math.max(0, s.life * 0.5);
    if (s.life <= 0) s.mesh.visible = false;
  }

  updateCarVisual(dt);
  if (state === "title" || state === "finished") {
    // タイトル画面では車の周りをゆっくり回る
    const t = performance.now() / 1000;
    camera.position.set(
      car.position.x + Math.sin(t * 0.25) * 13,
      4.5,
      car.position.z + Math.cos(t * 0.25) * 13
    );
    camera.lookAt(car.position.x, 1, car.position.z);
    camPos.copy(camera.position);
  } else {
    updateCamera(dt);
  }

  speedEl.textContent = String(Math.round(Math.abs(fSpeed) * 3.6));
  drawMinimap();

  // サウンド
  if (audio) {
    const rpm = Math.abs(fSpeed) / 54;
    audio.engine.frequency.value = 55 + rpm * 190 + (inp.gas ? 18 : 0);
    audio.engineGain.gain.value = muted || state === "title" ? 0 : 0.028 + rpm * 0.03;
    audio.noiseGain.gain.value = muted ? 0 : drifting ? 0.07 : 0;
  }
}

placeAtStart();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
}
loop();
