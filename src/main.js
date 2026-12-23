// Bastion — Entry Point

import { loadAllSprites } from "./sprites.js?v=20261223b";
import { BastionEngine } from "./engine.js?v=20261223b";
import { HudController } from "./hud.js?v=20261223b";
import { SoundFX } from "./audio.js?v=20261223b";
import { MonetizationService } from "./monetization.js?v=20261223b";

async function boot() {
  const canvas = document.getElementById("game-canvas");
  const sfx = new SoundFX();
  const monetization = new MonetizationService();
  const sprites = await loadAllSprites();

  let hud = null;
  const engine = new BastionEngine(canvas, sprites, sfx, {
    onHudUpdate: (state) => hud?.update(state),
    onSelectionChange: (pad) => (pad && pad.keep ? hud?.showKeepSheet() : hud?.showPadSheet(pad)),
    onWaveClear: (waveNum, reward) => hud?.showWaveClear(waveNum, reward),
    onDefeat: (waveNum) => hud?.openDefeatModal(waveNum),
  });

  hud = new HudController(engine, monetization, sfx);
  engine._notifyHUD();

  window.addEventListener("resize", () => engine.resize());

  // Clean QA/verification hook
  window.__BASTION__ = {
    engine,
    hud,
    monetization,
    getStats: () => ({
      fps: engine.fps,
      wave: engine.wave,
      gold: engine.gold,
      gems: engine.gems,
      keepHp: engine.keepHp,
      units: engine.units.length,
      structures: engine.pads.filter((p) => p.structure).length,
      peons: engine.peons.length,
      peonStates: engine.peons.map((p) => p.state),
      deposits: engine.peonDeposits,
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
