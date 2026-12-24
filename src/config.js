// Bastion — Game Configuration, Expanded Valley Map, Hero, Perks, Structures & Counter-Waves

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
export const PREP = { firstWave: 8, betweenWaves: 6.5 };

// The central Keep's own light defensive arrows (protects a lone castle while building)
export const KEEP_DEFENSE = { range: 440, damage: 22, fireRate: 1.05 };

// Controllable Paladin Hero Commander
export const HERO = {
  name: "Paladin King",
  sprite: "unit_hero",
  hp: 520,
  damage: 46,
  attackRate: 0.88,
  range: 64,
  speed: 128,
  radius: 28,
  cleaveRadius: 96,
  cleaveMax: 3,
  regenPerSec: 18,
  outOfCombatDelay: 3.5,
  warCryCooldown: 10,
  warCryRadius: 215,
  warCryDuration: 4.0,
  respawnTime: 12,
  drawScale: 0.62,
};

// Peon gem-mining economy: safe starter veins (+15g) & contested rich midfield veins (+45g)
export const PEONS = { start: 3, max: 6, cost: 75, reward: 15, mineTime: 2.5, speed: 66 };

export const GEM_VEINS = [
  // 3 safe starter veins around the castle courtyard
  { id: "g1", x: 455, y: 1880, rich: false, reward: 15 },
  { id: "g2", x: 1345, y: 1880, rich: false, reward: 15 },
  { id: "g3", x: 900, y: 2215, rich: false, reward: 15 },
  // 2 contested Rich Midfield Gem Veins (3x coins — push defenses forward to hold them!)
  { id: "r1", x: 675, y: 1205, rich: true, reward: 45 },
  { id: "r2", x: 1125, y: 1205, rich: true, reward: 45 },
];

export const FIRE_VOLLEY = {
  cooldown: 14,
  radius: 195,
  arrowCount: 10,
  damagePerArrow: 60,
  splashRadius: 76,
};

// 9 Royal Decree between-wave roguelite upgrades (Pick 1 of 3 after every wave, stackable!)
export const PERKS = [
  { id: "flaming_arrows", icon: "🔥", name: "Flaming Arrows", desc: "Archer Towers & Archers ignite orcs for burn damage over 3s." },
  { id: "explosive_siege", icon: "💥", name: "Explosive Siege", desc: "Siege boulders gain +45% splash radius, +25% damage & shockwave." },
  { id: "knight_stun", icon: "⚡", name: "Knight Charge Stun", desc: "Heavy Knights & Hero stun enemies for 0.9s with knockback." },
  { id: "double_haul", icon: "💎", name: "Double Peon Haul", desc: "Peons carry +100% coins per gem haul (up to +90g on rich veins!)." },
  { id: "spiked_bastions", icon: "🛡️", name: "Spiked Bastions", desc: "Bastion Walls & Keep reflect 35% of melee damage back at attackers." },
  { id: "heroic_cleave", icon: "⚔️", name: "Heroic Cleave", desc: "Paladin Hero gains +45% cleave damage, +25% max HP & wider arc." },
  { id: "rapid_volley", icon: "☄️", name: "Rapid Volley", desc: "Fire Volley cooldown -35% and launches +3 extra flaming meteors." },
  { id: "war_spoils", icon: "🪙", name: "War Spoils", desc: "All orc kills drop +35% bonus gold coins." },
  { id: "royal_restoration", icon: "🏰", name: "Royal Restoration", desc: "Heal Keep +300 HP (+200 max HP) & repair all structures 50%." },
];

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
    desc: "Lobs fiery boulders that crush shielded & grouped Orcs.",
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
    hp: 265,
    damage: 36,
    attackRate: 1.05,
    range: 48,
    speed: 68,
    radius: 24,
    drawScale: 0.60,
    cleave: 48,
    heavy: true,
  },
  // Orc enemies (distinct tactical counter roles!)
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
  orc_raider: {
    id: "orc_raider",
    team: "orc",
    name: "Orc Raider",
    sprite: "unit_orc_raider",
    hp: 84,
    damage: 15,
    attackRate: 0.72,
    range: 38,
    speed: 106,
    radius: 18,
    gold: 14,
    drawScale: 0.56,
    role: "raider",
  },
  orc_shield: {
    id: "orc_shield",
    team: "orc",
    name: "Shield Brute",
    sprite: "unit_orc_shield",
    hp: 310,
    damage: 24,
    attackRate: 1.25,
    range: 44,
    speed: 46,
    radius: 26,
    gold: 36,
    drawScale: 0.64,
    role: "shield",
    arrowResist: 0.55,
  },
  orc_shaman: {
    id: "orc_shaman",
    team: "orc",
    name: "Orc Shaman",
    sprite: "unit_orc_shaman",
    hp: 145,
    damage: 14,
    attackRate: 1.35,
    range: 160,
    speed: 55,
    radius: 20,
    gold: 32,
    drawScale: 0.58,
    role: "shaman",
    healCooldown: 4.5,
    healRadius: 190,
    healAmount: 65,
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
    hp: 1180,
    damage: 62,
    attackRate: 1.35,
    range: 58,
    speed: 40,
    radius: 34,
    gold: 165,
    isBoss: true,
    cleave: 70,
    slamCooldown: 6.5,
    slamWindup: 0.8,
    slamRadius: 135,
    slamDamage: 88,
    drawScale: 0.78,
  },
};

// 17 Build Pads spread generously across the expanded valley (Castle-only start)
export const BUILD_PADS = [
  { id: "c1", x: 625, y: 1885, type: "citadel", starter: null },
  { id: "c2", x: 1175, y: 1885, type: "citadel", starter: null },
  { id: "c3", x: 745, y: 2040, type: "citadel", starter: null },
  { id: "c4", x: 1055, y: 2040, type: "citadel", starter: null },

  { id: "t1", x: 560, y: 1620, type: "tactical", starter: null },
  { id: "t2", x: 1240, y: 1620, type: "tactical", starter: null },
  { id: "t3", x: 420, y: 1430, type: "tactical", starter: null },
  { id: "t4", x: 1380, y: 1430, type: "tactical", starter: null },
  { id: "t5", x: 430, y: 1160, type: "tactical", starter: null },
  { id: "t6", x: 1370, y: 1160, type: "tactical", starter: null },
  { id: "t7", x: 640, y: 1190, type: "tactical", starter: null },
  { id: "t8", x: 1160, y: 1190, type: "tactical", starter: null },

  { id: "w1", x: 900, y: 1560, type: "wall", starter: null },
  { id: "w2", x: 720, y: 1400, type: "wall", starter: null },
  { id: "w3", x: 1080, y: 1400, type: "wall", starter: null },
  { id: "w4", x: 380, y: 1700, type: "wall", starter: null },
  { id: "w5", x: 1420, y: 1700, type: "wall", starter: null },
];

export const SPAWN_LANES = [
  { id: "center", x: 900, y: 820, banners: [{ x: 820, y: 920 }, { x: 980, y: 920 }] },
  { id: "west",   x: 470, y: 740, banners: [{ x: 400, y: 820 }] },
  { id: "east",   x: 1330, y: 740, banners: [{ x: 1400, y: 820 }] },
];

// 10 handcrafted escalating counter-waves (Raiders, Shield Brutes, Shamans, Warbosses)
export const WAVES = [
  { wave: 1,  reward: 85,  groups: [{ type: "orc_grunt", count: 4, interval: 1.9, lane: "center" }, { type: "orc_raider", count: 1, interval: 1.5, lane: "west", delay: 2.2 }] },
  { wave: 2,  reward: 105, groups: [{ type: "orc_grunt", count: 5, interval: 1.4, lane: "center" }, { type: "orc_raider", count: 3, interval: 1.1, lane: "east", delay: 1.6 }] },
  { wave: 3,  reward: 130, groups: [{ type: "orc_grunt", count: 5, interval: 1.1, lane: "center" }, { type: "orc_shield", count: 2, interval: 2.2, lane: "center", delay: 1.5 }, { type: "orc_raider", count: 2, interval: 1.0, lane: "west", delay: 2.8 }] },
  { wave: 4,  reward: 155, groups: [{ type: "orc_grunt", count: 6, interval: 0.95, lane: "center" }, { type: "orc_shield", count: 2, interval: 2.0, lane: "west", delay: 1.4 }, { type: "orc_shaman", count: 2, interval: 2.4, lane: "center", delay: 2.6 }, { type: "orc_raider", count: 3, interval: 0.9, lane: "east", delay: 2.0 }] },
  { wave: 5,  reward: 245, bossName: "Warboss Grimjaw", groups: [{ type: "orc_grunt", count: 6, interval: 0.85, lane: "center" }, { type: "orc_shield", count: 2, interval: 2.0, lane: "center", delay: 1.5 }, { type: "orc_shaman", count: 2, interval: 2.2, lane: "center", delay: 2.8 }, { type: "orc_raider", count: 3, interval: 0.9, lane: "west", delay: 2.0 }, { type: "orc_warboss", count: 1, interval: 1, lane: "center", delay: 3.4 }] },
  { wave: 6,  reward: 190, groups: [{ type: "orc_raider", count: 6, interval: 0.75, lane: "west" }, { type: "orc_shield", count: 3, interval: 1.8, lane: "center", delay: 1.2 }, { type: "orc_brute", count: 3, interval: 1.7, lane: "east", delay: 1.5 }, { type: "orc_shaman", count: 2, interval: 2.2, lane: "center", delay: 2.5 }] },
  { wave: 7,  reward: 215, groups: [{ type: "orc_grunt", count: 10, interval: 0.7, lane: "center" }, { type: "orc_shield", count: 4, interval: 1.6, lane: "west", delay: 1.5 }, { type: "orc_shaman", count: 3, interval: 2.0, lane: "east", delay: 2.2 }, { type: "orc_raider", count: 4, interval: 0.8, lane: "east", delay: 2.5 }] },
  { wave: 8,  reward: 250, groups: [{ type: "orc_raider", count: 8, interval: 0.65, lane: "west" }, { type: "orc_grunt", count: 10, interval: 0.65, lane: "east" }, { type: "orc_shield", count: 4, interval: 1.5, lane: "center", delay: 1.5 }, { type: "orc_brute", count: 4, interval: 1.5, lane: "center", delay: 2.0 }, { type: "orc_shaman", count: 3, interval: 2.0, lane: "center", delay: 3.0 }] },
  { wave: 9,  reward: 285, groups: [{ type: "orc_brute", count: 6, interval: 1.25, lane: "center" }, { type: "orc_shield", count: 5, interval: 1.35, lane: "west", delay: 1.2 }, { type: "orc_shaman", count: 4, interval: 1.8, lane: "center", delay: 2.4 }, { type: "orc_raider", count: 8, interval: 0.6, lane: "east", delay: 1.5 }] },
  { wave: 10, reward: 430, bossName: "Grand Warboss Ironfang", groups: [{ type: "orc_grunt", count: 10, interval: 0.6, lane: "center" }, { type: "orc_shield", count: 4, interval: 1.4, lane: "west", delay: 1.5 }, { type: "orc_shaman", count: 3, interval: 2.0, lane: "east", delay: 2.6 }, { type: "orc_raider", count: 6, interval: 0.7, lane: "west", delay: 2.0 }, { type: "orc_warboss", count: 2, interval: 4.5, lane: "center", delay: 3.8 }] },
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
      { type: "orc_grunt", count: 10 + extra * 2, interval: Math.max(0.35, 0.62 - extra * 0.03), lane: "center" },
      { type: "orc_raider", count: 4 + extra, interval: 0.65, lane: "west", delay: 1.0 },
      { type: "orc_shield", count: 3 + Math.floor(extra / 2), interval: 1.35, lane: "center", delay: 1.5 },
      { type: "orc_shaman", count: 2 + Math.floor(extra / 3), interval: 2.0, lane: "east", delay: 2.2 },
      ...(isBoss ? [{ type: "orc_warboss", count: 1 + Math.floor(extra / 5), interval: 4.0, lane: "center", delay: 3.5 }] : []),
    ],
  };
}
