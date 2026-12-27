import * as THREE from "./vendor/three.module.min.js?v=8";

// Neon Strike 3D — 三人称3Dシューティング
// マウス照準でドローン／ロボットを撃ち、ウェーブを生き延びる。

const ARENA = 46;
const $ = (id) => document.getElementById(id);
const canvas = $("game"), waveEl = $("wave"), scoreEl = $("score"), enemiesEl = $("enemies");
const hpBar = $("hpBar"), hpText = $("hpText"), ammoEl = $("ammo"), ammoNow = $("ammoNow");
const crosshair = $("crosshair"), hitmarker = $("hitmarker"), banner = $("banner");
const toast = $("toast"), damageEl = $("damage"), overlay = $("overlay");
const overlayTitle = $("overlayTitle"), overlayText = $("overlayText"), startBtn = $("startBtn");

// ---------- Renderer / Scene ----------
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2.5));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x3a3a63, 70, 230);
const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);

function resize() {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

// 夕焼けの空
{
  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(420, 24, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: {
        top: { value: new THREE.Color(0x1b2a5e) },
        mid: { value: new THREE.Color(0x8a4a7a) },
        bot: { value: new THREE.Color(0xff9a5c) },
      },
      vertexShader: "varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
      fragmentShader: "varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;" +
        "void main(){ float h=normalize(vP).y;" +
        "vec3 c=h>0.16?mix(mid,top,smoothstep(0.16,0.6,h)):mix(bot,mid,smoothstep(-0.04,0.16,h));" +
        "gl_FragColor=vec4(c,1.0); }",
    })
  );
  scene.add(sky);
  const sunBall = new THREE.Mesh(new THREE.CircleGeometry(30, 32),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }));
  sunBall.position.set(-240, 48, -320);
  sunBall.lookAt(0, 16, 0);
  scene.add(sunBall);
}

scene.add(new THREE.HemisphereLight(0xbdd2ff, 0x40304a, 1.15));
const sun = new THREE.DirectionalLight(0xffd9b0, 2.1);
sun.position.set(-50, 70, -40);
sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096);
sun.shadow.radius = 4;
sun.shadow.bias = -0.0004;
sun.shadow.camera.left = -60; sun.shadow.camera.right = 60;
sun.shadow.camera.top = 60; sun.shadow.camera.bottom = -60;
scene.add(sun);

// ---------- City arena ----------
const obstacles = []; // {x,z,r} 衝突用
{
  // 地面（アスファルト＋グリッド）
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d");
  g.fillStyle = "#2e3242"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 7000; i++) {
    g.fillStyle = Math.random() < 0.5 ? "rgba(255,255,255,.05)" : "rgba(0,0,0,.15)";
    g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  g.strokeStyle = "rgba(140,170,230,.35)"; g.lineWidth = 3;
  g.strokeRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(20, 20);
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  tex.colorSpace = THREE.SRGBColorSpace;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(ARENA + 26, 56),
    new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // 外周バリア
  const barrier = new THREE.Mesh(
    new THREE.CylinderGeometry(ARENA, ARENA, 7, 64, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x5ff2c8, transparent: true, opacity: 0.10, side: THREE.DoubleSide })
  );
  barrier.position.y = 3.5;
  scene.add(barrier);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(ARENA, 0.16, 10, 96),
    new THREE.MeshStandardMaterial({ color: 0x5ff2c8, emissive: 0x159a76, emissiveIntensity: 1.6 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.4;
  scene.add(ring);

  // ビル群（窓明かりテクスチャ）
  const wc = document.createElement("canvas");
  wc.width = 256; wc.height = 512;
  const wg = wc.getContext("2d");
  wg.fillStyle = "#1a2138"; wg.fillRect(0, 0, 256, 512);
  for (let y = 14; y < 496; y += 30) {
    for (let x = 14; x < 236; x += 30) {
      wg.fillStyle = Math.random() < 0.55 ? "rgba(255,214,140,.95)" : "rgba(90,110,160,.5)";
      wg.fillRect(x, y, 17, 20);
    }
  }
  const winTex = new THREE.CanvasTexture(wc);
  winTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  winTex.colorSpace = THREE.SRGBColorSpace;
  const buildingMat = new THREE.MeshStandardMaterial({ map: winTex, roughness: 0.85, emissive: 0xffffff, emissiveMap: winTex, emissiveIntensity: 0.35 });
  for (let i = 0; i < 64; i++) {
    const a = (i / 64) * Math.PI * 2 + Math.random() * 0.06;
    const r = ARENA + 18 + Math.random() * 55;
    const h = 16 + Math.random() * 46;
    const b = new THREE.Mesh(new THREE.BoxGeometry(11 + Math.random() * 10, h, 11 + Math.random() * 10), buildingMat);
    b.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r);
    b.rotation.y = Math.random() * Math.PI;
    scene.add(b);
  }

  // 遮蔽物：コンテナ／コンクリートバリア／ドラム缶
  const containerTex = (base) => {
    const cc = document.createElement("canvas");
    cc.width = 512; cc.height = 256;
    const cg = cc.getContext("2d");
    cg.fillStyle = base; cg.fillRect(0, 0, 512, 256);
    for (let x = 0; x < 512; x += 32) {
      cg.fillStyle = "rgba(0,0,0,.28)"; cg.fillRect(x, 0, 7, 256);
      cg.fillStyle = "rgba(255,255,255,.14)"; cg.fillRect(x + 9, 0, 5, 256);
    }
    cg.fillStyle = "rgba(0,0,0,.35)";
    cg.fillRect(0, 0, 512, 16); cg.fillRect(0, 240, 512, 16);
    for (let i = 0; i < 500; i++) {
      cg.fillStyle = Math.random() < 0.5 ? "rgba(0,0,0,.12)" : "rgba(255,255,255,.06)";
      cg.fillRect(Math.random() * 512, Math.random() * 256, 3, 3);
    }
    cg.fillStyle = "rgba(255,255,255,.85)";
    cg.font = "bold 44px sans-serif";
    cg.fillText("NEON FREIGHT", 36, 72);
    cg.font = "bold 28px sans-serif";
    cg.fillText("MAX 30480 KG", 36, 216);
    const t = new THREE.CanvasTexture(cc);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  };
  const hazardTex = (() => {
    const cc = document.createElement("canvas");
    cc.width = cc.height = 128;
    const cg = cc.getContext("2d");
    cg.fillStyle = "#e8b400"; cg.fillRect(0, 0, 128, 128);
    cg.fillStyle = "#181c26";
    for (let i = -128; i < 256; i += 44) {
      cg.beginPath();
      cg.moveTo(i, 128); cg.lineTo(i + 22, 128); cg.lineTo(i + 128 + 22, 0); cg.lineTo(i + 128, 0);
      cg.closePath(); cg.fill();
    }
    const t = new THREE.CanvasTexture(cc);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9aa2b2, roughness: 0.95 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x232b3d, roughness: 0.45, metalness: 0.65 });
  const containerColors = ["#2456a8", "#c25a1e", "#1e7a5a", "#6a3fae", "#a82c3c"];

  for (let i = 0; i < 17; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 13 + Math.random() * (ARENA - 20);
    const x = Math.cos(a) * r, z = Math.sin(a) * r;
    const kind = i % 3;
    const grp = new THREE.Group();
    grp.position.set(x, 0, z);
    grp.rotation.y = Math.random() * Math.PI;
    let radius;
    if (kind === 0) {
      // 輸送コンテナ
      const w = 6.2, h = 2.7, d = 2.5;
      const mat = new THREE.MeshStandardMaterial({ map: containerTex(containerColors[i % 5]), roughness: 0.55, metalness: 0.35 });
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      body.position.y = h / 2;
      body.castShadow = body.receiveShadow = true;
      grp.add(body);
      const frame = new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry),
        new THREE.LineBasicMaterial({ color: 0x0d1220, transparent: true, opacity: 0.6 }));
      body.add(frame);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, 0.22), darkMetal);
        post.position.set(sx * (w / 2 - 0.1), h / 2, sz * (d / 2 - 0.1));
        post.castShadow = true;
        grp.add(post);
      }
      radius = 3.4;
    } else if (kind === 1) {
      // コンクリートバリア（ハザードストライプ付き）
      const base = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.55, 1.15), concreteMat);
      base.position.y = 0.28;
      const mid = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.85, 0.72), concreteMat);
      mid.position.y = 0.98;
      const top = new THREE.Mesh(new THREE.BoxGeometry(4.6, 0.5, 0.42), concreteMat);
      top.position.y = 1.65;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(4.62, 0.42, 0.74),
        new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.7 }));
      stripe.position.y = 0.98;
      for (const m of [base, mid, top, stripe]) { m.castShadow = m.receiveShadow = true; grp.add(m); }
      radius = 2.5;
    } else {
      // ドラム缶クラスター
      const barrelColors = [0xc23b2e, 0x2456a8, 0x2e8a5a, 0xd88a1e];
      const positions = [[0, 0], [1.15, 0.35], [0.55, 1.05], [-0.75, 0.8]];
      positions.forEach(([bx, bz], j) => {
        const barrel = new THREE.Group();
        const mat = new THREE.MeshStandardMaterial({ color: barrelColors[(i + j) % 4], roughness: 0.42, metalness: 0.55 });
        const body = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 1.45, 22), mat);
        body.position.y = 0.73;
        body.castShadow = body.receiveShadow = true;
        barrel.add(body);
        for (const ry of [0.32, 0.73, 1.14]) {
          const rib = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.035, 8, 28), darkMetal);
          rib.rotation.x = Math.PI / 2;
          rib.position.y = ry;
          barrel.add(rib);
        }
        const lidTop = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.07, 22), darkMetal);
        lidTop.position.y = 1.49;
        barrel.add(lidTop);
        barrel.position.set(bx, 0, bz);
        grp.add(barrel);
      });
      radius = 1.7;
    }
    scene.add(grp);
    obstacles.push({ x, z, r: radius });
  }

}

// ---------- Player ----------
const player = new THREE.Group();
const playerParts = {};
let gunTip, gunGroup;
{
  const armor = new THREE.MeshStandardMaterial({ color: 0x2e4a7a, roughness: 0.32, metalness: 0.65 });
  const armorDark = new THREE.MeshStandardMaterial({ color: 0x1a2338, roughness: 0.42, metalness: 0.6 });
  const fabric = new THREE.MeshStandardMaterial({ color: 0x232b3d, roughness: 0.9, metalness: 0.05 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xff8a3c, roughness: 0.35, metalness: 0.4, emissive: 0x7a3800, emissiveIntensity: 0.7 });
  const glow = new THREE.MeshStandardMaterial({ color: 0x7df2ff, emissive: 0x18b8d8, emissiveIntensity: 2.6 });
  const visorMat = new THREE.MeshStandardMaterial({ color: 0x0a1420, roughness: 0.08, metalness: 0.9, emissive: 0xff8a3c, emissiveIntensity: 0.55 });

  const add = (parent, mesh, x, y, z, rx=0, ry=0, rz=0) => {
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w,h,d,mat) => new THREE.Mesh(new THREE.BoxGeometry(w,h,d), mat);
  const capsule = (r,len,mat) => new THREE.Mesh(new THREE.CapsuleGeometry(r,len,6,14), mat);

  // --- 脚（股関節ピボットで振れる） ---
  for (const [name, side] of [["legL",-1],["legR",1]]) {
    const hip = new THREE.Group();
    hip.position.set(side*0.21, 1.02, 0);
    player.add(hip);
    add(hip, capsule(0.19,0.34,fabric), 0,-0.26,0);                    // 太もも
    add(hip, box(0.34,0.42,0.12,armor), 0,-0.24,0.17, 0.12);           // 太もも装甲
    add(hip, new THREE.Mesh(new THREE.SphereGeometry(0.17,16,12),armorDark), 0,-0.52,0.05); // 膝
    add(hip, capsule(0.15,0.32,fabric), 0,-0.76,-0.02);                 // すね
    add(hip, box(0.3,0.4,0.1,armor), 0,-0.76,0.14, -0.06);             // すね装甲
    add(hip, box(0.26,0.16,0.46,armorDark), 0,-1.0,0.1);               // ブーツ
    add(hip, box(0.28,0.07,0.2,accent), 0,-0.94,0.24);                 // ブーツの差し色
    playerParts[name]=hip;
  }

  // --- 腰・胴体 ---
  const torsoG = new THREE.Group();
  torsoG.position.y = 1.02;
  player.add(torsoG);
  playerParts.torso = torsoG;
  add(torsoG, box(0.58,0.34,0.42,armorDark), 0,0.12,0);                 // 骨盤
  add(torsoG, box(0.62,0.12,0.46,accent), 0,0.3,0);                     // ベルト
  for (const side of [-1,1]) add(torsoG, box(0.2,0.26,0.3,armorDark), side*0.38,0.08,0.05); // ポーチ
  add(torsoG, capsule(0.34,0.34,fabric), 0,0.58,0).scale.set(1.15,1,0.82); // 腹部
  // 胸部装甲（前後に張り出したプレート）
  const chest = add(torsoG, box(0.86,0.72,0.56,armor), 0,1.02,0.02);
  chest.scale.set(1,1,1);
  add(torsoG, box(0.7,0.5,0.14,armor), 0,1.06,0.34, 0.1);              // 胸プレート
  add(torsoG, box(0.34,0.2,0.06,glow), 0,1.14,0.43);                   // コアライト
  add(torsoG, box(0.78,0.16,0.5,armorDark), 0,1.42,0);                 // 鎖骨まわり
  // バックパック
  add(torsoG, box(0.66,0.86,0.34,armorDark), 0,1.0,-0.46);
  add(torsoG, box(0.5,0.2,0.08,glow), 0,1.28,-0.65);
  add(torsoG, new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.03,0.9,8),armorDark), 0.26,1.85,-0.46); // アンテナ
  add(torsoG, new THREE.Mesh(new THREE.SphereGeometry(0.06,10,8),accent), 0.26,2.32,-0.46);

  // --- 腕（肩パッド＋構えポーズ） ---
  for (const [name, side] of [["armL",-1],["armR",1]]) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side*0.55, 1.34, 0);
    torsoG.add(shoulder);
    const pad = add(shoulder, new THREE.Mesh(new THREE.SphereGeometry(0.3,18,14),armor), side*0.06,0.08,0);
    pad.scale.set(1.05,0.82,1.05);
    add(shoulder, box(0.34,0.1,0.4,accent), side*0.08,0.3,0);
    playerParts[name]=shoulder;
  }
  // 右腕：銃を持つ（前に伸ばす）
  const armR = playerParts.armR;
  add(armR, capsule(0.15,0.3,fabric), 0.02,-0.18,0.18, -0.9);
  add(armR, capsule(0.13,0.28,armorDark), -0.04,-0.3,0.52, -1.35);
  add(armR, new THREE.Mesh(new THREE.SphereGeometry(0.15,14,12),armorDark), -0.06,-0.34,0.78); // 右手
  // 左腕：銃身を支える
  const armL = playerParts.armL;
  add(armL, capsule(0.15,0.3,fabric), -0.02,-0.2,0.2, -1.0, 0, 0.35);
  add(armL, capsule(0.13,0.42,armorDark), 0.45,-0.36,0.62, -1.3, 0, -0.85);
  add(armL, new THREE.Mesh(new THREE.SphereGeometry(0.15,14,12),armorDark), 0.86,-0.4,0.95); // 左手

  // --- 銃（アサルトライフル風） ---
  gunGroup = new THREE.Group();
  const gunMat = new THREE.MeshStandardMaterial({ color: 0x161c2a, roughness: 0.35, metalness: 0.75 });
  add(gunGroup, box(0.13,0.24,1.15,gunMat), 0,0,0.25);                 // レシーバー
  add(gunGroup, box(0.11,0.17,0.55,armorDark), 0,-0.02,0.95);          // ハンドガード
  const barrel = add(gunGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.045,0.6,12),gunMat), 0,0.04,1.45, Math.PI/2);
  add(gunGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.075,0.075,0.22,12),gunMat), 0,0.04,1.78, Math.PI/2); // マズル
  add(gunGroup, box(0.09,0.3,0.16,gunMat), 0,-0.26,0.28, 0.25);         // マガジン
  add(gunGroup, box(0.1,0.18,0.34,gunMat), 0,-0.04,-0.48);              // ストック
  add(gunGroup, box(0.07,0.16,0.3,gunMat), 0,0.2,0.42);                 // スコープ
  add(gunGroup, new THREE.Mesh(new THREE.CylinderGeometry(0.055,0.055,0.05,12),glow), 0,0.2,0.58, Math.PI/2); // レンズ
  add(gunGroup, box(0.15,0.06,0.7,glow), 0,0.02,0.72);                  // 発光ライン
  gunGroup.position.set(0.34, 1.98, 0.62);
  player.add(gunGroup);
  gunTip = new THREE.Object3D();
  gunTip.position.set(0, 0.04, 1.95);
  gunGroup.add(gunTip);

  // --- 頭・ヘルメット ---
  const headG = new THREE.Group();
  headG.position.y = 2.62;
  player.add(headG);
  playerParts.head = headG;
  add(headG, new THREE.Mesh(new THREE.SphereGeometry(0.3,24,18),fabric), 0,0,0).scale.set(0.92,1.05,0.98);
  const helmet = add(headG, new THREE.Mesh(new THREE.SphereGeometry(0.36,24,18,0,Math.PI*2,0,Math.PI*0.62),armor), 0,0.05,-0.02);
  helmet.scale.set(0.95,1,1.05);
  add(headG, box(0.52,0.2,0.3,armor), 0,0.16,0.2, 0.25);                // 前頭プレート
  const visor = add(headG, box(0.46,0.17,0.14,visorMat), 0,-0.02,0.27, 0.08); // バイザー
  add(headG, box(0.4,0.05,0.05,glow), 0,-0.02,0.35);                    // バイザーライト
  add(headG, box(0.44,0.26,0.3,armorDark), 0,-0.3,0.12, 0.15);          // マスク
  for (const side of [-1,1]) {
    add(headG, new THREE.Mesh(new THREE.CylinderGeometry(0.13,0.13,0.12,16),armorDark), side*0.32,-0.05,0, 0,0,Math.PI/2); // イヤーカップ
    add(headG, box(0.06,0.3,0.2,accent), side*0.3,0.28,-0.05, 0,0,side*0.25); // フィン
  }
  // リムライト
  const rim = new THREE.PointLight(0x5fc8ff, 14, 9);
  rim.position.set(-2.2, 3.2, -2.4);
  player.add(rim);
}
scene.add(player);
const contactShadow = new THREE.Mesh(
  new THREE.CircleGeometry(0.95, 28),
  new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.34, depthWrite: false })
);
contactShadow.rotation.x = -Math.PI / 2;
contactShadow.position.y = 0.03;
scene.add(contactShadow);

// マズルフラッシュ
const muzzle = new THREE.PointLight(0xffc266, 0, 14);
scene.add(muzzle);

// ---------- Enemies ----------
const enemies = [];

function makeDrone() {
  const g = new THREE.Group();
  const shell = new THREE.MeshStandardMaterial({ color: 0x8f1f30, roughness: 0.28, metalness: 0.65 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x161b28, roughness: 0.4, metalness: 0.7 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xff5f6d, emissive: 0xa11725, emissiveIntensity: 1.4, roughness: 0.35 });
  const add = (mesh,x,y,z,rx=0,ry=0,rz=0)=>{mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,rz);mesh.castShadow=true;g.add(mesh);return mesh;};
  const box=(w,h,d,m)=>new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);

  // 流線型ボディ
  const body = add(new THREE.Mesh(new THREE.SphereGeometry(0.68,28,20),shell),0,0,0);
  body.scale.set(1.05,0.62,1.35);
  add(box(0.9,0.22,1.15,dark),0,0.34,-0.08);                       // 上部ユニット
  add(box(0.5,0.1,0.7,accent),0,0.48,-0.08);                       // 発光ストリップ
  add(box(0.72,0.3,0.5,dark),0,-0.34,0.28);                        // 下部センサー筐体
  // カメラジンバル＋赤いレンズ
  add(new THREE.Mesh(new THREE.SphereGeometry(0.3,20,16),dark),0,-0.18,0.78);
  const eye = add(new THREE.Mesh(new THREE.SphereGeometry(0.17,18,14),
    new THREE.MeshStandardMaterial({color:0xff2233,emissive:0xff0018,emissiveIntensity:3.4,roughness:0.1,metalness:0.4})),0,-0.18,1.02);
  add(new THREE.Mesh(new THREE.TorusGeometry(0.21,0.045,10,24),dark),0,-0.18,1.0);
  // 機銃ポッド
  for (const side of [-1,1]) {
    add(box(0.2,0.26,0.85,dark),side*0.62,-0.28,0.35);
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.55,10),dark),side*0.62,-0.24,0.95,Math.PI/2);
    add(box(0.22,0.08,0.4,accent),side*0.62,-0.12,0.3);
  }
  // アーム＋ローターガード
  const rotors=[];
  for (const [x,z] of [[-1.05,-0.72],[1.05,-0.72],[-1.05,0.72],[1.05,0.72]]) {
    const arm=add(box(0.95,0.1,0.16,dark),x*0.62,0.22,z*0.72);
    arm.rotation.y=Math.atan2(x,z)+Math.PI/2;
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.2,0.24,14),dark),x,0.3,z);
    const guard=add(new THREE.Mesh(new THREE.TorusGeometry(0.52,0.045,10,36),shell),x,0.42,z,Math.PI/2);
    const rotor=add(new THREE.Mesh(new THREE.CylinderGeometry(0.48,0.48,0.03,24),
      new THREE.MeshBasicMaterial({color:0xc4d4f2,transparent:true,opacity:0.4})),x,0.44,z);
    // ブレード
    for (let i=0;i<3;i++) {
      const blade=add(box(0.92,0.02,0.11,dark),x,0.45,z);
      blade.rotation.y=i*Math.PI/3;
      rotors.push(blade);
    }
    rotors.push(rotor);
    // 脚
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.045,0.045,0.65,8),dark),x*0.55,-0.62,z*0.6,0,0,x>0?-0.35:0.35);
  }
  // アンテナ＋警告灯
  add(new THREE.Mesh(new THREE.CylinderGeometry(0.025,0.025,0.7,8),dark),0.3,0.85,-0.55,0.25);
  const beacon=add(new THREE.Mesh(new THREE.SphereGeometry(0.09,12,10),
    new THREE.MeshStandardMaterial({color:0xffb020,emissive:0xff8a00,emissiveIntensity:3})),0.3,1.22,-0.64);
  return { group:g, rotors, eye, beacon };
}

function makeRobot() {
  const g = new THREE.Group();
  const armor = new THREE.MeshStandardMaterial({ color: 0x5a3fae, roughness: 0.3, metalness: 0.68 });
  const armorDark = new THREE.MeshStandardMaterial({ color: 0x1c2133, roughness: 0.42, metalness: 0.65 });
  const joint = new THREE.MeshStandardMaterial({ color: 0x11151f, roughness: 0.55, metalness: 0.6 });
  const accent = new THREE.MeshStandardMaterial({ color: 0xff5f6d, emissive: 0xa11725, emissiveIntensity: 1.5, roughness: 0.35 });
  const add=(parent,mesh,x,y,z,rx=0,ry=0,rz=0)=>{mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,rz);mesh.castShadow=true;parent.add(mesh);return mesh;};
  const box=(w,h,d,m)=>new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);
  const capsule=(r,len,m)=>new THREE.Mesh(new THREE.CapsuleGeometry(r,len,6,14),m);
  const parts={};

  // 脚（歩行アニメ用ピボット）
  for (const [name,side] of [["legL",-1],["legR",1]]) {
    const hip=new THREE.Group(); hip.position.set(side*0.34,1.28,0); g.add(hip);
    add(hip,capsule(0.27,0.4,joint),0,-0.32,0);
    add(hip,box(0.48,0.62,0.18,armor),0,-0.3,0.24,0.1);
    add(hip,new THREE.Mesh(new THREE.SphereGeometry(0.24,16,12),armorDark),0,-0.68,0.06);
    add(hip,capsule(0.21,0.38,joint),0,-0.95,-0.03);
    add(hip,box(0.42,0.55,0.14,armor),0,-0.95,0.2,-0.05);
    add(hip,box(0.4,0.2,0.72,armorDark),0,-1.24,0.14);
    add(hip,box(0.42,0.09,0.3,accent),0,-1.16,0.36);
    parts[name]=hip;
  }
  // 腰・胴体
  const torso=new THREE.Group(); torso.position.y=1.28; g.add(torso); parts.torso=torso;
  add(torso,box(0.92,0.42,0.62,armorDark),0,0.14,0);
  add(torso,box(0.98,0.14,0.66,accent),0,0.38,0);
  add(torso,capsule(0.46,0.4,joint),0,0.72,0).scale.set(1.2,1,0.85);
  add(torso,box(1.3,0.95,0.8,armor),0,1.32,0.02);
  add(torso,box(1.05,0.68,0.18,armor),0,1.38,0.48,0.1);
  add(torso,box(0.55,0.16,0.08,accent),0,1.62,0.58);
  const core=add(torso,new THREE.Mesh(new THREE.SphereGeometry(0.27,20,16),
    new THREE.MeshStandardMaterial({color:0xffd166,emissive:0xff9a00,emissiveIntensity:3,roughness:0.15})),0,1.22,0.55);
  add(torso,new THREE.Mesh(new THREE.TorusGeometry(0.34,0.06,10,28),armorDark),0,1.22,0.55);
  // 背部ユニット＋排気
  add(torso,box(0.95,1.05,0.42,armorDark),0,1.3,-0.62);
  for (const side of [-1,1]) {
    add(torso,new THREE.Mesh(new THREE.CylinderGeometry(0.14,0.18,0.55,14),joint),side*0.3,1.95,-0.62,0.35);
    add(torso,box(0.12,0.5,0.08,accent),side*0.52,1.35,-0.85);
  }
  // 腕：右は銃、左はシールド
  for (const [name,side] of [["armL",-1],["armR",1]]) {
    const sh=new THREE.Group(); sh.position.set(side*0.82,1.72,0); torso.add(sh);
    const pad=add(sh,new THREE.Mesh(new THREE.SphereGeometry(0.44,20,16),armor),side*0.1,0.12,0);
    pad.scale.set(1.05,0.85,1.05);
    add(sh,box(0.5,0.14,0.55,accent),side*0.12,0.48,0);
    parts[name]=sh;
  }
  const armR=parts.armR;
  add(armR,capsule(0.22,0.42,joint),0.04,-0.3,0.25,-0.85);
  add(armR,capsule(0.19,0.4,armorDark),-0.02,-0.48,0.68,-1.35);
  add(armR,box(0.2,0.32,1.25,joint),-0.02,-0.52,1.05);              // 銃
  add(armR,new THREE.Mesh(new THREE.CylinderGeometry(0.07,0.07,0.6,12),joint),-0.02,-0.44,1.9,Math.PI/2);
  add(armR,box(0.22,0.09,0.7,accent),-0.02,-0.4,1.0);
  const armL=parts.armL;
  add(armL,capsule(0.22,0.42,joint),-0.04,-0.32,0.2,-0.7,0,0.25);
  add(armL,capsule(0.19,0.4,armorDark),0.05,-0.55,0.5,-1.1,0,-0.2);
  const shield=add(armL,box(0.95,1.35,0.12,armor),-0.15,-0.62,0.78,0.08,0.22);
  add(armL,box(0.7,0.14,0.06,accent),-0.15,-0.25,0.86,0.08,0.22);
  add(armL,box(0.14,0.9,0.06,accent),-0.15,-0.72,0.86,0.08,0.22);
  // 頭
  const head=new THREE.Group(); head.position.y=2.28; torso.add(head); parts.head=head;
  add(head,box(0.66,0.58,0.66,armorDark),0,0,0);
  add(head,box(0.72,0.24,0.7,armor),0,0.34,-0.02);
  const eye=add(head,box(0.52,0.13,0.08,
    new THREE.MeshStandardMaterial({color:0xff2233,emissive:0xff0018,emissiveIntensity:3.4})),0,0.05,0.36);
  add(head,box(0.5,0.3,0.24,joint),0,-0.34,0.18,0.15);
  for (const side of [-1,1]) {
    add(head,new THREE.Mesh(new THREE.CylinderGeometry(0.16,0.16,0.14,16),joint),side*0.4,0,0,0,0,Math.PI/2);
    add(head,box(0.08,0.5,0.3,accent),side*0.36,0.5,-0.1,0,0,side*0.3);
  }
  return { group:g, rotors:[], eye, parts, core };
}

function spawnEnemy(type, wave) {
  const made = type === "drone" ? makeDrone() : makeRobot();
  if (type === "robot") made.group.scale.setScalar(0.7); // 主役と同程度の大きさ
  const a = Math.random() * Math.PI * 2;
  const r = ARENA - 4 - Math.random() * 6;
  made.group.position.set(Math.cos(a) * r, type === "drone" ? 3.2 + Math.random() * 2.4 : 0, Math.sin(a) * r);
  const hpBg = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.2),
    new THREE.MeshBasicMaterial({ color: 0x141a28, transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
  const hpFg = new THREE.Mesh(new THREE.PlaneGeometry(1.62, 0.13),
    new THREE.MeshBasicMaterial({ color: 0xff5f6d, side: THREE.DoubleSide }));
  hpFg.position.z = 0.01;
  const hpBar = new THREE.Group();
  hpBar.add(hpBg, hpFg);
  hpBar.position.y = type === "drone" ? 1.35 : 4.35;
  made.group.add(hpBar);
  scene.add(made.group);
  enemies.push({ hpBar, hpFg,
    ...made, type,
    hp: type === "drone" ? 2 + Math.floor(wave / 3) : 4 + Math.floor(wave / 2),
    maxHp: type === "drone" ? 2 + Math.floor(wave / 3) : 4 + Math.floor(wave / 2),
    speed: type === "drone" ? 5.2 + wave * 0.35 : 3.1 + wave * 0.22,
    radius: type === "drone" ? 0.95 : 0.85,
    shootTimer: 3.2 + Math.random() * 3,
    flash: 0,
    phase: Math.random() * Math.PI * 2,
  });
}

// 敵弾・回復パック・爆発パーティクル
const enemyShots = [];
const shotGeo = new THREE.SphereGeometry(0.17, 10, 8);
const shotMat = new THREE.MeshBasicMaterial({ color: 0xff5f6d });

const packs = [];
function spawnPack() {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.9, 0.9),
    new THREE.MeshStandardMaterial({ color: 0x22c58a, emissive: 0x0d6b48, emissiveIntensity: 1.2, roughness: 0.4 }));
  box.castShadow = true;
  g.add(box);
  const crossMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.2, 0.06), crossMat);
  c1.position.z = 0.47;
  const c2 = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.06), crossMat);
  c2.position.z = 0.47;
  g.add(c1, c2);
  const a = Math.random() * Math.PI * 2;
  const r = 8 + Math.random() * (ARENA - 16);
  g.position.set(Math.cos(a) * r, 0.8, Math.sin(a) * r);
  scene.add(g);
  packs.push(g);
}

const particles = [];
{
  const geo = new THREE.SphereGeometry(0.13, 8, 6);
  for (let i = 0; i < 220; i++) {
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: 0xffb84f, transparent: true, opacity: 0 }));
    m.visible = false;
    scene.add(m);
    particles.push({ mesh: m, vel: new THREE.Vector3(), life: 0 });
  }
}
let particleIdx = 0;
function explode(pos, color, count = 26, power = 7) {
  for (let i = 0; i < count; i++) {
    const p = particles[particleIdx++ % particles.length];
    p.mesh.material.color.set(color);
    p.mesh.position.copy(pos);
    p.vel.set(Math.random() - 0.5, Math.random() - 0.25, Math.random() - 0.5)
      .normalize().multiplyScalar(power * (0.35 + Math.random() * 0.85));
    p.mesh.scale.setScalar(0.7 + Math.random() * 1.3);
    p.mesh.visible = true;
    p.life = 0.55 + Math.random() * 0.4;
  }
}

// 曳光弾ライン
const tracers = [];
for (let i = 0; i < 24; i++) {
  const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0 }));
  line.visible = false;
  scene.add(line);
  tracers.push({ line, life: 0 });
}
let tracerIdx = 0;
function tracer(from, to) {
  const t = tracers[tracerIdx++ % tracers.length];
  const pos = t.line.geometry.attributes.position;
  pos.setXYZ(0, from.x, from.y, from.z);
  pos.setXYZ(1, to.x, to.y, to.z);
  pos.needsUpdate = true;
  t.line.visible = true;
  t.life = 0.07;
}

// ---------- Sound ----------
let audio = null, muted = false;
function initAudio() {
  if (audio) { audio.resume(); return; }
  audio = new (window.AudioContext || window.webkitAudioContext)();
}
function beep(freq, dur, type = "square", gain = 0.05, slideTo = null) {
  if (!audio || muted) return;
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, audio.currentTime);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, audio.currentTime + dur);
  g.gain.setValueAtTime(gain, audio.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + dur);
  o.connect(g).connect(audio.destination);
  o.start();
  o.stop(audio.currentTime + dur);
}
function noiseBurst(dur = 0.18, gain = 0.12, freq = 900) {
  if (!audio || muted) return;
  const buf = audio.createBuffer(1, audio.sampleRate * dur, audio.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
  const src = audio.createBufferSource();
  src.buffer = buf;
  const f = audio.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = freq;
  const g = audio.createGain();
  g.gain.value = gain;
  src.connect(f).connect(g).connect(audio.destination);
  src.start();
}

// ---------- Game state ----------
let state = "title"; // title | playing | over
let hp = 100, score = 0, wave = 1, combo = 0, comboTimer = 0;
let ammo = 30, reloading = 0, fireTimer = 0;
let spawnQueue = 0, spawnTimer = 0, betweenWaves = 0;
let best = Number(localStorage.getItem("neon-strike-best") || 0);
const playerVel = new THREE.Vector3();
let vy = 0, grounded = true;
let camYaw = Math.PI; // カメラ方位（プレイヤーの後ろ）
let shake = 0;
let recoil = 0;
let walkCycle = 0;

function showBanner(text, ms = 1800) {
  banner.textContent = text;
  banner.classList.add("show");
  clearTimeout(showBanner._t);
  showBanner._t = setTimeout(() => banner.classList.remove("show"), ms);
}
function showToast(text, ms = 1300) {
  toast.textContent = text;
  toast.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toast.classList.remove("show"), ms);
}
function updateHud() {
  waveEl.textContent = wave;
  scoreEl.textContent = score;
  enemiesEl.textContent = enemies.length + spawnQueue;
  hpText.textContent = Math.max(0, Math.ceil(hp));
  hpBar.style.width = `${Math.max(0, hp)}%`;
  hpBar.classList.toggle("low", hp <= 30);
  ammoNow.textContent = ammo;
  ammoEl.classList.toggle("reloading", reloading > 0);
}

function startWave(n) {
  wave = n;
  spawnQueue = 4 + n * 3;
  spawnTimer = 0.4;
  showBanner(`WAVE ${n}`);
  beep(392, 0.16, "square", 0.05);
  setTimeout(() => beep(587, 0.2, "square", 0.05), 150);
  updateHud();
}

function startGame() {
  initAudio();
  for (const e of enemies) scene.remove(e.group);
  enemies.length = 0;
  for (const s of enemyShots) scene.remove(s.mesh);
  enemyShots.length = 0;
  for (const p of packs) scene.remove(p);
  packs.length = 0;
  hp = 100; score = 0; combo = 0; comboTimer = 0;
  ammo = 30; reloading = 0; betweenWaves = 0;
  player.position.set(0, 0, 10);
  playerVel.set(0, 0, 0);
  camYaw = Math.PI;
  overlay.classList.add("hidden");
  state = "playing";
  startWave(1);
  updateHud();
}

function gameOver() {
  state = "over";
  explode(player.position.clone().add(new THREE.Vector3(0, 1.4, 0)), 0x5ff2c8, 46, 9);
  noiseBurst(0.5, 0.2, 600);
  if (score > best) {
    best = score;
    localStorage.setItem("neon-strike-best", String(best));
  }
  overlayTitle.textContent = "MISSION FAILED";
  overlayText.innerHTML = `到達 WAVE <strong>${wave}</strong> ・ スコア <strong>${score}</strong><br>ベストスコア ${best}`;
  startBtn.textContent = "再出撃する";
  setTimeout(() => overlay.classList.remove("hidden"), 900);
}

startBtn.addEventListener("click", startGame);

// ---------- Input ----------
const keys = new Set();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, rightDown: false };
window.addEventListener("keydown", (e) => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  if (k === " " && state !== "playing") { startGame(); return; }
  if (k === "r" && state === "playing") startReload();
  if (k === "m") { muted = !muted; showToast(muted ? "音 OFF" : "音 ON", 800); }
  keys.add(k);
});
window.addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
window.addEventListener("mousemove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
window.addEventListener("mousedown", (e) => {
  if (e.button === 0) mouse.down = true;
  if (e.button === 2) mouse.rightDown = true;
});
window.addEventListener("mouseup", (e) => {
  if (e.button === 0) mouse.down = false;
  if (e.button === 2) mouse.rightDown = false;
});
window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("blur", () => { mouse.down = false; mouse.rightDown = false; });

function startReload() {
  if (reloading > 0 || ammo === 30) return;
  reloading = 1.15;
  beep(220, 0.09, "square", 0.04, 160);
  updateHud();
}

function shoot() {
  if (ammo <= 0) { startReload(); return; }
  ammo--;
  fireTimer = 0.115;
  shake = Math.min(shake + 0.12, 0.3);
  recoil = Math.min(recoil + 0.55, 1);
  noiseBurst(0.09, 0.10, 2600);
  beep(880, 0.06, "sawtooth", 0.025, 240);

  const ndc = new THREE.Vector2(
    (mouse.x / innerWidth) * 2 - 1,
    -(mouse.y / innerHeight) * 2 + 1
  );
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, camera);
  // わずかな拡散
  ray.ray.direction.x += (Math.random() - 0.5) * 0.006;
  ray.ray.direction.y += (Math.random() - 0.5) * 0.006;
  ray.ray.direction.normalize();

  const origin = new THREE.Vector3();
  gunTip.getWorldPosition(origin);
  muzzle.position.copy(origin);
  muzzle.intensity = 60;

  // 最も手前の敵に当たるか
  let bestHit = null, bestDist = 160;
  let nearHit = null, nearMiss = 2.6, nearDist = 0;
  for (const e of enemies) {
    // ロボットは足元〜頭までの縦長カプセル、ドローンは球で判定
    const heights = e.type === "robot" ? [0.45, 1.1, 1.75, 2.4] : [0];
    for (const h of heights) {
      const center = e.group.position.clone();
      center.y += h;
      const toCenter = center.clone().sub(ray.ray.origin);
      const along = toCenter.dot(ray.ray.direction);
      if (along < 0) continue;
      const closest = ray.ray.origin.clone().addScaledVector(ray.ray.direction, along);
      const miss = closest.distanceTo(center);
      if (miss < e.radius && along < bestDist) {
        bestDist = along;
        bestHit = e;
      }
      if (miss < nearMiss && along < 90) {
        nearMiss = miss;
        nearHit = e;
        nearDist = along;
      }
    }
  }

  if (!bestHit && nearHit) { bestHit = nearHit; bestDist = nearDist; } // 照準アシスト
  const end = bestHit
    ? ray.ray.origin.clone().addScaledVector(ray.ray.direction, bestDist)
    : ray.ray.origin.clone().addScaledVector(ray.ray.direction, 120);
  tracer(origin, end);

  if (bestHit) {
    bestHit.hp -= 1;
    bestHit.flash = 0.12;
    if (bestHit.type === "robot") {
      const kb = ray.ray.direction.clone(); kb.y = 0; kb.normalize();
      bestHit.group.position.addScaledVector(kb, 0.35);
    }
    if (bestHit.hpFg) {
      const ratio = Math.max(bestHit.hp, 0) / bestHit.maxHp;
      bestHit.hpFg.scale.x = ratio;
      bestHit.hpFg.position.x = -0.81 * (1 - ratio);
    }
    explode(end, 0xffd166, 7, 4);
    hitmarker.style.left = `${mouse.x}px`;
    hitmarker.style.top = `${mouse.y}px`;
    hitmarker.classList.add("show");
    clearTimeout(hitmarker._t);
    hitmarker._t = setTimeout(() => hitmarker.classList.remove("show"), 110);
    beep(1320, 0.05, "square", 0.03);

    if (bestHit.hp <= 0) killEnemy(bestHit);
  }
  if (ammo === 0) startReload();
  updateHud();
}

function killEnemy(e) {
  const pos = e.group.position.clone();
  if (e.type === "robot") pos.y += 1.4;
  explode(pos, e.type === "drone" ? 0xff7a5c : 0xb78aff, 34, 8.5);
  noiseBurst(0.32, 0.16, 700);
  scene.remove(e.group);
  enemies.splice(enemies.indexOf(e), 1);

  combo = comboTimer > 0 ? combo + 1 : 1;
  comboTimer = 3.5;
  const gained = (e.type === "drone" ? 100 : 250) + (combo - 1) * 25;
  score += gained;
  showToast(combo > 1 ? `+${gained}  ${combo}コンボ！` : `+${gained}`, 900);
  if (Math.random() < 0.16 && packs.length < 2) spawnPack();
  updateHud();
}

function hurt(amount) {
  if (state !== "playing") return;
  hp -= amount;
  shake = Math.min(shake + 0.35, 0.7);
  damageEl.classList.add("show");
  clearTimeout(damageEl._t);
  damageEl._t = setTimeout(() => damageEl.classList.remove("show"), 220);
  beep(140, 0.16, "sawtooth", 0.06, 70);
  updateHud();
  if (hp <= 0) { hp = 0; updateHud(); gameOver(); }
}

// ---------- Update ----------
const clock = new THREE.Clock();
let elapsed = 0;

function update(dt) {
  elapsed += dt;
  crosshair.style.left = `${mouse.x}px`;
  crosshair.style.top = `${mouse.y}px`;
  crosshair.style.display = state === "playing" ? "block" : "none";
  muzzle.intensity = Math.max(0, muzzle.intensity - dt * 700);
  shake = Math.max(0, shake - dt * 1.8);

  // 照準方向（カメラからマウスへのレイを地面に投影）
  const ndc = new THREE.Vector2((mouse.x / innerWidth) * 2 - 1, -(mouse.y / innerHeight) * 2 + 1);
  const aimRay = new THREE.Raycaster();
  aimRay.setFromCamera(ndc, camera);
  const aimPoint = new THREE.Vector3();
  const tGround = (1.4 - aimRay.ray.origin.y) / (aimRay.ray.direction.y || -0.001);
  if (tGround > 0) aimPoint.copy(aimRay.ray.origin).addScaledVector(aimRay.ray.direction, tGround);
  else aimPoint.copy(player.position).add(new THREE.Vector3(0, 0, -20));

  if (state === "playing") {
    // 移動（カメラ基準）
    const camForward = new THREE.Vector3(-Math.sin(camYaw), 0, -Math.cos(camYaw));
    const camRight = new THREE.Vector3(-camForward.z, 0, camForward.x);
    let ix = 0, iz = 0;
    if (keys.has("a") || keys.has("arrowleft")) ix -= 1;
    if (keys.has("d") || keys.has("arrowright")) ix += 1;
    if (keys.has("w") || keys.has("arrowup")) iz += 1;
    if (keys.has("s") || keys.has("arrowdown")) iz -= 1;
    const dash = keys.has("shift") ? 1.55 : 1;
    const move = camRight.multiplyScalar(ix).add(camForward.multiplyScalar(iz));
    if (move.lengthSq() > 0) {
      move.normalize().multiplyScalar(11.5 * dash);
    } else if (mouse.rightDown) {
      // 右クリック長押し：カーソルの地面位置へ向かって移動
      const toCursor = new THREE.Vector3(
        aimPoint.x - player.position.x, 0, aimPoint.z - player.position.z);
      if (toCursor.length() > 1.4) move.copy(toCursor.normalize().multiplyScalar(11.5 * dash));
    }
    playerVel.x += (move.x - playerVel.x) * Math.min(1, 12 * dt);
    playerVel.z += (move.z - playerVel.z) * Math.min(1, 12 * dt);

    // ジャンプ
    if (keys.has(" ") && grounded) { vy = 8.5; grounded = false; }
    vy -= 24 * dt;
    player.position.y += vy * dt;
    if (player.position.y <= 0) { player.position.y = 0; vy = 0; grounded = true; }

    player.position.x += playerVel.x * dt;
    player.position.z += playerVel.z * dt;

    // アリーナ・遮蔽物との衝突
    const dc = Math.hypot(player.position.x, player.position.z);
    if (dc > ARENA - 1.2) {
      const s = (ARENA - 1.2) / dc;
      player.position.x *= s;
      player.position.z *= s;
    }
    for (const o of obstacles) {
      const dx = player.position.x - o.x, dz = player.position.z - o.z;
      const d = Math.hypot(dx, dz);
      if (d < o.r && d > 0.01) {
        player.position.x = o.x + (dx / d) * o.r;
        player.position.z = o.z + (dz / d) * o.r;
      }
    }

    // キーボード旋回（Q/E・左右矢印）
    const turnLeft = keys.has("q") || keys.has("arrowleft");
    const turnRight = keys.has("e") || keys.has("arrowright");
    if (turnLeft) camYaw += 2.3 * dt;
    if (turnRight) camYaw -= 2.3 * dt;

    // プレイヤーは照準方向を向く
    const aimYaw = Math.atan2(aimPoint.x - player.position.x, aimPoint.z - player.position.z);
    let diff = aimYaw - player.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    player.rotation.y += diff * Math.min(1, 18 * dt);
    // カメラはゆっくり照準方向へ回る（旋回キー使用中は止める）
    if (!turnLeft && !turnRight) camYaw += diff * Math.min(1, 1.6 * dt);

    // 射撃・リロード
    fireTimer -= dt;
    if (reloading > 0) {
      reloading -= dt;
      if (reloading <= 0) { ammo = 30; beep(520, 0.08, "square", 0.04); updateHud(); }
    } else if (mouse.down && fireTimer <= 0) {
      shoot();
    }

    comboTimer = Math.max(0, comboTimer - dt);
    if (comboTimer === 0) combo = 0;

    // スポーン
    if (spawnQueue > 0) {
      spawnTimer -= dt;
      if (spawnTimer <= 0) {
        spawnTimer = Math.max(0.45, 1.5 - wave * 0.12);
        spawnQueue--;
        spawnEnemy(Math.random() < 0.62 ? "drone" : "robot", wave);
        updateHud();
      }
    } else if (enemies.length === 0) {
      betweenWaves += dt;
      if (betweenWaves > 2.2) {
        betweenWaves = 0;
        hp = Math.min(100, hp + 18);
        showToast("HP +18 回復", 1400);
        startWave(wave + 1);
      }
    }
  }


  // キャラクターアニメーション（歩行・呼吸・反動）
  {
    const moveSpeed = Math.hypot(playerVel.x, playerVel.z);
    walkCycle += dt * (2 + moveSpeed * 1.15);
    const swing = Math.min(moveSpeed / 9, 1) * 0.75;
    if (grounded) {
      playerParts.legL.rotation.x = Math.sin(walkCycle) * swing;
      playerParts.legR.rotation.x = Math.sin(walkCycle + Math.PI) * swing;
    } else {
      playerParts.legL.rotation.x = 0.45;
      playerParts.legR.rotation.x = -0.3;
    }
    recoil = Math.max(0, recoil - dt * 7);
    const bob = grounded ? Math.abs(Math.sin(walkCycle)) * 0.07 * Math.min(moveSpeed / 9, 1) : 0;
    playerParts.torso.position.y = 1.02 + bob + Math.sin(elapsed * 2.1) * 0.015;
    playerParts.torso.rotation.x = 0.1 + Math.min(moveSpeed / 60, 0.14) - recoil * 0.05;
    playerParts.head.position.y = 2.62 + bob * 0.8;
    gunGroup.position.z = 0.62 - recoil * 0.13;
    gunGroup.rotation.x = recoil * 0.09;
  }

  // 敵の行動
  for (const e of [...enemies]) {
    const toPlayer = player.position.clone().sub(e.group.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    const dir = toPlayer.normalize();
    e.group.rotation.y = Math.atan2(dir.x, dir.z);
    if (e.hpBar) e.hpBar.rotation.y = camYaw + Math.PI - e.group.rotation.y;

    if (e.type === "drone") {
      const hoverY = 3.4 + Math.sin(elapsed * 2.4 + e.phase) * 0.55;
      e.group.position.y += (hoverY - e.group.position.y) * Math.min(1, 3 * dt);
      for (const r of e.rotors) r.rotation.y += dt * 42;
      if (e.beacon) e.beacon.material.emissiveIntensity = (Math.sin(elapsed * 6 + e.phase) > 0 ? 3.4 : 0.3);
      // 距離を保ちつつ旋回
      const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(Math.sin(elapsed * 0.9 + e.phase) * 2.6);
      const approach = dist > 15 ? dir.clone().multiplyScalar(e.speed) : dist < 9 ? dir.clone().multiplyScalar(-e.speed * 0.7) : new THREE.Vector3();
      e.group.position.addScaledVector(approach.add(strafe), dt);
    } else {
      if (dist > 2.1) e.group.position.addScaledVector(dir, e.speed * dt);
      for (const o of obstacles) {
        const dx = e.group.position.x - o.x, dz = e.group.position.z - o.z;
        const d = Math.hypot(dx, dz), min = o.r + 0.7;
        if (d < min && d > 0.001) {
          e.group.position.x = o.x + (dx / d) * min;
          e.group.position.z = o.z + (dz / d) * min;
        }
      }
      e.group.position.y = Math.abs(Math.sin(elapsed * 7 + e.phase)) * 0.1;
      if (e.parts) {
        const swing = Math.sin(elapsed * 7 + e.phase) * 0.55;
        e.parts.legL.rotation.x = swing;
        e.parts.legR.rotation.x = -swing;
        e.parts.torso.rotation.z = Math.sin(elapsed * 7 + e.phase) * 0.045;
        e.parts.head.rotation.y = Math.sin(elapsed * 1.7 + e.phase) * 0.14;
      }
      if (dist <= 2.3 && state === "playing") {
        e.shootTimer -= dt;
        if (e.shootTimer <= 0) {
          e.shootTimer = 0.85;
          hurt(9);
          showToast("ロボットの攻撃！", 800);
        }
      }
    }

    // 射撃（ドローン／遠距離ロボット）
    if (state === "playing" && dist > 6 && dist < 34) {
      e.shootTimer -= dt;
      if (e.shootTimer <= 0) {
        e.shootTimer = (e.type === "drone" ? 4.6 : 5.8) * (0.8 + Math.random() * 0.7);
        const from = e.group.position.clone();
        if (e.type === "robot") from.y += 1.9;
        const target = player.position.clone().add(new THREE.Vector3(
          (Math.random() - 0.5) * 3.6, 1.3 + (Math.random() - 0.5) * 1.2, (Math.random() - 0.5) * 3.6));
        const vel = target.sub(from).normalize().multiplyScalar(e.type === "drone" ? 16 : 13.5);
        const mesh = new THREE.Mesh(shotGeo, shotMat);
        mesh.position.copy(from);
        scene.add(mesh);
        enemyShots.push({ mesh, vel, life: 3.2 });
        beep(340, 0.1, "sawtooth", 0.018, 180);
      }
    }

    // 被弾フラッシュ
    if (e.flash > 0) {
      e.flash -= dt;
      e.group.scale.setScalar(1.13);
    } else {
      e.group.scale.setScalar(1);
    }
  }

  // 敵弾
  for (const s of [...enemyShots]) {
    s.life -= dt;
    s.mesh.position.addScaledVector(s.vel, dt);
    const d = s.mesh.position.distanceTo(player.position.clone().add(new THREE.Vector3(0, 1.3, 0)));
    if (state === "playing" && d < 0.95) {
      hurt(6);
      explode(s.mesh.position, 0xff5f6d, 10, 4);
      scene.remove(s.mesh);
      enemyShots.splice(enemyShots.indexOf(s), 1);
    } else if (s.life <= 0 || s.mesh.position.y < 0) {
      scene.remove(s.mesh);
      enemyShots.splice(enemyShots.indexOf(s), 1);
    }
  }

  // 回復パック
  for (const p of [...packs]) {
    p.rotation.y += dt * 2.2;
    p.position.y = 0.8 + Math.sin(elapsed * 3 + p.position.x) * 0.18;
    if (state === "playing" && p.position.distanceTo(player.position) < 1.7) {
      hp = Math.min(100, hp + 32);
      showToast("HP +32", 1100);
      beep(660, 0.12, "sine", 0.06, 990);
      explode(p.position, 0x5ff2c8, 16, 5);
      scene.remove(p);
      packs.splice(packs.indexOf(p), 1);
      updateHud();
    }
  }

  // パーティクル／曳光弾
  for (const p of particles) {
    if (p.life <= 0) continue;
    p.life -= dt;
    p.vel.y -= 9 * dt;
    p.mesh.position.addScaledVector(p.vel, dt);
    p.mesh.material.opacity = Math.max(0, p.life * 1.5);
    if (p.life <= 0) p.mesh.visible = false;
  }
  for (const t of tracers) {
    if (t.life <= 0) continue;
    t.life -= dt;
    t.line.material.opacity = Math.max(0, t.life / 0.07) * 0.9;
    if (t.life <= 0) t.line.visible = false;
  }

  // カメラ（三人称・肩越し）
  if (state === "title" || state === "over") {
    const t = elapsed * 0.22;
    camera.position.set(player.position.x + Math.sin(t) * 12, 4.6, player.position.z + Math.cos(t) * 12);
    camera.lookAt(player.position.x, 1.6, player.position.z);
  } else {
    const back = new THREE.Vector3(Math.sin(camYaw), 0, Math.cos(camYaw));
    // マウスの上下でカメラ角度を変える（上=遠く・高い敵、下=近くの地面）
    const pitch = 0.5 - mouse.y / innerHeight; // -0.5(下) .. +0.5(上)
    const camHeight = 5.4 - pitch * 4.6;
    const desired = player.position.clone()
      .addScaledVector(back, 10.5)
      .add(new THREE.Vector3(0, camHeight, 0));
    camera.position.lerp(desired, 1 - Math.exp(-7 * dt));
    if (shake > 0) {
      camera.position.x += (Math.random() - 0.5) * shake * 0.5;
      camera.position.y += (Math.random() - 0.5) * shake * 0.5;
    }
    const fwd = back.clone().multiplyScalar(-1);
    camera.lookAt(
      player.position.x + fwd.x * 5,
      1.7 + pitch * 4.2,
      player.position.z + fwd.z * 5);
  }
  contactShadow.position.x = player.position.x;
  contactShadow.position.z = player.position.z;
  const shadowScale = Math.max(0.45, 1 - player.position.y * 0.16);
  contactShadow.scale.setScalar(shadowScale);
  contactShadow.material.opacity = 0.34 * shadowScale;
  sun.position.set(player.position.x - 50, 70, player.position.z - 40);
  sun.target.position.copy(player.position);
}

player.position.set(0, 0, 10);
updateHud();
function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.05);
  update(dt);
  renderer.render(scene, camera);
}
loop();

window.__gameStarted = true;
