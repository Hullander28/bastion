// Bastion — High-DPI 2.5D Canvas RTS Engine (60 FPS Mobile-First)

import { WORLD, INITIAL_STATE, STRUCTURES, UNITS, BUILD_PADS, SPAWN_LANES, FIRE_VOLLEY, PREP, KEEP_DEFENSE, PEONS, GEM_VEINS, getWaveConfig } from "./config.js?v=20261223d";
import { bakeTerrainCanvas, generateEnvironmentProps } from "./sprites.js?v=20261223d";

let _uid = 1;
const uid = () => _uid++;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);

export class BastionEngine {
  constructor(canvas, sprites, sfx, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false });
    this.sprites = sprites;
    this.sfx = sfx;
    this.cb = callbacks || {};

    this.terrain = bakeTerrainCanvas();
    this.envProps = generateEnvironmentProps();

    // Camera state (world coords at viewport center + zoom)
    this.cam = {
      x: WORLD.defaultCam.x,
      y: WORLD.defaultCam.y,
      zoom: WORLD.defaultCam.zoom,
      vx: 0,
      vy: 0,
    };

    // Viewport CSS dimensions & DPR
    this.viewW = 390;
    this.viewH = 844;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    // Input & interaction state
    this.pointers = new Map();
    this.pinchDist = 0;
    this.pinchMid = null;
    this.dragMoved = 0;
    this.lastPan = null;
    this.hoverWorld = null;

    // UI selection modes
    this.buildCardType = null; // e.g. "barracks" when a bottom card is selected
    this.selectedPadId = null; // pad id when inspecting/building on a pad
    this.fireAimMode = false;
    this.rallyModePadId = null;

    // Performance / FPS tracking
    this.fps = 60;
    this._fpsFrames = 0;
    this._fpsLast = performance.now();
    this.time = 0;
    this.speedMult = 1;
    this.paused = false;
    this.gameOver = false;

    this._initInput();
    this.resize();
    this.reset();
  }

  reset() {
    this.gold = INITIAL_STATE.gold;
    this.gems = INITIAL_STATE.gems;
    this.keepHp = INITIAL_STATE.keepMaxHp;
    this.keepMaxHp = INITIAL_STATE.keepMaxHp;
    this.wave = 1;
    this.waveActive = false;
    this.waveCountdown = PREP.firstWave;
    this.keepAttackCd = 0.8;
    this.coinPops = [];
    this.keepSelected = false;
    this.peonDeposits = 0;
    this.veins = GEM_VEINS.map((v) => ({ ...v }));
    this.peons = [];
    for (let i = 0; i < PEONS.start; i++) this._spawnPeon(i);
    this.waveTotalOrcs = 0;
    this.waveKilledOrcs = 0;
    this.spawnQueue = [];
    this.gameOver = false;
    this.paused = false;
    this.fireCooldown = 0;
    this.fireAimMode = false;
    this.buildCardType = null;
    this.selectedPadId = null;
    this.rallyModePadId = null;

    this.units = [];
    this.projectiles = [];
    this.particles = [];
    this.damageNums = [];
    this.volleyRain = [];

    // Initialize build pads & starter structures
    this.pads = BUILD_PADS.map((p) => ({
      ...p,
      structure: null,
    }));

    for (const pad of this.pads) {
      if (pad.starter) {
        this._placeStructureOnPad(pad, pad.starter, 1, true);
      }
    }

    // Castle-only start: no pre-spawned squads — the player builds their own defenses.
    this.resetCamera();
    this._notifyHUD();
  }

  _spawnPeon(i = this.peons.length) {
    const vein = this.veins[i % this.veins.length];
    this.peons.push({
      id: uid(),
      x: WORLD.keepX + (i - 1) * 26,
      y: WORLD.keepY + 30,
      veinId: vein.id,
      state: "toVein",
      mineT: 0,
      walkPhase: Math.random() * 6,
      facing: 1,
      sparkleT: 0,
      carrying: false,
      slot: i,
    });
  }

  trainPeon() {
    if (this.peons.length >= PEONS.max || this.gold < PEONS.cost) return false;
    this.gold -= PEONS.cost;
    this._spawnPeon(this.peons.length);
    this.sfx?.build?.();
    this._spawnBurst(WORLD.keepX, WORLD.keepY + 30, "#c98cff", 10, 60);
    this._notifyHUD();
    this.cb.onSelectionChange?.({ keep: true });
    return true;
  }

  _updatePeons(dt) {
    const dropX = WORLD.keepX;
    const dropY = WORLD.keepY + 34;
    for (const p of this.peons) {
      const vein = this.veins.find((v) => v.id === p.veinId) || this.veins[0];
      if (p.state === "mining") {
        p.mineT += dt;
        p.sparkleT -= dt;
        if (p.sparkleT <= 0) {
          p.sparkleT = 0.32;
          this._spawnBurst(vein.x + (Math.random() - 0.5) * 30, vein.y - 40, Math.random() > 0.5 ? "#c98cff" : "#ffd86a", 2, 40);
        }
        p.walkPhase += dt * 9;
        if (p.mineT >= PEONS.mineTime) {
          p.state = "toKeep";
          p.carrying = true;
        }
        continue;
      }
      let tx, ty;
      if (p.state === "toVein") {
        const side = vein.x < WORLD.keepX ? 1 : vein.x > WORLD.keepX ? -1 : (p.slot % 2 ? 1 : -1);
        tx = vein.x + side * 34;
        ty = vein.y + 14 + (p.slot % 3) * 6;
      } else {
        tx = dropX + ((p.slot % 3) - 1) * 24;
        ty = dropY;
      }
      const d = dist(p.x, p.y, tx, ty);
      if (d > 6) {
        p.facing = tx >= p.x ? 1 : -1;
        const step = Math.min(d, PEONS.speed * dt);
        p.x += ((tx - p.x) / d) * step;
        p.y += ((ty - p.y) / d) * step;
        p.walkPhase += dt * 10;
      } else if (p.state === "toVein") {
        p.state = "mining";
        p.mineT = 0;
        p.facing = vein.x >= p.x ? 1 : -1;
      } else {
        // Deposit gem for coins
        p.carrying = false;
        p.state = "toVein";
        this.gold += PEONS.reward;
        this.peonDeposits++;
        this._spawnCoinPop(WORLD.keepX - 10, WORLD.keepY - 150, PEONS.reward);
        this.sfx?.coin?.();
        this._notifyHUD();
      }
    }
  }

  resetCamera() {
    this.cam.x = WORLD.defaultCam.x;
    this.cam.y = WORLD.defaultCam.y;
    // Adapt default zoom slightly to screen width so portrait 390px frames the Citadel + valley identically to mockup
    const widthFactor = clamp(this.viewW / 390, 0.75, 1.55);
    this.cam.zoom = clamp(WORLD.defaultCam.zoom * widthFactor, WORLD.minZoom, WORLD.maxZoom);
    this.cam.vx = 0;
    this.cam.vy = 0;
    this._clampCamera();
  }

  _spawnStarterSquad() {
    const startArchers = [
      [785, 1545], [845, 1530], [905, 1530], [965, 1535], [1020, 1550],
    ];
    for (const [x, y] of startArchers) {
      this._spawnUnit("archer", x, y, null, { x, y });
    }
    const startFootmen = [
      [810, 1615], [875, 1605], [935, 1605], [995, 1615],
    ];
    for (const [x, y] of startFootmen) {
      this._spawnUnit("footman", x, y, null, { x, y });
    }
  }

  resize() {
    const rect = this.canvas.parentElement?.getBoundingClientRect() || { width: window.innerWidth, height: window.innerHeight };
    this.viewW = Math.max(1, rect.width);
    this.viewH = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
    this._clampCamera();
  }

  // World <-> Screen transforms
  screenToWorld(sx, sy) {
    return {
      x: (sx - this.viewW / 2) / this.cam.zoom + this.cam.x,
      y: (sy - this.viewH / 2) / this.cam.zoom + this.cam.y,
    };
  }

  worldToScreen(wx, wy) {
    return {
      x: (wx - this.cam.x) * this.cam.zoom + this.viewW / 2,
      y: (wy - this.cam.y) * this.cam.zoom + this.viewH / 2,
    };
  }

  _clampCamera() {
    const halfW = this.viewW / (2 * this.cam.zoom);
    const halfH = this.viewH / (2 * this.cam.zoom);
    const minX = Math.min(WORLD.width / 2, halfW + 40);
    const maxX = Math.max(WORLD.width / 2, WORLD.width - halfW - 40);
    const minY = Math.min(WORLD.height / 2, halfH + 380);
    const maxY = Math.max(WORLD.height / 2, WORLD.height - halfH - 40);
    this.cam.x = clamp(this.cam.x, minX, maxX);
    this.cam.y = clamp(this.cam.y, minY, maxY);
  }

  // --- Structure Management ---
  _placeStructureOnPad(pad, typeId, level = 1, free = false) {
    const cfg = STRUCTURES[typeId];
    if (!cfg) return false;
    if (!free) {
      if (this.gold < cfg.cost) return false;
      this.gold -= cfg.cost;
    }
    const maxHp = cfg.maxHp[level - 1];
    pad.structure = {
      id: uid(),
      type: typeId,
      level,
      hp: maxHp,
      maxHp,
      attackTimer: 0.4,
      spawnTimer: 1.5,
      rally: {
        x: clamp(pad.x + (900 - pad.x) * 0.25, 420, 1380),
        y: Math.max(1150, pad.y - 250),
      },
      hitFlash: 0,
      buildPop: 1.0,
    };
    if (!free) {
      this._spawnBurst(pad.x, pad.y - 12, "#ffe27a", 12, 75);
      this.sfx?.build?.();
    }
    this._notifyHUD();
    return true;
  }

  buildOnPad(padId, typeId) {
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || pad.structure) return false;
    const cfg = STRUCTURES[typeId];
    if (!cfg || !cfg.padTypes.includes(pad.type)) return false;
    const ok = this._placeStructureOnPad(pad, typeId, 1, false);
    if (ok) {
      this.buildCardType = null;
      this.selectedPadId = null;
      this.cb.onSelectionChange?.(null);
    }
    return ok;
  }

  upgradePad(padId) {
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || !pad.structure) return false;
    const st = pad.structure;
    if (st.level >= 3) return false;
    const cfg = STRUCTURES[st.type];
    const cost = cfg.upgradeCosts[st.level];
    if (this.gold < cost) return false;
    this.gold -= cost;
    st.level += 1;
    const newMax = cfg.maxHp[st.level - 1];
    st.maxHp = newMax;
    st.hp = newMax;
    st.buildPop = 1.0;
    this._spawnBurst(pad.x, pad.y - 24, "#ffd84d", 18, 100);
    this._spawnBurst(pad.x, pad.y - 40, "#fff6b8", 10, 70);
    this.sfx?.upgrade?.();
    this._notifyHUD();
    this.cb.onSelectionChange?.(pad);
    return true;
  }

  repairPad(padId) {
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || !pad.structure) return false;
    const st = pad.structure;
    if (st.hp >= st.maxHp) return false;
    const cost = Math.max(15, Math.round(((st.maxHp - st.hp) / st.maxHp) * 50));
    if (this.gold < cost) return false;
    this.gold -= cost;
    st.hp = st.maxHp;
    this._spawnBurst(pad.x, pad.y - 16, "#7dff9e", 10, 60);
    this.sfx?.build?.();
    this._notifyHUD();
    this.cb.onSelectionChange?.(pad);
    return true;
  }

  sellPad(padId) {
    const pad = this.pads.find((p) => p.id === padId);
    if (!pad || !pad.structure) return false;
    const cfg = STRUCTURES[pad.structure.type];
    let invested = cfg.cost;
    for (let l = 1; l < pad.structure.level; l++) invested += cfg.upgradeCosts[l];
    this.gold += Math.round(invested * 0.7);
    pad.structure = null;
    this.selectedPadId = null;
    this._spawnBurst(pad.x, pad.y - 10, "#e6c373", 10, 65);
    this._notifyHUD();
    this.cb.onSelectionChange?.(null);
    return true;
  }

  startRallyPick(padId) {
    this.rallyModePadId = padId;
    this.selectedPadId = null;
    this.cb.onSelectionChange?.(null);
  }

  // --- Wave Spawning ---
  startWave(waveNum = this.wave) {
    this.wave = waveNum;
    const cfg = getWaveConfig(waveNum);
    this.waveActive = true;
    this.waveCountdown = 0;
    this.spawnQueue = [];
    this.waveTotalOrcs = 0;
    this.waveKilledOrcs = 0;

    for (const g of cfg.groups) {
      const baseDelay = g.delay || 0;
      for (let i = 0; i < g.count; i++) {
        // Spread each group across all three northern lanes (and wide within each lane)
        // so waves advance in a natural broad formation instead of single-file.
        const laneId = g.type === "orc_warboss" ? g.lane : ["west", "center", "east", "center", "west", "east"][(i + this.waveTotalOrcs) % 6];
        const lane = SPAWN_LANES.find((l) => l.id === laneId) || SPAWN_LANES[0];
        const laneCx = laneId === "west" ? 680 : laneId === "east" ? 1120 : 900;
        const spread = laneId === "center" ? 240 : 150;
        const sx = clamp(laneCx + (Math.random() - 0.5) * spread, 590, 1210);
        this.spawnQueue.push({
          t: baseDelay + i * g.interval,
          type: g.type,
          x: sx,
          y: lane.y + (Math.random() - 0.5) * 60,
          laneBias: clamp(sx - 900 + (Math.random() - 0.5) * 60, -330, 330),
          waveScale: 1 + (waveNum - 1) * 0.08,
        });
        this.waveTotalOrcs++;
      }
    }
    this.spawnQueue.sort((a, b) => a.t - b.t);
    this.sfx?.horn?.();
    this._notifyHUD();
  }

  _spawnUnit(typeId, x, y, ownerPadId = null, rally = null, waveScale = 1) {
    const cfg = UNITS[typeId];
    if (!cfg) return null;
    const hp = Math.round(cfg.hp * waveScale);
    const dmg = Math.round(cfg.damage * (1 + (waveScale - 1) * 0.55));
    const u = {
      id: uid(),
      type: typeId,
      team: cfg.team,
      x,
      y,
      hp,
      maxHp: hp,
      damage: dmg,
      attackRate: cfg.attackRate,
      attackCd: Math.random() * 0.35,
      range: cfg.range,
      speed: cfg.speed,
      radius: cfg.radius,
      ranged: !!cfg.ranged,
      projType: cfg.projType || null,
      cleave: cfg.cleave || 0,
      isBoss: !!cfg.isBoss,
      gold: cfg.gold || 0,
      ownerPadId,
      rally: rally ? { ...rally } : null,
      facing: cfg.team === "human" ? 1 : -1,
      walkPhase: Math.random() * Math.PI * 2,
      lunge: 0,
      hitFlash: 0,
      dead: false,
    };
    this.units.push(u);
    return u;
  }

  // --- Active Ability: Aimed Fire Volley ---
  toggleFireAim() {
    if (this.fireCooldown > 0 || this.gameOver) return false;
    this.fireAimMode = !this.fireAimMode;
    if (this.fireAimMode) {
      this.buildCardType = null;
      this.selectedPadId = null;
      this.cb.onSelectionChange?.(null);
    }
    this._notifyHUD();
    return this.fireAimMode;
  }

  castFireVolley(wx, wy) {
    if (this.fireCooldown > 0) return false;
    this.fireCooldown = FIRE_VOLLEY.cooldown;
    this.fireAimMode = false;
    for (let i = 0; i < FIRE_VOLLEY.arrowCount; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * FIRE_VOLLEY.radius * 0.85;
      const tx = wx + Math.cos(ang) * rad;
      const ty = wy + Math.sin(ang) * rad;
      this.volleyRain.push({
        delay: i * 0.065,
        t: 0,
        dur: 0.42,
        sx: tx - 140,
        sy: ty - 420,
        tx,
        ty,
        hit: false,
      });
    }
    this.sfx?.fireVolley?.();
    this._notifyHUD();
    return true;
  }

  // --- Monetization Reward Hooks ---
  grantEliteReinforcements() {
    const spots = [
      [830, 1620], [880, 1605], [930, 1605], [980, 1620],
    ];
    for (const [x, y] of spots) {
      this._spawnUnit("knight", x, y, null, { x, y: 1450 }, 1.25);
      this._spawnBurst(x, y - 10, "#ffd84d", 10, 80);
    }
    this._spawnUnit("archer", 855, 1680, null, { x: 855, y: 1560 }, 1.25);
    this._spawnUnit("archer", 945, 1680, null, { x: 945, y: 1560 }, 1.25);
    this._notifyHUD();
  }

  grantWallRepairAndRevive() {
    this.gameOver = false;
    this.paused = false;
    this.keepHp = this.keepMaxHp;
    for (const pad of this.pads) {
      if (pad.structure) pad.structure.hp = pad.structure.maxHp;
    }
    // Knock back & damage nearby orcs
    for (const u of this.units) {
      if (u.team === "orc" && !u.dead) {
        u.y = Math.max(920, u.y - 260);
        u.hp = Math.max(1, Math.round(u.hp * 0.65));
      }
    }
    this._spawnBurst(WORLD.keepX, WORLD.keepY - 40, "#8cffb8", 24, 140);
    this._notifyHUD();
  }

  // --- Main Fixed-Step Update ---
  update(dtRaw) {
    // FPS counter
    this._fpsFrames++;
    const now = performance.now();
    if (now - this._fpsLast >= 500) {
      this.fps = Math.round((this._fpsFrames * 1000) / (now - this._fpsLast));
      this._fpsFrames = 0;
      this._fpsLast = now;
    }

    // Smooth camera inertia even while paused
    if (this.pointers.size === 0 && (Math.abs(this.cam.vx) > 0.2 || Math.abs(this.cam.vy) > 0.2)) {
      this.cam.x += this.cam.vx * dtRaw;
      this.cam.y += this.cam.vy * dtRaw;
      this.cam.vx *= Math.pow(0.06, dtRaw);
      this.cam.vy *= Math.pow(0.06, dtRaw);
      this._clampCamera();
    }

    if (this.paused || this.gameOver) return;

    const dt = Math.min(dtRaw, 0.05) * this.speedMult;
    this.time += dt;

    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }

    // Wave countdown / spawn queue
    if (!this.waveActive) {
      this.waveCountdown -= dt;
      if (this.waveCountdown <= 0) {
        this.startWave(this.wave);
      }
    } else {
      for (let i = this.spawnQueue.length - 1; i >= 0; i--) {
        this.spawnQueue[i].t -= dt;
        if (this.spawnQueue[i].t <= 0) {
          const item = this.spawnQueue.splice(i, 1)[0];
          const spawned = this._spawnUnit(item.type, item.x, item.y, null, null, item.waveScale);
          if (spawned) spawned.laneBias = item.laneBias || 0;
        }
      }
      // Check wave clear
      const aliveOrcs = this.units.some((u) => u.team === "orc" && !u.dead);
      if (this.spawnQueue.length === 0 && !aliveOrcs) {
        const cfg = getWaveConfig(this.wave);
        this.waveActive = false;
        this.gold += cfg.reward;
        this.gems += this.wave % 5 === 0 ? 5 : 1;
        this.cb.onWaveClear?.(this.wave, cfg.reward);
        this.wave += 1;
        this.waveCountdown = PREP.betweenWaves;
        this.sfx?.coin?.();
        this._notifyHUD();
      }
    }

    this._updateStructures(dt);
    this._updateKeepDefense(dt);
    this._updatePeons(dt);
    this._updateUnits(dt);
    this._updateProjectiles(dt);
    this._updateVolleyRain(dt);
    this._updateParticles(dt);
    this._updateDamageNums(dt);
    this._updateCoinPops(dt);
  }

  // Central Keep fires light defensive arrows at the nearest orc in range
  _updateKeepDefense(dt) {
    this.keepAttackCd -= dt;
    if (this.keepAttackCd > 0) return;
    let target = null;
    let best = KEEP_DEFENSE.range;
    for (const u of this.units) {
      if (u.team !== "orc" || u.dead) continue;
      const d = dist(WORLD.keepX, WORLD.keepY, u.x, u.y);
      if (d < best) {
        best = d;
        target = u;
      }
    }
    if (!target) return;
    this.keepAttackCd = KEEP_DEFENSE.fireRate;
    this.projectiles.push({
      kind: "arrow",
      sx: WORLD.keepX,
      sy: WORLD.keepY - 150,
      tx: target.x,
      ty: target.y - 18,
      targetId: target.id,
      t: 0,
      dur: 0.42,
      arc: 70,
      damage: KEEP_DEFENSE.damage,
      splash: 0,
    });
    this.sfx?.arrow?.();
  }

  _updateStructures(dt) {
    for (const pad of this.pads) {
      const st = pad.structure;
      if (!st) continue;
      if (st.hitFlash > 0) st.hitFlash = Math.max(0, st.hitFlash - dt * 4);
      if (st.buildPop > 0) st.buildPop = Math.max(0, st.buildPop - dt * 4.5);

      const cfg = STRUCTURES[st.type];
      const lvIdx = st.level - 1;

      // Troop spawning (Barracks, Archer Tower, Knight Hall)
      if (cfg.spawnType) {
        const owned = this.units.filter((u) => !u.dead && u.ownerPadId === pad.id).length;
        if (owned < cfg.maxSquad[lvIdx]) {
          st.spawnTimer -= dt;
          if (st.spawnTimer <= 0) {
            st.spawnTimer = cfg.spawnInterval[lvIdx];
            const ang = Math.random() * Math.PI * 2;
            const rOff = 24 + Math.random() * 26;
            const rally = {
              x: st.rally.x + Math.cos(ang) * rOff,
              y: st.rally.y + Math.sin(ang) * rOff * 0.65,
            };
            const scale = 1 + lvIdx * 0.22;
            this._spawnUnit(cfg.spawnType, pad.x, pad.y - 12, pad.id, rally, scale);
          }
        }
      }

      // Ranged tower attacks (Archer Tower, Siege Catapult)
      if (cfg.range) {
        st.attackTimer -= dt;
        if (st.attackTimer <= 0) {
          const range = cfg.range[lvIdx];
          let target = null;
          let bestY = -Infinity;
          for (const u of this.units) {
            if (u.team === "orc" && !u.dead && dist(pad.x, pad.y, u.x, u.y) <= range) {
              // Prioritize furthest-advanced orc (highest Y)
              if (u.y > bestY) {
                bestY = u.y;
                target = u;
              }
            }
          }
          if (target) {
            st.attackTimer = cfg.fireRate[lvIdx];
            const isSiege = st.type === "siege";
            this.projectiles.push({
              kind: isSiege ? "boulder" : "arrow",
              sx: pad.x,
              sy: pad.y - (isSiege ? 48 : 72),
              tx: target.x,
              ty: target.y - 14,
              targetId: isSiege ? null : target.id,
              t: 0,
              dur: isSiege ? 0.68 : 0.36,
              arc: isSiege ? 135 : 58,
              damage: cfg.damage[lvIdx],
              splash: isSiege ? cfg.splash[lvIdx] : 0,
            });
            if (isSiege) this.sfx?.explosion?.();
            else this.sfx?.arrow?.();
          }
        }
      }
    }
  }

  _updateUnits(dt) {
    for (const u of this.units) {
      if (u.dead) continue;
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt * 5);
      if (u.lunge > 0) u.lunge = Math.max(0, u.lunge - dt * 5);
      if (u.attackCd > 0) u.attackCd -= dt;

      if (u.team === "human") {
        // Find nearest orc within aggro radius (340 for melee, 380 for ranged)
        const aggro = u.ranged ? 380 : 340;
        let target = null;
        let bestD = aggro;
        for (const e of this.units) {
          if (e.team !== "orc" || e.dead) continue;
          const d = dist(u.x, u.y, e.x, e.y);
          if (d < bestD) {
            bestD = d;
            target = e;
          }
        }

        if (target) {
          u.facing = target.x >= u.x ? 1 : -1;
          if (bestD <= u.range + target.radius) {
            // Attack!
            if (u.attackCd <= 0) {
              u.attackCd = u.attackRate;
              u.lunge = 1;
              if (u.ranged) {
                this.projectiles.push({
                  kind: "arrow",
                  sx: u.x,
                  sy: u.y - 26,
                  tx: target.x,
                  ty: target.y - 16,
                  targetId: target.id,
                  t: 0,
                  dur: 0.30,
                  arc: 42,
                  damage: u.damage,
                  splash: 0,
                });
                this.sfx?.arrow?.();
              } else {
                this._damageUnit(target, u.damage, true);
                if (u.cleave > 0) {
                  for (const other of this.units) {
                    if (other.team === "orc" && !other.dead && other.id !== target.id && dist(target.x, target.y, other.x, other.y) <= u.cleave) {
                      this._damageUnit(other, Math.round(u.damage * 0.55), false);
                    }
                  }
                }
                this.sfx?.clash?.();
              }
            }
          } else {
            // March toward orc
            const dx = (target.x - u.x) / bestD;
            const dy = (target.y - u.y) / bestD;
            u.x += dx * u.speed * dt;
            u.y += dy * u.speed * dt;
            u.walkPhase += dt * 11;
          }
        } else if (u.rally) {
          // Return to rally post
          const d = dist(u.x, u.y, u.rally.x, u.rally.y);
          if (d > 10) {
            u.facing = u.rally.x >= u.x ? 1 : -1;
            u.x += ((u.rally.x - u.x) / d) * u.speed * dt;
            u.y += ((u.rally.y - u.y) / d) * u.speed * dt;
            u.walkPhase += dt * 9;
          }
        }
      } else {
        // Orc AI: engage nearby human unit, blocking wall/structure, or march toward Human Keep
        let targetUnit = null;
        let bestUD = 185;
        for (const h of this.units) {
          if (h.team !== "human" || h.dead) continue;
          const d = dist(u.x, u.y, h.x, h.y);
          if (d < bestUD) {
            bestUD = d;
            targetUnit = h;
          }
        }

        // Check blocking Bastion Wall or forward structure
        let targetPad = null;
        let bestPD = 135;
        for (const pad of this.pads) {
          if (!pad.structure) continue;
          const d = dist(u.x, u.y, pad.x, pad.y);
          if (d < bestPD) {
            bestPD = d;
            targetPad = pad;
          }
        }

        if (targetUnit && bestUD <= bestPD + 35) {
          u.facing = targetUnit.x >= u.x ? 1 : -1;
          if (bestUD <= u.range + targetUnit.radius) {
            if (u.attackCd <= 0) {
              u.attackCd = u.attackRate;
              u.lunge = 1;
              this._damageUnit(targetUnit, u.damage, false);
              if (u.cleave > 0) {
                for (const other of this.units) {
                  if (other.team === "human" && !other.dead && other.id !== targetUnit.id && dist(targetUnit.x, targetUnit.y, other.x, other.y) <= u.cleave) {
                    this._damageUnit(other, Math.round(u.damage * 0.5), false);
                  }
                }
              }
            }
          } else {
            u.x += ((targetUnit.x - u.x) / bestUD) * u.speed * dt;
            u.y += ((targetUnit.y - u.y) / bestUD) * u.speed * dt;
            u.walkPhase += dt * 10;
          }
        } else if (targetPad) {
          u.facing = targetPad.x >= u.x ? 1 : -1;
          if (bestPD <= u.range + 46) {
            if (u.attackCd <= 0) {
              u.attackCd = u.attackRate;
              u.lunge = 1;
              const st = targetPad.structure;
              st.hp -= u.damage;
              st.hitFlash = 1;
              this._spawnBurst(targetPad.x, targetPad.y - 20, "#ffaa44", 5, 45);
              // Bastion Wall thorns damage
              const cfg = STRUCTURES[st.type];
              if (cfg.thorns) {
                this._damageUnit(u, cfg.thorns[st.level - 1], false);
              }
              if (st.hp <= 0) {
                this._spawnBurst(targetPad.x, targetPad.y - 20, "#d8c39a", 16, 95);
                targetPad.structure = null;
                if (this.selectedPadId === targetPad.id) {
                  this.selectedPadId = null;
                  this.cb.onSelectionChange?.(null);
                }
              }
            }
          } else {
            u.x += ((targetPad.x - u.x) / bestPD) * u.speed * dt;
            u.y += ((targetPad.y - u.y) / bestPD) * u.speed * dt;
            u.walkPhase += dt * 9;
          }
        } else {
          // March south toward Human Keep, holding a broad lane formation until near the citadel
          const formT = clamp((WORLD.keepY - 120 - u.y) / 520, 0, 1);
          const goalX = WORLD.keepX + (u.laneBias || 0) * formT;
          const dk = dist(u.x, u.y, goalX, WORLD.keepY);
          if (dk <= u.range + 65) {
            if (u.attackCd <= 0) {
              u.attackCd = u.attackRate;
              u.lunge = 1;
              this.keepHp = Math.max(0, this.keepHp - u.damage);
              this._spawnBurst(WORLD.keepX, WORLD.keepY - 40, "#ff7744", 7, 65);
              this._notifyHUD();
              if (this.keepHp <= 0 && !this.gameOver) {
                this.gameOver = true;
                this.cb.onDefeat?.(this.wave);
              }
            }
          } else {
            u.facing = goalX >= u.x ? 1 : -1;
            u.x += ((goalX - u.x) / dk) * u.speed * dt;
            u.y += ((WORLD.keepY - u.y) / dk) * u.speed * dt;
            u.walkPhase += dt * 9;
          }
        }
      }
    }

    // Soft unit separation so squads form readable ranks rather than stacking on one pixel
    const len = this.units.length;
    for (let i = 0; i < len; i++) {
      const a = this.units[i];
      if (a.dead) continue;
      for (let j = i + 1; j < len; j++) {
        const b = this.units[j];
        if (b.dead) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minSep = (a.radius + b.radius) * 0.92;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.01 && d2 < minSep * minSep) {
          const d = Math.sqrt(d2);
          const push = (minSep - d) * 0.25;
          const nx = dx / d;
          const ny = dy / d;
          a.x -= nx * push;
          a.y -= ny * push;
          b.x += nx * push;
          b.y += ny * push;
        }
      }
    }

    // Prune dead units
    if (this.units.some((u) => u.dead)) {
      this.units = this.units.filter((u) => !u.dead);
    }
  }

  _damageUnit(target, amount, showNumber = true) {
    if (target.dead) return;
    target.hp -= amount;
    target.hitFlash = 1;
    this._spawnBurst(target.x, target.y - 24, target.team === "orc" ? "#ffcf5c" : "#8fd4ff", 5, 58);

    if (showNumber && target.team === "orc") {
      this._spawnDamageNumber(target.x, target.y - (target.isBoss ? 68 : 42), amount);
    }

    if (target.hp <= 0) {
      target.dead = true;
      this._spawnBurst(target.x, target.y - 20, target.team === "orc" ? "#ff9838" : "#6ab7ff", target.isBoss ? 20 : 10, target.isBoss ? 120 : 75);
      if (target.team === "orc") {
        this.gold += target.gold;
        this._spawnCoinPop(target.x, target.y - (target.isBoss ? 60 : 36), target.gold);
        this.sfx?.coin?.();
        this.waveKilledOrcs++;
        this._notifyHUD();
      }
    }
  }

  // Strictly spaced damage numbers: max 8 active, >= 38px screen-space separation (ZERO collisions!)
  _spawnDamageNumber(wx, wy, amount) {
    if (this.damageNums.length >= 8) return;
    const sc = this.worldToScreen(wx, wy);
    for (const dn of this.damageNums) {
      const other = this.worldToScreen(dn.x, dn.y);
      if (Math.hypot(sc.x - other.x, sc.y - other.y) < 38) {
        return; // Skip if too close on screen
      }
    }
    this.damageNums.push({
      x: wx,
      y: wy,
      text: String(Math.round(amount)),
      life: 0,
      maxLife: 0.78,
      big: amount >= 65,
    });
  }

  _updateProjectiles(dt) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.t += dt / p.dur;
      if (p.targetId) {
        const tgt = this.units.find((u) => u.id === p.targetId && !u.dead);
        if (tgt) {
          p.tx = tgt.x;
          p.ty = tgt.y - 18;
        }
      }
      if (p.t >= 1) {
        if (p.splash > 0) {
          this._spawnBurst(p.tx, p.ty, "#ff9933", 14, 105);
          for (const u of this.units) {
            if (u.team === "orc" && !u.dead && dist(p.tx, p.ty, u.x, u.y) <= p.splash) {
              this._damageUnit(u, p.damage, true);
            }
          }
        } else if (p.targetId) {
          const tgt = this.units.find((u) => u.id === p.targetId && !u.dead);
          if (tgt) this._damageUnit(tgt, p.damage, true);
        }
        this.projectiles.splice(i, 1);
      }
    }
  }

  _updateVolleyRain(dt) {
    for (let i = this.volleyRain.length - 1; i >= 0; i--) {
      const v = this.volleyRain[i];
      if (v.delay > 0) {
        v.delay -= dt;
        continue;
      }
      v.t += dt / v.dur;
      if (v.t >= 1 && !v.hit) {
        v.hit = true;
        this._spawnBurst(v.tx, v.ty, "#ff9d2e", 11, 90);
        for (const u of this.units) {
          if (u.team === "orc" && !u.dead && dist(v.tx, v.ty, u.x, u.y) <= FIRE_VOLLEY.splashRadius) {
            this._damageUnit(u, FIRE_VOLLEY.damagePerArrow, true);
          }
        }
        this.volleyRain.splice(i, 1);
      }
    }
  }

  // Floating gold coin reward "+16" that drifts gently upward
  _spawnCoinPop(wx, wy, amount) {
    if (!amount) return;
    if (this.coinPops.length >= 7) this.coinPops.shift();
    // Nudge sideways if another coin pop is right on top of it
    let x = wx + 26;
    for (const c of this.coinPops) {
      if (Math.hypot(c.x - x, c.y - wy) < 46) x += 44;
    }
    this.coinPops.push({ x, y: wy, amount, life: 0, maxLife: 1.15 });
  }

  _updateCoinPops(dt) {
    for (let i = this.coinPops.length - 1; i >= 0; i--) {
      const c = this.coinPops[i];
      c.life += dt;
      c.y -= 34 * dt;
      if (c.life >= c.maxLife) this.coinPops.splice(i, 1);
    }
  }

  canUpgradePad(pad) {
    const st = pad.structure;
    if (!st || st.level >= 3) return false;
    return this.gold >= STRUCTURES[st.type].upgradeCosts[st.level];
  }

  _spawnBurst(x, y, color, count, speed) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = speed * (0.35 + Math.random() * 0.65);
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - 25,
        r: 2.8 + Math.random() * 3.8,
        color,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.22,
      });
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
    }
  }

  _updateDamageNums(dt) {
    for (let i = this.damageNums.length - 1; i >= 0; i--) {
      const d = this.damageNums[i];
      d.life += dt;
      d.y -= 28 * dt;
      if (d.life >= d.maxLife) this.damageNums.splice(i, 1);
    }
  }

  // --- High-DPI 2.5D Render ---
  render() {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Background valley edge color
    ctx.fillStyle = "#5c8c34";
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Apply camera transform
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    // 1. Baked sunlit valley terrain + curved stone Citadel fortress wall
    ctx.drawImage(this.terrain, 0, 0);

    // 2. Build Pads (circular recessed stone-and-gold pads on ground layer)
    const padSprite = this.sprites.build_pad;
    for (const pad of this.pads) {
      if (pad.structure) continue;
      const isSelected = this.selectedPadId === pad.id;
      const isEligibleCard = this.buildCardType && STRUCTURES[this.buildCardType].padTypes.includes(pad.type);

      // Soft ground shadow
      ctx.fillStyle = "rgba(38, 56, 20, 0.28)";
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y + 4, 52, 34, 0, 0, Math.PI * 2);
      ctx.fill();

      // Draw circular stone-and-gold build pad sprite
      if (padSprite) {
        const w = pad.type === "wall" ? 96 : 104;
        const h = w * 0.72;
        ctx.drawImage(padSprite, pad.x - w / 2, pad.y - h / 2, w, h);
      }

      // Choke-line wall pads carry a subtle stone-and-shield emblem so defensive spots read at a glance
      if (pad.type === "wall") {
        ctx.save();
        ctx.translate(pad.x, pad.y - 1);
        ctx.globalAlpha = 0.78;
        ctx.fillStyle = "#4f86d6";
        ctx.strokeStyle = "#e8c45e";
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(-11, -12);
        ctx.lineTo(11, -12);
        ctx.lineTo(11, 1);
        ctx.quadraticCurveTo(10, 11, 0, 15);
        ctx.quadraticCurveTo(-10, 11, -11, 1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.strokeStyle = "rgba(255, 244, 200, 0.9)";
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-6, -2);
        ctx.lineTo(6, -2);
        ctx.moveTo(0, -8);
        ctx.lineTo(0, 7);
        ctx.stroke();
        ctx.restore();
      }

      // Highlight pulse when a build card is active or pad is tapped
      if (isSelected || isEligibleCard) {
        const pulse = 0.65 + 0.35 * Math.sin(this.time * 6);
        ctx.strokeStyle = isSelected ? "#fff29c" : `rgba(255, 226, 102, ${pulse.toFixed(2)})`;
        ctx.lineWidth = isSelected ? 5 : 4;
        ctx.beginPath();
        ctx.ellipse(pad.x, pad.y, 58, 41, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 3. Collect all Y-sorted 2.5D renderables (Keep, Structures, Units, Env Props)
    const drawList = [];

    // Central Human Keep
    drawList.push({
      y: WORLD.keepY,
      draw: () => this._drawKeep(ctx),
    });

    // Built Structures
    for (const pad of this.pads) {
      if (!pad.structure) continue;
      drawList.push({
        y: pad.y,
        draw: () => this._drawStructure(ctx, pad),
      });
    }

    // Environment Props (Cliffs, Pine Trees, Orc Banners)
    for (const prop of this.envProps) {
      drawList.push({
        y: prop.y,
        draw: () => this._drawEnvProp(ctx, prop),
      });
    }

    // Gem veins
    for (const v of this.veins) {
      drawList.push({ y: v.y, draw: () => this._drawVein(ctx, v) });
    }

    // Peon workers
    for (const p of this.peons) {
      drawList.push({ y: p.y, draw: () => this._drawPeon(ctx, p) });
    }

    // Units (Humans & Orcs)
    for (const u of this.units) {
      if (u.dead) continue;
      drawList.push({
        y: u.y,
        draw: () => this._drawUnit(ctx, u),
      });
    }

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 4. Projectiles (Arrows & Siege Boulders)
    this._drawProjectiles(ctx);

    // 5. Fire Volley Meteor-Arrows
    this._drawVolleyRain(ctx);

    // 6. Compact Hit Sparks & Burst Particles
    for (const p of this.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 7. Aiming Reticle for Fire Volley or Rally mode
    if (this.fireAimMode && this.hoverWorld) {
      ctx.save();
      ctx.strokeStyle = "rgba(255, 130, 35, 0.9)";
      ctx.fillStyle = "rgba(255, 120, 20, 0.16)";
      ctx.lineWidth = 4;
      ctx.setLineDash([12, 8]);
      ctx.beginPath();
      ctx.ellipse(this.hoverWorld.x, this.hoverWorld.y, FIRE_VOLLEY.radius, FIRE_VOLLEY.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 8. Crisp, non-overlapping bold white dark-outlined Damage Numbers
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const dn of this.damageNums) {
      const alpha = dn.life < 0.55 ? 1 : 1 - (dn.life - 0.55) / (dn.maxLife - 0.55);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      const sz = dn.big ? 30 : 25;
      ctx.font = `900 ${sz}px "Fredoka", "Trebuchet MS", system-ui, sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(20, 16, 12, 0.92)";
      ctx.strokeText(dn.text, dn.x, dn.y);
      ctx.fillStyle = dn.big ? "#ffe875" : "#ffffff";
      ctx.fillText(dn.text, dn.x, dn.y);
    }
    ctx.globalAlpha = 1;

    // 9. Floating gold coin rewards
    for (const c of this.coinPops) {
      const alpha = c.life < 0.8 ? 1 : 1 - (c.life - 0.8) / (c.maxLife - 0.8);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      const txt = "+" + c.amount;
      ctx.font = '900 22px "Fredoka", "Trebuchet MS", system-ui, sans-serif';
      const tw = ctx.measureText(txt).width;
      const cx0 = c.x - tw / 2 - 4;
      ctx.fillStyle = "#f6bc26";
      ctx.strokeStyle = "#8a5608";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx0, c.y, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fff1a0";
      ctx.beginPath();
      ctx.arc(cx0 - 2.5, c.y - 2.5, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = "rgba(40, 24, 4, 0.92)";
      ctx.strokeText(txt, c.x + 8, c.y);
      ctx.fillStyle = "#ffd84a";
      ctx.fillText(txt, c.x + 8, c.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  _drawKeep(ctx) {
    const img = this.sprites.keep;
    const x = WORLD.keepX;
    const y = WORLD.keepY;
    // Soft ground shadow
    ctx.fillStyle = "rgba(35, 28, 16, 0.34)";
    ctx.beginPath();
    ctx.ellipse(x, y + 6, 86, 46, 0, 0, Math.PI * 2);
    ctx.fill();

    if (img) {
      const scale = 0.86;
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, x - w / 2, y - h + 26, w, h);
    }

    // Keep HP bar only if damaged
    if (this.keepSelected) {
      ctx.strokeStyle = "#fff29c";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(x, y + 6, 96, 52, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (this.keepHp < this.keepMaxHp) {
      this._drawHpBar(ctx, x, y - 165, 92, 9, this.keepHp / this.keepMaxHp, "#3898ff");
    }
  }

  _drawStructure(ctx, pad) {
    const st = pad.structure;
    const cfg = STRUCTURES[st.type];
    const img = this.sprites[cfg.sprite];
    const isSelected = this.selectedPadId === pad.id;

    // Subtle radiant gold aura ring for Lv. 2 / Lv. 3 upgrades
    if (st.level >= 2) {
      ctx.save();
      ctx.strokeStyle = st.level === 3 ? "rgba(255, 218, 74, 0.85)" : "rgba(255, 218, 74, 0.45)";
      ctx.lineWidth = st.level === 3 ? 4.5 : 3;
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y + 4, 62, 39, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (isSelected) {
      ctx.strokeStyle = "#fff29c";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y + 4, 68, 44, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Show attack range ring for Archer/Siege towers when selected
      if (cfg.range) {
        const r = cfg.range[st.level - 1];
        ctx.save();
        ctx.strokeStyle = "rgba(130, 215, 255, 0.45)";
        ctx.fillStyle = "rgba(80, 170, 255, 0.08)";
        ctx.lineWidth = 3;
        ctx.setLineDash([10, 8]);
        ctx.beginPath();
        ctx.arc(pad.x, pad.y, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Soft elliptical drop shadow
    ctx.fillStyle = "rgba(35, 32, 18, 0.34)";
    ctx.beginPath();
    ctx.ellipse(pad.x, pad.y + 6, 62, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    // Draw sculpted 2.5D structure sprite
    const pop = st.buildPop > 0 ? 1 + Math.sin(st.buildPop * Math.PI) * 0.14 : 1;
    const lvScale = 1 + (st.level - 1) * 0.055;
    const scale = cfg.drawScale * lvScale * pop;
    if (img) {
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, pad.x - w / 2, pad.y - h + 22, w, h);

      // Subtle golden upgrade stars above Lv. 2 & Lv. 3 buildings
      if (st.level >= 2) {
        const sy = pad.y - h + 14;
        ctx.font = `900 18px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = "rgba(30, 20, 6, 0.85)";
        const stars = st.level === 3 ? "★★★" : "★★";
        ctx.strokeText(stars, pad.x, sy);
        ctx.fillStyle = "#ffd94a";
        ctx.fillText(stars, pad.x, sy);
      }
    }

    if (st.hp < st.maxHp) {
      this._drawHpBar(ctx, pad.x, pad.y - 110, 68, 7, st.hp / st.maxHp, "#3898ff");
    }

    // Upgrade-ready badge: subtle pulsing green/gold up-arrow when the player can afford the next level
    if (this.canUpgradePad(pad)) {
      const imgH = img ? img.height * cfg.drawScale * lvScale : 150;
      const pulse = Math.sin(this.time * 4.2 + pad.x * 0.01);
      const by = pad.y - imgH + (st.level >= 2 ? -6 : 4) - 16 - pulse * 3;
      const sc = 1 + pulse * 0.06;
      ctx.save();
      ctx.translate(pad.x, by);
      ctx.scale(sc, sc);
      ctx.fillStyle = "rgba(34, 150, 74, 0.95)";
      ctx.strokeStyle = "#ffd84a";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "rgba(10, 50, 22, 0.85)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(8, 0);
      ctx.lineTo(3.5, 0);
      ctx.lineTo(3.5, 8);
      ctx.lineTo(-3.5, 8);
      ctx.lineTo(-3.5, 0);
      ctx.lineTo(-8, 0);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawVein(ctx, v) {
    const img = this.sprites.gem_vein;
    if (!img) return;
    const scale = 0.62;
    const w = img.width * scale;
    const h = img.height * scale;
    const glow = 0.22 + 0.1 * Math.sin(this.time * 2.4 + v.x);
    const g = ctx.createRadialGradient(v.x, v.y - 30, 6, v.x, v.y - 30, 70);
    g.addColorStop(0, "rgba(190, 110, 255, " + glow.toFixed(3) + ")");
    g.addColorStop(1, "rgba(190, 110, 255, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(v.x, v.y - 30, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(30, 46, 18, 0.30)";
    ctx.beginPath();
    ctx.ellipse(v.x, v.y + 4, w * 0.42, w * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(img, v.x - w / 2, v.y - h + 12, w, h);
  }

  _drawPeon(ctx, p) {
    const img = this.sprites.unit_peon;
    if (!img) return;
    const scale = 0.5;
    const w = img.width * scale;
    const h = img.height * scale;
    const mining = p.state === "mining";
    const bob = mining ? Math.abs(Math.sin(p.walkPhase)) * 4 : Math.abs(Math.sin(p.walkPhase)) * 3.5;
    ctx.fillStyle = "rgba(25, 36, 15, 0.34)";
    ctx.beginPath();
    ctx.ellipse(p.x, p.y + 2, w * 0.34, w * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(p.x, p.y - bob);
    if (p.facing < 0) ctx.scale(-1, 1);
    if (mining) ctx.rotate(Math.sin(p.walkPhase) * 0.16);
    ctx.drawImage(img, -w / 2, -h + 6, w, h);
    ctx.restore();
    if (p.carrying) {
      const gy = p.y - h - bob - 4;
      ctx.save();
      ctx.translate(p.x, gy);
      ctx.shadowColor = "rgba(200, 120, 255, 0.9)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = "#b45cff";
      ctx.strokeStyle = "#f0d6ff";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(6, -2);
      ctx.lineTo(0, 8);
      ctx.lineTo(-6, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawEnvProp(ctx, prop) {
    const img = this.sprites[prop.kind];
    if (!img) return;
    const w = img.width * prop.scale;
    const h = img.height * prop.scale;

    // Ground shadow
    ctx.fillStyle = "rgba(30, 46, 18, 0.28)";
    ctx.beginPath();
    ctx.ellipse(prop.x, prop.y + 4, w * 0.36, w * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(prop.x, prop.y);
    if (prop.flip) ctx.scale(-1, 1);
    // Gentle breeze sway on orc banners
    if (prop.kind === "orc_banner") {
      ctx.rotate(Math.sin(this.time * 2.5 + prop.x) * 0.03);
    }
    ctx.drawImage(img, -w / 2, -h + 14, w, h);
    ctx.restore();
  }

  _drawUnit(ctx, u) {
    const cfg = UNITS[u.type];
    const img = this.sprites[cfg.sprite];
    if (!img) return;

    const bob = Math.abs(Math.sin(u.walkPhase)) * 5;
    const lungeOffset = u.lunge * 9 * (u.team === "human" ? -1 : 1);
    const w = img.width * cfg.drawScale;
    const h = img.height * cfg.drawScale;

    // Soft elliptical drop shadow
    ctx.fillStyle = "rgba(25, 36, 15, 0.36)";
    ctx.beginPath();
    ctx.ellipse(u.x, u.y + 2, w * 0.34, w * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(u.x, u.y - bob + lungeOffset);
    // Subtle flip so units face their target naturally
    if (u.team === "human" && u.facing < 0) ctx.scale(-1, 1);
    if (u.team === "orc" && u.facing > 0) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h + 8, w, h);
    ctx.restore();

    // Sleek tiny HP bar ONLY on damaged units or bosses
    if (u.hp < u.maxHp || u.isBoss) {
      const bw = u.isBoss ? 64 : 36;
      const bh = u.isBoss ? 7 : 5.5;
      const col = u.team === "human" ? "#38a4ff" : "#ef3b3b";
      this._drawHpBar(ctx, u.x, u.y - h - 4, bw, bh, clamp(u.hp / u.maxHp, 0, 1), col);
    }
  }

  _drawHpBar(ctx, cx, y, w, h, ratio, color) {
    const x = cx - w / 2;
    ctx.fillStyle = "rgba(16, 20, 28, 0.85)";
    ctx.beginPath();
    ctx.roundRect(x - 1.5, y - 1.5, w + 3, h + 3, h);
    ctx.fill();

    if (ratio > 0) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.roundRect(x, y, Math.max(3, w * ratio), h, h);
      ctx.fill();
    }
  }

  _drawProjectiles(ctx) {
    for (const p of this.projectiles) {
      const t = clamp(p.t, 0, 1);
      const x = p.sx + (p.tx - p.sx) * t;
      const y = p.sy + (p.ty - p.sy) * t - Math.sin(t * Math.PI) * p.arc;
      const prevT = Math.max(0, t - 0.06);
      const px = p.sx + (p.tx - p.sx) * prevT;
      const py = p.sy + (p.ty - p.sy) * prevT - Math.sin(prevT * Math.PI) * p.arc;
      const ang = Math.atan2(y - py, x - px);

      if (p.kind === "boulder") {
        // Flaming siege boulder with golden spark trail
        ctx.save();
        ctx.strokeStyle = "rgba(255, 160, 48, 0.65)";
        ctx.lineWidth = 8;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x, y);
        ctx.stroke();

        ctx.fillStyle = "#5c4a3a";
        ctx.strokeStyle = "#ff9d2e";
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(x, y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        // Crisp glowing golden-white arrow streak
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.strokeStyle = "rgba(255, 232, 130, 0.65)";
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(6, 0);
        ctx.stroke();
        ctx.fillStyle = "#fff9d6";
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(1, -3.5);
        ctx.lineTo(1, 3.5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  }

  _drawVolleyRain(ctx) {
    for (const v of this.volleyRain) {
      if (v.delay > 0) continue;
      const t = clamp(v.t, 0, 1);
      const x = v.sx + (v.tx - v.sx) * t;
      const y = v.sy + (v.ty - v.sy) * t;
      const ang = Math.atan2(v.ty - v.sy, v.tx - v.sx);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      const grad = ctx.createLinearGradient(-46, 0, 12, 0);
      grad.addColorStop(0, "rgba(255, 110, 20, 0)");
      grad.addColorStop(0.6, "rgba(255, 165, 35, 0.85)");
      grad.addColorStop(1, "#fff6b0");
      ctx.strokeStyle = grad;
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-46, 0);
      ctx.lineTo(10, 0);
      ctx.stroke();
      ctx.restore();
    }
  }

  // --- Touch & Mouse Input (1-finger pan, 2-finger pinch zoom, tap selection) ---
  _initInput() {
    const c = this.canvas;
    c.addEventListener("pointerdown", (e) => {
      this.sfx?.unlock?.();
      c.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.cam.vx = 0;
      this.cam.vy = 0;

      if (this.pointers.size === 1) {
        this.dragMoved = 0;
        this.lastPan = { x: e.clientX, y: e.clientY, t: performance.now() };
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        this.pinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        this.pinchMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      }
    });

    c.addEventListener("pointermove", (e) => {
      this.hoverWorld = this.screenToWorld(e.clientX, e.clientY);
      if (!this.pointers.has(e.pointerId)) return;
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (this.pointers.size === 1 && this.lastPan) {
        const dx = e.clientX - this.lastPan.x;
        const dy = e.clientY - this.lastPan.y;
        this.dragMoved += Math.hypot(dx, dy);
        if (this.dragMoved > 6) {
          this.cam.x -= dx / this.cam.zoom;
          this.cam.y -= dy / this.cam.zoom;
          const dt = Math.max(0.008, (performance.now() - this.lastPan.t) / 1000);
          this.cam.vx = (-dx / this.cam.zoom) / dt * 0.35;
          this.cam.vy = (-dy / this.cam.zoom) / dt * 0.35;
          this._clampCamera();
        }
        this.lastPan = { x: e.clientX, y: e.clientY, t: performance.now() };
      } else if (this.pointers.size === 2) {
        const pts = [...this.pointers.values()];
        const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        const newMid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
        if (this.pinchDist > 10) {
          const factor = newDist / this.pinchDist;
          const worldBefore = this.screenToWorld(newMid.x, newMid.y);
          this.cam.zoom = clamp(this.cam.zoom * factor, WORLD.minZoom, WORLD.maxZoom);
          const worldAfter = this.screenToWorld(newMid.x, newMid.y);
          this.cam.x += worldBefore.x - worldAfter.x;
          this.cam.y += worldBefore.y - worldAfter.y;
          this._clampCamera();
        }
        this.pinchDist = newDist;
        this.pinchMid = newMid;
        this.dragMoved = 999;
      }
    });

    const endPtr = (e) => {
      if (this.pointers.size === 1 && this.dragMoved < 11) {
        this._handleTap(e.clientX, e.clientY);
      }
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.pinchDist = 0;
      if (this.pointers.size === 1) {
        const p = [...this.pointers.values()][0];
        this.lastPan = { x: p.x, y: p.y, t: performance.now() };
      } else {
        this.lastPan = null;
      }
    };
    c.addEventListener("pointerup", endPtr);
    c.addEventListener("pointercancel", endPtr);

    c.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      const before = this.screenToWorld(e.clientX, e.clientY);
      this.cam.zoom = clamp(this.cam.zoom * factor, WORLD.minZoom, WORLD.maxZoom);
      const after = this.screenToWorld(e.clientX, e.clientY);
      this.cam.x += before.x - after.x;
      this.cam.y += before.y - after.y;
      this._clampCamera();
    }, { passive: false });
  }

  _handleTap(sx, sy) {
    const w = this.screenToWorld(sx, sy);

    // 1. Fire Volley aimed cast
    if (this.fireAimMode) {
      this.castFireVolley(w.x, w.y);
      return;
    }

    // 2. Rally point assignment
    if (this.rallyModePadId) {
      const pad = this.pads.find((p) => p.id === this.rallyModePadId);
      if (pad && pad.structure) {
        pad.structure.rally = { x: clamp(w.x, 300, 1500), y: clamp(w.y, 850, 2000) };
        for (const u of this.units) {
          if (u.ownerPadId === pad.id) u.rally = { ...pad.structure.rally };
        }
        this._spawnBurst(w.x, w.y, "#74d4ff", 10, 60);
      }
      this.rallyModePadId = null;
      return;
    }

    // 2b. Tap on the central Keep -> Keep sheet (HP + Train Peon)
    const keepImg = this.sprites.keep;
    const keepTop = WORLD.keepY - (keepImg ? keepImg.height * 0.86 : 200) + 26;
    if (Math.abs(w.x - WORLD.keepX) < 80 && w.y > keepTop && w.y < WORLD.keepY + 30 && !(this.buildCardType)) {
      this.buildCardType = null;
      this.selectedPadId = null;
      this.keepSelected = true;
      this.cb.onSelectionChange?.({ keep: true });
      this._notifyHUD();
      return;
    }
    this.keepSelected = false;

    // 3. Check tap on any build pad or structure
    let hitPad = null;
    let bestD = 72;
    for (const pad of this.pads) {
      const d = dist(w.x, w.y, pad.x, pad.y - (pad.structure ? 22 : 0));
      if (d < bestD) {
        bestD = d;
        hitPad = pad;
      }
    }

    if (hitPad) {
      // If a bottom build card is active and pad is empty & eligible, build directly!
      if (this.buildCardType && !hitPad.structure && STRUCTURES[this.buildCardType].padTypes.includes(hitPad.type)) {
        this.buildOnPad(hitPad.id, this.buildCardType);
        return;
      }
      this.buildCardType = null;
      this.selectedPadId = hitPad.id;
      this.cb.onSelectionChange?.(hitPad);
      this._notifyHUD();
      return;
    }

    // 4. Tapped open ground -> dismiss selection cleanly
    this.buildCardType = null;
    this.selectedPadId = null;
    this.keepSelected = false;
    this.cb.onSelectionChange?.(null);
    this._notifyHUD();
  }

  selectBuildCard(typeId) {
    if (this.buildCardType === typeId) {
      this.buildCardType = null;
    } else {
      this.buildCardType = typeId;
      this.selectedPadId = null;
      this.fireAimMode = false;
      this.cb.onSelectionChange?.(null);
    }
    this._notifyHUD();
  }

  getWaveProgress() {
    // Returns 0..1 fraction of human advantage for the red-vs-blue top bar
    if (!this.waveActive || this.waveTotalOrcs === 0) return 0.55;
    const ratio = this.waveKilledOrcs / this.waveTotalOrcs;
    return clamp(0.28 + ratio * 0.62, 0.15, 0.92);
  }

  _notifyHUD() {
    this.cb.onHudUpdate?.({
      gold: this.gold,
      gems: this.gems,
      wave: this.wave,
      keepHp: this.keepHp,
      keepMaxHp: this.keepMaxHp,
      progress: this.getWaveProgress(),
      fireCooldown: this.fireCooldown,
      fireMaxCooldown: FIRE_VOLLEY.cooldown,
      fireAimMode: this.fireAimMode,
      buildCardType: this.buildCardType,
    });
  }
}
