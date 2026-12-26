import * as THREE from "three";

// Neon Orb Hunt 3D
// Three.js 製の3Dアリーナゲーム。60秒でオーブを集める。

const ARENA = 26;          // アリーナ半径
const GAME_TIME = 60;
const ORB_COUNT = 8;
const BLOCK_COUNT = 10;

const canvas = document.getElementById("game");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const timeEl = document.getElementById("time");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const overlayText = document.getElementById("overlayText");
const startBtn = document.getElementById("startBtn");
const toast = document.getElementById("toast");

// ---------- Renderer / Scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x070a14);
scene.fog = new THREE.Fog(0x070a14, 40, 95);

const camera = new THREE.PerspectiveCamera(58, 1, 0.1, 200);

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// ---------- Lights ----------
scene.add(new THREE.HemisphereLight(0x8fb4ff, 0x1a1030, 0.9));

const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(18, 30, 12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -32;
sun.shadow.camera.right = 32;
sun.shadow.camera.top = 32;
sun.shadow.camera.bottom = -32;
scene.add(sun);

const playerLight = new THREE.PointLight(0x4f7cff, 30, 18);
scene.add(playerLight);

// ---------- Arena ----------
const ground = new THREE.Mesh(
  new THREE.CircleGeometry(ARENA + 2, 64),
  new THREE.MeshStandardMaterial({ color: 0x121a30, roughness: 0.85, metalness: 0.1 })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const grid = new THREE.PolarGridHelper(ARENA, 16, 8, 64, 0x35508f, 0x1d2c52);
grid.position.y = 0.02;
scene.add(grid);

// 外周の壁（光るリング）
const ring = new THREE.Mesh(
  new THREE.TorusGeometry(ARENA, 0.14, 12, 96),
  new THREE.MeshStandardMaterial({ color: 0x4f7cff, emissive: 0x2b4fd8, emissiveIntensity: 1.6 })
);
ring.rotation.x = Math.PI / 2;
ring.position.y = 0.5;
scene.add(ring);

// 星空
{
  const starGeo = new THREE.BufferGeometry();
  const pos = [];
  for (let i = 0; i < 900; i++) {
    const r = 85 + Math.random() * 40;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI * 0.45;
    pos.push(r * Math.sin(phi) * Math.cos(theta), r * Math.cos(phi), r * Math.sin(phi) * Math.sin(theta));
  }
  starGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xbdd2ff, size: 0.55 })));
}

// ---------- Player ----------
const player = new THREE.Group();
const playerBody = new THREE.Mesh(
  new THREE.SphereGeometry(0.65, 32, 24),
  new THREE.MeshStandardMaterial({ color: 0x4f7cff, emissive: 0x1d3fae, emissiveIntensity: 0.9, roughness: 0.25, metalness: 0.35 })
);
playerBody.castShadow = true;
player.add(playerBody);

// 進行方向が分かる目印
const nose = new THREE.Mesh(
  new THREE.ConeGeometry(0.28, 0.7, 20),
  new THREE.MeshStandardMaterial({ color: 0xffd166, emissive: 0xa86f00, emissiveIntensity: 0.8 })
);
nose.rotation.x = Math.PI / 2;
nose.position.set(0, 0.1, 0.75);
player.add(nose);
player.position.y = 0.65;
scene.add(player);

// ---------- Orbs & Blocks ----------
const orbs = [];
const orbGeo = new THREE.IcosahedronGeometry(0.5, 1);
const orbColors = [0xffd166, 0x5ff2c8, 0xff7ad9, 0x7ac2ff];

for (let i = 0; i < ORB_COUNT; i++) {
  const color = orbColors[i % orbColors.length];
  const orb = new THREE.Mesh(
    orbGeo,
    new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.4, roughness: 0.2 })
  );
  orb.castShadow = true;
  scene.add(orb);
  orbs.push(orb);
}

const blocks = [];
const blockGeo = new THREE.BoxGeometry(1.8, 1.8, 1.8);
const blockMat = new THREE.MeshStandardMaterial({ color: 0xd63a4f, emissive: 0x6e0f1e, emissiveIntensity: 1.35, roughness: 0.45 });

for (let i = 0; i < BLOCK_COUNT; i++) {
  const block = new THREE.Mesh(blockGeo, blockMat);
  block.castShadow = true;
  block.receiveShadow = true;
  scene.add(block);
  blocks.push(block);
}

function randomPos(minDistFromPlayer = 0) {
  for (let tries = 0; tries < 40; tries++) {
    const angle = Math.random() * Math.PI * 2;
    const r = 3 + Math.random() * (ARENA - 5);
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (Math.hypot(x - player.position.x, z - player.position.z) >= minDistFromPlayer) {
      return { x, z };
    }
  }
  return { x: 0, z: -ARENA / 2 };
}

function placeOrb(orb) {
  const { x, z } = randomPos(5);
  orb.position.set(x, 1.0, z);
}

function placeBlock(block) {
  const { x, z } = randomPos(7);
  block.position.set(x, 0.9, z);
  block.rotation.y = Math.random() * Math.PI;
}

// ---------- Game state ----------
let running = false;
let score = 0;
let combo = 0;
let comboTimer = 0;
let timeLeft = GAME_TIME;
let best = Number(localStorage.getItem("neon-orb-hunt-best") || 0);
let hitCooldown = 0;
bestEl.textContent = best;

const velocity = new THREE.Vector3();
const keys = new Set();
let camYaw = 0;          // カメラの向き（ラジアン）
let camPitch = 0.46;     // 見下ろし角
const camDist = 15;

function showToast(text) {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove("show"), 1100);
}

function startGame() {
  score = 0;
  combo = 0;
  comboTimer = 0;
  timeLeft = GAME_TIME;
  hitCooldown = 0;
  scoreEl.textContent = "0";
  timeEl.textContent = String(GAME_TIME);
  player.position.set(0, 0.65, 8);
  velocity.set(0, 0, 0);
  camYaw = 0;
  orbs.forEach(placeOrb);
  blocks.forEach(placeBlock);
  overlay.classList.add("hidden");
  running = true;
}

function endGame() {
  running = false;
  if (score > best) {
    best = score;
    bestEl.textContent = best;
    localStorage.setItem("neon-orb-hunt-best", String(best));
  }
  overlayTitle.textContent = "タイムアップ！";
  overlayText.innerHTML = `スコア <strong>${score}</strong> 点（ベスト ${best} 点）<br>もう一度挑戦しますか？`;
  startBtn.textContent = "もう一度プレイ";
  overlay.classList.remove("hidden");
}

startBtn.addEventListener("click", startGame);

// ---------- Input ----------
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (k === " " && !running) { startGame(); return; }
  keys.add(k);
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));

// マウスドラッグでカメラ回転 / タッチスワイプで移動
let dragging = false;
let lastX = 0;
let lastY = 0;
const touchMove = { x: 0, y: 0, active: false };

canvas.addEventListener("pointerdown", (e) => {
  dragging = true;
  lastX = e.clientX;
  lastY = e.clientY;
  touchMove.active = e.pointerType === "touch";
  touchMove.x = 0;
  touchMove.y = 0;
});
window.addEventListener("pointermove", (e) => {
  if (!dragging) return;
  const dx = e.clientX - lastX;
  const dy = e.clientY - lastY;
  lastX = e.clientX;
  lastY = e.clientY;
  if (e.pointerType === "touch") {
    touchMove.x = THREE.MathUtils.clamp(touchMove.x + dx * 0.02, -1, 1);
    touchMove.y = THREE.MathUtils.clamp(touchMove.y + dy * 0.02, -1, 1);
  } else {
    camYaw -= dx * 0.005;
    camPitch = THREE.MathUtils.clamp(camPitch + dy * 0.004, 0.25, 1.15);
  }
});
window.addEventListener("pointerup", () => {
  dragging = false;
  touchMove.active = false;
  touchMove.x = 0;
  touchMove.y = 0;
});

// ---------- Update ----------
const clock = new THREE.Clock();
let elapsed = 0;

function update(dt) {
  elapsed += dt;

  // 入力 → カメラ基準の移動方向
  let ix = 0;
  let iz = 0;
  if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
  if (keys.has("d") || keys.has("arrowright")) ix += 1;
  if (keys.has("w") || keys.has("arrowup")) iz -= 1;
  if (keys.has("s") || keys.has("arrowdown")) iz += 1;
  if (touchMove.active) { ix += touchMove.x; iz += touchMove.y; }

  const dash = keys.has("shift") ? 1.65 : 1;
  const speed = 13 * dash;

  const sin = Math.sin(camYaw);
  const cos = Math.cos(camYaw);
  // カメラの前方（-Z方向を camYaw で回転）
  const moveX = ix * cos - iz * sin;
  const moveZ = -ix * sin - iz * cos;

  const len = Math.hypot(moveX, moveZ);
  const targetVx = len > 0.01 ? (moveX / Math.max(len, 1)) * speed : 0;
  const targetVz = len > 0.01 ? (moveZ / Math.max(len, 1)) * speed : 0;

  const accel = 1 - Math.exp(-10 * dt);
  velocity.x += (targetVx - velocity.x) * accel;
  velocity.z += (targetVz - velocity.z) * accel;

  player.position.x += velocity.x * dt;
  player.position.z += velocity.z * dt;

  // アリーナ内に制限
  const distFromCenter = Math.hypot(player.position.x, player.position.z);
  if (distFromCenter > ARENA - 0.8) {
    const s = (ARENA - 0.8) / distFromCenter;
    player.position.x *= s;
    player.position.z *= s;
  }

  // 進行方向を向く＋転がるアニメーション
  const vLen = Math.hypot(velocity.x, velocity.z);
  if (vLen > 0.6) {
    const targetYaw = Math.atan2(velocity.x, velocity.z);
    let diff = targetYaw - player.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.rotation.y += diff * Math.min(1, 12 * dt);
  }
  playerBody.rotation.x += (vLen * dt) / 0.65;
  player.position.y = 0.65 + Math.abs(Math.sin(elapsed * 6)) * 0.05 * Math.min(vLen / 6, 1);
  playerLight.position.set(player.position.x, 2.2, player.position.z);

  // オーブのアニメーション＆取得判定
  for (const orb of orbs) {
    orb.rotation.y += dt * 2.4;
    orb.rotation.x += dt * 1.3;
    orb.position.y = 1.0 + Math.sin(elapsed * 3 + orb.position.x) * 0.22;

    if (running && orb.position.distanceTo(player.position) < 1.45) {
      combo = comboTimer > 0 ? combo + 1 : 1;
      comboTimer = 4;
      const gained = 10 + (combo - 1) * 5;
      score += gained;
      scoreEl.textContent = score;
      showToast(combo > 1 ? `+${gained}  ${combo}コンボ！` : `+${gained}`);
      placeOrb(orb);
    }
  }

  // ブロックの回転＆衝突判定
  hitCooldown = Math.max(0, hitCooldown - dt);
  for (const block of blocks) {
    block.rotation.y += dt * 0.35;
    if (running && hitCooldown === 0) {
      const d = Math.hypot(block.position.x - player.position.x, block.position.z - player.position.z);
      if (d < 1.55) {
        hitCooldown = 1.2;
        combo = 0;
        comboTimer = 0;
        timeLeft = Math.max(0, timeLeft - 3);
        showToast("ぶつかった！ -3秒");
        // 跳ね返る
        const push = 9;
        velocity.x = ((player.position.x - block.position.x) / (d || 1)) * push;
        velocity.z = ((player.position.z - block.position.z) / (d || 1)) * push;
      }
    }
  }

  ring.material.emissiveIntensity = 1.3 + Math.sin(elapsed * 2.5) * 0.5;

  if (running) {
    comboTimer = Math.max(0, comboTimer - dt);
    if (comboTimer === 0) combo = 0;
    timeLeft -= dt;
    timeEl.textContent = String(Math.max(0, Math.ceil(timeLeft)));
    if (timeLeft <= 0) endGame();
  }

  // カメラ追従
  const camX = player.position.x + Math.sin(camYaw) * Math.cos(camPitch) * camDist;
  const camY = Math.sin(camPitch) * camDist + 2;
  const camZ = player.position.z + Math.cos(camYaw) * Math.cos(camPitch) * camDist;
  camera.position.lerp(new THREE.Vector3(camX, camY, camZ), 1 - Math.exp(-6 * dt));
  camera.lookAt(player.position.x, 1.2, player.position.z);
}

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
}

// 初期配置（タイトル画面の背景）
player.position.set(0, 0.65, 8);
orbs.forEach(placeOrb);
blocks.forEach(placeBlock);
camera.position.set(0, 12, 24);
loop();
