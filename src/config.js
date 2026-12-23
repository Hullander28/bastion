// Bastion — Game Configuration, Expanded Valley Map, Structures & Waves

export const WORLD = {
  width: 1800,
  height: 2400,
  keepX: 900,
  keepY: 1870,
  citadelCx: 900,
  citadelCy: 1900,
  citadelRx: 400,
  citadelRy: 215,
  // Default portrait camera frames the Citadel at bottom, open sunlit meadow in middle, Orc banners at top
  defaultCam: { x: 900, y: 1530, zoom: 0.47 },
  minZoom: 0.36,
  maxZoom: 1.35,
};

export const INITIAL_STATE = {
  gold: 260,
  gems: 35,
  keepMaxHp: 1200,
  wave: 1,
};

// Seconds of prep time before Wave 1 (castle-only start) and between later waves
export const PREP = { firstWave: 8, betweenWaves: 5 };

// The central Keep's own light defensive arrows (protects a lone castle while building)
export const KEEP_DEFENSE = { range: 440, damage: 22, fireRate: 1.05 };

// Peon gem-mining economy: peons walk from the Keep to a gem vein, mine, and carry gems home for coins
export const PEONS = { start: 3, max: 6, cost: 75, reward: 15, mineTime: 2.5, speed: 64 };

// 3 glowing gem veins near the flanks (and south) of the castle courtyard, clear of build pads
export const GEM_VEINS = [
  { id: "g1", x: 455, y: 1880 },
  { id: "g2", x: 1345, y: 1880 },
  { id: "g3", x: 900, y: 2215 },
];

export const FIRE_VOLLEY = {
  cooldown: 14,
  radius: 195,
  arrowCount: 10,
  damagePerArrow: 58,
  splashRadius: 72,
};

export const STRUCTURES = {
  barracks: {
    id: "barracks",
    name: "Barracks",
    cardLabel: "BARRACKS",
    sprite: "barracks",
    cardSprite: "barracks",
    cost: 90,
    upgradeCosts: [0, 120, 190],
    maxHp: [340, 480, 680],
    spawnType: "footman",
    spawnInterval: [6.5, 5.4, 4.4],
    maxSquad: [3, 4, 5],
    desc: "Trains armored Footmen to hold the frontline.",
    padTypes: ["tactical", "citadel", "wall"],
    drawScale: 0.72,
  },
  archer: {
    id: "archer",
    name: "Archer Tower",
    cardLabel: "ARCHERS",
    sprite: "archer_tower",
    cardSprite: "unit_archer",
    cost: 100,
    upgradeCosts: [0, 130, 210],
    maxHp: [300, 430, 600],
    range: [350, 400, 455],
    damage: [24, 36, 52],
    fireRate: [0.95, 0.78, 0.62],
    spawnType: "archer",
    spawnInterval: [9.0, 7.5, 6.2],
    maxSquad: [2, 3, 4],
    desc: "Fires rapid arrows and deploys skirmish Archers.",
    padTypes: ["tactical", "citadel", "wall"],
    drawScale: 0.76,
  },
  knight: {
    id: "knight",
    name: "Knight Hall",
    cardLabel: "KNIGHTS",
    sprite: "knight_hall",
    cardSprite: "unit_knight",
    cost: 150,
    upgradeCosts: [0, 180, 270],
    maxHp: [440, 620, 860],
    spawnType: "knight",
    spawnInterval: [8.8, 7.4, 6.0],
    maxSquad: [2, 3, 4],
    desc: "Deploys Heavy Knights with high armor & cleave.",
    padTypes: ["tactical", "citadel", "wall"],
    drawScale: 0.74,
  },
  siege: {
    id: "siege",
    name: "Siege Catapult",
    cardLabel: "SIEGE",
    sprite: "siege_tower",
    cardSprite: "siege_tower",
    cost: 170,
    upgradeCosts: [0, 200, 300],
    maxHp: [320, 450, 620],
    range: [460, 520, 580],
    damage: [68, 98, 138],
    splash: [88, 105, 125],
    fireRate: [2.7, 2.3, 1.9],
    desc: "Lobs fiery boulders that crush grouped Orcs.",
    padTypes: ["tactical", "citadel", "wall"],
    drawScale: 0.66,
  },
  wall: {
    id: "wall",
    name: "Bastion Wall",
    cardLabel: "WALL",
    sprite: "wall_segment",
    cardSprite: "wall_segment",
    cost: 70,
    upgradeCosts: [0, 100, 160],
    maxHp: [650, 1050, 1600],
    thorns: [6, 14, 24],
    desc: "Fortified choke-line barricade that halts Orc rushes.",
    padTypes: ["wall", "tactical", "citadel"],
    drawScale: 0.74,
  },
};

export const UNITS = {
  // Human squads
  footman: {
    id: "footman",
    team: "human",
    name: "Footman",
    sprite: "unit_footman",
    hp: 135,
    damage: 19,
    attackRate: 0.95,
    range: 42,
    speed: 74,
    radius: 20,
    drawScale: 0.56,
  },
  archer: {
    id: "archer",
    team: "human",
    name: "Archer",
    sprite: "unit_archer",
    hp: 90,
    damage: 21,
    attackRate: 1.05,
    range: 240,
    speed: 78,
    radius: 18,
    drawScale: 0.54,
    ranged: true,
    projType: "arrow",
  },
  knight: {
    id: "knight",
    team: "human",
    name: "Heavy Knight",
    sprite: "unit_knight",
    hp: 260,
    damage: 34,
    attackRate: 1.05,
    range: 48,
    speed: 68,
    radius: 24,
    drawScale: 0.60,
    cleave: 44,
  },
  // Orc enemies
  orc_grunt: {
    id: "orc_grunt",
    team: "orc",
    name: "Orc Warrior",
    sprite: "unit_orc_grunt",
    hp: 120,
    damage: 16,
    attackRate: 1.0,
    range: 42,
    speed: 62,
    radius: 21,
    gold: 16,
    drawScale: 0.58,
  },
  orc_brute: {
    id: "orc_brute",
    team: "orc",
    name: "Orc Brute",
    sprite: "unit_orc_brute",
    hp: 290,
    damage: 32,
    attackRate: 1.25,
    range: 48,
    speed: 48,
    radius: 26,
    gold: 34,
    drawScale: 0.66,
  },
  orc_warboss: {
    id: "orc_warboss",
    team: "orc",
    name: "Orc Warboss",
    sprite: "unit_orc_warboss",
    hp: 1150,
    damage: 62,
    attackRate: 1.35,
    range: 58,
    speed: 40,
    radius: 34,
    gold: 160,
    isBoss: true,
    cleave: 68,
    drawScale: 0.78,
  },
};

// 17 Build Pads spread generously across the expanded valley (Citadel courtyard + flanking ridges + choke-line walls).
// The game starts with ONLY the central Keep — no pre-built structures.
export const BUILD_PADS = [
  // Inner Citadel courtyard (spread wide around the Keep)
  { id: "c1", x: 625, y: 1885, type: "citadel", starter: null },
  { id: "c2", x: 1175, y: 1885, type: "citadel", starter: null },
  { id: "c3", x: 745, y: 2040, type: "citadel", starter: null },
  { id: "c4", x: 1055, y: 2040, type: "citadel", starter: null },

  // Forward valley tactical pads
  { id: "t1", x: 560, y: 1620, type: "tactical", starter: null },
  { id: "t2", x: 1240, y: 1620, type: "tactical", starter: null },
  { id: "t3", x: 420, y: 1430, type: "tactical", starter: null },
  { id: "t4", x: 1380, y: 1430, type: "tactical", starter: null },
  { id: "t5", x: 430, y: 1160, type: "tactical", starter: null },
  { id: "t6", x: 1370, y: 1160, type: "tactical", starter: null },
  { id: "t7", x: 640, y: 1190, type: "tactical", starter: null },
  { id: "t8", x: 1160, y: 1190, type: "tactical", starter: null },

  // Choke-line Defensive Wall pads (5 pads spanning the center & flanking passes)
  { id: "w1", x: 900, y: 1560, type: "wall", starter: null },
  { id: "w2", x: 720, y: 1400, type: "wall", starter: null },
  { id: "w3", x: 1080, y: 1400, type: "wall", starter: null },
  { id: "w4", x: 380, y: 1700, type: "wall", starter: null },
  { id: "w5", x: 1420, y: 1700, type: "wall", starter: null },
];

// Orc approach spawn gates (center valley + upper west & east passes)
export const SPAWN_LANES = [
  { id: "center", x: 900, y: 820, banners: [{ x: 820, y: 920 }, { x: 980, y: 920 }] },
  { id: "west",   x: 470, y: 740, banners: [{ x: 400, y: 820 }] },
  { id: "east",   x: 1330, y: 740, banners: [{ x: 1400, y: 820 }] },
];

// Gentle early waves so a castle-only start is fair; escalating afterwards.
// 10 handcrafted escalating waves (Wave 5: Warboss Grimjaw, Wave 10: Grand Warboss Ironfang)
export const WAVES = [
  { wave: 1,  reward: 85,  groups: [{ type: "orc_grunt", count: 4, interval: 2.0, lane: "center" }] },
  { wave: 2,  reward: 105, groups: [{ type: "orc_grunt", count: 6, interval: 1.5, lane: "center" }] },
  { wave: 3,  reward: 125, groups: [{ type: "orc_grunt", count: 8, interval: 1.0, lane: "center" }, { type: "orc_brute", count: 2, interval: 2.2, lane: "center", delay: 3 }] },
  { wave: 4,  reward: 150, groups: [{ type: "orc_grunt", count: 6, interval: 0.95, lane: "west" }, { type: "orc_grunt", count: 6, interval: 0.95, lane: "east" }, { type: "orc_brute", count: 3, interval: 1.9, lane: "center", delay: 2 }] },
  { wave: 5,  reward: 240, bossName: "Warboss Grimjaw", groups: [{ type: "orc_grunt", count: 9, interval: 0.85, lane: "center" }, { type: "orc_brute", count: 2, interval: 2.0, lane: "center", delay: 2 }, { type: "orc_warboss", count: 1, interval: 1, lane: "center", delay: 3.5 }] },
  { wave: 6,  reward: 185, groups: [{ type: "orc_grunt", count: 10, interval: 0.8, lane: "west" }, { type: "orc_brute", count: 4, interval: 1.7, lane: "east", delay: 1.5 }] },
  { wave: 7,  reward: 210, groups: [{ type: "orc_grunt", count: 14, interval: 0.7, lane: "center" }, { type: "orc_brute", count: 5, interval: 1.5, lane: "west", delay: 2 }] },
  { wave: 8,  reward: 245, groups: [{ type: "orc_grunt", count: 12, interval: 0.65, lane: "west" }, { type: "orc_grunt", count: 12, interval: 0.65, lane: "east" }, { type: "orc_brute", count: 6, interval: 1.4, lane: "center", delay: 2 }] },
  { wave: 9,  reward: 280, groups: [{ type: "orc_brute", count: 8, interval: 1.25, lane: "center" }, { type: "orc_grunt", count: 14, interval: 0.6, lane: "west", delay: 1.5 }, { type: "orc_grunt", count: 14, interval: 0.6, lane: "east", delay: 1.5 }] },
  { wave: 10, reward: 420, bossName: "Grand Warboss Ironfang", groups: [{ type: "orc_grunt", count: 14, interval: 0.6, lane: "center" }, { type: "orc_brute", count: 6, interval: 1.3, lane: "west", delay: 2 }, { type: "orc_warboss", count: 2, interval: 4.5, lane: "center", delay: 4 }] },
];

export function getWaveConfig(waveNum) {
  if (waveNum <= WAVES.length) return WAVES[waveNum - 1];
  const extra = waveNum - WAVES.length;
  const isBoss = waveNum % 5 === 0;
  return {
    wave: waveNum,
    reward: 320 + extra * 55,
    bossName: isBoss ? `Warboss Tier ${Math.floor(waveNum / 5)}` : undefined,
    groups: [
      { type: "orc_grunt", count: 14 + extra * 3, interval: Math.max(0.35, 0.62 - extra * 0.03), lane: "center" },
      { type: "orc_brute", count: 6 + extra * 2, interval: Math.max(0.85, 1.3 - extra * 0.04), lane: extra % 2 === 0 ? "west" : "east", delay: 1.5 },
      ...(isBoss ? [{ type: "orc_warboss", count: 1 + Math.floor(extra / 5), interval: 4.0, lane: "center", delay: 3.5 }] : []),
    ],
  };
}
