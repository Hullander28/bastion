// Bastion — Entry Point

import { loadAllSprites } from "./sprites.js?v=20261224b";
import { BastionEngine } from "./engine.js?v=20261224b";
import { HudController } from "./hud.js?v=20261224b";
import { SoundFX } from "./audio.js?v=20261224b";
import { MonetizationService } from "./monetization.js?v=20261224b";

async function boot() {
  const canvas = document.getElementById("game-canvas");
  const sfx = new SoundFX();
  const monetization = new MonetizationService();
  const sprites = await loadAllSprites();

  let hud = null;
  const engine = new BastionEngine(canvas, sprites, sfx, {
    onHudUpdate: (state) => hud?.update(state),
    onSelectionChange: (pad) => (pad && pad.keep ? hud?.showKeepSheet() : hud?.showPadSheet(pad)),
    onWaveClear: (waveNum, reward, choices) => hud?.showWaveClear(waveNum, reward, choices),
    onDefeat: (waveNum) => hud?.openDefeatModal(waveNum),
  });

  hud = new HudController(engine, monetization, sfx);
  engine._notifyHUD();

  window.addEventListener("resize", () => engine.resize());

  window.__BASTION__ = {
    engine,
    hud,
    monetization,
    getStats: () => ({
      fps: engine.fps,
      wave: engine.wave,
      waveActive: engine.waveActive,
      pendingDecree: engine.pendingDecree,
      gold: engine.gold,
      gems: engine.gems,
      keepHp: engine.keepHp,
      units: engine.units.length,
      structures: engine.pads.filter((p) => p.structure).length,
      peons: engine.peons.length,
      peonStates: engine.peons.map((p) => p.state),
      deposits: engine.peonDeposits,
      richDeposits: engine.richDeposits,
      peonRetreats: engine.peonRetreats,
      hero: engine.hero ? { x: Math.round(engine.hero.x), y: Math.round(engine.hero.y), hp: Math.round(engine.hero.hp), dead: engine.hero.dead } : null,
      perks: { ...engine.perks },
      damageNums: engine.damageNums.length,
      cam: { ...engine.cam },
    }),
  };

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    engine.update(dt);
    engine.render();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

boot().catch((err) => {
  console.error("Bastion boot error:", err);
});
