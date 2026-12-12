const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = true;

const ui = {
  levelNumber: document.getElementById("levelNumber"),
  levelProgress: document.getElementById("levelProgress"),
  playerLevel: document.getElementById("playerLevel"),
  enemyLevel: document.getElementById("enemyLevel"),
  enemyName: document.getElementById("enemyName"),
  playerHealth: document.getElementById("playerHealth"),
  enemyHealth: document.getElementById("enemyHealth"),
  timer: document.getElementById("timer"),
  xpValue: document.getElementById("xpValue"),
  startScreen: document.getElementById("startScreen"),
  pauseScreen: document.getElementById("pauseScreen"),
  resultScreen: document.getElementById("resultScreen"),
  resultTitle: document.getElementById("resultTitle"),
  resultEyebrow: document.getElementById("resultEyebrow"),
  resultXp: document.getElementById("resultXp"),
  nextLevelButton: document.getElementById("nextLevelButton"),
  retryButton: document.getElementById("retryButton"),
  pcModeButton: document.getElementById("pcModeButton"),
  mobileModeButton: document.getElementById("mobileModeButton"),
  joystick: document.getElementById("joystick"),
  joystickKnob: document.getElementById("joystickKnob"),
};

const keys = {};
let state = "menu";
let controlMode = window.matchMedia("(max-width: 800px), (pointer: coarse)").matches ? "mobile" : "pc";
const joystick = { x: 0, y: 0, pointerId: null };
let jumpHeld = false;
let level = 1;
let xp = 0;
let timer = 60;
let lastTime = 0;
let timerAccumulator = 0;
let shake = 0;
let particles = [];
let frameRequest = null;
let soundEnabled = true;
let audioContext = null;

const arena = { ground: 590, left: 55, right: 1225 };

const fighters = [
  { name: "RONIN", title: "ROGUe RONIN", health: 100, maxHealth: 100, x: 250, y: 590, vx: 0, vy: 0, w: 78, h: 152, facing: 1, speed: 5.2, attackTimer: 0, attack: null, block: false, aiTimer: 0, hitFlash: 0 },
  { name: "RONIN", title: "ROGUE RONIN", health: 100, maxHealth: 100, x: 1020, y: 590, vx: 0, vy: 0, w: 78, h: 152, facing: -1, speed: 3.4, attackTimer: 0, attack: null, block: false, aiTimer: 0, hitFlash: 0 },
];
const player = fighters[0];
const enemy = fighters[1];

const enemyNames = [
  "RONIN", "NIGHT BLADE", "IRON FIST", "KAGE", "RED HUNTER",
  "SILENT DAGGER", "STONE BREAKER", "VOID WOLF", "ASHEN CLAN",
  "VENOM", "WAR GHOST", "FIRE JUDGE", "BLACK TALON", "THE MIST",
  "BONE CRUSHER", "CRIMSON FOX", "DEATH MASK", "SHADOW LORD",
  "DARK EMPEROR", "OVERLORD"
];

const enemyStyles = [
  { shadow: "#241919", base: "#552d29", light: "#94604c", accent: "#c27a4e" },
  { shadow: "#161d23", base: "#253b4b", light: "#557587", accent: "#6da7a2" },
  { shadow: "#211b27", base: "#40304b", light: "#765b81", accent: "#bd8cbd" },
  { shadow: "#23211a", base: "#4b422c", light: "#81704a", accent: "#d0ac68" },
  { shadow: "#1d2020", base: "#353b3b", light: "#777b75", accent: "#a9a08a" },
];

function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }

function setControlMode(mode) {
  controlMode = mode;
  document.body.dataset.controlMode = mode;
  ui.pcModeButton.classList.toggle("selected", mode === "pc");
  ui.mobileModeButton.classList.toggle("selected", mode === "mobile");
  ui.pcModeButton.setAttribute("aria-pressed", String(mode === "pc"));
  ui.mobileModeButton.setAttribute("aria-pressed", String(mode === "mobile"));
}

setControlMode(controlMode);
document.body.dataset.gameState = state;

function initializeAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return null;
  if (!audioContext) audioContext = new AudioContextClass();
  if (audioContext.state === "suspended") {
    audioContext.resume().catch(error => console.warn("Game audio could not start:", error));
  }
  return audioContext;
}

function playSound(kind) {
  if (!soundEnabled) return;
  const audio = initializeAudio();
  if (!audio) return;

  const presets = {
    start: [330, 520, .16, "sine"],
    punch: [155, 78, .09, "triangle"],
    kick: [115, 48, .15, "sawtooth"],
    hit: [95, 42, .12, "square"],
    jump: [220, 420, .13, "sine"],
    guard: [260, 180, .08, "triangle"],
  };
  const [from, to, duration, wave] = presets[kind];
  const oscillator = audio.createOscillator();
  const volume = audio.createGain();
  const now = audio.currentTime;
  oscillator.type = wave;
  oscillator.frequency.setValueAtTime(from, now);
  oscillator.frequency.exponentialRampToValueAtTime(to, now + duration);
  volume.gain.setValueAtTime(.0001, now);
  volume.gain.exponentialRampToValueAtTime(.07, now + .01);
  volume.gain.exponentialRampToValueAtTime(.0001, now + duration);
  oscillator.connect(volume);
  volume.connect(audio.destination);
  oscillator.start(now);
  oscillator.stop(now + duration);
}

function resetLevel() {
  const boss = level === 20 || level % 5 === 0;
  const enemyScale = 0.82 + level * 0.022;
  player.x = 250;
  player.y = arena.ground;
  player.vx = player.vy = 0;
  player.health = player.maxHealth;
  player.attack = null;
  player.attackTimer = 0;
  player.block = false;
  player.facing = 1;
  jumpHeld = false;
  joystick.x = 0;
  joystick.y = 0;
  resetJoystick();

  enemy.x = 1020;
  enemy.y = arena.ground;
  enemy.vx = enemy.vy = 0;
  enemy.health = Math.round(100 * enemyScale);
  enemy.maxHealth = enemy.health;
  enemy.speed = 3.2 + level * 0.055;
  enemy.attack = null;
  enemy.attackTimer = 0;
  enemy.block = false;
  enemy.facing = -1;
  enemy.name = enemyNames[level - 1];

  timer = boss ? 75 : 60;
  timerAccumulator = 0;
  particles = [];
  ui.levelNumber.textContent = level;
  ui.levelProgress.style.width = `${level * 5}%`;
  ui.playerLevel.textContent = `LV. ${Math.floor(level / 2) + 1}`;
  ui.enemyLevel.textContent = `LV. ${level}`;
  ui.enemyName.textContent = enemy.name;
  document.getElementById("enemyPortrait").textContent = boss ? "魔" : "忍";
  updateHealth();
  state = "fight";
  document.body.dataset.gameState = state;
  ui.startScreen.classList.add("hidden");
  ui.pauseScreen.classList.add("hidden");
  ui.resultScreen.classList.add("hidden");
}

function updateHealth() {
  ui.playerHealth.style.width = `${clamp(player.health / player.maxHealth * 100, 0, 100)}%`;
  ui.enemyHealth.style.width = `${clamp(enemy.health / enemy.maxHealth * 100, 0, 100)}%`;
  ui.timer.textContent = Math.ceil(timer);
  const xpInLevel = xp % 500;
  ui.xpValue.textContent = `${xpInLevel} / 500`;
}

function startAttack(fighter, type) {
  if (fighter.attackTimer > 0 || fighter.y < arena.ground - 5) return;
  fighter.attack = type;
  fighter.attackTimer = type === "kick" ? 28 : 20;
  fighter.block = false;
  if (fighter === player) playSound(type);
  const reached = Math.abs(player.x - enemy.x) < (type === "kick" ? 145 : 125);
  if (fighter === player && reached) enemyHit(type);
}

function enemyHit(type) {
  if (enemy.health <= 0) return;
  if (enemy.block) {
    spawnParticles(enemy.x + enemy.w / 2, enemy.y - 85, "#d6ad63", 5);
    return;
  }
  const damage = type === "kick" ? 12 : 8;
  playSound("hit");
  enemy.health -= damage;
  enemy.hitFlash = 7;
  shake = 8;
  spawnParticles(enemy.x + enemy.w / 2, enemy.y - 90, "#e8dfcb", 10);
  if (enemy.health <= 0) endFight(true);
  updateHealth();
}

function playerHit(type) {
  playSound(player.block ? "guard" : "hit");
  if (player.block) {
    player.health -= type === "kick" ? 3 : 2;
    spawnParticles(player.x + player.w / 2, player.y - 85, "#d6ad63", 5);
  } else {
    const damage = type === "kick" ? 10 + level * .25 : 7 + level * .2;
    player.health -= damage;
    player.hitFlash = 7;
    shake = 7;
    spawnParticles(player.x + player.w / 2, player.y - 90, "#e8dfcb", 9);
  }
  if (player.health <= 0) endFight(false);
  updateHealth();
}

function spawnParticles(x, y, color, count) {
  for (let i = 0; i < count; i++) {
    particles.push({
      x, y,
      vx: (Math.random() - .5) * 9,
      vy: (Math.random() - .7) * 8,
      life: 25 + Math.random() * 15,
      size: 2 + Math.random() * 5,
      color,
    });
  }
}

function endFight(victory) {
  if (state !== "fight") return;
  state = victory ? "victory" : "defeat";
  document.body.dataset.gameState = state;
  const earned = victory ? 180 + level * 12 + (timer > 30 ? 40 : 0) : 35;
  if (victory) xp += earned;
  ui.resultTitle.textContent = victory ? "VICTORY" : "DEFEATED";
  ui.resultEyebrow.textContent = victory ? (level % 5 === 0 ? "BOSS TRIAL COMPLETE" : "TRIAL COMPLETE") : "THE SHADOW WAITS";
  ui.resultXp.textContent = `+${earned}`;
  ui.nextLevelButton.hidden = !victory;
  ui.retryButton.hidden = victory;
  ui.nextLevelButton.textContent = level < 20 ? "NEXT LEVEL ›" : "NEW CHALLENGE ›";
  setTimeout(() => ui.resultScreen.classList.remove("hidden"), 450);
  updateHealth();
}

function updatePlayer() {
  player.vx = 0;
  player.block = controlMode === "mobile" ? joystick.y > .55 : !!keys.KeyS;

  if (!player.block) {
    const horizontal = controlMode === "mobile"
      ? joystick.x
      : (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    player.vx = horizontal * player.speed;
  }

  const jumpPressed = controlMode === "mobile" ? joystick.y < -.55 : !!(keys.KeyW || keys.ArrowUp);
  if (jumpPressed && !jumpHeld && player.y >= arena.ground - 1) {
    player.vy = -15;
    playSound("jump");
  }
  jumpHeld = jumpPressed;
  if (keys.KeyE) startAttack(player, "punch");
  if (keys.KeyR) startAttack(player, "kick");

  player.facing = player.x < enemy.x ? 1 : -1;
}

function updateFighter(f) {
  f.x += f.vx;
  f.vy += .72;
  f.y += f.vy;
  if (f.y >= arena.ground) {
    f.y = arena.ground;
    f.vy = 0;
  }
  f.x = clamp(f.x, arena.left, arena.right - f.w);
  if (f.attackTimer > 0) f.attackTimer--;
  if (f.attackTimer === 0) f.attack = null;
  if (f.hitFlash > 0) f.hitFlash--;
}

function updateEnemy() {
  enemy.aiTimer--;
  enemy.block = false;
  const distance = enemy.x - player.x;
  const absDistance = Math.abs(distance);
  enemy.facing = distance > 0 ? -1 : 1;

  if (enemy.attackTimer > 0) {
    enemy.vx = 0;
  } else if (absDistance > 125) {
    enemy.vx = distance > 0 ? -enemy.speed : enemy.speed;
  } else {
    enemy.vx = 0;
    if (enemy.aiTimer <= 0) {
      const roll = Math.random();
      if (roll < .22) enemy.block = true;
      else if (roll < .7) startEnemyAttack("punch");
      else startEnemyAttack("kick");
      enemy.aiTimer = Math.max(28, 62 - level);
    }
  }

  if (Math.random() < .003 * level && enemy.y >= arena.ground - 1) enemy.vy = -12;
}

function startEnemyAttack(type) {
  if (enemy.attackTimer > 0) return;
  enemy.attack = type;
  enemy.attackTimer = type === "kick" ? 34 : 24;
  playSound(type);
  const reached = Math.abs(player.x - enemy.x) < (type === "kick" ? 150 : 128);
  if (reached) playerHit(type);
}

function update(delta) {
  if (state === "fight") {
    updatePlayer();
    updateEnemy();
    updateFighter(player);
    updateFighter(enemy);

    const separation = player.x + player.w - enemy.x;
    if (separation > 0 && Math.abs(player.y - enemy.y) < 120) {
      const push = separation / 2;
      player.x -= push;
      enemy.x += push;
    }

    timerAccumulator += delta;
    if (timerAccumulator >= 1000) {
      timer -= timerAccumulator / 1000;
      timerAccumulator = 0;
      if (timer <= 0) endFight(enemy.health < player.health);
      updateHealth();
    }

    particles.forEach(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += .38;
      p.life--;
    });
    particles = particles.filter(p => p.life > 0);
  }

  if (shake > 0) shake *= .72;
  if (shake < .2) shake = 0;
}

function drawBackground(ctx) {
  const w = canvas.width;
  const h = canvas.height;
  const sky = ctx.createLinearGradient(0, 0, 0, 510);
  sky.addColorStop(0, "#101a2b");
  sky.addColorStop(.48, "#28384a");
  sky.addColorStop(1, "#a46c58");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const glow = ctx.createRadialGradient(1030, 150, 8, 1030, 150, 220);
  glow.addColorStop(0, "rgba(255, 222, 168, .27)");
  glow.addColorStop(1, "rgba(255, 222, 168, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(790, 0, 480, 390);
  ctx.fillStyle = "#f0d9b2";
  ctx.beginPath();
  ctx.arc(1030, 150, 47, 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 42; i++) {
    const x = (i * 197 + 31) % w;
    const y = (i * 83 + 19) % 310;
    const size = i % 5 === 0 ? 2 : 1;
    ctx.fillStyle = `rgba(255, 236, 208, ${.25 + (i % 4) * .12})`;
    ctx.fillRect(x, y, size, size);
  }

  drawMountain(0, 385, 430, "#253446", false, ctx);
  drawMountain(300, 385, 335, "#354253", false, ctx);
  drawMountain(680, 385, 410, "#202d3b", true, ctx);

  ctx.fillStyle = "#27342f";
  ctx.fillRect(0, 375, w, 215);
  drawPine(62, 405, 1.15, ctx);
  drawPine(190, 414, .76, ctx);
  drawPine(1120, 410, 1.05, ctx);
  drawPine(1220, 418, .8, ctx);
  drawTorii(640, 395, ctx);

  const wall = ctx.createLinearGradient(0, 390, 0, 590);
  wall.addColorStop(0, "#594438");
  wall.addColorStop(.08, "#302a28");
  wall.addColorStop(1, "#252322");
  ctx.fillStyle = wall;
  ctx.fillRect(0, 425, w, 165);
  ctx.fillStyle = "#191a1b";
  ctx.fillRect(0, 421, w, 14);
  ctx.fillStyle = "#7b5940";
  ctx.fillRect(0, 436, w, 7);
  ctx.fillStyle = "#17191b";
  ctx.fillRect(0, 562, w, 30);

  for (let x = 25; x < w; x += 105) {
    ctx.fillStyle = "rgba(12, 14, 17, .46)";
    ctx.fillRect(x, 449, 4, 111);
    ctx.strokeStyle = "rgba(206, 164, 112, .16)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x + 13, 449);
    ctx.lineTo(x + 13, 558);
    ctx.stroke();
  }

  drawLantern(250, 450, ctx);
  drawLantern(1030, 450, ctx);

  const floor = ctx.createLinearGradient(0, 585, 0, h);
  floor.addColorStop(0, "#70513c");
  floor.addColorStop(.16, "#4c382d");
  floor.addColorStop(1, "#211d1c");
  ctx.fillStyle = floor;
  ctx.fillRect(0, 584, w, h - 584);
  ctx.fillStyle = "#9c7450";
  ctx.fillRect(0, 584, w, 8);
  ctx.fillStyle = "rgba(15, 13, 13, .45)";
  for (let y = 618; y < h; y += 28) {
    ctx.fillRect(0, y, w, 2);
  }
  for (let x = -180; x < w + 180; x += 160) {
    ctx.strokeStyle = "rgba(227, 188, 135, .12)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, 592);
    ctx.lineTo(x - 70, h);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(255, 192, 119, .06)";
  ctx.beginPath();
  ctx.ellipse(640, 604, 530, 34, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawMountain(x, base, height, color, snowcap, ctx) {
  const width = 490;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, base);
  ctx.lineTo(x + width * .27, base - height * .63);
  ctx.lineTo(x + width * .43, base - height);
  ctx.lineTo(x + width * .57, base - height * .68);
  ctx.lineTo(x + width * .76, base - height * .86);
  ctx.lineTo(x + width, base);
  ctx.closePath();
  ctx.fill();
  if (snowcap) {
    ctx.fillStyle = "#d8d6cc";
    ctx.beginPath();
    ctx.moveTo(x + width * .36, base - height * .82);
    ctx.lineTo(x + width * .43, base - height);
    ctx.lineTo(x + width * .50, base - height * .83);
    ctx.lineTo(x + width * .47, base - height * .85);
    ctx.lineTo(x + width * .44, base - height * .79);
    ctx.lineTo(x + width * .41, base - height * .85);
    ctx.closePath();
    ctx.fill();
  }
}

function drawPine(x, base, scale, ctx) {
  ctx.save();
  ctx.translate(x, base);
  ctx.scale(scale, scale);
  ctx.fillStyle = "#171f20";
  ctx.fillRect(-5, -26, 10, 52);
  for (let i = 0; i < 4; i++) {
    const y = -100 + i * 22;
    ctx.beginPath();
    ctx.moveTo(0, y - 25);
    ctx.lineTo(-34 + i * 4, y + 20);
    ctx.lineTo(34 - i * 4, y + 20);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawLantern(x, y, ctx) {
  const light = ctx.createRadialGradient(x, y + 31, 2, x, y + 31, 60);
  light.addColorStop(0, "rgba(255, 174, 87, .36)");
  light.addColorStop(1, "rgba(255, 174, 87, 0)");
  ctx.fillStyle = light;
  ctx.fillRect(x - 60, y - 30, 120, 120);
  ctx.fillStyle = "#1a1715";
  ctx.fillRect(x - 3, y - 25, 6, 28);
  ctx.fillStyle = "#bc7547";
  ctx.fillRect(x - 18, y, 36, 44);
  ctx.fillStyle = "#f5bd70";
  ctx.fillRect(x - 14, y + 5, 28, 32);
  ctx.fillStyle = "#6b3e2e";
  ctx.fillRect(x - 22, y - 4, 44, 7);
  ctx.fillRect(x - 22, y + 40, 44, 7);
  ctx.fillRect(x - 2, y + 47, 4, 14);
  ctx.fillStyle = "rgba(255, 245, 220, .45)";
  ctx.fillRect(x - 9, y + 8, 3, 25);
}

function drawTorii(x, y, ctx) {
  ctx.fillStyle = "#201c1a";
  ctx.fillRect(x - 178, y - 5, 356, 18);
  ctx.fillRect(x - 158, y - 25, 316, 12);
  ctx.fillRect(x - 140, y + 12, 20, 178);
  ctx.fillRect(x + 120, y + 12, 20, 178);
  ctx.fillStyle = "#8b493c";
  ctx.fillRect(x - 170, y - 4, 340, 8);
  ctx.fillRect(x - 134, y + 17, 8, 162);
  ctx.fillRect(x + 126, y + 17, 8, 162);
  ctx.fillStyle = "#211b19";
  ctx.fillRect(x - 52, y - 4, 104, 35);
  ctx.fillStyle = "#d1b488";
  ctx.font = "bold 18px serif";
  ctx.textAlign = "center";
  ctx.fillText("影", x, y + 21);
  ctx.textAlign = "left";
}

const backgroundCanvas = document.createElement("canvas");
backgroundCanvas.width = canvas.width;
backgroundCanvas.height = canvas.height;
const backgroundContext = backgroundCanvas.getContext("2d");
drawBackground(backgroundContext);

function drawLimb(startX, startY, endX, endY, width, colors) {
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = colors.shadow;
  ctx.lineWidth = width + 5;
  ctx.beginPath();
  ctx.moveTo(startX, startY + 1);
  ctx.lineTo(endX, endY + 1);
  ctx.stroke();
  ctx.strokeStyle = colors.base;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(startX, startY);
  ctx.lineTo(endX, endY);
  ctx.stroke();
  ctx.strokeStyle = colors.light;
  ctx.lineWidth = Math.max(2, width * .15);
  ctx.beginPath();
  ctx.moveTo(startX - width * .2, startY - width * .2);
  ctx.lineTo(endX - width * .2, endY - width * .2);
  ctx.stroke();
}

function drawFighter(f, isPlayer) {
  ctx.save();
  ctx.translate(f.x + f.w / 2, f.y);
  ctx.scale(f.facing, 1);
  if (shake && f.hitFlash > 0) ctx.translate((Math.random() - .5) * shake, 0);

  const enemyStyle = enemyStyles[(level - 1) % enemyStyles.length];
  const accent = isPlayer ? "#a94338" : enemyStyle.accent;
  const cloth = isPlayer
    ? { shadow: "#101519", base: "#202a32", light: "#52616a" }
    : enemyStyle;
  const trousers = isPlayer
    ? { shadow: "#101316", base: "#283039", light: "#49535a" }
    : { shadow: enemyStyle.shadow, base: enemyStyle.base, light: enemyStyle.light };
  const skin = { shadow: "#714a3a", base: "#c28d6b", light: "#e5b391" };
  const attack = f.attack;
  const kicking = attack === "kick";
  const punching = attack === "punch";
  const leadArm = punching ? { x: 91, y: -101 } : f.block ? { x: 57, y: -125 } : { x: 48, y: -83 };
  const rearArm = punching ? { x: -49, y: -54 } : { x: -51, y: -76 };
  const leadLeg = kicking ? { x: 100, y: -43 } : { x: 25, y: 0 };
  const rearLeg = kicking ? { x: -37, y: -1 } : { x: -31, y: 0 };

  ctx.globalAlpha = f.hitFlash > 0 ? .68 : 1;
  ctx.fillStyle = "rgba(0, 0, 0, .38)";
  ctx.beginPath();
  ctx.ellipse(0, 7, 63, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  const skinShade = ctx.createLinearGradient(-18, -110, 22, -85);
  skinShade.addColorStop(0, skin.shadow);
  skinShade.addColorStop(.48, skin.base);
  skinShade.addColorStop(1, skin.light);

  drawLimb(15, -28, rearLeg.x, rearLeg.y, 26, trousers);
  drawLimb(15, -29, leadLeg.x, leadLeg.y, kicking ? 23 : 27, trousers);

  ctx.fillStyle = "#171a1c";
  ctx.beginPath();
  ctx.moveTo(rearLeg.x - 16, -2);
  ctx.quadraticCurveTo(rearLeg.x - 22, 8, rearLeg.x - 6, 9);
  ctx.lineTo(rearLeg.x + 23, 9);
  ctx.quadraticCurveTo(rearLeg.x + 31, 5, rearLeg.x + 18, -2);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#647078";
  ctx.fillRect(rearLeg.x - 5, 2, 20, 2);

  if (!kicking) {
    ctx.fillStyle = "#171a1c";
    ctx.beginPath();
    ctx.moveTo(leadLeg.x - 17, -2);
    ctx.quadraticCurveTo(leadLeg.x - 22, 8, leadLeg.x - 5, 9);
    ctx.lineTo(leadLeg.x + 23, 9);
    ctx.quadraticCurveTo(leadLeg.x + 31, 5, leadLeg.x + 18, -2);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#788087";
    ctx.fillRect(leadLeg.x - 4, 2, 19, 2);
  } else {
    ctx.fillStyle = "#171a1c";
    ctx.beginPath();
    ctx.moveTo(leadLeg.x - 6, -54);
    ctx.lineTo(leadLeg.x + 22, -51);
    ctx.lineTo(leadLeg.x + 38, -45);
    ctx.lineTo(leadLeg.x + 34, -39);
    ctx.lineTo(leadLeg.x + 3, -40);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#758087";
    ctx.fillRect(leadLeg.x + 10, -48, 23, 2);
  }

  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.translate(rearLeg.x * (1 - i / 5) + leadLeg.x * (i / 5), -11 - i * 5);
    ctx.rotate(kicking && i > 1 ? -.45 : .16);
    ctx.fillStyle = i % 2 ? "#b29b7a" : "#d0b998";
    ctx.fillRect(-10, -2, 20, 4);
    ctx.restore();
  }

  drawLimb(-24, -79, rearArm.x, rearArm.y, 24, cloth);
  drawLimb(24, -80, leadArm.x, leadArm.y, 27, cloth);

  const rearFist = { x: rearArm.x, y: rearArm.y };
  const leadFist = { x: leadArm.x, y: leadArm.y };
  for (const fist of [rearFist, leadFist]) {
    const glove = ctx.createRadialGradient(fist.x - 3, fist.y - 5, 2, fist.x, fist.y, 14);
    glove.addColorStop(0, "#dcb294");
    glove.addColorStop(1, "#805c4b");
    ctx.fillStyle = glove;
    ctx.beginPath();
    ctx.ellipse(fist.x, fist.y, 12, 10, -.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#332723";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(fist.x - 6, fist.y + 3);
    ctx.lineTo(fist.x + 5, fist.y + 3);
    ctx.stroke();
  }

  const torso = ctx.createLinearGradient(-34, -98, 36, -42);
  torso.addColorStop(0, cloth.light);
  torso.addColorStop(.35, cloth.base);
  torso.addColorStop(1, cloth.shadow);
  ctx.fillStyle = torso;
  ctx.beginPath();
  ctx.moveTo(-25, -96);
  ctx.quadraticCurveTo(-43, -94, -38, -72);
  ctx.lineTo(-31, -42);
  ctx.quadraticCurveTo(0, -33, 32, -43);
  ctx.lineTo(38, -74);
  ctx.quadraticCurveTo(42, -94, 24, -98);
  ctx.lineTo(14, -103);
  ctx.lineTo(-14, -103);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = isPlayer ? "#36434a" : enemyStyle.base;
  ctx.beginPath();
  ctx.moveTo(-7, -98);
  ctx.lineTo(20, -94);
  ctx.lineTo(5, -69);
  ctx.lineTo(20, -47);
  ctx.lineTo(1, -42);
  ctx.lineTo(-10, -67);
  ctx.lineTo(-21, -47);
  ctx.lineTo(-31, -52);
  ctx.lineTo(-17, -76);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = isPlayer ? "#8faaa9" : "#d49a58";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-12, -91);
  ctx.lineTo(1, -72);
  ctx.lineTo(-8, -54);
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(23, -93);
  ctx.lineTo(37, -88);
  ctx.lineTo(31, -66);
  ctx.lineTo(17, -73);
  ctx.closePath();
  ctx.fill();

  const shoulder = ctx.createLinearGradient(19, -94, 46, -66);
  shoulder.addColorStop(0, isPlayer ? "#839097" : enemyStyle.light);
  shoulder.addColorStop(.45, isPlayer ? "#37434b" : enemyStyle.base);
  shoulder.addColorStop(1, "#191b1d");
  ctx.fillStyle = shoulder;
  ctx.beginPath();
  ctx.moveTo(20, -94);
  ctx.quadraticCurveTo(40, -103, 47, -86);
  ctx.lineTo(42, -68);
  ctx.lineTo(25, -72);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = "#d2bf9e";
  ctx.beginPath();
  ctx.arc(35, -86, 2, 0, Math.PI * 2);
  ctx.fill();

  const belt = ctx.createLinearGradient(0, -55, 0, -36);
  belt.addColorStop(0, "#cbb894");
  belt.addColorStop(.3, "#746147");
  belt.addColorStop(1, "#302a24");
  ctx.fillStyle = belt;
  ctx.beginPath();
  ctx.moveTo(-32, -54);
  ctx.quadraticCurveTo(0, -47, 33, -55);
  ctx.lineTo(34, -41);
  ctx.quadraticCurveTo(0, -33, -31, -41);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(10, -49);
  ctx.lineTo(47, -36);
  ctx.lineTo(39, -28);
  ctx.lineTo(9, -42);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#d6c6a5";
  ctx.fillRect(-4, -49, 9, 8);
  ctx.strokeStyle = "#514331";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(-4, -49, 9, 8);

  ctx.save();
  ctx.translate(leadFist.x, leadFist.y);
  ctx.rotate(Math.atan2(leadFist.y + 80, leadFist.x - 24));
  ctx.fillStyle = isPlayer ? "#65747b" : "#9b6849";
  ctx.fillRect(-11, -11, 22, 7);
  ctx.strokeStyle = "#1a1b1b";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-8, -10);
  ctx.lineTo(-3, -4);
  ctx.moveTo(0, -10);
  ctx.lineTo(5, -4);
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = skinShade;
  ctx.beginPath();
  ctx.moveTo(-14, -110);
  ctx.lineTo(-13, -91);
  ctx.quadraticCurveTo(0, -82, 14, -94);
  ctx.lineTo(15, -113);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#9c6e56";
  ctx.beginPath();
  ctx.ellipse(-16, -108, 5, 8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d5a182";
  ctx.beginPath();
  ctx.arc(-15, -108, 2.2, 0, Math.PI * 2);
  ctx.fill();

  const face = ctx.createRadialGradient(-5, -126, 2, 0, -119, 26);
  face.addColorStop(0, "#e1b291");
  face.addColorStop(.62, "#bf896b");
  face.addColorStop(1, "#77503f");
  ctx.fillStyle = face;
  ctx.beginPath();
  ctx.moveTo(-15, -132);
  ctx.quadraticCurveTo(-9, -148, 8, -142);
  ctx.quadraticCurveTo(20, -136, 16, -121);
  ctx.lineTo(10, -108);
  ctx.quadraticCurveTo(1, -101, -11, -109);
  ctx.lineTo(-17, -119);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#a87358";
  ctx.beginPath();
  ctx.moveTo(9, -122);
  ctx.lineTo(19, -118);
  ctx.lineTo(10, -114);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "#382924";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(2, -125);
  ctx.lineTo(11, -124);
  ctx.stroke();
  ctx.fillStyle = "#e2d4b8";
  ctx.fillRect(6, -125, 3, 1.5);
  ctx.strokeStyle = "rgba(83, 49, 38, .7)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(7, -116);
  ctx.lineTo(12, -115);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(1, -108);
  ctx.lineTo(7, -107);
  ctx.stroke();

  if (!isPlayer) {
    ctx.fillStyle = enemyStyle.shadow;
    ctx.beginPath();
    ctx.moveTo(-14, -119);
    ctx.quadraticCurveTo(0, -124, 17, -118);
    ctx.lineTo(13, -107);
    ctx.quadraticCurveTo(0, -101, -11, -109);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = enemyStyle.accent;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-7, -111);
    ctx.lineTo(-2, -114);
    ctx.moveTo(2, -114);
    ctx.lineTo(7, -111);
    ctx.stroke();
  }

  ctx.fillStyle = cloth.shadow;
  ctx.beginPath();
  ctx.moveTo(-17, -129);
  ctx.quadraticCurveTo(-15, -149, 2, -149);
  ctx.quadraticCurveTo(19, -149, 19, -133);
  ctx.lineTo(11, -139);
  ctx.lineTo(1, -135);
  ctx.lineTo(-9, -140);
  ctx.lineTo(-15, -132);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.moveTo(-16, -137);
  ctx.quadraticCurveTo(0, -132, 18, -139);
  ctx.lineTo(17, -133);
  ctx.quadraticCurveTo(1, -127, -16, -132);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = isPlayer ? "#e1cda8" : "#e2b070";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-10, -133);
  ctx.lineTo(-6, -129);
  ctx.moveTo(0, -132);
  ctx.lineTo(4, -128);
  ctx.moveTo(10, -133);
  ctx.lineTo(13, -130);
  ctx.stroke();

  if (!isPlayer && level % 5 === 0) {
    ctx.fillStyle = "#252426";
    ctx.beginPath();
    ctx.moveTo(-16, -138);
    ctx.lineTo(-23, -153);
    ctx.lineTo(-5, -145);
    ctx.lineTo(3, -149);
    ctx.lineTo(19, -156);
    ctx.lineTo(16, -136);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = enemyStyle.accent;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = enemyStyle.accent;
    ctx.fillRect(-3, -149, 7, 4);
  }

  ctx.fillStyle = "#262526";
  ctx.beginPath();
  ctx.ellipse(-3, -93, 25, 7, -.08, Math.PI, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#7a7065";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(-3, -93, 25, 7, -.08, Math.PI, Math.PI * 2);
  ctx.stroke();

  if (f.block) {
    ctx.strokeStyle = "rgba(214, 173, 99, .9)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(48, -96, 39, -1.18, 1.15);
    ctx.stroke();
  }

  if (f.hitFlash > 0) {
    ctx.globalCompositeOperation = "screen";
    ctx.fillStyle = "rgba(255, 227, 194, .35)";
    ctx.beginPath();
    ctx.ellipse(0, -80, 41, 66, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";
}

function draw() {
  ctx.save();
  if (shake) ctx.translate((Math.random() - .5) * shake, (Math.random() - .5) * shake);
  ctx.drawImage(backgroundCanvas, 0, 0);
  drawFighter(player, true);
  drawFighter(enemy, false);

  particles.forEach(p => {
    ctx.fillStyle = p.color;
    ctx.globalAlpha = clamp(p.life / 30, 0, 1);
    ctx.fillRect(p.x, p.y, p.size, p.size);
  });
  ctx.globalAlpha = 1;

  ctx.restore();
}

function loop(time) {
  frameRequest = null;
  if (document.hidden) return;
  const delta = Math.min(time - lastTime, 32);
  lastTime = time;
  update(delta);
  draw();
  if (state === "fight") frameRequest = requestAnimationFrame(loop);
}

function wakeGame() {
  if (frameRequest === null && !document.hidden) {
    lastTime = performance.now();
    frameRequest = requestAnimationFrame(loop);
  }
}

document.addEventListener("visibilitychange", () => {
  if (!document.hidden && state === "fight") wakeGame();
});

window.addEventListener("keydown", e => {
  if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code)) e.preventDefault();
  keys[e.code] = true;
  if (e.code === "Escape" && state === "fight") {
    state = "paused";
    document.body.dataset.gameState = state;
    ui.pauseScreen.classList.remove("hidden");
  } else if (e.code === "Escape" && state === "paused") {
    state = "fight";
    document.body.dataset.gameState = state;
    ui.pauseScreen.classList.add("hidden");
    wakeGame();
  }
});
window.addEventListener("keyup", e => { keys[e.code] = false; });

document.getElementById("startButton").addEventListener("click", () => {
  initializeAudio();
  playSound("start");
  resetLevel();
  wakeGame();
});
document.getElementById("resumeButton").addEventListener("click", () => {
  state = "fight";
  document.body.dataset.gameState = state;
  ui.pauseScreen.classList.add("hidden");
  wakeGame();
});
document.getElementById("restartButton").addEventListener("click", () => {
  resetLevel();
  wakeGame();
});
ui.nextLevelButton.addEventListener("click", () => {
  level = level >= 20 ? 1 : level + 1;
  resetLevel();
  wakeGame();
});
ui.retryButton.addEventListener("click", () => {
  resetLevel();
  wakeGame();
});
document.getElementById("soundButton").addEventListener("click", e => {
  soundEnabled = !soundEnabled;
  e.currentTarget.classList.toggle("muted", !soundEnabled);
  e.currentTarget.textContent = soundEnabled ? "♪" : "×";
  e.currentTarget.setAttribute("aria-pressed", String(soundEnabled));
  e.currentTarget.setAttribute("aria-label", soundEnabled ? "Turn sound off" : "Turn sound on");
  e.currentTarget.title = soundEnabled ? "Sound on" : "Sound off";
  if (soundEnabled) {
    initializeAudio();
    playSound("start");
  }
});

ui.pcModeButton.addEventListener("click", () => setControlMode("pc"));
ui.mobileModeButton.addEventListener("click", () => setControlMode("mobile"));

function moveJoystick(event) {
  if (event.pointerId !== joystick.pointerId) return;
  const rect = ui.joystick.getBoundingClientRect();
  const dx = event.clientX - (rect.left + rect.width / 2);
  const dy = event.clientY - (rect.top + rect.height / 2);
  const distance = Math.hypot(dx, dy);
  const radius = rect.width * .32;
  const strength = distance === 0 ? 0 : Math.min(1, distance / radius);
  joystick.x = distance === 0 ? 0 : dx / distance * strength;
  joystick.y = distance === 0 ? 0 : dy / distance * strength;
  const offset = (rect.width - ui.joystickKnob.offsetWidth) / 2;
  ui.joystickKnob.style.transform = `translate(calc(-50% + ${joystick.x * offset}px), calc(-50% + ${joystick.y * offset}px))`;
}

function resetJoystick() {
  joystick.pointerId = null;
  joystick.x = 0;
  joystick.y = 0;
  if (ui.joystickKnob) ui.joystickKnob.style.transform = "translate(-50%, -50%)";
}

ui.joystick.addEventListener("pointerdown", event => {
  event.preventDefault();
  joystick.pointerId = event.pointerId;
  ui.joystick.setPointerCapture(event.pointerId);
  moveJoystick(event);
});
ui.joystick.addEventListener("pointermove", moveJoystick);
ui.joystick.addEventListener("pointerup", resetJoystick);
ui.joystick.addEventListener("pointercancel", resetJoystick);

document.querySelectorAll(".mobile-actions button").forEach(button => {
  const code = { punch: "KeyE", kick: "KeyR" }[button.dataset.control];
  button.addEventListener("pointerdown", event => {
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    keys[code] = true;
  });
  button.addEventListener("pointerup", () => { keys[code] = false; });
  button.addEventListener("pointercancel", () => { keys[code] = false; });
});

updateHealth();
draw();
