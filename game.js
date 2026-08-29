"use strict";

/* =============================================================================
   DELTA RUN — game.js
   Original vertical river shooter. One file, no libraries.

   File structure
   --------------
   1. CONFIG        Tuning values (speeds, river, shots, enemies, fuel, lives).
   2. Seeded RNG    Deterministic random numbers from a seed.
   3. Audio         Web Audio SFX + MP3 music player. First key starts audio.
   4. Input         Keyboard + two-thumb touch (steer / fire split on mobile).
   5. River         Waypoints, interpolation, collision tests.
   6. Player        Position, movement, drawing.
   7. Shots         Player projectiles. Hold Space for a stream.
   8. Explosions    Short expanding rings.
   9. Enemies       Boats, helicopters, planes. Spawn in water only.
  10. Depots        Fuel tanks: fly over to refill, or shoot for points.
  11. Bridges       One per section; shoot to clear and advance.
   12. Game state    Title, play, pause, lives, win, game over, high score.
   13. Update        Move everything each frame.
   14. Draw          River, units, HUD, overlays.
   15. Loop / boot   requestAnimationFrame, resize, startup.

   Where to tweak feel
   -------------------
   Change values in CONFIG below. You do not need to hunt through the file.
   Scroll speeds, river width, shot limit, spawn distance, enemy speeds,
   fuel drain, depot refill, section length, and point values all live there.
   ============================================================================= */

const CONFIG = {
  VERSION: "1.0.0",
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
  RIVER_MIN_LATE: 0.48,
  RIVER_MAX_LATE: 0.72,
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

  // Shots. Several on screen so holding Space is a real stream.
  MAX_SHOTS: 8,
  SHOT_SPEED: 620,
  SHOT_W: 5,
  SHOT_H: 16,
  FIRE_COOLDOWN: 0.1,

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
  TANK_SCORE: 150,
  TANK_HP: 2,
  TANK_SPEED: 58,
  TANK_FIRE_EVERY: 1.05,
  TANK_SHOT_SPEED: 240,
  TANK_SHOT_W: 5,
  TANK_SHOT_H: 12,

  // Fuel
  FUEL_MAX: 100,
  FUEL_DRAIN: 2.1,
  FUEL_DRAIN_FAST: 3.2,
  FUEL_REFILL: 42,

  // Sections / bridges. Pinch remaining 0.40 = 60% narrower at the span.
  SECTION_LENGTH: 4200,
  BRIDGE_HEIGHT: 22,
  BRIDGE_PINCH: 0.40,
  BRIDGE_PINCH_DIST: 360,
  DEPOT_EVERY: 400,
  DEPOT_EVERY_LATE: 780,
  DEPOT_W: 48,
  DEPOT_H: 36,
  HUD_BAR_H: 52,

  // Run length and scoring
  SECTIONS_TO_WIN: 10,
  BRIDGE_BONUS: 200,
  BRIDGE_BEAT: 0.85,
  HS_KEY: "deltaRunHighScore",

  // Lives / polish
  LIVES: 3,
  DIE_TIME: 0.55,
  INVULN_TIME: 1.4,
  BLAST_LIFE: 0.38,

  // Music. MP3 files in Music/. M on/off. First key starts playback.
  MUSIC_TRACKS: [
    "Music/River Rush.mp3",
    "Music/River Rush 3.mp3",
  ],
  MUSIC_VOL: 0.35,

  // Touch. Two-thumb mobile controls.
  TOUCH_GAIN: 1.5,
  TOUCH_MAX_SPEED_MULT: 1.8,
  TOUCH_THROTTLE_DEADZONE: 26,
  PAD_H: 180,
  STEER_KEY: "deltaRunSteerRight",

  // Drawing
  TITLE_PROMPT_DELAY: 3,
  WATER_STRIPE: 10,
  SCENERY_SPACING: 190,
  SCENERY_CHANCE: 0.58,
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
  shotGlow: "#ffe060",
  boat: "#c45a2a",
  boatCabin: "#5a2e1c",
  heli: "#6aa08a",
  heliDark: "#4a7864",
  heliRotor: "#d8e0d0",
  heliGlass: "#1e2e28",
  plane: "#d24a4a",
  planeDark: "#9a3434",
  planeWing: "#f0d0c8",
  tankHull: "#6b734c",
  tankTread: "#2c2e24",
  tankTurret: "#4e5538",
  tankShot: "#f0b040",
  depot: "#e0a84a",
  depotDrum: "#c87820",
  depotStripe: "#f0e8d8",
  depotBand: "#c85878",
  depotLabel: "#1e3a5c",
  houseWall: "#e8e0d0",
  houseRoof: "#2a2418",
  houseWindow: "#1a2838",
  houseTree: "#3a6a28",
  houseTrunk: "#4a3820",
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
  return Math.min(game.section, CONFIG.SECTIONS_TO_WIN);
}

function difficultyT() {
  return (sectionCap() - 1) / Math.max(1, CONFIG.SECTIONS_TO_WIN - 1);
}

function riverBoundsForY(worldY) {
  const section = Math.min(
    CONFIG.SECTIONS_TO_WIN,
    1 + Math.floor(Math.max(0, worldY) / CONFIG.SECTION_LENGTH)
  );
  const t = (section - 1) / Math.max(1, CONFIG.SECTIONS_TO_WIN - 1);
  return {
    minW: CONFIG.WIDTH * lerp(CONFIG.RIVER_MIN_WIDTH, CONFIG.RIVER_MIN_LATE, t),
    maxW: CONFIG.WIDTH * lerp(CONFIG.RIVER_MAX_WIDTH, CONFIG.RIVER_MAX_LATE, t),
  };
}

function spawnInterval() {
  return Math.max(100, CONFIG.SPAWN_EVERY - difficultyT() * 160);
}

function depotInterval() {
  return lerp(CONFIG.DEPOT_EVERY, CONFIG.DEPOT_EVERY_LATE, difficultyT());
}

function planeSpeedNow() {
  return CONFIG.PLANE_SPEED + difficultyT() * 180;
}

function maxEnemiesNow() {
  return Math.min(12, CONFIG.MAX_ENEMIES + Math.floor(difficultyT() * 6));
}

function tankSpeedNow() {
  return CONFIG.TANK_SPEED + difficultyT() * 42;
}

function tankFireEveryNow() {
  return Math.max(0.48, CONFIG.TANK_FIRE_EVERY - difficultyT() * 0.5);
}

function tankCountNow() {
  if (sectionCap() >= 7) return 3;
  if (sectionCap() >= 3) return 2;
  return 1;
}

function currentBridgeY() {
  return game.section * CONFIG.SECTION_LENGTH;
}

function isBridgeZoneIndex(index) {
  const y = index * CONFIG.WAYPOINT_SPACING;
  const nearest = Math.round(y / CONFIG.SECTION_LENGTH) * CONFIG.SECTION_LENGTH;
  if (nearest < CONFIG.SECTION_LENGTH) return false;
  return Math.abs(y - nearest) < CONFIG.BRIDGE_PINCH_DIST + 40;
}

function pinchTightness() {
  return lerp(CONFIG.BRIDGE_PINCH, 0.32, difficultyT());
}

function pinchToward(worldY, bridgeY) {
  const ahead = bridgeY - worldY;
  const behind = worldY - bridgeY;
  const dist = CONFIG.BRIDGE_PINCH_DIST;
  const tight = pinchTightness();
  if (ahead >= 0 && ahead <= dist) {
    return lerp(1, tight, smoothstep(1 - ahead / dist));
  }
  if (behind > 0 && behind < 140) {
    return lerp(1, tight, smoothstep(1 - behind / 140));
  }
  return 1;
}

function widthPinch(worldY) {
  let factor = pinchToward(worldY, currentBridgeY());
  if (game.section > 1) {
    const prev = currentBridgeY() - CONFIG.SECTION_LENGTH;
    factor = Math.min(factor, pinchToward(worldY, prev));
  }
  return factor;
}

// -----------------------------------------------------------------------------
// 3. Audio  (silent until the first keypress)
// -----------------------------------------------------------------------------

const audio = {
  ctx: null,
  unlocked: false,
  refuelWait: 0,
  lowWait: 0,
};

const music = {
  track: null,
  trackIndex: 0,
  on: true,
};

function canPlaySound() {
  return audio.unlocked && audio.ctx;
}

function unlockAudio() {
  if (audio.unlocked) {
    syncFileMusic();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audio.ctx = new AC();
  if (audio.ctx.state === "suspended") audio.ctx.resume();
  audio.unlocked = true;
  initFileMusic();
  syncFileMusic();
}

function initFileMusic() {
  if (music.track || !CONFIG.MUSIC_TRACKS.length) return;
  music.track = new Audio();
  music.track.loop = true;
  music.track.preload = "auto";
  loadMusicTrack(0, false);
}

function loadMusicTrack(index, playNow) {
  if (!music.track || !CONFIG.MUSIC_TRACKS.length) return;
  const count = CONFIG.MUSIC_TRACKS.length;
  music.trackIndex = ((index % count) + count) % count;
  music.track.src = CONFIG.MUSIC_TRACKS[music.trackIndex];
  music.track.load();
  if (playNow && music.on && audio.unlocked) {
    music.track.play().catch(function () {});
  }
}

function syncFileMusic() {
  if (!music.track || !audio.unlocked) return;
  music.track.volume = music.on ? CONFIG.MUSIC_VOL : 0;
  if (music.on) {
    if (music.track.paused) music.track.play().catch(function () {});
  } else {
    music.track.pause();
  }
}

function toggleMusic() {
  music.on = !music.on;
  syncFileMusic();
}

function playTone(freq, dur, type, vol, slide, delay) {
  if (!canPlaySound()) return;
  const ctx = audio.ctx;
  const t = ctx.currentTime + (delay || 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

function soundShoot() {
  playTone(1100, 0.08, "square", 0.08, 380);
}

function soundPop() {
  playTone(220, 0.16, "sawtooth", 0.07, 70);
}

function soundBoom() {
  playTone(160, 0.32, "sawtooth", 0.11, 36);
}

function soundRefuel() {
  playTone(520, 0.06, "triangle", 0.04, 760);
}

function soundTankShot() {
  playTone(240, 0.09, "square", 0.05, 110);
}

function soundLowFuel() {
  playTone(196, 0.18, "square", 0.06);
}

function soundClear() {
  playTone(392, 0.12, "square", 0.07);
  playTone(523, 0.14, "square", 0.07, 0, 0.12);
  playTone(784, 0.22, "square", 0.08, 0, 0.26);
}

// -----------------------------------------------------------------------------
// 3. Input
// -----------------------------------------------------------------------------

const keys = {
  left: false,
  right: false,
  up: false,
  down: false,
  fire: false,
};

const isTouchDevice = window.matchMedia("(hover: none) and (pointer: coarse)").matches;

const touchUi = {
  active: isTouchDevice,
  steerRight: true,
};

const touchLayout = {
  scale: 1,
  deckVisible: false,
};

const touchRoles = new Map();

const steer = {
  active: false,
  pending: 0,
};

const padUi = {
  fireFlash: 0,
};

function loadTouchPrefs() {
  try {
    const v = localStorage.getItem(CONFIG.STEER_KEY);
    if (v === "0") touchUi.steerRight = false;
    else if (v === "1") touchUi.steerRight = true;
  } catch (_e) {
    /* ignore */
  }
}

function saveTouchPrefs() {
  try {
    localStorage.setItem(CONFIG.STEER_KEY, touchUi.steerRight ? "1" : "0");
  } catch (_e) {
    /* ignore */
  }
}

function isSteerSide(clientX) {
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  const onRight = clientX >= vw / 2;
  return touchUi.steerRight ? onRight : !onRight;
}

function gamePointFromClient(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const localX = clientX - rect.left;
  const localY = clientY - rect.top;
  return {
    x: (localX / rect.width) * CONFIG.WIDTH,
    y: (localY / rect.height) * CONFIG.HEIGHT,
  };
}

const hudButtons = {
  pause: { x: CONFIG.WIDTH - 60, y: 6, w: 52, h: 52 },
  music: { x: 6, y: 88, w: 52, h: 52 },
};

function hitHudButton(clientX, clientY) {
  if (!touchUi.active) return null;
  const p = gamePointFromClient(clientX, clientY);
  if (
    p.x >= hudButtons.pause.x &&
    p.x <= hudButtons.pause.x + hudButtons.pause.w &&
    p.y >= hudButtons.pause.y &&
    p.y <= hudButtons.pause.y + hudButtons.pause.h
  ) {
    return "pause";
  }
  if (
    p.x >= hudButtons.music.x &&
    p.x <= hudButtons.music.x + hudButtons.music.w &&
    p.y >= hudButtons.music.y &&
    p.y <= hudButtons.music.y + hudButtons.music.h
  ) {
    return "music";
  }
  return null;
}

const swapSidesBtn = { x: CONFIG.WIDTH / 2 - 90, y: 430, w: 180, h: 36 };

function hitSwapSides(clientX, clientY) {
  if (!touchUi.active || game.state !== "title") return false;
  const p = gamePointFromClient(clientX, clientY);
  return (
    p.x >= swapSidesBtn.x &&
    p.x <= swapSidesBtn.x + swapSidesBtn.w &&
    p.y >= swapSidesBtn.y &&
    p.y <= swapSidesBtn.y + swapSidesBtn.h
  );
}

function syncTouchActionKeys() {
  if (!touchUi.active) return;
  let fire = false;
  let up = false;
  let down = false;
  let steerActive = false;

  touchRoles.forEach(function (meta) {
    if (meta.role === "fire") fire = true;
    if (meta.role === "steer") {
      steerActive = true;
      if (meta.throttle > 0) up = true;
      if (meta.throttle < 0) down = true;
    }
  });

  keys.fire = fire;
  keys.up = up;
  keys.down = down;
  steer.active = steerActive;
}

function clearTouchInput() {
  touchRoles.clear();
  steer.active = false;
  steer.pending = 0;
  if (touchUi.active) {
    keys.fire = false;
    keys.up = false;
    keys.down = false;
  }
}

function swallowActiveTouches() {
  touchRoles.forEach(function (meta) {
    meta.role = "swallow";
    meta.throttle = 0;
  });
  steer.pending = 0;
  keys.fire = false;
  keys.up = false;
  keys.down = false;
  steer.active = false;
}

function handleHudTap(name) {
  if (name === "pause") {
    if (game.state === "playing") game.state = "paused";
    else if (game.state === "paused") game.state = "playing";
    return;
  }
  if (name === "music") toggleMusic();
}

function bindTouchControls() {
  const frame = document.getElementById("frame");
  const opts = { passive: false };

  function ensureTouchUi() {
    if (!touchUi.active) {
      touchUi.active = true;
      loadTouchPrefs();
      fitLayout();
    }
  }

  function onTouchStart(event) {
    ensureTouchUi();
    unlockAudio();
    event.preventDefault();

    for (let i = 0; i < event.changedTouches.length; i += 1) {
      const t = event.changedTouches[i];
      if (touchRoles.has(t.identifier)) continue;

      const hud = hitHudButton(t.clientX, t.clientY);
      if (hud) {
        touchRoles.set(t.identifier, { role: "ui", lastX: t.clientX, lastY: t.clientY, anchorY: t.clientY, throttle: 0 });
        handleHudTap(hud);
        continue;
      }

      if (hitSwapSides(t.clientX, t.clientY)) {
        touchUi.steerRight = !touchUi.steerRight;
        saveTouchPrefs();
        touchRoles.set(t.identifier, { role: "ui", lastX: t.clientX, lastY: t.clientY, anchorY: t.clientY, throttle: 0 });
        continue;
      }

      if (game.state === "title" || game.state === "gameover" || game.state === "won") {
        startRun(true);
        touchRoles.set(t.identifier, { role: "swallow", lastX: t.clientX, lastY: t.clientY, anchorY: t.clientY, throttle: 0 });
        continue;
      }

      if (game.state === "paused") {
        game.state = "playing";
        touchRoles.set(t.identifier, { role: "swallow", lastX: t.clientX, lastY: t.clientY, anchorY: t.clientY, throttle: 0 });
        continue;
      }

      if (game.state !== "playing") continue;

      if (isSteerSide(t.clientX)) {
        touchRoles.set(t.identifier, {
          role: "steer",
          lastX: t.clientX,
          lastY: t.clientY,
          anchorY: t.clientY,
          throttle: 0,
        });
      } else {
        touchRoles.set(t.identifier, {
          role: "fire",
          lastX: t.clientX,
          lastY: t.clientY,
          anchorY: t.clientY,
          throttle: 0,
        });
        tryFire();
      }
    }

    syncTouchActionKeys();
  }

  function onTouchMove(event) {
    if (!touchRoles.size) return;
    event.preventDefault();

    const scale = touchLayout.scale || 1;
    const dead = CONFIG.TOUCH_THROTTLE_DEADZONE;

    for (let i = 0; i < event.changedTouches.length; i += 1) {
      const t = event.changedTouches[i];
      const meta = touchRoles.get(t.identifier);
      if (!meta || meta.role !== "steer") continue;

      const dxCss = t.clientX - meta.lastX;
      steer.pending += (dxCss / scale) * CONFIG.TOUCH_GAIN;
      meta.lastX = t.clientX;
      meta.lastY = t.clientY;

      const dyFromAnchor = t.clientY - meta.anchorY;
      if (dyFromAnchor < -dead) {
        meta.throttle = 1;
        meta.anchorY = t.clientY + dead;
      } else if (dyFromAnchor > dead) {
        meta.throttle = -1;
        meta.anchorY = t.clientY - dead;
      } else {
        meta.throttle = 0;
      }
    }

    syncTouchActionKeys();
  }

  function onTouchEnd(event) {
    for (let i = 0; i < event.changedTouches.length; i += 1) {
      const t = event.changedTouches[i];
      if (touchRoles.has(t.identifier)) {
        event.preventDefault();
        touchRoles.delete(t.identifier);
      }
    }
    syncTouchActionKeys();
  }

  frame.addEventListener("touchstart", onTouchStart, opts);
  frame.addEventListener("touchmove", onTouchMove, opts);
  frame.addEventListener("touchend", onTouchEnd, opts);
  frame.addEventListener("touchcancel", onTouchEnd, opts);

  frame.addEventListener("gesturestart", function (event) {
    event.preventDefault();
  });
  frame.addEventListener("dblclick", function (event) {
    event.preventDefault();
  });
}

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

function isFireEvent(event) {
  return event.key === " " || event.key === "Spacebar" || event.code === "Space";
}

function bindInput() {
  window.addEventListener("keydown", function (event) {
    unlockAudio();

    const block = [
      "ArrowUp",
      "ArrowDown",
      "ArrowLeft",
      "ArrowRight",
      " ",
      "Spacebar",
      "Enter",
    ];
    if (block.indexOf(event.key) !== -1 || event.code === "Space") {
      event.preventDefault();
    }

    if (event.key === "m" || event.key === "M") {
      toggleMusic();
      return;
    }

    if (event.key === "p" || event.key === "P") {
      if (game.state === "playing") game.state = "paused";
      else if (game.state === "paused") game.state = "playing";
      return;
    }

    if (event.key === "Enter" && !event.repeat) {
      if (game.state === "title" || game.state === "gameover" || game.state === "won") {
        startRun(true);
      }
      return;
    }

    if (event.key === "f" || event.key === "F") {
      game.debug = !game.debug;
    }

    if (game.state !== "playing") return;

    if (isSteerLeft(event.key)) keys.left = true;
    if (isSteerRight(event.key)) keys.right = true;
    if (isSpeedUp(event.key)) keys.up = true;
    if (isSlowDown(event.key)) keys.down = true;

    if (isFireEvent(event)) {
      keys.fire = true;
      tryFire();
    }
  });

  window.addEventListener("keyup", function (event) {
    if (isSteerLeft(event.key)) keys.left = false;
    if (isSteerRight(event.key)) keys.right = false;
    if (isSpeedUp(event.key)) keys.up = false;
    if (isSlowDown(event.key)) keys.down = false;
    if (isFireEvent(event)) keys.fire = false;
  });

  window.addEventListener("blur", function () {
    keys.left = keys.right = keys.up = keys.down = keys.fire = false;
    clearTouchInput();
  });

  window.addEventListener("click", function () {
    canvas.focus();
    unlockAudio();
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
  const pinch = widthPinch(worldY);
  const width = lerp(a.width, b.width, f) * pinch;
  const islandW = pinch < 0.9 ? 0 : lerp(a.islandW, b.islandW, f);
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
  prevX: CONFIG.WIDTH / 2,
  vx: 0,
};

function resetPlayer() {
  const spawnWorldY = screenToWorldY(CONFIG.PLAYER_SCREEN_Y);
  const slice = getSlice(Math.max(spawnWorldY, 0));
  player.x = (slice.left + slice.right) / 2;
  player.prevX = player.x;
  player.vx = 0;
  steer.pending = 0;
}

function movePlayer(dt) {
  const prevX = player.x;

  if (steer.active && steer.pending !== 0) {
    const maxStep = CONFIG.PLAYER_SPEED * CONFIG.TOUCH_MAX_SPEED_MULT * dt;
    const dx = steer.pending;
    const step = Math.sign(dx) * Math.min(Math.abs(dx), maxStep);
    player.x += step;
    steer.pending -= step;
    player.x = clamp(player.x, 8, CONFIG.WIDTH - 8);
    if (player.x <= 8 || player.x >= CONFIG.WIDTH - 8) steer.pending = 0;
  } else {
    let dir = 0;
    if (keys.left) dir -= 1;
    if (keys.right) dir += 1;
    player.x += dir * CONFIG.PLAYER_SPEED * dt;
    player.x = clamp(player.x, 8, CONFIG.WIDTH - 8);
  }

  const actualDx = player.x - prevX;
  const targetVx = actualDx / Math.max(dt, 0.001);
  player.vx = lerp(player.vx, targetVx, 0.35);
  player.prevX = player.x;
}

function currentScrollSpeed() {
  const boost = 1 + difficultyT() * 0.38;
  if (keys.up && !keys.down) return CONFIG.SCROLL_FAST * boost;
  if (keys.down && !keys.up) return CONFIG.SCROLL_SLOW * boost;
  return CONFIG.SCROLL_BASE * boost;
}

function playerWorldY() {
  return screenToWorldY(CONFIG.PLAYER_SCREEN_Y);
}

function drawPlayer(ctx) {
  if (game.state === "dying") return;
  if (game.invuln > 0 && Math.floor(game.time * 10) % 2 === 0) return;
  const x = player.x;
  const y = CONFIG.PLAYER_SCREEN_Y;
  let tilt = ((keys.left ? -1 : 0) + (keys.right ? 1 : 0)) * 3;
  if (touchUi.active && steer.active) tilt = clamp(player.vx * 0.015, -4, 4);

  ctx.fillStyle = COLORS.playerWing;
  ctx.fillRect(x - 22 + tilt, y + 4, 16, 6);
  ctx.fillRect(x + 6 + tilt, y + 4, 16, 6);
  ctx.fillRect(x - 10 + tilt, y + 8, 6, 4);
  ctx.fillRect(x + 4 + tilt, y + 8, 6, 4);

  ctx.fillStyle = COLORS.playerOutline;
  ctx.fillRect(x - 6 + tilt, y - 18, 12, 30);
  ctx.fillStyle = COLORS.playerBody;
  ctx.fillRect(x - 5 + tilt, y - 17, 10, 28);

  ctx.fillStyle = COLORS.playerWing;
  ctx.fillRect(x - 3 + tilt, y - 24, 6, 8);

  ctx.fillStyle = COLORS.playerCockpit;
  ctx.fillRect(x - 4 + tilt, y - 14, 8, 10);
  ctx.fillRect(x - 2 + tilt, y - 11, 4, 4);

  ctx.fillStyle = COLORS.playerOutline;
  ctx.fillRect(x - 8 + tilt, y + 8, 16, 3);
  ctx.fillRect(x - 2 + tilt, y + 11, 4, 8);

  ctx.fillStyle = COLORS.playerWing;
  ctx.fillRect(x - 5 + tilt, y + 17, 10, 3);
}

// -----------------------------------------------------------------------------
// 6. Shots
// -----------------------------------------------------------------------------

const shots = [];

function clearShots() {
  shots.length = 0;
}

let fireWait = 0;

function tryFire() {
  if (game.state !== "playing") return;
  if (game.bridgeBeat > 0) return;
  if (shots.length >= CONFIG.MAX_SHOTS) return;
  if (fireWait > 0) return;
  shots.push({
    x: player.x,
    worldY: playerWorldY() + 22,
  });
  fireWait = CONFIG.FIRE_COOLDOWN;
  soundShoot();
  if (touchUi.active) padUi.fireFlash = 0.12;
}

function updateFire(dt) {
  if (fireWait > 0) fireWait -= dt;
  if (keys.fire) tryFire();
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
  for (let i = 0; i < shots.length; i += 1) {
    const shot = shots[i];
    const y = worldToScreenY(shot.worldY);
    const x = shot.x - CONFIG.SHOT_W / 2;
    ctx.fillStyle = COLORS.shotGlow;
    ctx.fillRect(x - 1, y - CONFIG.SHOT_H, CONFIG.SHOT_W + 2, CONFIG.SHOT_H);
    ctx.fillStyle = COLORS.shot;
    ctx.fillRect(x, y - CONFIG.SHOT_H, CONFIG.SHOT_W, CONFIG.SHOT_H);
  }
}

// -----------------------------------------------------------------------------
// 8. Explosions
// -----------------------------------------------------------------------------

const blasts = [];

function clearBlasts() {
  blasts.length = 0;
}

function addBlast(x, worldY, big) {
  blasts.push({
    x: x,
    worldY: worldY,
    age: 0,
    life: CONFIG.BLAST_LIFE * (big ? 1.35 : 1),
    big: !!big,
  });
}

function updateBlasts(dt) {
  for (let i = blasts.length - 1; i >= 0; i -= 1) {
    blasts[i].age += dt;
    if (blasts[i].age >= blasts[i].life) blasts.splice(i, 1);
  }
}

function drawBlasts(ctx) {
  for (let i = 0; i < blasts.length; i += 1) {
    const blast = blasts[i];
    const t = blast.age / blast.life;
    const y = worldToScreenY(blast.worldY);
    const r = (blast.big ? 10 : 6) + t * (blast.big ? 42 : 26);
    ctx.strokeStyle = t < 0.45 ? "#ffe8a0" : "#e07030";
    ctx.lineWidth = blast.big ? 3 : 2;
    ctx.beginPath();
    ctx.arc(blast.x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(blast.x, y, r * 0.55, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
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
  if (type === "boat") return { w: 36, h: 22 };
  if (type === "heli") return { w: 28, h: 16 };
  return { w: 40, h: 24 };
}

function enemyScore(type) {
  if (type === "boat") return CONFIG.BOAT_SCORE;
  if (type === "heli") return CONFIG.HELI_SCORE;
  return CONFIG.PLANE_SCORE;
}

function spawnEnemy() {
  if (enemies.length >= maxEnemiesNow()) return;
  if (Math.abs(game.cameraY + CONFIG.HEIGHT - 48 - currentBridgeY()) < CONFIG.BRIDGE_PINCH_DIST) return;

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
        addBlast(depot.x, depot.worldY, false);
        soundPop();
        depots.splice(d, 1);
        shots.splice(s, 1);
        used = true;
        break;
      }
    }
    if (used) continue;

    for (let t = tanks.length - 1; t >= 0; t -= 1) {
      const tank = tanks[t];
      if (
        boxesOverlap(
          shot.x,
          shot.worldY,
          CONFIG.SHOT_W,
          CONFIG.SHOT_H,
          tank.x,
          tank.worldY,
          tank.w,
          tank.h
        )
      ) {
        tank.hp -= 1;
        tank.hurt = 0.16;
        addBlast(tank.x, tank.worldY, tank.hp <= 0);
        soundPop();
        shots.splice(s, 1);
        used = true;
        if (tank.hp <= 0) {
          addScore(CONFIG.TANK_SCORE);
          tanks.splice(t, 1);
        }
        break;
      }
    }
    if (used) continue;

    if (Math.abs(shot.worldY - currentBridgeY()) < CONFIG.BRIDGE_HEIGHT / 2 + 8) {
      const slice = getSlice(currentBridgeY());
      if (shot.x > slice.left && shot.x < slice.right) {
        const bridgeY = currentBridgeY();
        destroyBridge();
        addBlast(shot.x, bridgeY, true);
        soundPop();
        shots.splice(s, 1);
        continue;
      }
    }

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
        addBlast(enemy.x, enemy.worldY, false);
        soundPop();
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
  for (let i = 0; i < tanks.length; i += 1) {
    const tank = tanks[i];
    if (
      boxesOverlap(
        player.x,
        py,
        CONFIG.PLAYER_HIT_W,
        CONFIG.PLAYER_HIT_H,
        tank.x,
        tank.worldY,
        tank.w,
        tank.h
      )
    ) {
      return true;
    }
  }
  return false;
}

function drawBoat(ctx, x, y) {
  ctx.fillStyle = "#2a2420";
  ctx.fillRect(x - 24, y - 1, 48, 7);
  ctx.fillRect(x - 10, y - 9, 20, 8);

  ctx.fillStyle = "#4a5868";
  ctx.fillRect(x - 16, y - 6, 32, 5);
  ctx.fillRect(x - 5, y - 12, 10, 6);

  ctx.fillStyle = COLORS.boat;
  ctx.fillRect(x - 26, y + 4, 52, 3);

  ctx.fillStyle = COLORS.heliGlass;
  ctx.fillRect(x - 18, y - 4, 36, 2);

  ctx.fillStyle = COLORS.waterB;
  ctx.fillRect(x - 28, y + 7, 8, 2);
  ctx.fillRect(x + 20, y + 7, 8, 2);
}

function drawHeli(ctx, x, y, vx) {
  const dir = vx < 0 ? -1 : 1;
  const frame = Math.floor(game.time * 14) % 2;

  ctx.fillStyle = COLORS.heliRotor;
  ctx.fillRect(x - 12, y + 8, 24, 3);
  ctx.fillRect(x - 10, y + 4, 3, 6);
  ctx.fillRect(x + 7, y + 4, 3, 6);

  ctx.fillStyle = COLORS.heli;
  ctx.fillRect(dir > 0 ? x + 4 : x - 18, y - 2, 14, 5);
  ctx.fillRect(dir > 0 ? x + 14 : x - 18, y - 8, 4, 8);
  ctx.fillRect(x - 10, y - 6, 20, 14);

  ctx.fillStyle = COLORS.heliGlass;
  ctx.fillRect(dir > 0 ? x - 10 : x + 2, y - 4, 8, 7);

  ctx.fillStyle = COLORS.heliRotor;
  if (frame === 0) ctx.fillRect(x - 16, y - 12, 32, 3);
  else ctx.fillRect(x - 10, y - 12, 20, 3);
}

function drawFoePlane(ctx, x, y, vx) {
  const dir = vx < 0 ? -1 : 1;

  ctx.fillStyle = COLORS.planeWing;
  ctx.fillRect(x - 2, y - 18, 8, 4);
  ctx.fillRect(x - 6, y - 14, 16, 6);
  ctx.fillRect(x - 2, y + 14, 8, 4);
  ctx.fillRect(x - 6, y + 8, 16, 6);
  ctx.fillRect(x - 8, y - 8, 20, 16);

  ctx.fillStyle = COLORS.plane;
  ctx.fillRect(x - 18, y - 5, 36, 10);
  ctx.fillRect(dir > 0 ? x + 18 : x - 24, y - 3, 6, 6);
  ctx.fillRect(dir > 0 ? x + 24 : x - 28, y - 1, 4, 2);

  ctx.fillStyle = COLORS.planeDark;
  ctx.fillRect(dir > 0 ? x - 18 : x + 12, y - 12, 6, 24);
  ctx.fillRect(dir > 0 ? x - 20 : x + 10, y - 2, 10, 4);

  ctx.fillStyle = COLORS.heliGlass;
  ctx.fillRect(dir > 0 ? x + 6 : x - 12, y - 3, 8, 6);
}

function drawEnemies(ctx) {
  for (let i = 0; i < enemies.length; i += 1) {
    const enemy = enemies[i];
    const y = worldToScreenY(enemy.worldY);
    if (y < -40 || y > CONFIG.HEIGHT + 40) continue;
    if (enemy.type === "boat") drawBoat(ctx, enemy.x, y);
    else if (enemy.type === "heli") drawHeli(ctx, enemy.x, y, enemy.vx);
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
  const startY = game.cameraY + CONFIG.HEIGHT - 80;
  let x = null;
  let worldY = startY;
  for (let n = 0; n < 12 && x === null; n += 1) {
    worldY = startY + n * 24;
    if (Math.abs(worldY - currentBridgeY()) < CONFIG.BRIDGE_PINCH_DIST) continue;
    x = pickWaterX(worldY, CONFIG.DEPOT_W / 2, rng);
  }
  if (x === null) return;
  depots.push({
    x: x,
    worldY: worldY,
    w: CONFIG.DEPOT_W,
    h: CONFIG.DEPOT_H,
  });
}

const tanks = [];
const tankShots = [];

function clearTanks() {
  tanks.length = 0;
  tankShots.length = 0;
}

function placeBridgeArmor() {
  const by = currentBridgeY();
  for (let i = 0; i < tanks.length; i += 1) {
    if (tanks[i].section === game.section) return;
  }

  const slice = getSlice(by);
  const count = tankCountNow();
  const left = slice.left + 30;
  const right = slice.right - 30;
  if (right - left < 44) return;

  const speed = tankSpeedNow();
  for (let n = 0; n < count; n += 1) {
    const t = count === 1 ? 0.5 : (n + 1) / (count + 1);
    tanks.push({
      x: lerp(left, right, t),
      worldY: by,
      vx: (n % 2 === 0 ? 1 : -1) * speed,
      w: 38,
      h: 24,
      hp: CONFIG.TANK_HP,
      hurt: 0,
      fireWait: 0.4 + n * 0.45,
      section: game.section,
    });
  }
}

function updateTanks(dt) {
  placeBridgeArmor();

  for (let i = tanks.length - 1; i >= 0; i -= 1) {
    const tank = tanks[i];
    if (tank.section !== game.section) {
      tanks.splice(i, 1);
      continue;
    }
    tank.worldY = currentBridgeY();

    const slice = getSlice(tank.worldY);
    tank.x += tank.vx * dt;
    const lo = slice.left + 26;
    const hi = slice.right - 26;
    if (tank.x < lo) {
      tank.x = lo;
      tank.vx = Math.abs(tank.vx);
    } else if (tank.x > hi) {
      tank.x = hi;
      tank.vx = -Math.abs(tank.vx);
    }

    if (tank.hurt > 0) tank.hurt -= dt;

    const sy = worldToScreenY(tank.worldY);
    tank.fireWait -= dt;
    if (tank.fireWait <= 0 && sy > -10 && sy < CONFIG.HEIGHT - 40) {
      tank.fireWait = tankFireEveryNow();
      tankShots.push({
        x: tank.x,
        worldY: tank.worldY - 12,
      });
      soundTankShot();
    }

    if (sy > CONFIG.HEIGHT + 50) tanks.splice(i, 1);
  }

  for (let s = tankShots.length - 1; s >= 0; s -= 1) {
    tankShots[s].worldY -= CONFIG.TANK_SHOT_SPEED * dt;
    const screenY = worldToScreenY(tankShots[s].worldY);
    if (screenY > CONFIG.HEIGHT + 20 || screenY < -20) {
      tankShots.splice(s, 1);
    }
  }
}

function playerHitsTankShot() {
  const py = playerWorldY();
  for (let i = 0; i < tankShots.length; i += 1) {
    const shot = tankShots[i];
    if (
      boxesOverlap(
        player.x,
        py,
        CONFIG.PLAYER_HIT_W,
        CONFIG.PLAYER_HIT_H,
        shot.x,
        shot.worldY,
        CONFIG.TANK_SHOT_W,
        CONFIG.TANK_SHOT_H
      )
    ) {
      return true;
    }
  }
  return false;
}

function drawTank(ctx, tank) {
  const x = tank.x;
  const y = worldToScreenY(tank.worldY);
  if (y < -40 || y > CONFIG.HEIGHT + 40) return;
  const flash = tank.hurt > 0;

  ctx.fillStyle = flash ? "#8a8a6a" : COLORS.tankTread;
  ctx.fillRect(x - 21, y - 11, 7, 22);
  ctx.fillRect(x + 14, y - 11, 7, 22);

  ctx.fillStyle = flash ? "#d8d8a0" : COLORS.tankHull;
  ctx.fillRect(x - 15, y - 10, 30, 20);

  ctx.fillStyle = flash ? "#c8c888" : COLORS.tankTurret;
  ctx.beginPath();
  ctx.arc(x, y, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = flash ? "#8a8a6a" : COLORS.tankTread;
  ctx.fillRect(x - 3, y + 6, 6, 16);
}

function drawTanks(ctx) {
  for (let i = 0; i < tanks.length; i += 1) {
    drawTank(ctx, tanks[i]);
  }
}

function drawTankShots(ctx) {
  ctx.fillStyle = COLORS.tankShot;
  for (let i = 0; i < tankShots.length; i += 1) {
    const shot = tankShots[i];
    const y = worldToScreenY(shot.worldY);
    ctx.fillRect(shot.x - CONFIG.TANK_SHOT_W / 2, y, CONFIG.TANK_SHOT_W, CONFIG.TANK_SHOT_H);
  }
}

function updateDepots(dt) {
  if (game.cameraY - game.lastDepotAt >= depotInterval()) {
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
      if (audio.refuelWait <= 0 && game.fuel < CONFIG.FUEL_MAX) {
        soundRefuel();
        audio.refuelWait = 0.12;
      }
    }
    if (worldToScreenY(depot.worldY) > CONFIG.HEIGHT + 40) {
      depots.splice(i, 1);
    }
  }
}

function drawDepot(ctx, x, y) {
  const w = 14;
  const h = 56;
  const left = x - w / 2;
  const top = y - h / 2;
  const bandH = 12;
  const letters = ["F", "U", "E", "L"];

  ctx.fillStyle = COLORS.depotBand;
  ctx.fillRect(left - 1, top - 1, w + 2, 5);
  ctx.fillRect(left - 1, top + h - 4, w + 2, 5);

  for (let i = 0; i < 4; i += 1) {
    const by = top + 4 + i * bandH;
    ctx.fillStyle = i % 2 === 0 ? COLORS.depotStripe : COLORS.depotBand;
    ctx.fillRect(left, by, w, bandH);
  }

  ctx.fillStyle = COLORS.depotLabel;
  ctx.font = "bold 9px Courier New, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < letters.length; i += 1) {
    ctx.fillText(letters[i], x, top + 4 + i * bandH + bandH / 2);
  }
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
  const by = currentBridgeY();
  for (let i = tanks.length - 1; i >= 0; i -= 1) {
    if (tanks[i].section === game.section) {
      addBlast(tanks[i].x, by, true);
      tanks.splice(i, 1);
    }
  }
  const bonus = CONFIG.BRIDGE_BONUS * game.section;
  addScore(bonus);
  game.clearBonus = bonus;
  game.section += 1;
  game.bridgeBeat = CONFIG.BRIDGE_BEAT;
  soundClear();
  if (game.section > CONFIG.SECTIONS_TO_WIN) {
    game.pendingWin = true;
  }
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
  state: "title",
  seed: 1,
  cameraY: 0,
  time: 0,
  score: 0,
  highScore: 0,
  fuel: 100,
  section: 1,
  lives: 3,
  invuln: 0,
  dyingTimer: 0,
  endReason: "crashed",
  lastSpawnAt: 0,
  spawnIndex: 0,
  lastDepotAt: 0,
  depotIndex: 0,
  bridgeBeat: 0,
  pendingWin: false,
  clearBonus: 0,
  newRecord: false,
  startHigh: 0,
  debug: false,
  fps: 0,
  fpsAccum: 0,
  fpsFrames: 0,
};

function newSeed() {
  return (Math.floor(Math.random() * 0xffffffff) || 1) >>> 0;
}

function loadHighScore() {
  try {
    const n = parseInt(localStorage.getItem(CONFIG.HS_KEY), 10);
    if (n > 0) game.highScore = n;
  } catch (err) {
    // File open without storage still plays; score just stays in memory.
  }
}

function saveHighScore() {
  if (game.score > game.highScore) game.highScore = game.score;
  if (game.score > game.startHigh) game.newRecord = true;
  try {
    localStorage.setItem(CONFIG.HS_KEY, String(game.highScore));
  } catch (err) {
    // Ignore quota / private-mode failures.
  }
}

function addScore(points) {
  game.score += points;
  if (game.score > game.highScore) {
    game.highScore = game.score;
    game.newRecord = true;
    saveHighScore();
  }
}

function startRun(freshSeed) {
  if (freshSeed) game.seed = newSeed();
  clearRiver();
  clearShots();
  clearEnemies();
  clearTanks();
  clearDepots();
  clearBlasts();
  game.state = "playing";
  game.endReason = "crashed";
  game.cameraY = 0;
  game.time = 0;
  game.score = 0;
  game.fuel = CONFIG.FUEL_MAX;
  game.section = 1;
  game.lives = CONFIG.LIVES;
  game.invuln = CONFIG.INVULN_TIME;
  game.dyingTimer = 0;
  game.lastSpawnAt = -CONFIG.SPAWN_EVERY + 80;
  game.spawnIndex = 0;
  game.lastDepotAt = 0;
  game.depotIndex = 0;
  game.bridgeBeat = 0;
  game.pendingWin = false;
  game.clearBonus = 0;
  game.newRecord = false;
  game.startHigh = game.highScore;
  fireWait = 0;
  audio.refuelWait = 0;
  audio.lowWait = 0;
  keys.left = keys.right = keys.up = keys.down = keys.fire = false;
  swallowActiveTouches();
  resetPlayer();
  spawnDepot();
  placeBridgeArmor();
}

function sectionStartCamera() {
  return (game.section - 1) * CONFIG.SECTION_LENGTH;
}

function respawnInSection() {
  clearShots();
  clearEnemies();
  clearTanks();
  clearDepots();
  game.cameraY = sectionStartCamera();
  game.fuel = CONFIG.FUEL_MAX;
  game.invuln = CONFIG.INVULN_TIME;
  game.lastSpawnAt = game.cameraY;
  game.lastDepotAt = game.cameraY;
  fireWait = 0;
  keys.left = keys.right = keys.up = keys.down = keys.fire = false;
  swallowActiveTouches();
  resetPlayer();
  spawnDepot();
  placeBridgeArmor();
  game.state = "playing";
}

function loseLife(reason) {
  if (game.state !== "playing") return;
  if (game.invuln > 0) return;
  addBlast(player.x, playerWorldY(), true);
  soundBoom();
  game.lives -= 1;
  game.endReason = reason || "crashed";
  game.state = "dying";
  game.dyingTimer = CONFIG.DIE_TIME;
  keys.left = keys.right = keys.up = keys.down = keys.fire = false;
  swallowActiveTouches();
}

// -----------------------------------------------------------------------------
// 9. Update
// -----------------------------------------------------------------------------

function updateFuel(dt) {
  const drain = (keys.up && !keys.down ? CONFIG.FUEL_DRAIN_FAST : CONFIG.FUEL_DRAIN) * (1 + difficultyT() * 0.4);
  game.fuel -= drain * dt;
  if (game.fuel < CONFIG.FUEL_MAX * 0.22 && game.fuel > 0) {
    audio.lowWait -= dt;
    if (audio.lowWait <= 0) {
      soundLowFuel();
      audio.lowWait = 1.05;
    }
  }
  if (game.fuel <= 0) {
    game.fuel = 0;
    loseLife("fuel");
  }
}

function update(dt) {
  game.time += dt;
  syncFileMusic();
  updateBlasts(dt);
  if (audio.refuelWait > 0) audio.refuelWait -= dt;

  if (game.state === "title") {
    game.cameraY += 40 * dt;
    return;
  }

  if (game.state === "paused" || game.state === "gameover" || game.state === "won") return;

  if (game.state === "dying") {
    game.dyingTimer -= dt;
    if (game.dyingTimer <= 0) {
      if (game.lives <= 0) {
        saveHighScore();
        game.state = "gameover";
      } else respawnInSection();
    }
    return;
  }

  if (game.bridgeBeat > 0) {
    game.bridgeBeat -= dt;
    if (game.bridgeBeat <= 0) {
      game.bridgeBeat = 0;
      if (game.pendingWin) {
        saveHighScore();
        game.state = "won";
      }
    }
    return;
  }

  if (game.invuln > 0) game.invuln -= dt;

  game.cameraY += currentScrollSpeed() * dt;
  movePlayer(dt);
  updateShots(dt);
  updateFire(dt);
  updateEnemies(dt);
  updateTanks(dt);
  updateDepots(dt);
  resolveHits();
  updateFuel(dt);

  if (game.state !== "playing") return;

  if (game.invuln <= 0 && (playerHitsLand() || playerHitsEnemy() || playerHitsTankShot() || playerHitsBridge())) {
    loseLife("crashed");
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

function drawHouse(ctx, x, y, withTree) {
  ctx.fillStyle = COLORS.houseWall;
  ctx.fillRect(x - 12, y - 2, 24, 12);
  ctx.fillStyle = COLORS.houseRoof;
  ctx.fillRect(x - 14, y - 8, 28, 6);
  ctx.fillStyle = COLORS.houseWindow;
  ctx.fillRect(x - 8, y + 1, 4, 4);
  ctx.fillRect(x + 2, y + 1, 4, 4);
  if (withTree) {
    ctx.fillStyle = COLORS.houseTrunk;
    ctx.fillRect(x + 18, y + 4, 3, 8);
    ctx.fillStyle = COLORS.houseTree;
    ctx.fillRect(x + 12, y - 8, 12, 12);
  }
}

function drawBankScenery(ctx) {
  const step = CONFIG.SCENERY_SPACING;
  const first = Math.floor((game.cameraY - 80) / step) * step;
  for (let worldY = first; worldY < game.cameraY + CONFIG.HEIGHT + 80; worldY += step) {
    const slot = Math.floor(worldY / step);
    const rng = makeRng(mixSeed(game.seed, 500000 + slot));
    if (rng() > CONFIG.SCENERY_CHANCE) continue;
    if (Math.abs(worldY - currentBridgeY()) < CONFIG.BRIDGE_PINCH_DIST) continue;

    const slice = getSlice(worldY);
    const sy = worldToScreenY(worldY);
    if (sy < -30 || sy > CONFIG.HEIGHT + 30) continue;

    const onLeft = rng() < 0.5;
    let x;
    if (onLeft) {
      const maxX = slice.left - 22;
      if (maxX < 28) continue;
      x = 12 + rng() * (maxX - 12);
    } else {
      const minX = slice.right + 14;
      const maxX = CONFIG.WIDTH - 12;
      if (maxX - minX < 24) continue;
      x = minX + rng() * (maxX - minX - 24);
    }
    drawHouse(ctx, x, sy, rng() > 0.45);
  }
}

function drawHud(ctx) {
  if (game.state === "title" || game.state === "gameover" || game.state === "won") return;

  ctx.fillStyle = COLORS.text;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "bold 16px Courier New, monospace";
  ctx.fillText("SCORE " + game.score, 8, 8);
  ctx.font = "14px Courier New, monospace";
  ctx.fillText("HI " + game.highScore, 8, 28);
  ctx.fillText("SECTION " + Math.min(game.section, CONFIG.SECTIONS_TO_WIN) + " / " + CONFIG.SECTIONS_TO_WIN, 8, 46);

  if (touchUi.active) {
    const pb = hudButtons.pause;
    ctx.fillStyle = game.state === "paused" ? COLORS.playerBody : COLORS.bridgeRail;
    ctx.fillRect(pb.x, pb.y, pb.w, pb.h);
    ctx.strokeStyle = COLORS.text;
    ctx.lineWidth = 2;
    ctx.strokeRect(pb.x + 0.5, pb.y + 0.5, pb.w - 1, pb.h - 1);
    ctx.fillStyle = COLORS.text;
    ctx.font = "bold 11px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(game.state === "paused" ? "▶" : "II", pb.x + pb.w / 2, pb.y + pb.h / 2);

    const mb = hudButtons.music;
    ctx.fillStyle = music.on ? COLORS.playerBody : COLORS.bridgeRail;
    ctx.fillRect(mb.x, mb.y, mb.w, mb.h);
    ctx.strokeStyle = COLORS.text;
    ctx.strokeRect(mb.x + 0.5, mb.y + 0.5, mb.w - 1, mb.h - 1);
    ctx.fillStyle = COLORS.text;
    ctx.font = "bold 11px Courier New, monospace";
    ctx.fillText("M", mb.x + mb.w / 2, mb.y + mb.h / 2);
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
  }

  for (let i = 0; i < game.lives; i += 1) {
    const lx = CONFIG.WIDTH - (touchUi.active ? 82 : 18) - i * 22;
    const ly = 22;
    ctx.fillStyle = COLORS.playerBody;
    ctx.beginPath();
    ctx.moveTo(lx, ly - 8);
    ctx.lineTo(lx + 5, ly + 6);
    ctx.lineTo(lx - 5, ly + 6);
    ctx.closePath();
    ctx.fill();
  }

  if (CONFIG.MUSIC_TRACKS.length) {
    ctx.font = "11px Courier New, monospace";
    ctx.textAlign = "right";
    ctx.textBaseline = "top";
    ctx.fillStyle = music.on ? COLORS.text : COLORS.fuelEmpty;
    const label = music.on ? "MUSIC ON" : "MUSIC OFF";
    ctx.fillText(label, CONFIG.WIDTH - 8, 64);
  }
}

function drawFuelGauge(ctx) {
  if (game.state === "title" || game.state === "gameover" || game.state === "won") return;

  const barH = CONFIG.HUD_BAR_H;
  const barY = CONFIG.HEIGHT - barH;
  const frac = clamp(game.fuel / CONFIG.FUEL_MAX, 0, 1);
  const low = frac <= 0.22;
  const flashOn = !low || Math.floor(game.time * 6) % 2 === 0;

  ctx.fillStyle = COLORS.bridge;
  ctx.fillRect(0, barY, CONFIG.WIDTH, barH);
  ctx.fillStyle = COLORS.bridgeRail;
  ctx.fillRect(0, barY, CONFIG.WIDTH, 3);

  ctx.fillStyle = COLORS.playerBody;
  ctx.font = "bold 18px Courier New, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText(String(game.score), CONFIG.WIDTH / 2, barY + 5);

  ctx.font = "bold 15px Courier New, monospace";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(String(game.lives), 14, barY + 16);

  const gx = 64;
  const gy = barY + 28;
  const gw = CONFIG.WIDTH - 128;
  const gh = 5;

  ctx.fillStyle = "#1a1810";
  ctx.fillRect(gx - 6, gy - 6, gw + 12, gh + 12);
  ctx.fillStyle = "#2a2418";
  ctx.fillRect(gx, gy, gw, gh);

  ctx.fillStyle = COLORS.bridgeRoad;
  ctx.fillRect(gx, gy + 1, gw, 1);
  ctx.fillRect(gx + gw / 2 - 1, gy - 4, 2, gh + 8);
  ctx.fillRect(gx - 1, gy - 4, 2, gh + 8);
  ctx.fillRect(gx + gw - 1, gy - 4, 2, gh + 8);

  ctx.fillStyle = COLORS.text;
  ctx.font = "10px Courier New, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillText("E", gx, gy + gh + 5);
  ctx.fillText("1/2", gx + gw / 2, gy + gh + 5);
  ctx.fillText("F", gx + gw, gy + gh + 5);

  const needleX = gx + gw * frac;
  let needleColor = COLORS.playerBody;
  if (frac <= 0.22) needleColor = flashOn ? COLORS.fuelEmpty : "#fff0e8";
  else if (frac <= 0.45) needleColor = COLORS.fuelLow;
  ctx.fillStyle = needleColor;
  ctx.fillRect(needleX - 2, gy - 9, 4, gh + 18);

  if (low && flashOn && game.fuel > 0) {
    ctx.fillStyle = COLORS.fuelEmpty;
    ctx.font = "bold 12px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText("LOW FUEL", CONFIG.WIDTH / 2, barY - 6);
  }
}

function touchSteerLabel() {
  const side = touchUi.steerRight ? "right" : "left";
  return side + " side - drag to steer";
}

function touchFireLabel() {
  const side = touchUi.steerRight ? "left" : "right";
  return side + " side - hold to fire";
}

function drawTitle(ctx) {
  ctx.fillStyle = COLORS.overlay;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);

  ctx.fillStyle = COLORS.playerBody;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 42px Courier New, monospace";
  ctx.fillText("DELTA RUN", CONFIG.WIDTH / 2, 210);

  ctx.fillStyle = COLORS.text;
  ctx.font = "16px Courier New, monospace";
  ctx.fillText("HI " + game.highScore, CONFIG.WIDTH / 2, 268);
  ctx.font = "12px Courier New, monospace";
  ctx.fillStyle = COLORS.playerBody;
  ctx.fillText("v" + CONFIG.VERSION, CONFIG.WIDTH / 2, 292);

  ctx.fillStyle = COLORS.text;
  ctx.font = "13px Courier New, monospace";
  const lines = isTouchDevice
    ? [
        "clear " + CONFIG.SECTIONS_TO_WIN + " sections to win",
        touchSteerLabel(),
        "up / down on steer - throttle",
        touchFireLabel(),
      ]
    : [
        "clear " + CONFIG.SECTIONS_TO_WIN + " sections to win",
        "arrows / WASD   steer",
        "up / down       throttle",
        "space           fire",
        "P pause",
        "M music on/off",
      ];
  for (let i = 0; i < lines.length; i += 1) {
    ctx.fillText(lines[i], CONFIG.WIDTH / 2, 320 + i * 22);
  }

  if (game.time >= CONFIG.TITLE_PROMPT_DELAY && Math.floor(game.time * 3) % 2 === 0) {
    const startLabel = touchUi.active || isTouchDevice ? "TAP TO START" : "PRESS ENTER TO START";
    ctx.fillStyle = "rgba(8, 10, 8, 0.45)";
    ctx.fillRect(0, CONFIG.HEIGHT / 2 - 56, CONFIG.WIDTH, 112);
    ctx.fillStyle = COLORS.playerBody;
    ctx.font = "bold 34px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(startLabel, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2);
    ctx.strokeStyle = COLORS.text;
    ctx.lineWidth = 2;
    ctx.strokeText(startLabel, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2);
  }

  if (touchUi.active) {
    const b = swapSidesBtn;
    ctx.fillStyle = COLORS.bridgeRail;
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = COLORS.playerBody;
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    ctx.fillStyle = COLORS.text;
    ctx.font = "bold 13px Courier New, monospace";
    ctx.fillText("SWAP SIDES", CONFIG.WIDTH / 2, b.y + b.h / 2 + 1);

    if (!touchLayout.deckVisible && window.innerWidth > window.innerHeight) {
      ctx.fillStyle = COLORS.playerBody;
      ctx.font = "12px Courier New, monospace";
      ctx.fillText("landscape: use screen halves", CONFIG.WIDTH / 2, 520);
    }
  }

  ctx.fillStyle = COLORS.playerBody;
  ctx.font = "bold 16px Courier New, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText("© 2026 MACIEJ TUREK", CONFIG.WIDTH / 2, CONFIG.HEIGHT - 14);
  ctx.globalAlpha = 1;
}

function drawPause(ctx) {
  ctx.fillStyle = COLORS.overlay;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.fillStyle = COLORS.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 28px Courier New, monospace";
  ctx.fillText("PAUSED", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 10);
  ctx.font = "16px Courier New, monospace";
  ctx.fillText(
    isTouchDevice ? "tap to continue" : "press P to continue",
    CONFIG.WIDTH / 2,
    CONFIG.HEIGHT / 2 + 24
  );
}

function drawGameOver(ctx) {
  ctx.fillStyle = COLORS.overlay;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.fillStyle = COLORS.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 32px Courier New, monospace";
  ctx.fillText("GAME OVER", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 62);
  ctx.font = "18px Courier New, monospace";
  ctx.fillText("SCORE " + game.score, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 16);
  ctx.fillText("HI " + game.highScore, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 12);
  if (game.newRecord) {
    ctx.fillStyle = COLORS.playerBody;
    ctx.font = "bold 16px Courier New, monospace";
    ctx.fillText("NEW RECORD", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 40);
    ctx.fillStyle = COLORS.text;
  }
  ctx.font = "16px Courier New, monospace";
  ctx.fillText(
    isTouchDevice ? "tap to restart" : "press Enter to restart",
    CONFIG.WIDTH / 2,
    CONFIG.HEIGHT / 2 + 72
  );
}

function drawWin(ctx) {
  ctx.fillStyle = COLORS.overlay;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.fillStyle = COLORS.playerBody;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 36px Courier New, monospace";
  ctx.fillText("YOU WIN", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 70);
  ctx.fillStyle = COLORS.text;
  ctx.font = "18px Courier New, monospace";
  ctx.fillText("SCORE " + game.score, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 16);
  ctx.fillText("HI " + game.highScore, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 12);
  if (game.newRecord) {
    ctx.fillStyle = COLORS.playerBody;
    ctx.font = "bold 16px Courier New, monospace";
    ctx.fillText("NEW RECORD", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 40);
    ctx.fillStyle = COLORS.text;
  }
  ctx.font = "16px Courier New, monospace";
  ctx.fillText(
    isTouchDevice ? "tap to restart" : "press Enter to restart",
    CONFIG.WIDTH / 2,
    CONFIG.HEIGHT / 2 + 72
  );
}

function drawSectionClear(ctx) {
  ctx.fillStyle = COLORS.overlay;
  ctx.fillRect(0, 0, CONFIG.WIDTH, CONFIG.HEIGHT);
  ctx.fillStyle = COLORS.playerBody;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 28px Courier New, monospace";
  const cleared = game.section - 1;
  ctx.fillText("SECTION " + cleared + " CLEAR", CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 - 18);
  ctx.fillStyle = COLORS.text;
  ctx.font = "18px Courier New, monospace";
  ctx.fillText("+" + game.clearBonus, CONFIG.WIDTH / 2, CONFIG.HEIGHT / 2 + 20);
}

function drawDebug(ctx) {
  ctx.fillStyle = COLORS.debug;
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.font = "12px Courier New, monospace";
  ctx.fillText("FPS " + game.fps, 8, 66);
  ctx.fillText("SEED " + game.seed, 8, 82);
}

function padFireOnLeft() {
  return touchUi.steerRight;
}

function drawPad(padCtx) {
  if (!touchUi.active || !touchLayout.deckVisible) return;

  const w = CONFIG.WIDTH;
  const h = CONFIG.PAD_H;
  const playing = game.state === "playing";
  const dim = playing ? 1 : 0.55;

  padCtx.setTransform(1, 0, 0, 1, 0, 0);
  padCtx.globalAlpha = dim;
  padCtx.imageSmoothingEnabled = false;

  padCtx.fillStyle = "#0e1814";
  padCtx.fillRect(0, 0, w, h);
  padCtx.fillStyle = COLORS.bridgeRail;
  padCtx.fillRect(0, 0, w, 3);

  const mid = w / 2;
  padCtx.fillStyle = "#1c2420";
  padCtx.fillRect(mid - 1, 8, 2, h - 16);

  const fireLeft = padFireOnLeft();
  const fireCx = fireLeft ? w * 0.25 : w * 0.75;
  const steerCx = fireLeft ? w * 0.75 : w * 0.25;
  const fireHeld = keys.fire;
  const steerHeld = steer.active;

  padCtx.fillStyle = fireHeld ? COLORS.playerBody : COLORS.bridge;
  padCtx.beginPath();
  padCtx.arc(fireCx, h * 0.48, 52, 0, Math.PI * 2);
  padCtx.fill();
  padCtx.strokeStyle = fireHeld ? COLORS.text : COLORS.bridgeRail;
  padCtx.lineWidth = 3;
  padCtx.stroke();

  padCtx.fillStyle = COLORS.text;
  padCtx.font = "bold 16px Courier New, monospace";
  padCtx.textAlign = "center";
  padCtx.textBaseline = "middle";
  padCtx.fillText("FIRE", fireCx, h * 0.48);

  if (padUi.fireFlash > 0) {
    padCtx.fillStyle = COLORS.shotGlow;
    padCtx.fillRect(fireCx - 2, h * 0.48 - 70, 4, 14);
  }

  const railW = w * 0.38;
  const railX = steerCx - railW / 2;
  const railY = h * 0.58;
  padCtx.fillStyle = COLORS.bridgeRail;
  padCtx.fillRect(railX, railY, railW, 10);
  padCtx.fillStyle = steerHeld ? COLORS.playerBody : COLORS.bridge;
  padCtx.fillRect(railX + 4, railY + 2, railW - 8, 6);

  const knobX = railX + 8 + ((player.x - 8) / (CONFIG.WIDTH - 16)) * (railW - 24);
  padCtx.fillStyle = steerHeld ? COLORS.playerBody : COLORS.text;
  padCtx.fillRect(knobX - 6, railY - 8, 12, 26);

  padCtx.fillStyle = COLORS.text;
  padCtx.font = "bold 14px Courier New, monospace";
  padCtx.fillText("◀", railX - 14, railY + 5);
  padCtx.fillText("▶", railX + railW + 14, railY + 5);

  padCtx.font = "10px Courier New, monospace";
  padCtx.fillStyle = keys.up ? COLORS.playerBody : COLORS.bridgeRail;
  padCtx.fillText("▲ FAST", steerCx, h * 0.22);
  padCtx.fillStyle = keys.down ? COLORS.playerBody : COLORS.bridgeRail;
  padCtx.fillText("▼ SLOW", steerCx, h * 0.82);

  padCtx.fillStyle = COLORS.text;
  padCtx.font = "11px Courier New, monospace";
  padCtx.fillText("STEER", steerCx, h * 0.38);

  padCtx.globalAlpha = 1;
}

function draw(ctx) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  drawRiver(ctx);
  drawBankScenery(ctx);

  if (game.state !== "title") {
    drawBridge(ctx);
    drawTanks(ctx);
    drawDepots(ctx);
    drawEnemies(ctx);
    drawTankShots(ctx);
    drawShots(ctx);
    drawPlayer(ctx);
    drawBlasts(ctx);
  }

  if (game.state === "title") drawTitle(ctx);
  if (game.state === "paused") drawPause(ctx);
  if (game.state === "gameover") drawGameOver(ctx);
  if (game.state === "won") drawWin(ctx);
  if (game.state === "playing" && game.bridgeBeat > 0) drawSectionClear(ctx);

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

const padCanvas = document.getElementById("pad");
const padCtx = padCanvas.getContext("2d");
padCtx.imageSmoothingEnabled = false;

function fitLayout() {
  const vw = window.visualViewport ? window.visualViewport.width : window.innerWidth;
  const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
  const landscape = vh < vw;
  const showDeck = touchUi.active && !landscape;

  if (showDeck) {
    const totalH = CONFIG.HEIGHT + CONFIG.PAD_H;
    const scale = Math.min(vw / CONFIG.WIDTH, vh / totalH);
    touchLayout.scale = scale;
    touchLayout.deckVisible = true;
    padCanvas.style.display = "block";
    canvas.style.width = Math.floor(CONFIG.WIDTH * scale) + "px";
    canvas.style.height = Math.floor(CONFIG.HEIGHT * scale) + "px";
    padCanvas.style.width = Math.floor(CONFIG.WIDTH * scale) + "px";
    padCanvas.style.height = Math.floor(CONFIG.PAD_H * scale) + "px";
  } else {
    const scale = Math.min(vw / CONFIG.WIDTH, vh / CONFIG.HEIGHT);
    touchLayout.scale = scale;
    touchLayout.deckVisible = false;
    padCanvas.style.display = "none";
    canvas.style.width = Math.floor(CONFIG.WIDTH * scale) + "px";
    canvas.style.height = Math.floor(CONFIG.HEIGHT * scale) + "px";
  }
}

let lastTime = 0;

function loop(timestamp) {
  if (!lastTime) lastTime = timestamp;
  let dt = (timestamp - lastTime) / 1000;
  lastTime = timestamp;
  if (dt > 0.05) dt = 0.05;

  update(dt);
  updateFps(dt);
  if (padUi.fireFlash > 0) padUi.fireFlash -= dt;
  draw(ctx);
  drawPad(padCtx);
  requestAnimationFrame(loop);
}

function boot() {
  loadTouchPrefs();
  bindInput();
  bindTouchControls();
  window.addEventListener("resize", fitLayout);
  window.addEventListener("orientationchange", fitLayout);
  if (window.visualViewport) {
    window.visualViewport.addEventListener("resize", fitLayout);
  }
  fitLayout();
  game.seed = newSeed();
  game.state = "title";
  loadHighScore();
  canvas.focus();
  requestAnimationFrame(loop);
}

boot();
