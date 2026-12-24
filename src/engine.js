// Bastion — High-DPI 2.5D Canvas RTS Engine (Hero Commander, Royal Decree Perks, Contested Veins, Counter-Waves & Juice)

import { WORLD, INITIAL_STATE, STRUCTURES, UNITS, BUILD_PADS, SPAWN_LANES, FIRE_VOLLEY, PREP, KEEP_DEFENSE, HERO, PEONS, GEM_VEINS, PERKS, getWaveConfig } from "./config.js?v=20261224b";
import { bakeTerrainCanvas, generateEnvironmentProps } from "./sprites.js?v=20261224b";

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

    this.cam = {
      x: WORLD.defaultCam.x,
      y: WORLD.defaultCam.y,
      zoom: WORLD.defaultCam.zoom,
      vx: 0,
      vy: 0,
    };

    this.viewW = 390;
    this.viewH = 844;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.pointers = new Map();
    this.pinchDist = 0;
    this.pinchMid = null;
    this.dragMoved = 0;
    this.lastPan = null;
    this.hoverWorld = null;

    this.buildCardType = null;
    this.selectedPadId = null;
    this.keepSelected = false;
    this.fireAimMode = false;
    this.rallyModePadId = null;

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
    this.pendingDecree = false;
    this.keepAttackCd = 0.8;
    this.waveTotalOrcs = 0;
    this.waveKilledOrcs = 0;
    this.spawnQueue = [];
    this.gameOver = false;
    this.paused = false;
    this.fireCooldown = 0;
    this.fireAimMode = false;
    this.buildCardType = null;
    this.selectedPadId = null;
    this.keepSelected = false;
    this.rallyModePadId = null;

    // Roguelite stackable perks (perkId -> stack count)
    this.perks = {};

    // Micro screen-shake
    this.shakeMag = 0;
    this.shakeX = 0;
    this.shakeY = 0;

    this.units = [];
    this.projectiles = [];
    this.particles = [];
    this.damageNums = [];
    this.coinPops = [];
    this.volleyRain = [];
    this.rings = [];
    this.slashArcs = [];

    // Build pads (castle-only start)
    this.pads = BUILD_PADS.map((p) => ({ ...p, structure: null }));

    // Gem veins (3 safe courtyard + 2 contested rich midfield veins)
    this.veins = GEM_VEINS.map((v) => ({ ...v }));
    this.peonDeposits = 0;
    this.richDeposits = 0;
    this.peonRetreats = 0;
    this.peons = [];
    for (let i = 0; i < PEONS.start; i++) this._spawnPeon(i);

    // Controllable Paladin Hero Commander
    this.hero = this._createHero();

    this.resetCamera();
    this._notifyHUD();
  }

  _createHero() {
    const hStack = this.perkCount("heroic_cleave");
    const maxHp = Math.round(HERO.hp * (1 + hStack * 0.25));
    return {
      id: uid(),
      x: WORLD.keepX,
      y: WORLD.keepY - 98,
      hp: maxHp,
      maxHp,
      damage: Math.round(HERO.damage * (1 + hStack * 0.45)),
      attackCd: 0,
      warCryCd: 3.0,
      outOfCombatT: 0,
      moveTarget: null,
      facing: 1,
      walkPhase: 0,
      lunge: 0,
      hitFlash: 0,
      dead: false,
      respawnT: 0,
      buffT: 0,
    };
  }

  perkCount(id) {
    return this.perks[id] || 0;
  }

  addShake(amount) {
    this.shakeMag = Math.min(13, Math.max(this.shakeMag, amount));
  }

  addRing(x, y, maxR, color, dur = 0.45, lineWidth = 4) {
    this.rings.push({ x, y, maxR, color, life: 0, dur, lineWidth });
  }

  // --- Royal Decree (Pick 1 of 3 Perks between waves) ---
  rollDecreeChoices() {
    const pool = [...PERKS];
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    return pool.slice(0, 3);
  }

  applyPerk(perkId) {
    const perk = PERKS.find((p) => p.id === perkId);
    if (!perk) return false;
    this.perks[perkId] = (this.perks[perkId] || 0) + 1;

    if (perkId === "heroic_cleave" && this.hero) {
      const hStack = this.perkCount("heroic_cleave");
      const newMax = Math.round(HERO.hp * (1 + hStack * 0.25));
      const gain = newMax - this.hero.maxHp;
      this.hero.maxHp = newMax;
      if (!this.hero.dead) this.hero.hp = Math.min(newMax, this.hero.hp + Math.max(gain, 120));
      this.hero.damage = Math.round(HERO.damage * (1 + hStack * 0.45));
      this.addRing(this.hero.x, this.hero.y, 120, "#ffe46b", 0.5, 5);
    } else if (perkId === "royal_restoration") {
      this.keepMaxHp += 200;
      this.keepHp = Math.min(this.keepMaxHp, this.keepHp + 300);
      for (const pad of this.pads) {
        if (pad.structure) {
          pad.structure.hp = Math.min(pad.structure.maxHp, pad.structure.hp + Math.round(pad.structure.maxHp * 0.5));
        }
      }
      this.addRing(WORLD.keepX, WORLD.keepY, 180, "#7dffb3", 0.6, 5);
    }

    this._spawnBurst(WORLD.keepX, WORLD.keepY - 60, "#ffe46b", 18, 110);
    this.sfx?.perk?.();
    this.pendingDecree = false;
    this.paused = false;
    this._notifyHUD();
    return true;
  }

  // --- Call Wave Early (instant bonus coins!) ---
  getEarlyWaveBonus() {
    if (this.waveActive || this.pendingDecree || this.waveCountdown <= 0.4) return 0;
    return Math.max(10, Math.round(this.waveCountdown * 6));
  }

  callWaveEarly() {
    const bonus = this.getEarlyWaveBonus();
    if (bonus <= 0) return 0;
    this.gold += bonus;
    this._spawnCoinPop(WORLD.keepX, WORLD.keepY - 155, bonus);
    this.sfx?.coin?.();
    this.startWave(this.wave);
    return bonus;
  }

  // --- Peons & Contested Midfield Gem Veins ---
  _isVeinSafe(v) {
    if (!v.rich) return true;
    const orcNear = this.units.some((u) => u.team === "orc" && !u.dead && dist(u.x, u.y, v.x, v.y) < 220);
    if (!orcNear) return true;
    // Safe if a friendly structure or the Hero is guarding nearby
    const structGuard = this.pads.some((p) => p.structure && dist(p.x, p.y, v.x, v.y) < 240);
    const heroGuard = this.hero && !this.hero.dead && dist(this.hero.x, this.hero.y, v.x, v.y) < 220;
    return structGuard || heroGuard;
  }

  _pickVeinForPeon(peon) {
    // Prefer a safe Rich Midfield Vein (3x coins!) if not overcrowded, otherwise starter veins
    const richSafe = this.veins.filter((v) => v.rich && this._isVeinSafe(v));
    if (richSafe.length > 0) {
      // Spread peons evenly across safe rich veins (up to 2 per rich vein)
      richSafe.sort((a, b) => {
        const ca = this.peons.filter((p) => p.id !== peon.id && p.veinId === a.id).length;
        const cb = this.peons.filter((p) => p.id !== peon.id && p.veinId === b.id).length;
        return ca - cb;
      });
      const assigned = this.peons.filter((p) => p.id !== peon.id && p.veinId === richSafe[0].id).length;
      if (assigned < 2) return richSafe[0];
    }
    const safeVeins = this.veins.filter((v) => !v.rich);
    return safeVeins[peon.slot % safeVeins.length] || this.veins[0];
  }

  _spawnPeon(i = this.peons.length) {
    const p = {
      id: uid(),
      x: WORLD.keepX + ((i % 3) - 1) * 26,
      y: WORLD.keepY + 30,
      veinId: this.veins[i % 3].id,
      state: "toVein",
      mineT: 0,
      walkPhase: Math.random() * 6,
      facing: 1,
      sparkleT: 0,
      carrying: false,
      carryingRich: false,
      carryingAmount: PEONS.reward,
      fleeing: false,
      alertT: 0,
      slot: i,
    };
    // Let 1 starter peon immediately eye a rich midfield vein when safe, others take starter veins
    if (i === 0) {
      const r1 = this.veins.find((v) => v.rich);
      if (r1 && this._isVeinSafe(r1)) p.veinId = r1.id;
    }
    this.peons.push(p);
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

  rallyPeonToVein(vein) {
    // Pick the nearest idle/starter peon and assign it to the tapped rich vein
    const candidates = this.peons.filter((p) => !p.fleeing);
    if (candidates.length === 0) return false;
    candidates.sort((a, b) => dist(a.x, a.y, vein.x, vein.y) - dist(b.x, b.y, vein.x, vein.y));
    const p = candidates[0];
    p.veinId = vein.id;
    if (!p.carrying) p.state = "toVein";
    this.addRing(vein.x, vein.y - 10, 72, "#ffdf6b", 0.45, 3.5);
    this.sfx?.coin?.();
    return true;
  }

  _updatePeons(dt) {
    const dropX = WORLD.keepX;
    const dropY = WORLD.keepY + 34;
    for (const p of this.peons) {
      if (p.alertT > 0) p.alertT = Math.max(0, p.alertT - dt);
      const vein = this.veins.find((v) => v.id === p.veinId) || this.veins[0];

      // Danger check in midfield: if an orc approaches within 150 units, flee back to Keep!
      if (!p.fleeing && p.y < 1660) {
        const threat = this.units.some((u) => u.team === "orc" && !u.dead && dist(u.x, u.y, p.x, p.y) < 150);
        if (threat) {
          p.fleeing = true;
          p.alertT = 1.6;
          p.state = "toKeep";
          this.peonRetreats++;
        }
      }

      if (p.state === "mining") {
        p.mineT += dt;
        p.sparkleT -= dt;
        if (p.sparkleT <= 0) {
          p.sparkleT = 0.28;
          const col = vein.rich ? (Math.random() > 0.4 ? "#ffcf4a" : "#ff5e6c") : (Math.random() > 0.5 ? "#c98cff" : "#ffd86a");
          this._spawnBurst(vein.x + (Math.random() - 0.5) * 32, vein.y - 42, col, 2, 44);
        }
        p.walkPhase += dt * 9.5;
        if (p.mineT >= PEONS.mineTime) {
          p.state = "toKeep";
          p.carrying = true;
          p.carryingRich = !!vein.rich;
          const haulMult = 1 + this.perkCount("double_haul");
          p.carryingAmount = (vein.reward || PEONS.reward) * haulMult;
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

      const speed = p.fleeing ? PEONS.speed * 1.48 : PEONS.speed;
      const d = dist(p.x, p.y, tx, ty);
      if (d > 6) {
        p.facing = tx >= p.x ? 1 : -1;
        const step = Math.min(d, speed * dt);
        p.x += ((tx - p.x) / d) * step;
        p.y += ((ty - p.y) / d) * step;
        p.walkPhase += dt * (p.fleeing ? 14 : 10);
      } else if (p.state === "toVein") {
        p.state = "mining";
        p.mineT = 0;
        p.facing = vein.x >= p.x ? 1 : -1;
      } else {
        // Reached the Keep! Deposit gem if carrying
        if (p.carrying) {
          this.gold += p.carryingAmount;
          this.peonDeposits++;
          if (p.carryingRich) this.richDeposits++;
          this._spawnCoinPop(WORLD.keepX - 8, WORLD.keepY - 150, p.carryingAmount);
          this.sfx?.coin?.();
          this._notifyHUD();
        }
        p.carrying = false;
        p.carryingRich = false;
        p.fleeing = false;
        const nextVein = this._pickVeinForPeon(p);
        p.veinId = nextVein.id;
        p.state = "toVein";
      }
    }
  }

  // --- Controllable Paladin Hero Update ---
  commandHeroMove(wx, wy) {
    if (!this.hero || this.hero.dead) return false;
    const tx = clamp(wx, 310, 1490);
    const ty = clamp(wy, 860, 2140);
    this.hero.moveTarget = { x: tx, y: ty };
    this.addRing(tx, ty, 52, "#ffe575", 0.42, 3.5);
    return true;
  }

  _updateHero(dt) {
    const h = this.hero;
    if (!h) return;

    if (h.dead) {
      h.respawnT -= dt;
      if (h.respawnT <= 0) {
        h.dead = false;
        h.hp = h.maxHp;
        h.x = WORLD.keepX;
        h.y = WORLD.keepY - 98;
        h.moveTarget = null;
        this.addRing(h.x, h.y, 110, "#ffe46b", 0.55, 5);
        this._spawnBurst(h.x, h.y - 24, "#ffe46b", 16, 95);
        this.sfx?.warCry?.();
      }
      return;
    }

    if (h.hitFlash > 0) h.hitFlash = Math.max(0, h.hitFlash - dt * 6);
    if (h.lunge > 0) h.lunge = Math.max(0, h.lunge - dt * 5);
    if (h.attackCd > 0) h.attackCd -= dt;
    if (h.warCryCd > 0) h.warCryCd -= dt;
    if (h.buffT > 0) h.buffT = Math.max(0, h.buffT - dt);
    h.outOfCombatT += dt;

    // Out-of-combat regeneration
    if (h.outOfCombatT >= HERO.outOfCombatDelay && h.hp < h.maxHp) {
      h.hp = Math.min(h.maxHp, h.hp + HERO.regenPerSec * dt);
    }

    // Move toward player-tapped waypoint first
    if (h.moveTarget) {
      const d = dist(h.x, h.y, h.moveTarget.x, h.moveTarget.y);
      if (d > 10) {
        h.facing = h.moveTarget.x >= h.x ? 1 : -1;
        const step = Math.min(d, HERO.speed * dt);
        h.x += ((h.moveTarget.x - h.x) / d) * step;
        h.y += ((h.moveTarget.y - h.y) / d) * step;
        h.walkPhase += dt * 12;
      } else {
        h.moveTarget = null;
      }
    }

    // Find nearest orc to cleave (wider aggro when holding position, melee intercept while moving)
    const aggroR = h.moveTarget ? HERO.range + 26 : 155;
    let target = null;
    let bestD = aggroR;
    for (const e of this.units) {
      if (e.team !== "orc" || e.dead) continue;
      const d = dist(h.x, h.y, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        target = e;
      }
    }

    if (target) {
      h.outOfCombatT = 0;
      if (!h.moveTarget && bestD > HERO.range + target.radius * 0.7) {
        h.facing = target.x >= h.x ? 1 : -1;
        h.x += ((target.x - h.x) / bestD) * HERO.speed * dt;
        h.y += ((target.y - h.y) / bestD) * HERO.speed * dt;
        h.walkPhase += dt * 11;
      } else if (bestD <= HERO.range + target.radius + 8 && h.attackCd <= 0) {
        // Wide Golden Cleave hitting up to 3 nearby orcs!
        const rateMult = h.buffT > 0 ? 0.8 : 1.0;
        h.attackCd = HERO.attackRate * rateMult;
        h.facing = target.x >= h.x ? 1 : -1;
        h.lunge = 1;

        const cleaveR = HERO.cleaveRadius * (1 + this.perkCount("heroic_cleave") * 0.22);
        const dmg = Math.round(h.damage * (h.buffT > 0 ? 1.25 : 1.0));
        const inArc = this.units
          .filter((e) => e.team === "orc" && !e.dead && dist(h.x, h.y, e.x, e.y) <= cleaveR + e.radius)
          .sort((a, b) => dist(h.x, h.y, a.x, a.y) - dist(h.x, h.y, b.x, b.y))
          .slice(0, HERO.cleaveMax);

        const ang = Math.atan2(target.y - h.y, target.x - h.x);
        this.slashArcs.push({ x: h.x, y: h.y - 24, angle: ang, radius: cleaveR * 0.72, life: 0, dur: 0.24 });

        const stunDur = this.perkCount("knight_stun") > 0 ? 0.9 : 0;
        for (const e of inArc) {
          this._damageUnit(e, dmg, true, "hero");
          // Light knockback + dust puff
          const kd = Math.max(1, dist(h.x, h.y, e.x, e.y));
          const kb = e.isBoss ? 8 : 22;
          e.x += ((e.x - h.x) / kd) * kb;
          e.y = clamp(e.y + ((e.y - h.y) / kd) * kb, 760, 2120);
          if (stunDur > 0) e.stunT = Math.max(e.stunT || 0, stunDur);
        }
        this._spawnBurst(target.x, target.y - 18, "#ffe27a", 7, 70);
        this.sfx?.clash?.();

        // Automatic Golden War-Cry when fighting near allies!
        if (h.warCryCd <= 0) {
          const allies = this.units.filter((u) => u.team === "human" && !u.dead && dist(h.x, h.y, u.x, u.y) <= HERO.warCryRadius);
          if (allies.length > 0 || inArc.length >= 2) {
            h.warCryCd = HERO.warCryCooldown;
            h.buffT = HERO.warCryDuration;
            for (const a of allies) a.buffT = HERO.warCryDuration;
            this.addRing(h.x, h.y - 10, HERO.warCryRadius, "#ffdf66", 0.65, 5);
            this._spawnBurst(h.x, h.y - 28, "#fff29e", 12, 85);
            this.sfx?.warCry?.();
          }
        }
      }
    }
  }

  _damageHero(amount) {
    const h = this.hero;
    if (!h || h.dead) return;
    h.hp -= amount;
    h.hitFlash = 1;
    h.outOfCombatT = 0;
    this._spawnBurst(h.x, h.y - 24, "#9ed8ff", 4, 50);
    if (h.hp <= 0) {
      h.hp = 0;
      h.dead = true;
      h.respawnT = HERO.respawnTime;
      h.moveTarget = null;
      this._spawnBurst(h.x, h.y - 20, "#ffe066", 16, 100);
    }
  }

  resetCamera() {
    this.cam.x = WORLD.defaultCam.x;
    this.cam.y = WORLD.defaultCam.y;
    const widthFactor = clamp(this.viewW / 390, 0.75, 1.55);
    this.cam.zoom = clamp(WORLD.defaultCam.zoom * widthFactor, WORLD.minZoom, WORLD.maxZoom);
    this.cam.vx = 0;
    this.cam.vy = 0;
    this._clampCamera();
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
    this.addRing(pad.x, pad.y, 92, "#ffe066", 0.45, 4);
    this.sfx?.upgrade?.();
    this.sfx?.haptic?.(12);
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

  // --- Wave Spawning (spread across all 3 visible meadow lanes) ---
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
        const laneId = g.type === "orc_warboss"
          ? g.lane
          : g.type === "orc_raider"
            ? (i % 2 === 0 ? "west" : "east")
            : ["west", "center", "east", "center", "west", "east"][(i + this.waveTotalOrcs) % 6];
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
      role: cfg.role || null,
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
      heavy: !!cfg.heavy,
      arrowResist: cfg.arrowResist || 0,
      healCd: cfg.healCooldown ? 2.4 : 0,
      slamCd: cfg.slamCooldown ? 4.2 : 0,
      slamWindupT: 0,
      isBoss: !!cfg.isBoss,
      gold: cfg.gold || 0,
      ownerPadId,
      rally: rally ? { ...rally } : null,
      facing: cfg.team === "human" ? 1 : -1,
      walkPhase: Math.random() * Math.PI * 2,
      lunge: 0,
      hitFlash: 0,
      stunT: 0,
      burnT: 0,
      burnDps: 0,
      burnTickT: 0,
      buffT: 0,
      dead: false,
    };
    this.units.push(u);
    return u;
  }

  // --- Active Ability: Aimed Fire Volley ---
  getFireVolleyCooldown() {
    const rStack = this.perkCount("rapid_volley");
    return FIRE_VOLLEY.cooldown * Math.pow(0.65, rStack);
  }

  toggleFireAim() {
    if (this.fireCooldown > 0 || this.gameOver) return false;
    this.fireAimMode = !this.fireAimMode;
    if (this.fireAimMode) {
      this.buildCardType = null;
      this.selectedPadId = null;
      this.keepSelected = false;
      this.cb.onSelectionChange?.(null);
    }
    this._notifyHUD();
    return this.fireAimMode;
  }

  castFireVolley(wx, wy) {
    if (this.fireCooldown > 0) return false;
    this.fireCooldown = this.getFireVolleyCooldown();
    this.fireAimMode = false;
    const count = FIRE_VOLLEY.arrowCount + this.perkCount("rapid_volley") * 3;
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const rad = Math.sqrt(Math.random()) * FIRE_VOLLEY.radius * 0.85;
      const tx = wx + Math.cos(ang) * rad;
      const ty = wy + Math.sin(ang) * rad;
      this.volleyRain.push({
        delay: i * 0.055,
        t: 0,
        dur: 0.40,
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
    if (this.hero) {
      this.hero.dead = false;
      this.hero.hp = this.hero.maxHp;
      this.hero.x = WORLD.keepX;
      this.hero.y = WORLD.keepY - 98;
    }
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

    // Decay micro screen-shake
    if (this.shakeMag > 0.15) {
      this.shakeMag *= Math.pow(0.0015, dtRaw);
      this.shakeX = (Math.random() - 0.5) * 2 * this.shakeMag;
      this.shakeY = (Math.random() - 0.5) * 2 * this.shakeMag;
    } else {
      this.shakeMag = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }

    if (this.paused || this.gameOver) return;

    const dt = Math.min(dtRaw, 0.05) * this.speedMult;
    this.time += dt;

    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }

    // Wave countdown / spawn queue
    if (!this.waveActive) {
      const prevSec = Math.ceil(this.waveCountdown);
      this.waveCountdown -= dt;
      if (Math.ceil(this.waveCountdown) !== prevSec) this._notifyHUD();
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
      const aliveOrcs = this.units.some((u) => u.team === "orc" && !u.dead);
      if (this.spawnQueue.length === 0 && !aliveOrcs) {
        const cfg = getWaveConfig(this.wave);
        const clearedWave = this.wave;
        this.waveActive = false;
        this.gold += cfg.reward;
        this.gems += clearedWave % 5 === 0 ? 5 : 1;
        this.wave += 1;
        this.waveCountdown = PREP.betweenWaves;
        this.pendingDecree = true;
        this.paused = true;
        const choices = this.rollDecreeChoices();
        this.sfx?.coin?.();
        this._notifyHUD();
        this.cb.onWaveClear?.(clearedWave, cfg.reward, choices);
      }
    }

    this._updateStructures(dt);
    this._updateKeepDefense(dt);
    this._updatePeons(dt);
    this._updateHero(dt);
    this._updateUnits(dt);
    this._updateProjectiles(dt);
    this._updateVolleyRain(dt);
    this._updateParticles(dt);
    this._updateEffects(dt);
    this._updateDamageNums(dt);
    this._updateCoinPops(dt);
  }

  _updateEffects(dt) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life += dt;
      if (this.rings[i].life >= this.rings[i].dur) this.rings.splice(i, 1);
    }
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      this.slashArcs[i].life += dt;
      if (this.slashArcs[i].life >= this.slashArcs[i].dur) this.slashArcs.splice(i, 1);
    }
  }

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
      flaming: this.perkCount("flaming_arrows") > 0,
    });
    this.sfx?.arrow?.();
  }

  _updateStructures(dt) {
    for (const pad of this.pads) {
      const st = pad.structure;
      if (!st) continue;
      if (st.hitFlash > 0) st.hitFlash = Math.max(0, st.hitFlash - dt * 5);
      if (st.buildPop > 0) st.buildPop = Math.max(0, st.buildPop - dt * 4.5);

      const cfg = STRUCTURES[st.type];
      const lvIdx = st.level - 1;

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

      if (cfg.range) {
        st.attackTimer -= dt;
        if (st.attackTimer <= 0) {
          const range = cfg.range[lvIdx];
          let target = null;
          let bestY = -Infinity;
          for (const u of this.units) {
            if (u.team === "orc" && !u.dead && dist(pad.x, pad.y, u.x, u.y) <= range) {
              if (u.y > bestY) {
                bestY = u.y;
                target = u;
              }
            }
          }
          if (target) {
            st.attackTimer = cfg.fireRate[lvIdx];
            const isSiege = st.type === "siege";
            const siegeStack = this.perkCount("explosive_siege");
            const dmg = isSiege ? Math.round(cfg.damage[lvIdx] * (1 + siegeStack * 0.25)) : cfg.damage[lvIdx];
            const splash = isSiege ? Math.round(cfg.splash[lvIdx] * (1 + siegeStack * 0.45)) : 0;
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
              damage: dmg,
              splash,
              flaming: !isSiege && this.perkCount("flaming_arrows") > 0,
            });
            if (isSiege) this.sfx?.explosion?.();
            else this.sfx?.arrow?.();
          }
        }
      }
    }
  }

  _updateUnits(dt) {
    const spikeStacks = this.perkCount("spiked_bastions");
    const stunStacks = this.perkCount("knight_stun");

    for (const u of this.units) {
      if (u.dead) continue;
      if (u.hitFlash > 0) u.hitFlash = Math.max(0, u.hitFlash - dt * 6);
      if (u.lunge > 0) u.lunge = Math.max(0, u.lunge - dt * 5);
      if (u.buffT > 0) u.buffT = Math.max(0, u.buffT - dt);
      if (u.attackCd > 0) u.attackCd -= dt;

      // Burn DoT (Flaming Arrows perk)
      if (u.burnT > 0) {
        u.burnT -= dt;
        u.burnTickT -= dt;
        if (u.burnTickT <= 0) {
          u.burnTickT = 0.6;
          this._spawnBurst(u.x, u.y - 26, "#ff7b1c", 2, 34);
          this._damageUnit(u, Math.max(4, Math.round(u.burnDps * 0.6)), false, "burn");
          if (u.dead) continue;
        }
      }

      // Stun check (Knight Charge Stun perk)
      if (u.stunT > 0) {
        u.stunT = Math.max(0, u.stunT - dt);
        continue;
      }

      if (u.team === "human") {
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

        const speedMult = u.buffT > 0 ? 1.2 : 1.0;
        const dmgMult = u.buffT > 0 ? 1.25 : 1.0;
        const rateMult = u.buffT > 0 ? 0.8 : 1.0;

        if (target) {
          u.facing = target.x >= u.x ? 1 : -1;
          if (bestD <= u.range + target.radius) {
            if (u.attackCd <= 0) {
              u.attackCd = u.attackRate * rateMult;
              u.lunge = 1;
              const dmg = Math.round(u.damage * dmgMult);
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
                  damage: dmg,
                  splash: 0,
                  flaming: this.perkCount("flaming_arrows") > 0,
                });
                this.sfx?.arrow?.();
              } else {
                this._damageUnit(target, dmg, true, u.heavy ? "knight" : "melee");
                if (u.heavy) {
                  // Knight heavy knockback + dust + stun if perk owned
                  const kd = Math.max(1, dist(u.x, u.y, target.x, target.y));
                  const kb = target.isBoss ? 5 : 16;
                  target.x += ((target.x - u.x) / kd) * kb;
                  target.y = clamp(target.y + ((target.y - u.y) / kd) * kb, 760, 2120);
                  this._spawnBurst(target.x, target.y - 6, "#d9c298", 3, 35);
                  if (stunStacks > 0) target.stunT = Math.max(target.stunT || 0, 0.9);
                }
                if (u.cleave > 0) {
                  for (const other of this.units) {
                    if (other.team === "orc" && !other.dead && other.id !== target.id && dist(target.x, target.y, other.x, other.y) <= u.cleave) {
                      this._damageUnit(other, Math.round(dmg * 0.55), false, "knight");
                    }
                  }
                }
                this.sfx?.clash?.();
              }
            }
          } else {
            u.x += ((target.x - u.x) / bestD) * u.speed * speedMult * dt;
            u.y += ((target.y - u.y) / bestD) * u.speed * speedMult * dt;
            u.walkPhase += dt * 11;
          }
        } else if (u.rally) {
          const d = dist(u.x, u.y, u.rally.x, u.rally.y);
          if (d > 10) {
            u.facing = u.rally.x >= u.x ? 1 : -1;
            u.x += ((u.rally.x - u.x) / d) * u.speed * speedMult * dt;
            u.y += ((u.rally.y - u.y) / d) * u.speed * speedMult * dt;
            u.walkPhase += dt * 9;
          }
        }
      } else {
        // --- ORC AI (including Shaman Heal Pulse & Warboss Ground-Slam!) ---
        if (u.role === "shaman") {
          u.healCd -= dt;
          if (u.healCd <= 0) {
            const cfg = UNITS.orc_shaman;
            const injured = this.units.filter((o) => o.team === "orc" && !o.dead && o.hp < o.maxHp && dist(u.x, u.y, o.x, o.y) <= cfg.healRadius);
            if (injured.length > 0) {
              u.healCd = cfg.healCooldown;
              this.addRing(u.x, u.y - 10, cfg.healRadius, "#3ef08a", 0.65, 4.5);
              this._spawnBurst(u.x, u.y - 34, "#4fff9b", 10, 65);
              for (const o of injured) {
                o.hp = Math.min(o.maxHp, o.hp + cfg.healAmount);
              }
              this._spawnHealNumber(u.x, u.y - 54, cfg.healAmount);
              this.sfx?.heal?.();
            } else {
              u.healCd = 0.8;
            }
          }
        }

        // Warboss Ground-Slam windup & smash!
        if (u.isBoss) {
          const cfg = UNITS.orc_warboss;
          if (u.slamWindupT > 0) {
            u.slamWindupT -= dt;
            if (u.slamWindupT <= 0) {
              // Execute Warboss Ground-Slam!
              this.addRing(u.x, u.y, cfg.slamRadius, "#ff4b3e", 0.55, 6);
              this._spawnBurst(u.x, u.y - 10, "#ff8b3d", 18, 125);
              this.addShake(8.5);
              this.sfx?.slam?.();
              for (const h of this.units) {
                if (h.team === "human" && !h.dead && dist(u.x, u.y, h.x, h.y) <= cfg.slamRadius) {
                  this._damageUnit(h, cfg.slamDamage, false, "boss");
                  const kd = Math.max(1, dist(u.x, u.y, h.x, h.y));
                  h.x += ((h.x - u.x) / kd) * 32;
                  h.y += ((h.y - u.y) / kd) * 32;
                }
              }
              if (this.hero && !this.hero.dead && dist(u.x, u.y, this.hero.x, this.hero.y) <= cfg.slamRadius) {
                this._damageHero(Math.round(cfg.slamDamage * 0.85));
              }
              for (const pad of this.pads) {
                if (pad.structure && dist(u.x, u.y, pad.x, pad.y) <= cfg.slamRadius + 24) {
                  pad.structure.hp -= cfg.slamDamage;
                  pad.structure.hitFlash = 1;
                }
              }
            }
            continue;
          } else {
            u.slamCd -= dt;
            if (u.slamCd <= 0) {
              const victimNear =
                this.units.some((h) => h.team === "human" && !h.dead && dist(u.x, u.y, h.x, h.y) <= cfg.slamRadius) ||
                (this.hero && !this.hero.dead && dist(u.x, u.y, this.hero.x, this.hero.y) <= cfg.slamRadius);
              if (victimNear) {
                u.slamCd = cfg.slamCooldown;
                u.slamWindupT = cfg.slamWindup;
                continue;
              } else {
                u.slamCd = 1.0;
              }
            }
          }
        }

        // Engage nearby human unit, Hero Commander, blocking structure, or march toward Keep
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

        const heroD = this.hero && !this.hero.dead ? dist(u.x, u.y, this.hero.x, this.hero.y) : Infinity;
        const engageHero = heroD < 190 && heroD <= bestUD + 20;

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

        if (engageHero) {
          u.facing = this.hero.x >= u.x ? 1 : -1;
          if (heroD <= u.range + HERO.radius) {
            if (u.attackCd <= 0) {
              u.attackCd = u.attackRate;
              u.lunge = 1;
              this._damageHero(u.damage);
            }
          } else {
            u.x += ((this.hero.x - u.x) / heroD) * u.speed * dt;
            u.y += ((this.hero.y - u.y) / heroD) * u.speed * dt;
            u.walkPhase += dt * 10;
          }
        } else if (targetUnit && bestUD <= bestPD + 35) {
          u.facing = targetUnit.x >= u.x ? 1 : -1;
          if (bestUD <= u.range + targetUnit.radius) {
            if (u.attackCd <= 0) {
              u.attackCd = u.attackRate;
              u.lunge = 1;
              this._damageUnit(targetUnit, u.damage, false, "orc");
              if (u.cleave > 0) {
                for (const other of this.units) {
                  if (other.team === "human" && !other.dead && other.id !== targetUnit.id && dist(targetUnit.x, targetUnit.y, other.x, other.y) <= u.cleave) {
                    this._damageUnit(other, Math.round(u.damage * 0.5), false, "orc");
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
              const cfg = STRUCTURES[st.type];
              let reflect = cfg.thorns ? cfg.thorns[st.level - 1] : 0;
              if (spikeStacks > 0 && st.type === "wall") reflect += Math.round(u.damage * 0.35 * spikeStacks);
              if (reflect > 0) this._damageUnit(u, reflect, false, "thorns");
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
          // Shamans hang slightly behind advancing frontline orcs when possible
          const formT = clamp((WORLD.keepY - 120 - u.y) / 520, 0, 1);
          const goalX = WORLD.keepX + (u.laneBias || 0) * formT;
          const dk = dist(u.x, u.y, goalX, WORLD.keepY);
          if (dk <= u.range + 65) {
            if (u.attackCd <= 0) {
              u.attackCd = u.attackRate;
              u.lunge = 1;
              this.keepHp = Math.max(0, this.keepHp - u.damage);
              this._spawnBurst(WORLD.keepX, WORLD.keepY - 40, "#ff7744", 7, 65);
              if (spikeStacks > 0) {
                this._damageUnit(u, Math.round(u.damage * 0.35 * spikeStacks), false, "thorns");
              }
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

    // Soft unit separation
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

    if (this.units.some((u) => u.dead)) {
      this.units = this.units.filter((u) => !u.dead);
    }
  }

  _damageUnit(target, amount, showNumber = true, source = "melee") {
    if (target.dead) return;
    let dmg = amount;
    let blocked = false;

    // Shield Brute blocks 55% of arrow damage!
    if (source === "arrow" && target.arrowResist > 0) {
      dmg = Math.max(2, Math.round(amount * (1 - target.arrowResist)));
      blocked = true;
      this.sfx?.block?.();
    }

    target.hp -= dmg;
    target.hitFlash = 1;
    this._spawnBurst(target.x, target.y - 24, blocked ? "#c9d4e3" : (target.team === "orc" ? "#ffcf5c" : "#8fd4ff"), 5, 58);

    if (showNumber && target.team === "orc") {
      if (blocked) {
        this._spawnDamageNumber(target.x, target.y - 44, "BLOCK", "#d2dce8", false);
      } else {
        this._spawnDamageNumber(target.x, target.y - (target.isBoss ? 68 : 42), dmg);
      }
    }

    if (target.hp <= 0) {
      target.dead = true;
      this._spawnBurst(target.x, target.y - 20, target.team === "orc" ? "#ff9838" : "#6ab7ff", target.isBoss ? 22 : 10, target.isBoss ? 125 : 75);
      if (target.team === "orc") {
        const spoilsMult = 1 + this.perkCount("war_spoils") * 0.35;
        const drop = Math.round(target.gold * spoilsMult);
        this.gold += drop;
        this._spawnCoinPop(target.x, target.y - (target.isBoss ? 60 : 36), drop);
        this.sfx?.coin?.();
        this.waveKilledOrcs++;
        this._notifyHUD();
      }
    }
  }

  _spawnDamageNumber(wx, wy, val, colorOverride = null, forceBig = null) {
    if (this.damageNums.length >= 8) return;
    const sc = this.worldToScreen(wx, wy);
    for (const dn of this.damageNums) {
      const other = this.worldToScreen(dn.x, dn.y);
      if (Math.hypot(sc.x - other.x, sc.y - other.y) < 38) return;
    }
    const isNum = typeof val === "number";
    this.damageNums.push({
      x: wx,
      y: wy,
      text: isNum ? String(Math.round(val)) : String(val),
      color: colorOverride,
      life: 0,
      maxLife: 0.78,
      big: forceBig !== null ? forceBig : (isNum && val >= 65),
    });
  }

  _spawnHealNumber(wx, wy, amount) {
    this._spawnDamageNumber(wx, wy, "+" + Math.round(amount), "#6effa8", false);
  }

  _updateProjectiles(dt) {
    const flameStacks = this.perkCount("flaming_arrows");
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
          // Fiery Siege Boulder impact + shockwave ring + micro screen-shake!
          this.addRing(p.tx, p.ty, p.splash, "#ff9933", 0.42, 4.5);
          this._spawnBurst(p.tx, p.ty, "#ff9933", 16, 115);
          this._spawnBurst(p.tx, p.ty, "#ffe27a", 8, 75);
          this.addShake(4.8 + this.perkCount("explosive_siege") * 2.2);
          for (const u of this.units) {
            if (u.team === "orc" && !u.dead && dist(p.tx, p.ty, u.x, u.y) <= p.splash) {
              this._damageUnit(u, p.damage, true, "siege");
            }
          }
        } else if (p.targetId) {
          const tgt = this.units.find((u) => u.id === p.targetId && !u.dead);
          if (tgt) {
            this._damageUnit(tgt, p.damage, true, "arrow");
            if (p.flaming && !tgt.dead) {
              tgt.burnT = 3.0;
              tgt.burnDps = 10 * Math.max(1, flameStacks);
            }
          }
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
        this.addRing(v.tx, v.ty, FIRE_VOLLEY.splashRadius, "#ff9d2e", 0.36, 4);
        this._spawnBurst(v.tx, v.ty, "#ff9d2e", 12, 95);
        this._spawnBurst(v.tx, v.ty, "#fff29a", 5, 60);
        this.addShake(5.5);
        for (const u of this.units) {
          if (u.team === "orc" && !u.dead && dist(v.tx, v.ty, u.x, u.y) <= FIRE_VOLLEY.splashRadius) {
            this._damageUnit(u, FIRE_VOLLEY.damagePerArrow, true, "volley");
          }
        }
        this.volleyRain.splice(i, 1);
      }
    }
  }

  _spawnCoinPop(wx, wy, amount) {
    if (!amount) return;
    if (this.coinPops.length >= 7) this.coinPops.shift();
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

    ctx.fillStyle = "#5c8c34";
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Apply camera transform + micro screen-shake
    ctx.translate(this.viewW / 2 + this.shakeX, this.viewH / 2 + this.shakeY);
    ctx.scale(this.cam.zoom, this.cam.zoom);
    ctx.translate(-this.cam.x, -this.cam.y);

    // 1. Baked sunlit valley terrain + curved stone Citadel fortress wall
    ctx.drawImage(this.terrain, 0, 0);

    // 2. Build Pads
    const padSprite = this.sprites.build_pad;
    for (const pad of this.pads) {
      if (pad.structure) continue;
      const isSelected = this.selectedPadId === pad.id;
      const isEligibleCard = this.buildCardType && STRUCTURES[this.buildCardType].padTypes.includes(pad.type);

      ctx.fillStyle = "rgba(38, 56, 20, 0.28)";
      ctx.beginPath();
      ctx.ellipse(pad.x, pad.y + 4, 52, 34, 0, 0, Math.PI * 2);
      ctx.fill();

      if (padSprite) {
        const w = pad.type === "wall" ? 96 : 104;
        const h = w * 0.72;
        ctx.drawImage(padSprite, pad.x - w / 2, pad.y - h / 2, w, h);
      }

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

      if (isSelected || isEligibleCard) {
        const pulse = 0.65 + 0.35 * Math.sin(this.time * 6);
        ctx.strokeStyle = isSelected ? "#fff29c" : `rgba(255, 226, 102, ${pulse.toFixed(2)})`;
        ctx.lineWidth = isSelected ? 5 : 4;
        ctx.beginPath();
        ctx.ellipse(pad.x, pad.y, 58, 41, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 2b. Expanding ground effect rings (War-Cry, Shaman Heal, Warboss Slam, Waypoint Ripples, Explosions)
    for (const r of this.rings) {
      const t = clamp(r.life / r.dur, 0, 1);
      const rad = r.maxR * (0.2 + 0.8 * (1 - Math.pow(1 - t, 2)));
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * (1 - t * 0.4);
      ctx.beginPath();
      ctx.ellipse(r.x, r.y, rad, rad * 0.72, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 2c. Warboss Ground-Slam crimson telegraph ring
    for (const u of this.units) {
      if (u.isBoss && !u.dead && u.slamWindupT > 0) {
        const cfg = UNITS.orc_warboss;
        const pct = 1 - u.slamWindupT / cfg.slamWindup;
        ctx.save();
        ctx.fillStyle = `rgba(255, 58, 46, ${(0.16 + pct * 0.22).toFixed(2)})`;
        ctx.strokeStyle = "#ff4c3b";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.ellipse(u.x, u.y, cfg.slamRadius, cfg.slamRadius * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(u.x, u.y, cfg.slamRadius * pct, cfg.slamRadius * 0.72 * pct, 0, 0, Math.PI * 2);
        ctx.strokeStyle = "#ffcf70";
        ctx.lineWidth = 2.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    // 3. Y-sorted 2.5D renderables
    const drawList = [];
    drawList.push({ y: WORLD.keepY, draw: () => this._drawKeep(ctx) });
    for (const pad of this.pads) {
      if (pad.structure) drawList.push({ y: pad.y, draw: () => this._drawStructure(ctx, pad) });
    }
    for (const prop of this.envProps) {
      drawList.push({ y: prop.y, draw: () => this._drawEnvProp(ctx, prop) });
    }
    for (const v of this.veins) {
      drawList.push({ y: v.y, draw: () => this._drawVein(ctx, v) });
    }
    for (const p of this.peons) {
      drawList.push({ y: p.y, draw: () => this._drawPeon(ctx, p) });
    }
    if (this.hero && !this.hero.dead) {
      drawList.push({ y: this.hero.y, draw: () => this._drawHero(ctx) });
    }
    for (const u of this.units) {
      if (!u.dead) drawList.push({ y: u.y, draw: () => this._drawUnit(ctx, u) });
    }

    drawList.sort((a, b) => a.y - b.y);
    for (const item of drawList) item.draw();

    // 3b. Golden Hero Cleave Slash Arcs
    for (const s of this.slashArcs) {
      const t = clamp(s.life / s.dur, 0, 1);
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = "#ffe875";
      ctx.lineWidth = 9 * (1 - t * 0.5);
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(0, 0, s.radius, s.angle - 0.95, s.angle + 0.95);
      ctx.stroke();
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 3.5 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(0, 0, s.radius - 4, s.angle - 0.75, s.angle + 0.75);
      ctx.stroke();
      ctx.restore();
    }

    // 4. Projectiles & Fire Volley
    this._drawProjectiles(ctx);
    this._drawVolleyRain(ctx);

    // 5. Particles
    for (const p of this.particles) {
      const alpha = 1 - p.life / p.maxLife;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * (0.5 + 0.5 * alpha), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 6. Fire Volley aiming reticle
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

    // 7. Damage & Heal Numbers
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const dn of this.damageNums) {
      const alpha = dn.life < 0.55 ? 1 : 1 - (dn.life - 0.55) / (dn.maxLife - 0.55);
      ctx.globalAlpha = clamp(alpha, 0, 1);
      const sz = dn.big ? 30 : 23;
      ctx.font = `900 ${sz}px "Fredoka", "Trebuchet MS", system-ui, sans-serif`;
      ctx.lineWidth = 5;
      ctx.strokeStyle = "rgba(20, 16, 12, 0.92)";
      ctx.strokeText(dn.text, dn.x, dn.y);
      ctx.fillStyle = dn.color || (dn.big ? "#ffe875" : "#ffffff");
      ctx.fillText(dn.text, dn.x, dn.y);
    }
    ctx.globalAlpha = 1;

    // 8. Floating gold coin rewards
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

    // Hero respawn circular gold arc on the Keep (only while Hero is respawning)
    if (this.hero && this.hero.dead) {
      const pct = clamp(1 - this.hero.respawnT / HERO.respawnTime, 0, 1);
      ctx.save();
      ctx.translate(x, y - 115);
      ctx.fillStyle = "rgba(20, 26, 40, 0.85)";
      ctx.beginPath();
      ctx.arc(0, 0, 20, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ffd94a";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 17, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = "#ffe885";
      ctx.font = "900 14px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(Math.ceil(this.hero.respawnT)), 0, 1);
      ctx.restore();
    }
  }

  _drawHero(ctx) {
    const h = this.hero;
    const img = this.sprites.unit_hero;
    if (!img) return;
    const scale = HERO.drawScale;
    const w = img.width * scale;
    const hPx = img.height * scale;
    const bob = Math.abs(Math.sin(h.walkPhase)) * 5;
    const lungeOffset = h.lunge * -10;

    // Subtle pulsing golden aura ring under the Paladin Hero's feet
    const pulse = 0.72 + 0.28 * Math.sin(this.time * 4.5);
    ctx.save();
    ctx.strokeStyle = `rgba(255, 220, 82, ${pulse.toFixed(2)})`;
    ctx.fillStyle = "rgba(255, 215, 70, 0.14)";
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(h.x, h.y + 3, 38, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // Soft drop shadow
    ctx.fillStyle = "rgba(25, 36, 15, 0.36)";
    ctx.beginPath();
    ctx.ellipse(h.x, h.y + 3, w * 0.36, w * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(h.x, h.y - bob + lungeOffset);
    if (h.facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -hPx + 10, w, hPx);
    if (h.hitFlash > 0.2) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = h.hitFlash * 0.55;
      ctx.drawImage(img, -w / 2, -hPx + 10, w, hPx);
    }
    ctx.restore();

    if (h.hp < h.maxHp) {
      this._drawHpBar(ctx, h.x, h.y - hPx - 6, 54, 7, clamp(h.hp / h.maxHp, 0, 1), "#ffd54a");
    }
  }

  _drawStructure(ctx, pad) {
    const st = pad.structure;
    const cfg = STRUCTURES[st.type];
    const img = this.sprites[cfg.sprite];
    const isSelected = this.selectedPadId === pad.id;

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

    ctx.fillStyle = "rgba(35, 32, 18, 0.34)";
    ctx.beginPath();
    ctx.ellipse(pad.x, pad.y + 6, 62, 34, 0, 0, Math.PI * 2);
    ctx.fill();

    const pop = st.buildPop > 0 ? 1 + Math.sin(st.buildPop * Math.PI) * 0.14 : 1;
    const lvScale = 1 + (st.level - 1) * 0.055;
    const scale = cfg.drawScale * lvScale * pop;
    if (img) {
      const w = img.width * scale;
      const h = img.height * scale;
      ctx.drawImage(img, pad.x - w / 2, pad.y - h + 22, w, h);
      if (st.hitFlash > 0.25) {
        ctx.save();
        ctx.globalCompositeOperation = "lighter";
        ctx.globalAlpha = st.hitFlash * 0.45;
        ctx.drawImage(img, pad.x - w / 2, pad.y - h + 22, w, h);
        ctx.restore();
      }

      if (st.level >= 2) {
        const sy = pad.y - h + 14;
        ctx.font = "900 18px system-ui, sans-serif";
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
    const img = v.rich ? this.sprites.gem_vein_rich : this.sprites.gem_vein;
    if (!img) return;
    const scale = v.rich ? 0.56 : 0.62;
    const w = img.width * scale;
    const h = img.height * scale;
    const glow = (v.rich ? 0.30 : 0.22) + 0.12 * Math.sin(this.time * 2.8 + v.x);
    const g = ctx.createRadialGradient(v.x, v.y - 34, 8, v.x, v.y - 34, v.rich ? 82 : 70);
    if (v.rich) {
      g.addColorStop(0, "rgba(255, 190, 60, " + glow.toFixed(3) + ")");
      g.addColorStop(0.55, "rgba(255, 80, 95, " + (glow * 0.55).toFixed(3) + ")");
      g.addColorStop(1, "rgba(255, 190, 60, 0)");
    } else {
      g.addColorStop(0, "rgba(190, 110, 255, " + glow.toFixed(3) + ")");
      g.addColorStop(1, "rgba(190, 110, 255, 0)");
    }
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(v.x, v.y - 34, v.rich ? 82 : 70, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(30, 46, 18, 0.30)";
    ctx.beginPath();
    ctx.ellipse(v.x, v.y + 4, w * 0.42, w * 0.18, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.drawImage(img, v.x - w / 2, v.y - h + 12, w, h);

    // Subtle tiny golden "3×" glint above contested rich midfield veins
    if (v.rich) {
      const by = v.y - h - 2 + Math.sin(this.time * 3 + v.x) * 2.5;
      ctx.save();
      ctx.font = '900 17px "Fredoka", system-ui, sans-serif';
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "rgba(42, 16, 4, 0.9)";
      ctx.strokeText("3×", v.x, by);
      ctx.fillStyle = "#ffe066";
      ctx.fillText("3×", v.x, by);
      ctx.restore();
    }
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
      ctx.fillStyle = p.carryingRich ? "#ffae2b" : "#b45cff";
      ctx.strokeStyle = p.carryingRich ? "#fff2a8" : "#f0d6ff";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(0, -9);
      ctx.lineTo(6.5, -2);
      ctx.lineTo(0, 8);
      ctx.lineTo(-6.5, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (p.alertT > 0) {
      ctx.save();
      ctx.font = "900 22px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#3a0b04";
      ctx.strokeText("!", p.x, p.y - h - 10);
      ctx.fillStyle = "#ffe055";
      ctx.fillText("!", p.x, p.y - h - 10);
      ctx.restore();
    }
  }

  _drawEnvProp(ctx, prop) {
    const img = this.sprites[prop.kind];
    if (!img) return;
    const w = img.width * prop.scale;
    const h = img.height * prop.scale;

    ctx.fillStyle = "rgba(30, 46, 18, 0.28)";
    ctx.beginPath();
    ctx.ellipse(prop.x, prop.y + 4, w * 0.36, w * 0.17, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(prop.x, prop.y);
    if (prop.flip) ctx.scale(-1, 1);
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

    // War-Cry golden buff glint under buffed human units
    if (u.buffT > 0) {
      ctx.strokeStyle = "rgba(255, 224, 92, 0.85)";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(u.x, u.y + 2, w * 0.42, w * 0.2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.fillStyle = "rgba(25, 36, 15, 0.36)";
    ctx.beginPath();
    ctx.ellipse(u.x, u.y + 2, w * 0.34, w * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(u.x, u.y - bob + lungeOffset);
    if (u.team === "human" && u.facing < 0) ctx.scale(-1, 1);
    if (u.team === "orc" && u.facing > 0) ctx.scale(-1, 1);
    ctx.drawImage(img, -w / 2, -h + 8, w, h);

    // Crisp lightweight white hit-flash
    if (u.hitFlash > 0.22) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = u.hitFlash * 0.6;
      ctx.drawImage(img, -w / 2, -h + 8, w, h);
    }
    ctx.restore();

    // Stun stars indicator
    if (u.stunT > 0) {
      ctx.save();
      ctx.fillStyle = "#ffe666";
      ctx.font = "900 15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("✦", u.x + Math.sin(this.time * 12) * 10, u.y - h - 10);
      ctx.restore();
    }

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
        ctx.save();
        ctx.strokeStyle = "rgba(255, 160, 48, 0.72)";
        ctx.lineWidth = 8.5;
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
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(ang);
        ctx.strokeStyle = p.flaming ? "rgba(255, 130, 30, 0.85)" : "rgba(255, 232, 130, 0.65)";
        ctx.lineWidth = p.flaming ? 4.5 : 3.5;
        ctx.beginPath();
        ctx.moveTo(-18, 0);
        ctx.lineTo(6, 0);
        ctx.stroke();
        ctx.fillStyle = p.flaming ? "#ffe675" : "#fff9d6";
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

  // --- Touch & Mouse Input ---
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
    if (Math.abs(w.x - WORLD.keepX) < 80 && w.y > keepTop && w.y < WORLD.keepY + 30 && !this.buildCardType) {
      this.buildCardType = null;
      this.selectedPadId = null;
      this.keepSelected = true;
      this.cb.onSelectionChange?.({ keep: true });
      this._notifyHUD();
      return;
    }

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
      this.keepSelected = false;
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

    // 3b. Tap on a Rich Midfield Gem Vein -> rally a peon there!
    if (!this.buildCardType) {
      const hitVein = this.veins.find((v) => v.rich && dist(w.x, w.y, v.x, v.y - 26) < 66);
      if (hitVein) {
        this.selectedPadId = null;
        this.keepSelected = false;
        this.cb.onSelectionChange?.(null);
        this.rallyPeonToVein(hitVein);
        this._notifyHUD();
        return;
      }
    }

    // 4. Tapped open ground: dismiss active sheet/card, OR command Paladin Hero Commander to move/charge there!
    const hadOverlay = Boolean(this.buildCardType || this.selectedPadId || this.keepSelected);
    this.buildCardType = null;
    this.selectedPadId = null;
    this.keepSelected = false;
    this.cb.onSelectionChange?.(null);
    if (!hadOverlay) {
      this.commandHeroMove(w.x, w.y);
    }
    this._notifyHUD();
  }

  selectBuildCard(typeId) {
    if (this.buildCardType === typeId) {
      this.buildCardType = null;
    } else {
      this.buildCardType = typeId;
      this.selectedPadId = null;
      this.keepSelected = false;
      this.fireAimMode = false;
      this.cb.onSelectionChange?.(null);
    }
    this._notifyHUD();
  }

  getWaveProgress() {
    if (!this.waveActive || this.waveTotalOrcs === 0) return 0.55;
    const ratio = this.waveKilledOrcs / this.waveTotalOrcs;
    return clamp(0.28 + ratio * 0.62, 0.15, 0.92);
  }

  _notifyHUD() {
    const earlyBonus = this.getEarlyWaveBonus();
    this.cb.onHudUpdate?.({
      gold: this.gold,
      gems: this.gems,
      wave: this.wave,
      keepHp: this.keepHp,
      keepMaxHp: this.keepMaxHp,
      progress: this.getWaveProgress(),
      fireCooldown: this.fireCooldown,
      fireMaxCooldown: this.getFireVolleyCooldown(),
      fireAimMode: this.fireAimMode,
      buildCardType: this.buildCardType,
      canCallEarly: earlyBonus > 0,
      earlyBonus,
    });
  }
}
