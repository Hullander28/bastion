// Bastion — Sculpted 2.5D Sprite Preloader & Sunlit Valley Terrain Baker

import { WORLD, SPAWN_LANES } from "./config.js?v=20261224b";

const SPRITE_NAMES = [
  "keep",
  "barracks",
  "archer_tower",
  "knight_hall",
  "siege_tower",
  "wall_segment",
  "build_pad",
  "unit_footman",
  "unit_archer",
  "unit_knight",
  "unit_orc_grunt",
  "unit_orc_brute",
  "unit_orc_warboss",
  "orc_banner",
  "pine_tree",
  "cliff_rock",
  "gem_vein",
  "unit_peon",
  "unit_hero",
  "gem_vein_rich",
  "unit_orc_raider",
  "unit_orc_shield",
  "unit_orc_shaman",
];

// Deterministic PRNG for lush organic meadow details
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export async function loadAllSprites() {
  const sprites = {};
  await Promise.all(
    SPRITE_NAMES.map(
      (name) =>
        new Promise((resolve, reject) => {
          const img = new Image();
          img.decoding = "async";
          img.onload = () => {
            sprites[name] = img;
            resolve();
          };
          img.onerror = (e) => reject(new Error(`Failed to load sprite assets/${name}.png`));
          img.src = `assets/${name}.png?v=20261224b`;
        })
    )
  );
  return sprites;
}

// Generate deterministic environment prop placements (cliffs & pine trees framing the sunlit valley)
export function generateEnvironmentProps() {
  const props = [];
  const rand = mulberry32(20261223);

  // Left and right canyon sandstone cliff walls framing the valley (with open flanking passes!)
  const leftCliffPts = [
    [130, 520, 1.35], [220, 660, 1.2], [150, 840, 1.3], [210, 1020, 1.2],
    [140, 1210, 1.3], [190, 1410, 1.25], [140, 1600, 1.3], [200, 1810, 1.2],
    [160, 2020, 1.3], [260, 2180, 1.2],
    // Inner canyon shoulders framing the default portrait viewport just like the mockup!
    [545, 920, 1.05], [510, 1080, 0.95], [535, 1340, 0.85],
    [600, 740, 1.15],
  ];
  const rightCliffPts = [
    [1670, 520, 1.35], [1580, 660, 1.2], [1650, 840, 1.3], [1590, 1020, 1.2],
    [1660, 1210, 1.3], [1610, 1410, 1.25], [1660, 1600, 1.3], [1600, 1810, 1.2],
    [1640, 2020, 1.3], [1540, 2180, 1.2],
    // Inner canyon shoulders framing the default portrait viewport
    [1255, 920, 1.05], [1290, 1080, 0.95], [1265, 1340, 0.85],
    [1200, 740, 1.15],
  ];

  for (const [x, y, s] of [...leftCliffPts, ...rightCliffPts]) {
    props.push({ kind: "cliff_rock", x, y, scale: s, flip: rand() > 0.5 });
  }

  // Stylized chunky sunlit pine trees on cliff ledges and meadow borders
  const treePts = [
    // Default portrait viewport perimeter trees (match the approved mockup's lush pine framing)
    [575, 860, 0.72], [635, 835, 0.62], [545, 1025, 0.66], [560, 1260, 0.68],
    [535, 1525, 0.64], [480, 1790, 0.62], [470, 2040, 0.72], [560, 2185, 0.66],
    [1225, 860, 0.72], [1165, 835, 0.62], [1255, 1025, 0.66], [1240, 1260, 0.68],
    [1265, 1525, 0.64], [1320, 1790, 0.62], [1330, 2040, 0.72], [1240, 2185, 0.66],
    // Expanded outer valley forest
    [290, 620, 0.78], [320, 960, 0.72], [280, 1330, 0.76], [305, 1720, 0.74], [350, 2080, 0.78],
    [1510, 620, 0.78], [1480, 960, 0.72], [1520, 1330, 0.76], [1495, 1720, 0.74], [1450, 2080, 0.78],
    [760, 650, 0.68], [1040, 650, 0.68], [900, 610, 0.74], [520, 460, 0.76], [700, 420, 0.72], [900, 390, 0.78], [1100, 420, 0.72], [1280, 460, 0.76], [360, 430, 0.80], [1440, 430, 0.80],
  ];
  for (const [x, y, s] of treePts) {
    props.push({ kind: "pine_tree", x, y, scale: s, flip: rand() > 0.5 });
  }

  // Fiery red Orc war-banners at the spawn gates
  for (const lane of SPAWN_LANES) {
    for (const b of lane.banners) {
      props.push({ kind: "orc_banner", x: b.x, y: b.y, scale: 0.72, flip: false });
    }
  }

  return props;
}

// Bake the painterly sunlit valley terrain + semicircular stone Citadel fortress wall once onto an offscreen canvas
export function bakeTerrainCanvas() {
  const c = document.createElement("canvas");
  c.width = WORLD.width;
  c.height = WORLD.height;
  const ctx = c.getContext("2d");
  const rand = mulberry32(88421);

  // 1. Base lush sunlit meadow gradient (warm golden-green in center, deeper emerald at edges)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, WORLD.height);
  bgGrad.addColorStop(0, "#6d9c42");
  bgGrad.addColorStop(0.32, "#7eb048");
  bgGrad.addColorStop(0.65, "#74a640");
  bgGrad.addColorStop(1, "#5c8c34");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, WORLD.width, WORLD.height);

  // 2. Warm golden sunlight pools across the open clash arena
  const sunPools = [
    [900, 1340, 420, "rgba(218, 224, 112, 0.30)"],
    [900, 1680, 360, "rgba(225, 215, 118, 0.24)"],
    [520, 1280, 260, "rgba(195, 215, 100, 0.18)"],
    [1280, 1280, 260, "rgba(195, 215, 100, 0.18)"],
    [900, 960, 300, "rgba(180, 200, 92, 0.20)"],
  ];
  for (const [x, y, r, col] of sunPools) {
    const g = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    g.addColorStop(0, col);
    g.addColorStop(1, "rgba(120,168,64,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Soft painterly grass texture patches (dappled emerald & olive tufts)
  for (let i = 0; i < 480; i++) {
    const x = rand() * WORLD.width;
    const y = rand() * WORLD.height;
    const rx = 22 + rand() * 58;
    const ry = rx * (0.45 + rand() * 0.25);
    ctx.fillStyle = rand() > 0.5 ? "rgba(86, 132, 46, 0.16)" : "rgba(176, 206, 90, 0.14)";
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // 4. Subtle worn warm-earth battle trail from Orc banners down to the Citadel gate
  const drawTrail = (pts, width) => {
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "rgba(184, 152, 96, 0.34)";
    ctx.lineWidth = width;
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.stroke();

    ctx.strokeStyle = "rgba(210, 178, 118, 0.26)";
    ctx.lineWidth = width * 0.58;
    ctx.stroke();
    ctx.restore();
  };
  drawTrail([[900, 820], [900, 1280], [900, 1720]], 115);
  drawTrail([[470, 740], [490, 1220], [640, 1560], [840, 1760]], 76);
  drawTrail([[1330, 740], [1310, 1220], [1160, 1560], [960, 1760]], 76);

  // 5. Crisp little grass blade clusters & tiny sunlit wildflowers across the meadow
  for (let i = 0; i < 650; i++) {
    const x = 180 + rand() * (WORLD.width - 360);
    const y = 120 + rand() * (WORLD.height - 220);
    // Skip inside citadel sandy courtyard
    const dx = (x - WORLD.citadelCx) / WORLD.citadelRx;
    const dy = (y - WORLD.citadelCy) / WORLD.citadelRy;
    if (dx * dx + dy * dy < 1.08) continue;

    ctx.strokeStyle = rand() > 0.4 ? "rgba(68, 112, 36, 0.42)" : "rgba(182, 214, 96, 0.45)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - 3, y - 7);
    ctx.moveTo(x + 2, y);
    ctx.lineTo(x + 5, y - 6);
    ctx.stroke();

    if (rand() < 0.16) {
      ctx.fillStyle = rand() > 0.35 ? "#fff3a6" : "#ffffff";
      ctx.beginPath();
      ctx.arc(x + 2, y - 3, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 6. Small warm sandstone pebbles scattered in the dirt & valley floor
  for (let i = 0; i < 160; i++) {
    const x = 220 + rand() * (WORLD.width - 440);
    const y = 700 + rand() * (WORLD.height - 800);
    ctx.fillStyle = "rgba(165, 146, 108, 0.45)";
    ctx.beginPath();
    ctx.ellipse(x, y, 4 + rand() * 5, 2.5 + rand() * 3, rand(), 0, Math.PI * 2);
    ctx.fill();
  }

  // 7. Human Citadel Warm Sandy Courtyard + Iconic Curved Stone Fortress Wall!
  const cx = WORLD.citadelCx;
  const cy = WORLD.citadelCy;
  const rx = WORLD.citadelRx;
  const ry = WORLD.citadelRy;

  // Soft outer grass shadow around fortress wall
  ctx.fillStyle = "rgba(38, 62, 22, 0.32)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 12, rx + 26, ry + 22, 0, 0, Math.PI * 2);
  ctx.fill();

  // Warm sunlit sandy courtyard interior
  const sandGrad = ctx.createRadialGradient(cx, cy - 20, 40, cx, cy, rx);
  sandGrad.addColorStop(0, "#e5c68d");
  sandGrad.addColorStop(0.7, "#d3ae72");
  sandGrad.addColorStop(1, "#b89056");
  ctx.fillStyle = sandGrad;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  // Subtle courtyard cobblestone texture rings
  ctx.strokeStyle = "rgba(138, 102, 56, 0.22)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - 18, ry - 14, 0, 0, Math.PI * 2);
  ctx.stroke();

  // Draw crenellated 2.5D curved stone bastion wall around the courtyard (leaving a northern gate opening!)
  const segments = 42;
  const wallBlocks = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    // Northern gate opening around -PI/2 (top of ellipse)
    const normA = Math.atan2(Math.sin(a), Math.cos(a));
    if (normA > -Math.PI * 0.62 && normA < -Math.PI * 0.38) continue;
    const bx = cx + Math.cos(a) * rx;
    const by = cy + Math.sin(a) * ry;
    wallBlocks.push({ x: bx, y: by, a, isPillar: i % 4 === 0 });
  }
  // Sort back-to-front by Y for true 2.5D stone depth
  wallBlocks.sort((p, q) => p.y - q.y);

  for (const b of wallBlocks) {
    const w = b.isPillar ? 38 : 34;
    const h = b.isPillar ? 40 : 32;
    // Base shadow
    ctx.fillStyle = "rgba(40, 32, 20, 0.32)";
    ctx.beginPath();
    ctx.ellipse(b.x, b.y + 8, w * 0.62, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Front stone wall face
    ctx.fillStyle = "#b5a07d";
    ctx.strokeStyle = "#6e5c42";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(b.x - w / 2, b.y - h + 6, w, h, 5);
    ctx.fill();
    ctx.stroke();

    // Brick mortar highlight
    ctx.fillStyle = "#d5c29e";
    ctx.fillRect(b.x - w / 2 + 3, b.y - h + 9, w - 6, 10);

    // Top stone parapet cap
    ctx.fillStyle = b.isPillar ? "#e8c45e" : "#e3d3b4";
    ctx.strokeStyle = b.isPillar ? "#8a621c" : "#7d6b4f";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(b.x - w / 2 - 2, b.y - h, w + 4, 13, 4);
    ctx.fill();
    ctx.stroke();

    // Gold shimmer on pillar caps
    if (b.isPillar) {
      ctx.fillStyle = "#fff1a8";
      ctx.fillRect(b.x - w / 2 + 4, b.y - h + 2, w - 8, 3.5);
    }
  }

  return c;
}
