"use strict";

// HTML Game Lab - starter template
// Canvas + requestAnimationFrame game loop.
// Replace the update/draw logic with your own game.

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const scoreEl = document.getElementById("score");
const bestEl = document.getElementById("best");
const statusEl = document.getElementById("status");
const startBtn = document.getElementById("startBtn");

const W = canvas.width;
const H = canvas.height;

const player = { x: W / 2, y: H / 2, r: 14, speed: 260 };
const target = { x: 0, y: 0, r: 10 };
const keys = new Set();

let running = false;
let score = 0;
let best = Number(localStorage.getItem("html-game-lab-best") || 0);
let lastTime = 0;

bestEl.textContent = best;

function placeTarget() {
  target.x = 30 + Math.random() * (W - 60);
  target.y = 30 + Math.random() * (H - 60);
}

function reset() {
  player.x = W / 2;
  player.y = H / 2;
  score = 0;
  scoreEl.textContent = score;
  placeTarget();
}

function start() {
  reset();
  running = true;
  statusEl.textContent = "プレイ中";
  startBtn.textContent = "リスタート";
  lastTime = performance.now();
  requestAnimationFrame(loop);
}

function update(dt) {
  let dx = 0;
  let dy = 0;
  if (keys.has("arrowleft") || keys.has("a")) dx -= 1;
  if (keys.has("arrowright") || keys.has("d")) dx += 1;
  if (keys.has("arrowup") || keys.has("w")) dy -= 1;
  if (keys.has("arrowdown") || keys.has("s")) dy += 1;

  if (dx || dy) {
    const len = Math.hypot(dx, dy);
    player.x += (dx / len) * player.speed * dt;
    player.y += (dy / len) * player.speed * dt;
  }

  player.x = Math.max(player.r, Math.min(W - player.r, player.x));
  player.y = Math.max(player.r, Math.min(H - player.r, player.y));

  const dist = Math.hypot(player.x - target.x, player.y - target.y);
  if (dist < player.r + target.r) {
    score += 1;
    scoreEl.textContent = score;
    if (score > best) {
      best = score;
      bestEl.textContent = best;
      localStorage.setItem("html-game-lab-best", String(best));
    }
    placeTarget();
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);

  // grid
  ctx.strokeStyle = "rgba(255,255,255,0.05)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= W; x += 40) {
    ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
  }
  for (let y = 0; y <= H; y += 40) {
    ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
  }

  // target
  ctx.fillStyle = "#ffb84f";
  ctx.beginPath();
  ctx.arc(target.x, target.y, target.r, 0, Math.PI * 2);
  ctx.fill();

  // player
  ctx.fillStyle = "#4f7cff";
  ctx.beginPath();
  ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#dbe6ff";
  ctx.lineWidth = 2;
  ctx.stroke();
}

function loop(now) {
  if (!running) return;
  const dt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

window.addEventListener("keydown", (e) => {
  const key = e.key.toLowerCase();
  if (["arrowleft", "arrowright", "arrowup", "arrowdown", " "].includes(key)) {
    e.preventDefault();
  }
  if (key === " ") {
    start();
    return;
  }
  keys.add(key);
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
startBtn.addEventListener("click", start);

// initial screen
placeTarget();
draw();
