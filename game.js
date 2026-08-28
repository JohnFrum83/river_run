"use strict";

/* =============================================================================
   DELTA RUN — game.js
   Original vertical river shooter. One file, no libraries.

   File structure
   --------------
   1. CONFIG        Tuning values (speeds, river, shots, enemies, fuel, bridges).
   2. Seeded RNG    Deterministic random numbers from a seed.
   3. Input         Keyboard state (arrows + WASD + Space).
   4. River         Waypoints, interpolation, collision tests.
   5. Player        Position, movement, drawing.
   6. Shots         Player projectiles (max two on screen).
   7. Enemies       Boats, helicopters, planes. Spawn in water only.
   8. Depots        Fuel barges: fly over to refill, or shoot for points.
   9. Bridges       One per section; shoot to clear and advance.
  10. Game state    Start, crash, restart, score, fuel, section.
  11. Update        Move everything each frame.
  12. Draw          River, units, HUD, overlays.
  13. Loop / boot   requestAnimationFrame, resize, startup.

   Where to tweak feel
   -------------------
   Change values in CONFIG below. You do not need to hunt through the file.
   Scroll speeds, river width, shot limit, spawn distance, enemy speeds,
   fuel drain, depot refill, section length, and point values all live there.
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
  // Channels around islands stay wide enough to fly without brushing banks.
  RIVER_MIN_WIDTH: 0.60,
  RIVER_MAX_WIDTH: 0.90,
  RIVER_MIN_LATE: 0.50,
  RIVER_MAX_LATE: 0.78,
  RIVER_START_WIDTH: 0.88,
  BANK_MARGIN: 10,
  WAYPOINT_SPACING: 140,
  CENTER_WANDER: 36,
  WIDTH_WANDER: 40,
  ISLAND_CHANCE: 0.14,
  ISLAND_CONTINUE: 0.40,
  ISLAND_MIN_W: 28,
  ISLAND_MAX_W: 52,
  ISLAND_WATER_GAP: 96,

  // Shots
  MAX_SHOTS: 2,
  SHOT_SPEED: 480,
  SHOT_W: 3,
  SHOT_H: 12,

  // Enemies
  MAX_ENEMIES: 6,
  SPAWN_EVERY: 260,
  BOAT_DRIFT: 42,
  HELI_SPEED: 95,
  PLANE_SPEED: 240,
  BOAT_SCORE: 30,
  HELI_SCORE: 60,
  PLANE_SCORE: 100,
  DEPOT_SCORE: 80,

  // Fuel
  FUEL_MAX: 100,
  FUEL_DRAIN: 5.5,
  FUEL_DRAIN_FAST: 8.5,
  FUEL_REFILL: 42,

  // Sections / bridges
  SECTION_LENGTH: 1400,
  BRIDGE_HEIGHT: 22,
  DEPOT_EVERY: 640,
  DEPOT_W: 30,
  DEPOT_H: 16,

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
  shot: "#fff4c2",
  boat: "#c45a2a",
  boatCabin: "#5a2e1c",
  heli: "#6aa08a",
  heliRotor: "#d8e0d0",
  plane: "#d24a4a",
  planeWing: "#f0d0c8",
  depot: "#e0a84a",
  depotDrum: "#c87820",
  bridge: "#8a8680",
  bridgeRail: "#4a4844",
  bridgeRoad: "#d2c878",
  fuelOk: "#7cc46a",
  fuelLow: "#e0c04a",
  fuelEmpty: "#d45444",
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

function boxesOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return Math.abs(ax - bx) * 2 < aw + bw && Math.abs(ay - by) * 2 < ah + bh;
}

function sectionCap() {
  return Math.min(game.section, 10);
}

function riverBoundsForY(worldY) {
  const section = Math.min(10, 1 + Math.floor(Math.max(0, worldY) / CONFIG.SECTION_LENGTH));
  const t = (section - 1) / 9;
  return {
    minW: CONFIG.WIDTH * lerp(CONFIG.RIVER_MIN_WIDTH, CONFIG.RIVER_MIN_LATE, t),
    maxW: CONFIG.WIDTH * lerp(CONFIG.RIVER_MAX_WIDTH, CONFIG.RIVER_MAX_LATE, t),
  };
}

function spawnInterval() {
  return Math.max(140, CONFIG.SPAWN_EVERY - (sectionCap() - 1) * 14);
}

function planeSpeedNow() {
  return CONFIG.PLANE_SPEED + (sectionCap() - 1) * 16;
}

function maxEnemiesNow() {
  return Math.min(10, CONFIG.MAX_ENEMIES + Math.floor((sectionCap() - 1) / 2));
}

function currentBridgeY() {
  return game.section * CONFIG.SECTION_LENGTH;
}

function isBridgeZoneIndex(index) {
  const y = index * CONFIG.WAYPOINT_SPACING;
  const nearest = Math.round(y / CONFIG.SECTION_LENGTH) * CONFIG.SECTION_LENGTH;
  if (nearest < CONFIG.SECTION_LENGTH) return false;
  return Math.abs(y - nearest) < 110;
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

function isFire(key) {
  return key === " " || key === "Spacebar";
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

    if (isFire(event.key) && !event.repeat) {
      tryFire();
    }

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
  const bounds = riverBoundsForY(index * CONFIG.WAYPOINT_SPACING);
  const minW = bounds.minW;
  const maxW = bounds.maxW;

  if (index <= 1) {
    return {
      center: CONFIG.WIDTH / 2,
      width: CONFIG.WIDTH * CONFIG.RIVER_START_WIDTH,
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
  const keepGoing = prev.islandW > 0 && rng() < CONFIG.ISLAND_CONTINUE && !isBridgeZoneIndex(index);
  const startNew =
    prev.islandW === 0 &&
    rng() < CONFIG.ISLAND_CHANCE &&
    !isBridgeZoneIndex(index) &&
    width > CONFIG.WIDTH * 0.72;

  if ((keepGoing || startNew) && roomForIsland >= CONFIG.ISLAND_MIN_W) {
    if (keepGoing) {
      islandW = prev.islandW + (rng() * 2 - 1) * 10;
    } else {
      islandW = CONFIG.ISLAND_MIN_W + rng() * (CONFIG.ISLAND_MAX_W - CONFIG.ISLAND_MIN_W);
    }
    islandW = clamp(islandW, CONFIG.ISLAND_MIN_W, Math.min(CONFIG.ISLAND_MAX_W, roomForIsland));
    const maxOff = (width - islandW) / 2 - CONFIG.ISLAND_WATER_GAP;
    islandOff = maxOff > 0 ? (rng() * 2 - 1) * maxOff * 0.25 : 0;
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
  const hasIsland = islandW > 22;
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

function isWaterX(x, worldY, pad) {
  return !isLandAt(x - pad, worldY) && !isLandAt(x + pad, worldY) && !isLandAt(x, worldY);
}

function pickWaterX(worldY, pad, rng) {
  const slice = getSlice(worldY);
  const gaps = [];

  function addGap(from, to) {
    if (to - from > pad * 2 + 8) {
      gaps.push([from + pad + 4, to - pad - 4]);
    }
  }

  if (slice.hasIsland) {
    addGap(slice.left, slice.islandLeft);
    addGap(slice.islandRight, slice.right);
  } else {
    addGap(slice.left, slice.right);
  }

  if (!gaps.length) return null;
  const gap = gaps[Math.floor(rng() * gaps.length)];
  return lerp(gap[0], gap[1], rng());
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

function playerWorldY() {
  return screenToWorldY(CONFIG.PLAYER_SCREEN_Y);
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
// 6. Shots
// -----------------------------------------------------------------------------

const shots = [];

function clearShots() {
  shots.length = 0;
}

function tryFire() {
  if (game.state !== "playing") return;
  if (shots.length >= CONFIG.MAX_SHOTS) return;
  shots.push({
    x: player.x,
    worldY: playerWorldY() + 22,
  });
}

function updateShots(dt) {
  for (let i = shots.length - 1; i >= 0; i -= 1) {
    shots[i].worldY += CONFIG.SHOT_SPEED * dt;
    const screenY = worldToScreenY(shots[i].worldY);
    if (screenY < -16) {
      shots.splice(i, 1);
    }
  }
}

function drawShots(ctx) {
  ctx.fillStyle = COLORS.shot;
  for (let i = 0; i < shots.length; i += 1) {
    const shot = shots[i];
    const y = worldToScreenY(shot.worldY);
    ctx.fillRect(shot.x - CONFIG.SHOT_W / 2, y - CONFIG.SHOT_H, CONFIG.SHOT_W, CONFIG.SHOT_H);
  }
}

// -----------------------------------------------------------------------------
// 7. Enemies
// -----------------------------------------------------------------------------

const enemies = [];

function clearEnemies() {
  enemies.length = 0;
}

function enemySize(type) {
  if (type === "boat") return { w: 22, h: 12 };
  if (type === "heli") return { w: 18, h: 16 };
  return { w: 26, h: 10 };
}

function enemyScore(type) {
  if (type === "boat") return CONFIG.BOAT_SCORE;
  if (type === "heli") return CONFIG.HELI_SCORE;
  return CONFIG.PLANE_SCORE;
}

function spawnEnemy() {
  if (enemies.length >= maxEnemiesNow()) return;
  if (Math.abs(game.cameraY + CONFIG.HEIGHT - 48 - currentBridgeY()) < 70) return;

  game.spawnIndex += 1;
  const rng = makeRng(mixSeed(game.seed, 900000 + game.spawnIndex));
  const roll = rng();
  let type = "boat";
  if (roll > 0.72) type = "plane";
  else if (roll > 0.4) type = "heli";

  const size = enemySize(type);
  let worldY = game.cameraY + CONFIG.HEIGHT - 48;
  let x = null;
  for (let n = 0; n < 10 && x === null; n += 1) {
    x = pickWaterX(worldY + n * 20, size.w / 2, rng);
    if (x !== null) worldY = worldY + n * 20;
  }
  if (x === null) return;

  let vx = 0;
  if (type === "boat") vx = (rng() < 0.5 ? -1 : 1) * CONFIG.BOAT_DRIFT;
  if (type === "heli") vx = (rng() < 0.5 ? -1 : 1) * CONFIG.HELI_SPEED;
  if (type === "plane") {
    const slice = getSlice(worldY);
    const mid = (slice.left + slice.right) / 2;
    vx = (x < mid ? 1 : -1) * planeSpeedNow();
  }

  enemies.push({
    type: type,
    x: x,
    worldY: worldY,
    vx: vx,
    w: size.w,
    h: size.h,
  });
}

function moveOnWater(enemy, dt) {
  const nextX = enemy.x + enemy.vx * dt;
  if (isWaterX(nextX, enemy.worldY, enemy.w / 2)) {
    enemy.x = nextX;
    return true;
  }
  return false;
}

function updateEnemies(dt) {
  if (game.cameraY - game.lastSpawnAt >= spawnInterval()) {
    game.lastSpawnAt = game.cameraY;
    spawnEnemy();
  }

  for (let i = enemies.length - 1; i >= 0; i -= 1) {
    const enemy = enemies[i];

    if (enemy.type === "plane") {
      if (!moveOnWater(enemy, dt)) {
        enemies.splice(i, 1);
        continue;
      }
    } else {
      if (!moveOnWater(enemy, dt)) {
        enemy.vx *= -1;
        moveOnWater(enemy, dt);
      }
    }

    const screenY = worldToScreenY(enemy.worldY);
    if (screenY > CONFIG.HEIGHT + 40) {
      enemies.splice(i, 1);
    }
  }
}

function resolveHits() {
  for (let s = shots.length - 1; s >= 0; s -= 1) {
    const shot = shots[s];
    let used = false;

    if (Math.abs(shot.worldY - currentBridgeY()) < CONFIG.BRIDGE_HEIGHT / 2 + 8) {
      const slice = getSlice(currentBridgeY());
      if (shot.x > slice.left && shot.x < slice.right) {
        destroyBridge();
        shots.splice(s, 1);
        continue;
      }
    }

    for (let d = depots.length - 1; d >= 0; d -= 1) {
      const depot = depots[d];
      if (
        boxesOverlap(
          shot.x,
          shot.worldY,
          CONFIG.SHOT_W,
          CONFIG.SHOT_H,
          depot.x,
          depot.worldY,
          depot.w,
          depot.h
        )
      ) {
        addScore(CONFIG.DEPOT_SCORE);
        depots.splice(d, 1);
        shots.splice(s, 1);
        used = true;
        break;
      }
    }
    if (used) continue;

    for (let e = enemies.length - 1; e >= 0; e -= 1) {
      const enemy = enemies[e];
      if (
        boxesOverlap(
          shot.x,
          shot.worldY,
          CONFIG.SHOT_W,
          CONFIG.SHOT_H,
          enemy.x,
          enemy.worldY,
          enemy.w,
          enemy.h
        )
      ) {
        addScore(enemyScore(enemy.type));
        enemies.splice(e, 1);
        shots.splice(s, 1);
        break;
      }
    }
  }
}

function playerHitsEnemy() {
  const py = playerWorldY();
  for (let i = 0; i < enemies.length; i += 1) {
    const enemy = enemies[i];
    if (
      boxesOverlap(
        player.x,
        py,
        CONFIG.PLAYER_HIT_W,
        CONFIG.PLAYER_HIT_H,
        enemy.x,
        enemy.worldY,
        enemy.w,
        enemy.h
      )
    ) {
      return true;
    }
  }
  return false;
}

function drawBoat(ctx, x, y) {
  ctx.fillStyle = COLORS.boat;
  ctx.beginPath();
  ctx.moveTo(x - 11, y + 5);
  ctx.lineTo(x - 8, y - 5);
  ctx.lineTo(x + 8, y - 5);
  ctx.lineTo(x + 11, y + 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = COLORS.boatCabin;
  ctx.fillRect(x - 4, y - 3, 8, 6);
}

function drawHeli(ctx, x, y) {
  const spin = game.time * 14;
  ctx.strokeStyle = COLORS.heliRotor;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x - Math.cos(spin) * 12, y - 8 - Math.sin(spin) * 3);
  ctx.lineTo(x + Math.cos(spin) * 12, y - 8 + Math.sin(spin) * 3);
  ctx.stroke();
  ctx.lineWidth = 1;

  ctx.fillStyle = COLORS.heli;
  ctx.beginPath();
  ctx.arc(x, y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(x + 8, y - 2, 8, 3);
  ctx.fillRect(x - 8, y + 5, 16, 2);
}

function drawFoePlane(ctx, x, y, vx) {
  const dir = vx < 0 ? -1 : 1;
  ctx.fillStyle = COLORS.planeWing;
  ctx.fillRect(x - 12, y - 2, 24, 4);
  ctx.fillStyle = COLORS.plane;
  ctx.beginPath();
  ctx.moveTo(x + dir * 14, y);
  ctx.lineTo(x - dir * 10, y - 5);
  ctx.lineTo(x - dir * 10, y + 5);
  ctx.closePath();
  ctx.fill();
}

function drawEnemies(ctx) {
  for (let i = 0; i < enemies.length; i += 1) {
    const enemy = enemies[i];
    const y = worldToScreenY(enemy.worldY);
    if (y < -30 || y > CONFIG.HEIGHT + 30) continue;
    if (enemy.type === "boat") drawBoat(ctx, enemy.x, y);
    else if (enemy.type === "heli") drawHeli(ctx, enemy.x, y);
    else drawFoePlane(ctx, enemy.x, y, enemy.vx);
  }
}

// -----------------------------------------------------------------------------
// 8. Depots
// -----------------------------------------------------------------------------

const depots = [];

function clearDepots() {
  depots.length = 0;
}

function spawnDepot() {
  game.depotIndex += 1;
  const rng = makeRng(mixSeed(game.seed, 700000 + game.depotIndex));
  let worldY = game.cameraY + CONFIG.HEIGHT - 64;
  if (Math.abs(worldY - currentBridgeY()) < 90) worldY += 120;
  const x = pickWaterX(worldY, CONFIG.DEPOT_W / 2, rng);
  if (x === null) return;
  depots.push({
    x: x,
    worldY: worldY,
    w: CONFIG.DEPOT_W,
    h: CONFIG.DEPOT_H,
  });
}

function updateDepots(dt) {
  if (game.cameraY - game.lastDepotAt >= CONFIG.DEPOT_EVERY) {
    game.lastDepotAt = game.cameraY;
    spawnDepot();
  }

  const py = playerWorldY();
  for (let i = depots.length - 1; i >= 0; i -= 1) {
    const depot = depots[i];
    if (
      boxesOverlap(
        player.x,
        py,
        CONFIG.PLAYER_HIT_W,
        CONFIG.PLAYER_HIT_H,
        depot.x,
        depot.worldY,
        depot.w,
        depot.h
      )
    ) {
      game.fuel = Math.min(CONFIG.FUEL_MAX, game.fuel + CONFIG.FUEL_REFILL * dt);
    }
    if (worldToScreenY(depot.worldY) > CONFIG.HEIGHT + 40) {
      depots.splice(i, 1);
    }
  }
}

function drawDepot(ctx, x, y) {
  ctx.fillStyle = COLORS.depot;
  ctx.fillRect(x - 15, y - 7, 30, 14);
  ctx.fillStyle = COLORS.depotDrum;
  ctx.fillRect(x - 6, y - 10, 12, 16);
  ctx.fillStyle = COLORS.playerBody;
  ctx.fillRect(x - 2, y - 12, 4, 3);
}

function drawDepots(ctx) {
  for (let i = 0; i < depots.length; i += 1) {
    const depot = depots[i];
    const y = worldToScreenY(depot.worldY);
    if (y < -30 || y > CONFIG.HEIGHT + 30) continue;
    drawDepot(ctx, depot.x, y);
  }
}

// -----------------------------------------------------------------------------
// 9. Bridges
// -----------------------------------------------------------------------------

function playerHitsBridge() {
  const bridgeY = currentBridgeY();
  const py = playerWorldY();
  if (Math.abs(py - bridgeY) > CONFIG.BRIDGE_HEIGHT / 2 + CONFIG.PLAYER_HIT_H / 2) {
    return false;
  }
  const slice = getSlice(bridgeY);
  return player.x > slice.left - 4 && player.x < slice.right + 4;
}

function destroyBridge() {
  game.section += 1;
}

function drawBridge(ctx) {
  const bridgeY = currentBridgeY();
  const y = worldToScreenY(bridgeY);
  if (y < -30 || y > CONFIG.HEIGHT + 30) return;
  const slice = getSlice(bridgeY);
  const left = slice.left;
  const width = slice.right - slice.left;
  const h = CONFIG.BRIDGE_HEIGHT;

  ctx.fillStyle = COLORS.bridgeRail;
  ctx.fillRect(left - 6, y - h / 2 - 3, 8, h + 16);
  ctx.fillRect(left + width - 2, y - h / 2 - 3, 8, h + 16);

  ctx.fillStyle = COLORS.bridge;
  ctx.fillRect(left, y - h / 2, width, h);
  ctx.fillStyle = COLORS.bridgeRoad;
  ctx.fillRect(left, y - 2, width, 4);
  ctx.fillStyle = COLORS.bridgeRail;
  ctx.fillRect(left, y - h / 2, width, 3);
  ctx.fillRect(left, y + h / 2 - 3, width, 3);
}

// -----------------------------------------------------------------------------
// 8. Game state
// -----------------------------------------------------------------------------

const game = {
  state: "playing",
  seed: 1,
  cameraY: 0,
  time: 0,
  score: 0,
  highScore: 0,
  fuel: 100,
  section: 1,
  endReason: "crashed",
  lastSpawnAt: 0,
  spawnIndex: 0,
  lastDepotAt: 0,
  depotIndex: 0,
  debug: false,
  fps: 0,
  fpsAccum: 0,
  fpsFrames: 0,
};

function newSeed() {
  return (Math.floor(Math.random() * 0xffffffff) || 1) >>> 0;
}

function addScore(points) {
  game.score += points;
  if (game.score > game.highScore) game.highScore = game.score;
}

function startRun(freshSeed) {
  if (freshSeed) game.seed = newSeed();
  clearRiver();
  clearShots();
  clearEnemies();
  clearDepots();
  game.state = "playing";
  game.endReason = "crashed";
  game.cameraY = 0;
  game.time = 0;
  game.score = 0;
  game.fuel = CONFIG.FUEL_MAX;
  game.section = 1;
  game.lastSpawnAt = -CONFIG.SPAWN_EVERY + 80;
  game.spawnIndex = 0;
  game.lastDepotAt = -240;
  game.depotIndex = 0;
  resetPlayer();
}

function crash(reason) {
  game.state = "crashed";
  game.endReason = reason || "crashed";
  keys.left = keys.right = keys.up = keys.down = false;
}

// -----------------------------------------------------------------------------
// 9. Update
// -----------------------------------------------------------------------------

function updateFuel(dt) {
  const drain = keys.up && !keys.down ? CONFIG.FUEL_DRAIN_FAST : CONFIG.FUEL_DRAIN;
  game.fuel -= drain * dt;
  if (game.fuel <= 0) {
    game.fuel = 0;
    crash("fuel");
  }
}

function update(dt) {
  if (game.state !== "playing") return;

  game.time += dt;
  game.cameraY += currentScrollSpeed() * dt;
  movePlayer(dt);
  updateShots(dt);
  updateEnemies(dt);
  updateDepots(dt);
  resolveHits();
  updateFuel(dt);

  if (game.state !== "playing") return;

  if (playerHitsLand() || playerHitsEnemy() || playerHitsBridge()) {
    crash("crashed");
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
// 10. Draw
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

function drawHud(ctx) {
  ctx.fillStyle = COLORS.text;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "bold 16px Courier New, monospace";
  ctx.fillText("SCORE " + game.score, 8, 8);
  ctx.font = "14px Courier New, monospace";
  ctx.fillText("HI " + game.highScore, 8, 28);
  ctx.fillText("SECTION " + game.section, 8, 46);
}

function drawFuelGauge(ctx) {
  const x = 40;
  const y = CONFIG.HEIGHT - 22;
  const w = CONFIG.WIDTH - 80;
  const h = 10;
  const frac = game.fuel / CONFIG.FUEL_MAX;

  ctx.fillStyle = "#10140f";
  ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = "#2a3228";
  ctx.fillRect(x, y, w, h);

  if (frac > 0.45) ctx.fillStyle = COLORS.fuelOk;
  else if (frac > 0.22) ctx.fillStyle = COLORS.fuelLow;
  else ctx.fillStyle = COLORS.fuelEmpty;
  ctx.fillRect(x, y, w * frac, h);

  ctx.fillStyle = COLORS.text;
  ctx.font = "11px Courier New, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("FUEL", 8, y + h / 2);
}

function drawCrashOverlay(ctx) {
  ctx.fillStyle = COLORS.overlay;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  ctx.fillStyle = COLORS.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 28px Courier New, monospace";
  const title = game.endReason === "fuel" ? "OUT OF FUEL" : "CRASHED";
  ctx.fillText(title, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 18);
  ctx.font = "16px Courier New, monospace";
  ctx.fillText("press Enter to restart", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 18);
}

function drawDebug(ctx) {
  ctx.fillStyle = COLORS.debug;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "12px Courier New, monospace";
  ctx.fillText("FPS " + game.fps, 8, 66);
  ctx.fillText("SEED " + game.seed, 8, 82);
}

function draw(ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawRiver(ctx);
  drawBridge(ctx);
  drawDepots(ctx);
  drawEnemies(ctx);
  drawShots(ctx);
  drawPlayer(ctx);
  if (game.state === "crashed") drawCrashOverlay(ctx);
  drawHud(ctx);
  drawFuelGauge(ctx);
  if (game.debug) drawDebug(ctx);
}

// -----------------------------------------------------------------------------
// 11. Loop / boot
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
