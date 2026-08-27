"use strict";

/* =============================================================================
   DELTA RUN — game.js
   Original vertical river shooter. One file, no libraries.

   File structure
   --------------
   1. CONFIG        Tuning values (speeds, river shape, player size).
   2. Seeded RNG    Deterministic random numbers from a seed.
   3. Input         Keyboard state (arrows + WASD).
   4. River         Waypoints, interpolation, collision tests.
   5. Player        Position, movement, drawing.
   6. Game state    Start, crash, restart.
   7. Update        Move camera and player each frame.
   8. Draw          River, aircraft, crash overlay, debug HUD.
   9. Loop / boot   requestAnimationFrame, resize, startup.

   Where to tweak feel
   -------------------
   Change values in CONFIG below. You do not need to hunt through the file.
   Scroll speeds, river width, island chance, and player speed all live there.
   ============================================================================= */

const CONFIG = {
  WIDTH: 480,
  HEIGHT: 720,

  // Camera / scroll (pixels per second). Up speeds up, Down slows down.
  SCROLL_BASE: 150,
  SCROLL_FAST: 260,
  SCROLL_SLOW: 70,

  // Player
  PLAYER_SPEED: 220,
  PLAYER_SCREEN_Y: 600,
  PLAYER_HIT_W: 16,
  PLAYER_HIT_H: 20,

  // River shape. Width is a fraction of the screen.
  RIVER_MIN_WIDTH: 0.30,
  RIVER_MAX_WIDTH: 0.80,
  BANK_MARGIN: 10,
  WAYPOINT_SPACING: 130,
  CENTER_WANDER: 78,
  WIDTH_WANDER: 70,
  ISLAND_CHANCE: 0.28,
  ISLAND_CONTINUE: 0.62,
  ISLAND_MIN_W: 32,
  ISLAND_MAX_W: 88,
  ISLAND_WATER_GAP: 28,

  // Drawing
  WATER_STRIPE: 10,
};

const COLORS = {
  waterA: "#1a4d62",
  waterB: "#1e5870",
  bankOuter: "#1a2c12",
  bankInner: "#2c4a1c",
  shore: "#6a5430",
  island: "#334f1e",
  islandShore: "#5a4a28",
  playerBody: "#e6c84a",
  playerWing: "#c9a428",
  playerCockpit: "#1e2a22",
  playerOutline: "#3a2e10",
  overlay: "rgba(8, 10, 8, 0.62)",
  text: "#f2efe4",
  debug: "#c8f0a8",
};

// -----------------------------------------------------------------------------
// 2. Seeded RNG
// -----------------------------------------------------------------------------

function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mixSeed(seed, index) {
  return (Math.imul(seed ^ 0x9e3779b9, 374761393) + Math.imul(index, 668265263)) >>> 0;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

// -----------------------------------------------------------------------------
// 3. Input
// -----------------------------------------------------------------------------

const keys = {
  left: false,
  right: false,
  up: false,
  down: false,
};

function isSteerLeft(key) {
  return key === "ArrowLeft" || key === "a" || key === "A";
}

function isSteerRight(key) {
  return key === "ArrowRight" || key === "d" || key === "D";
}

function isSpeedUp(key) {
  return key === "ArrowUp" || key === "w" || key === "W";
}

function isSlowDown(key) {
  return key === "ArrowDown" || key === "s" || key === "S";
}

function bindInput() {
  window.addEventListener("keydown", function (event) {
    const block = [
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      " ",
      "Spacebar",
    ];
    if (block.indexOf(event.key) !== -1) {
      event.preventDefault();
    }

    if (isSteerLeft(event.key)) keys.left = true;
    if (isSteerRight(event.key)) keys.right = true;
    if (isSpeedUp(event.key)) keys.up = true;
    if (isSlowDown(event.key)) keys.down = true;

    if (event.key === "f" || event.key === "F") {
      game.debug = !game.debug;
    }

    if (event.key === "Enter" && game.state === "crashed") {
      startRun(true);
    }
  });

  window.addEventListener("keyup", function (event) {
    if (isSteerLeft(event.key)) keys.left = false;
    if (isSteerRight(event.key)) keys.right = false;
    if (isSpeedUp(event.key)) keys.up = false;
    if (isSlowDown(event.key)) keys.down = false;
  });

  window.addEventListener("blur", function () {
    keys.left = keys.right = keys.up = keys.down = false;
  });
}

// -----------------------------------------------------------------------------
// 4. River
// -----------------------------------------------------------------------------

const waypoints = new Map();

function clearRiver() {
  waypoints.clear();
}

function generateWaypoint(index) {
  const rng = makeRng(mixSeed(game.seed, index));
  const minW = CONFIG.WIDTH * CONFIG.RIVER_MIN_WIDTH;
  const maxW = CONFIG.WIDTH * CONFIG.RIVER_MAX_WIDTH;

  if (index <= 1) {
    return {
      center: CONFIG.WIDTH / 2,
      width: CONFIG.WIDTH * 0.62,
      islandW: 0,
      islandOff: 0,
    };
  }

  const prev = getWaypoint(index - 1);
  let width = prev.width + (rng() * 2 - 1) * CONFIG.WIDTH_WANDER;
  width = clamp(width, minW, maxW);

  let center = prev.center + (rng() * 2 - 1) * CONFIG.CENTER_WANDER;
  const half = width / 2;
  const lo = half + CONFIG.BANK_MARGIN;
  const hi = CONFIG.WIDTH - half - CONFIG.BANK_MARGIN;
  center = clamp(center, lo, hi);

  let islandW = 0;
  let islandOff = 0;
  const roomForIsland = width - CONFIG.ISLAND_WATER_GAP * 2;
  const keepGoing = prev.islandW > 0 && rng() < CONFIG.ISLAND_CONTINUE;
  const startNew = prev.islandW === 0 && rng() < CONFIG.ISLAND_CHANCE;

  if ((keepGoing || startNew) && roomForIsland >= CONFIG.ISLAND_MIN_W) {
    if (keepGoing) {
      islandW = prev.islandW + (rng() * 2 - 1) * 18;
    } else {
      islandW = CONFIG.ISLAND_MIN_W + rng() * (CONFIG.ISLAND_MAX_W - CONFIG.ISLAND_MIN_W);
    }
    islandW = clamp(islandW, CONFIG.ISLAND_MIN_W, Math.min(CONFIG.ISLAND_MAX_W, roomForIsland));
    const maxOff = (width - islandW) / 2 - CONFIG.ISLAND_WATER_GAP;
    islandOff = maxOff > 0 ? (rng() * 2 - 1) * maxOff : 0;
  }

  return { center: center, width: width, islandW: islandW, islandOff: islandOff };
}

function getWaypoint(index) {
  if (index < 0) index = 0;
  if (waypoints.has(index)) return waypoints.get(index);

  let start = index;
  while (start > 0 && !waypoints.has(start - 1)) {
    start -= 1;
  }
  for (let i = start; i <= index; i += 1) {
    if (!waypoints.has(i)) {
      waypoints.set(i, generateWaypoint(i));
    }
  }
  return waypoints.get(index);
}

function getSlice(worldY) {
  if (worldY < 0) worldY = 0;
  const spacing = CONFIG.WAYPOINT_SPACING;
  const t = worldY / spacing;
  const i = Math.floor(t);
  const f = smoothstep(t - i);
  const a = getWaypoint(i);
  const b = getWaypoint(i + 1);

  const center = lerp(a.center, b.center, f);
  const width = lerp(a.width, b.width, f);
  const islandW = lerp(a.islandW, b.islandW, f);
  const islandOff = lerp(a.islandOff, b.islandOff, f);

  const left = center - width / 2;
  const right = center + width / 2;
  const hasIsland = islandW > 14;
  const islandCenter = center + islandOff;

  return {
    left: left,
    right: right,
    hasIsland: hasIsland,
    islandLeft: hasIsland ? islandCenter - islandW / 2 : 0,
    islandRight: hasIsland ? islandCenter + islandW / 2 : 0,
  };
}

function isLandAt(x, worldY) {
  const slice = getSlice(worldY);
  if (x < slice.left || x > slice.right) return true;
  if (slice.hasIsland && x > slice.islandLeft && x < slice.islandRight) return true;
  return false;
}

function playerHitsLand() {
  const hw = CONFIG.PLAYER_HIT_W / 2;
  const hh = CONFIG.PLAYER_HIT_H / 2;
  const worldY = screenToWorldY(CONFIG.PLAYER_SCREEN_Y);
  const samples = [
    [player.x, worldY],
    [player.x - hw, worldY - hh],
    [player.x + hw, worldY - hh],
    [player.x - hw, worldY + hh],
    [player.x + hw, worldY + hh],
  ];
  for (let i = 0; i < samples.length; i += 1) {
    if (isLandAt(samples[i][0], samples[i][1])) return true;
  }
  return false;
}

function screenToWorldY(screenY) {
  return game.cameraY + (CONFIG.HEIGHT - screenY);
}

function worldToScreenY(worldY) {
  return CONFIG.HEIGHT - (worldY - game.cameraY);
}

function pruneWaypoints() {
  const keepFrom = Math.floor(game.cameraY / CONFIG.WAYPOINT_SPACING) - 4;
  waypoints.forEach(function (_value, key) {
    if (key < keepFrom) waypoints.delete(key);
  });
}

// -----------------------------------------------------------------------------
// 5. Player
// -----------------------------------------------------------------------------

const player = {
  x: CONFIG.WIDTH / 2,
};

function resetPlayer() {
  const spawnWorldY = screenToWorldY(CONFIG.PLAYER_SCREEN_Y);
  const slice = getSlice(Math.max(spawnWorldY, 0));
  player.x = (slice.left + slice.right) / 2;
}

function movePlayer(dt) {
  let dir = 0;
  if (keys.left) dir -= 1;
  if (keys.right) dir += 1;
  player.x += dir * CONFIG.PLAYER_SPEED * dt;
  player.x = clamp(player.x, 8, CONFIG.WIDTH - 8);
}

function currentScrollSpeed() {
  if (keys.up && !keys.down) return CONFIG.SCROLL_FAST;
  if (keys.down && !keys.up) return CONFIG.SCROLL_SLOW;
  return CONFIG.SCROLL_BASE;
}

function drawPlayer(ctx) {
  const x = player.x;
  const y = CONFIG.PLAYER_SCREEN_Y;
  const tilt = ((keys.left ? -1 : 0) + (keys.right ? 1 : 0)) * 3;

  ctx.fillStyle = COLORS.playerWing;
  ctx.beginPath();
  ctx.moveTo(x - 18 + tilt, y + 8);
  ctx.lineTo(x - 3, y - 2);
  ctx.lineTo(x - 3, y + 10);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(x + 18 + tilt, y + 8);
  ctx.lineTo(x + 3, y - 2);
  ctx.lineTo(x + 3, y + 10);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = COLORS.playerBody;
  ctx.fillRect(x - 4, y - 14, 8, 28);
  ctx.beginPath();
  ctx.moveTo(x, y - 18);
  ctx.lineTo(x + 6, y + 6);
  ctx.lineTo(x + 4, y + 16);
  ctx.lineTo(x - 4, y + 16);
  ctx.lineTo(x - 6, y + 6);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = COLORS.playerOutline;
  ctx.fillRect(x - 7, y + 12, 14, 3);

  ctx.fillStyle = COLORS.playerCockpit;
  ctx.beginPath();
  ctx.moveTo(x, y - 10);
  ctx.lineTo(x + 3, y + 1);
  ctx.lineTo(x - 3, y + 1);
  ctx.closePath();
  ctx.fill();
}

// -----------------------------------------------------------------------------
// 6. Game state
// -----------------------------------------------------------------------------

const game = {
  state: "playing",
  seed: 1,
  cameraY: 0,
  debug: false,
  fps: 0,
  fpsAccum: 0,
  fpsFrames: 0,
};

function newSeed() {
  return (Math.floor(Math.random() * 0xffffffff) || 1) >>> 0;
}

function startRun(freshSeed) {
  if (freshSeed) game.seed = newSeed();
  clearRiver();
  game.state = "playing";
  game.cameraY = 0;
  resetPlayer();
}

function crash() {
  game.state = "crashed";
  keys.left = keys.right = keys.up = keys.down = false;
}

// -----------------------------------------------------------------------------
// 7. Update
// -----------------------------------------------------------------------------

function update(dt) {
  if (game.state !== "playing") return;

  game.cameraY += currentScrollSpeed() * dt;
  movePlayer(dt);

  if (playerHitsLand()) {
    crash();
  }

  pruneWaypoints();
}

function updateFps(dt) {
  game.fpsAccum += dt;
  game.fpsFrames += 1;
  if (game.fpsAccum >= 0.4) {
    game.fps = Math.round(game.fpsFrames / game.fpsAccum);
    game.fpsAccum = 0;
    game.fpsFrames = 0;
  }
}

// -----------------------------------------------------------------------------
// 8. Draw
// -----------------------------------------------------------------------------

function drawRiver(ctx) {
  for (let sy = 0; sy < CONFIG.HEIGHT; sy += 1) {
    const worldY = screenToWorldY(sy);
    const slice = getSlice(worldY);
    const stripe = Math.floor(worldY / CONFIG.WATER_STRIPE) % 2 === 0;

    ctx.fillStyle = stripe ? COLORS.waterA : COLORS.waterB;
    ctx.fillRect(0, sy, CONFIG.WIDTH, 1);

    ctx.fillStyle = COLORS.bankOuter;
    ctx.fillRect(0, sy, Math.max(0, slice.left), 1);
    ctx.fillRect(slice.right, sy, Math.max(0, CONFIG.WIDTH - slice.right), 1);

    const inner = 10;
    ctx.fillStyle = COLORS.bankInner;
    if (slice.left > 0) {
      ctx.fillRect(Math.max(0, slice.left - inner), sy, Math.min(inner, slice.left), 1);
    }
    if (slice.right < CONFIG.WIDTH) {
      ctx.fillRect(slice.right, sy, Math.min(inner, CONFIG.WIDTH - slice.right), 1);
    }

    ctx.fillStyle = COLORS.shore;
    if (slice.left > 0) ctx.fillRect(slice.left - 3, sy, 3, 1);
    if (slice.right < CONFIG.WIDTH) ctx.fillRect(slice.right, sy, 3, 1);

    if (slice.hasIsland) {
      ctx.fillStyle = COLORS.island;
      ctx.fillRect(slice.islandLeft, sy, slice.islandRight - slice.islandLeft, 1);
      ctx.fillStyle = COLORS.islandShore;
      ctx.fillRect(slice.islandLeft, sy, 3, 1);
      ctx.fillRect(slice.islandRight - 3, sy, 3, 1);
    }
  }
}

function drawCrashOverlay(ctx) {
  ctx.fillStyle = COLORS.overlay;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  ctx.fillStyle = COLORS.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 28px Courier New, monospace";
  ctx.fillText("CRASHED", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 18);
  ctx.font = "16px Courier New, monospace";
  ctx.fillText("press Enter to restart", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 18);
}

function drawDebug(ctx) {
  ctx.fillStyle = COLORS.debug;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "12px Courier New, monospace";
  ctx.fillText("FPS " + game.fps, 8, 8);
  ctx.fillText("SEED " + game.seed, 8, 24);
}

function draw(ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawRiver(ctx);
  drawPlayer(ctx);
  if (game.state === "crashed") drawCrashOverlay(ctx);
  if (game.debug) drawDebug(ctx);
}

// -----------------------------------------------------------------------------
// 9. Loop / boot
// -----------------------------------------------------------------------------

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
ctx.imageSmoothingEnabled = false;

function fitCanvasToWindow() {
  const scale = Math.min(window.innerWidth / CONFIG.WIDTH, window.innerHeight / CONFIG.HEIGHT);
  canvas.style.width = Math.floor(CONFIG.WIDTH * scale) + "px";
  canvas.style.height = Math.floor(CONFIG.HEIGHT * scale) + "px";
}

let lastTime = 0;

function loop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  let dt = (timestamp - lastTime) / 1000;
  lastTime = timestamp;
  if (dt > 0.05) dt = 0.05;

  update(dt);
  updateFps(dt);
  draw(ctx);
  requestAnimationFrame(loop);
}

function boot() {
  bindInput();
  window.addEventListener("resize", fitCanvasToWindow);
  fitCanvasToWindow();
  game.seed = newSeed();
  startRun(false);
  canvas.focus();
  requestAnimationFrame(loop);
}

boot();
