import * as THREE from "three";

// Neon Drift GP — 3Dドリフトレース
// ドリフトでブーストを溜め、3周のベストラップを狙う。

const ROAD_HALF = 7.5;      // 路面の半幅
const SAMPLES = 900;        // コース中心線のサンプル数
const TOTAL_LAPS = 3;

const canvas = document.getElementById("game");
const lapEl = document.getElementById("lap");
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
scene.background = new THREE.Color(0x0a0e22);
scene.fog = new THREE.Fog(0x0a0e22, 90, 260);

const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 500);

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

scene.add(new THREE.HemisphereLight(0x93b8ff, 0x201236, 1.0));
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
  const indices = [];
  for (let i = 0; i <= SAMPLES; i++) {
    const idx = i % SAMPLES;
    const p = centerPts[idx];
    const t = tangents[idx];
    const nx = -t.z, nz = t.x;
    const cx = p.x + nx * offset, cz = p.z + nz * offset;
    positions.push(cx - nx * halfWidth, y, cz - nz * halfWidth);
    positions.push(cx + nx * halfWidth, y, cz + nz * halfWidth);
    if (i < SAMPLES) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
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
  new THREE.MeshStandardMaterial({ color: 0x101a2e, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.y = -0.08;
ground.receiveShadow = true;
scene.add(ground);

// 路面と縁石ライン
ribbon(ROAD_HALF, 0, new THREE.MeshStandardMaterial({ color: 0x232838, roughness: 0.9 }));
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

// ---------- Car ----------
const car = new THREE.Group();
{
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xff5f6d, roughness: 0.3, metalness: 0.45, emissive: 0x4a0a12, emissiveIntensity: 0.7 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.55, 4.1), bodyMat);
  body.position.y = 0.55;
  body.castShadow = true;
  car.add(body);

  const nose = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.38, 1.0), bodyMat);
  nose.position.set(0, 0.42, 2.3);
  nose.castShadow = true;
  car.add(nose);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.55, 1.9),
    new THREE.MeshStandardMaterial({ color: 0x10182e, roughness: 0.15, metalness: 0.7 })
  );
  cabin.position.set(0, 1.05, -0.25);
  cabin.castShadow = true;
  car.add(cabin);

  const wing = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.12, 0.55), bodyMat);
  wing.position.set(0, 1.12, -2.0);
  car.add(wing);
  for (const side of [-0.8, 0.8]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, 0.3), bodyMat);
    strut.position.set(side, 0.85, -2.0);
    car.add(strut);
  }

  // ヘッドライト／テールライト
  const headMat = new THREE.MeshStandardMaterial({ color: 0xfff2c2, emissive: 0xffdf8a, emissiveIntensity: 3 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0xff2a3c, emissive: 0xd8001c, emissiveIntensity: 2.4 });
  for (const side of [-0.62, 0.62]) {
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.1), headMat);
    head.position.set(side, 0.55, 2.82);
    car.add(head);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.18, 0.1), tailMat);
    tail.position.set(side, 0.68, -2.06);
    car.add(tail);
  }
}
const wheels = [];
{
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.36, 20);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x11131c, roughness: 0.9 });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0x8a5c00, emissiveIntensity: 0.8 });
  for (const [x, z, front] of [[-0.95, 1.45, true], [0.95, 1.45, true], [-0.95, -1.45, false], [0.95, -1.45, false]]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.42, z);
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.castShadow = true;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.38, 12), hubMat);
    hub.rotation.z = Math.PI / 2;
    pivot.add(wheel, hub);
    car.add(pivot);
    wheels.push({ pivot, wheel, hub, front });
  }
}
const headlight = new THREE.SpotLight(0xffe9b8, 180, 55, 0.5, 0.45);
car.add(headlight);
headlight.position.set(0, 1.2, 2.4);
headlight.target.position.set(0, 0, 22);
car.add(headlight.target);
scene.add(car);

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
  overlayText.innerHTML =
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
  const desired = car.position.clone().addScaledVector(back, 11.5).add(new THREE.Vector3(0, 4.8, 0));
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
