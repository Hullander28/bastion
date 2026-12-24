// Bastion — Clean Uncluttered Mobile HUD Controller

import { STRUCTURES, PEONS } from "./config.js?v=20261224b";
import { IAP_PRODUCTS } from "./monetization.js?v=20261224b";

export class HudController {
  constructor(engine, monetization, sfx) {
    this.engine = engine;
    this.monet = monetization;
    this.sfx = sfx;

    this.$meterOrc = document.getElementById("meter-orc");
    this.$meterHuman = document.getElementById("meter-human");
    this.$wavePill = document.getElementById("wave-pill");
    this.$waveLabel = document.getElementById("wave-label");
    this.$goldVal = document.getElementById("gold-val");
    this.$gemPill = document.getElementById("gem-pill");
    this.$gemVal = document.getElementById("gem-val");

    this.$cards = [...document.querySelectorAll(".unit-card")];
    this.$fireBtn = document.getElementById("fire-volley-btn");
    this.$fireRing = document.getElementById("fire-ring-fg");
    this.$fireCdText = document.getElementById("fire-cd-text");

    this.$padSheet = document.getElementById("pad-sheet");
    this.$callWaveBtn = document.getElementById("call-wave-btn");
    this.$waveToast = document.getElementById("wave-toast");
    this.$waveToastText = document.getElementById("wave-toast-text");
    this.$btnDoubleGold = document.getElementById("btn-double-gold");

    this.$modalOverlay = document.getElementById("modal-overlay");
    this.$modalCard = document.getElementById("modal-card");

    this._toastTimer = null;
    this._lastWaveReward = 0;

    this._bind();
  }

  _bind() {
    this.$wavePill.addEventListener("click", () => {
      this.sfx?.unlock?.();
      this.openPauseModal();
    });

    this.$gemPill.addEventListener("click", () => {
      this.sfx?.unlock?.();
      this.openStoreModal();
    });

    for (const card of this.$cards) {
      card.addEventListener("click", () => {
        this.sfx?.unlock?.();
        this.engine.selectBuildCard(card.dataset.type);
      });
    }

    this.$fireBtn.addEventListener("click", () => {
      this.sfx?.unlock?.();
      this.engine.toggleFireAim();
    });

    this.$btnDoubleGold.addEventListener("click", async () => {
      if (this._lastWaveReward <= 0) return;
      const bonus = this._lastWaveReward;
      this._lastWaveReward = 0;
      this.$waveToast.classList.add("hidden");
      await this._runRewardedAd("DOUBLE_WAVE_GOLD", () => {
        this.engine.gold += bonus;
        this.engine._notifyHUD();
      });
    });

    if (this.$callWaveBtn) {
      this.$callWaveBtn.addEventListener("click", () => {
        this.sfx?.unlock?.();
        this.engine.callWaveEarly();
      });
    }

    this.$modalOverlay.addEventListener("click", (e) => {
      if (e.target === this.$modalOverlay && !this.engine.pendingDecree) this.closeModal();
    });
  }

  update(state) {
    this.$waveLabel.textContent = `WAVE ${state.wave}`;
    this.$goldVal.textContent = String(Math.floor(state.gold));
    this.$gemVal.textContent = String(Math.floor(state.gems));

    const humanPct = Math.round(state.progress * 100);
    this.$meterHuman.style.width = `${humanPct}%`;
    this.$meterOrc.style.width = `${100 - humanPct}%`;

    // Bottom 4 cards affordability & active highlight
    for (const card of this.$cards) {
      const cfg = STRUCTURES[card.dataset.type];
      card.classList.toggle("selected", state.buildCardType === card.dataset.type);
      card.classList.toggle("locked", state.gold < cfg.cost);
    }

    // Call Wave Early pill (shown ONLY between waves during prep timer)
    if (this.$callWaveBtn) {
      if (state.canCallEarly && state.earlyBonus > 0) {
        this.$callWaveBtn.textContent = `⚔️ CALL WAVE (+${state.earlyBonus}g)`;
        this.$callWaveBtn.classList.remove("hidden");
      } else {
        this.$callWaveBtn.classList.add("hidden");
      }
    }

    // Fire Volley button cooldown ring
    const cd = state.fireCooldown;
    const maxCd = state.fireMaxCooldown;
    const frac = cd > 0 ? cd / maxCd : 0;
    this.$fireRing.style.strokeDashoffset = String(Math.round(frac * 176));
    this.$fireBtn.classList.toggle("cooling", cd > 0);
    this.$fireBtn.classList.toggle("aiming", state.fireAimMode);
    if (cd > 0) {
      this.$fireCdText.textContent = String(Math.ceil(cd));
      this.$fireCdText.classList.remove("hidden");
    } else {
      this.$fireCdText.classList.add("hidden");
    }
  }

  showKeepSheet() {
    const e = this.engine;
    const maxed = e.peons.length >= PEONS.max;
    this.$padSheet.classList.remove("hidden");
    this.$padSheet.innerHTML =
      '<div class="sheet-head"><div>' +
      '<div class="sheet-title">Castle Keep</div>' +
      '<div class="sheet-sub">HP ' + Math.ceil(e.keepHp) + "/" + e.keepMaxHp + " &bull; Peons " + e.peons.length + "/" + PEONS.max + " &bull; Each gem deposit +" + PEONS.reward + "g</div>" +
      '</div><button class="sheet-close" id="sheet-close" type="button">✕</button></div>' +
      '<div class="sheet-actions">' +
      (maxed
        ? '<button class="sheet-btn gold" disabled type="button">MAX PEONS ' + PEONS.max + "/" + PEONS.max + "</button>"
        : '<button class="sheet-btn primary" id="btn-train-peon" ' + (e.gold < PEONS.cost ? "disabled" : "") + ' type="button">Train Peon (' + PEONS.cost + "g)</button>") +
      "</div>";
    this.$padSheet.querySelector("#sheet-close").onclick = () => {
      e.keepSelected = false;
      this.showPadSheet(null);
    };
    const t = this.$padSheet.querySelector("#btn-train-peon");
    if (t) t.onclick = () => e.trainPeon();
  }

  showPadSheet(pad) {
    if (!pad) {
      this.$padSheet.classList.add("hidden");
      return;
    }

    this.$padSheet.classList.remove("hidden");
    if (!pad.structure) {
      // Empty pad: show eligible structures (Bastion Wall on choke-line wall pads, or 4 core buildings on tactical/citadel pads)
      const order = pad.type === "wall" ? ["wall", "archer", "barracks", "knight", "siege"] : ["barracks", "archer", "knight", "siege", "wall"];
      const options = order.map((id) => STRUCTURES[id]).filter((s) => s.padTypes.includes(pad.type));
      const padLabel = pad.type === "wall" ? "Defensive Wall Pad" : "Build Foundation";
      this.$padSheet.innerHTML = `
        <div class="sheet-head">
          <div>
            <div class="sheet-title">${padLabel}</div>
            <div class="sheet-sub">Tap a structure to build here</div>
          </div>
          <button class="sheet-close" id="sheet-close" type="button">✕</button>
        </div>
        <div class="sheet-build-grid">
          ${options
            .map(
              (s) => `
            <button class="sheet-build-opt" data-build="${s.id}" ${this.engine.gold < s.cost ? "disabled" : ""} type="button">
              <img src="assets/${s.cardSprite}.png?v=20261224b" alt="${s.name}" />
              <span class="opt-name">${s.name}</span>
              <span class="opt-cost">${s.cost}g</span>
            </button>
          `
            )
            .join("")}
        </div>
      `;
      this.$padSheet.querySelector("#sheet-close").onclick = () => {
        this.engine.selectedPadId = null;
        this.showPadSheet(null);
      };
      for (const btn of this.$padSheet.querySelectorAll("[data-build]")) {
        btn.onclick = () => this.engine.buildOnPad(pad.id, btn.dataset.build);
      }
      return;
    }

    // Built structure: Upgrade Lv. 1 -> 2 -> 3, Repair, Set Rally, Sell
    const st = pad.structure;
    const cfg = STRUCTURES[st.type];
    const isMax = st.level >= 3;
    const upCost = isMax ? 0 : cfg.upgradeCosts[st.level];
    const needsRepair = st.hp < st.maxHp;
    const repairCost = needsRepair ? Math.max(15, Math.round(((st.maxHp - st.hp) / st.maxHp) * 50)) : 0;
    const stars = "★".repeat(st.level) + "☆".repeat(3 - st.level);
    let gains = "";
    if (!isMax) {
      const i = st.level - 1;
      const parts = ["HP " + cfg.maxHp[i] + " → " + cfg.maxHp[i + 1]];
      if (cfg.damage) parts.push("DMG " + cfg.damage[i] + " → " + cfg.damage[i + 1]);
      if (cfg.maxSquad) parts.push("Units " + cfg.maxSquad[i] + " → " + cfg.maxSquad[i + 1]);
      if (cfg.thorns) parts.push("Spikes " + cfg.thorns[i] + " → " + cfg.thorns[i + 1]);
      gains = '<div class="sheet-gains">Lv.' + (st.level + 1) + ": " + parts.join(" • ") + "</div>";
    }

    this.$padSheet.innerHTML = `
      <div class="sheet-head">
        <div>
          <div class="sheet-title">${cfg.name} <span style="color:#ffd94a">${stars}</span></div>
          <div class="sheet-sub">Lv. ${st.level} • HP ${Math.ceil(st.hp)}/${st.maxHp} • ${cfg.desc}</div>
        </div>
        <button class="sheet-close" id="sheet-close" type="button">✕</button>
      </div>
      ${gains}
      <div class="sheet-actions">
        ${
          isMax
            ? `<button class="sheet-btn gold" disabled type="button">MAX LV. 3</button>`
            : `<button class="sheet-btn primary" id="btn-upgrade" ${this.engine.gold < upCost ? "disabled" : ""} type="button">Upgrade Lv.${st.level + 1} (${upCost}g)</button>`
        }
        ${needsRepair ? `<button class="sheet-btn gold" id="btn-repair" ${this.engine.gold < repairCost ? "disabled" : ""} type="button">Repair (${repairCost}g)</button>` : ""}
        ${cfg.spawnType ? `<button class="sheet-btn blue" id="btn-rally" type="button">Rally</button>` : ""}
        <button class="sheet-btn danger" id="btn-sell" type="button">Sell</button>
      </div>
    `;

    this.$padSheet.querySelector("#sheet-close").onclick = () => {
      this.engine.selectedPadId = null;
      this.showPadSheet(null);
    };
    const upBtn = this.$padSheet.querySelector("#btn-upgrade");
    if (upBtn) upBtn.onclick = () => this.engine.upgradePad(pad.id);
    const repBtn = this.$padSheet.querySelector("#btn-repair");
    if (repBtn) repBtn.onclick = () => this.engine.repairPad(pad.id);
    const ralBtn = this.$padSheet.querySelector("#btn-rally");
    if (ralBtn) ralBtn.onclick = () => this.engine.startRallyPick(pad.id);
    this.$padSheet.querySelector("#btn-sell").onclick = () => this.engine.sellPad(pad.id);
  }

  showWaveClear(waveNum, reward, choices = []) {
    this._lastWaveReward = reward;
    this.$waveToast.classList.add("hidden");
    if (!choices || choices.length === 0) return;

    this.$modalOverlay.classList.remove("hidden");
    this.$modalCard.innerHTML = `
      <div class="modal-title">
        <span>Royal Decree — Wave ${waveNum} Clear!</span>
      </div>
      <div class="decree-sub">+${reward} Gold earned • Choose 1 of 3 battle upgrades:</div>
      <div class="decree-grid">
        ${choices
          .map((p) => {
            const owned = this.engine.perkCount(p.id);
            return `
              <button class="decree-card" data-perk="${p.id}" type="button">
                <div class="decree-icon">${p.icon}</div>
                <div class="decree-body">
                  <div class="decree-name">${p.name} ${owned > 0 ? `<span class="decree-stack">×${owned + 1}</span>` : ""}</div>
                  <div class="decree-desc">${p.desc}</div>
                </div>
              </button>
            `;
          })
          .join("")}
      </div>
      <div class="decree-ad-row">
        <button id="btn-decree-double" class="toast-ad-btn" type="button">2× Wave Gold (+${reward}g Ad)</button>
      </div>
    `;

    for (const btn of this.$modalCard.querySelectorAll("[data-perk]")) {
      btn.onclick = () => {
        this.engine.applyPerk(btn.dataset.perk);
        this.$modalOverlay.classList.add("hidden");
      };
    }

    const adBtn = this.$modalCard.querySelector("#btn-decree-double");
    if (adBtn) {
      adBtn.onclick = async () => {
        const bonus = this._lastWaveReward;
        this._lastWaveReward = 0;
        adBtn.disabled = true;
        adBtn.textContent = "Claimed!";
        await this._runRewardedAd("DOUBLE_WAVE_GOLD", () => {
          this.engine.gold += bonus;
          this.engine._notifyHUD();
        });
        // Keep Royal Decree modal open so player still picks their upgrade
        this.showWaveClear(waveNum, reward, choices);
        const again = this.$modalCard.querySelector("#btn-decree-double");
        if (again) again.style.display = "none";
      };
    }
  }

  openPauseModal() {
    this.engine.paused = true;
    const muted = this.sfx && !this.sfx.enabled;
    const speed = this.engine.speedMult;
    this.$modalOverlay.classList.remove("hidden");
    this.$modalCard.innerHTML = `
      <div class="modal-title">
        <span>Bastion — Wave ${this.engine.wave}</span>
        <button class="sheet-close" id="modal-x" type="button">✕</button>
      </div>
      <p style="font-size:12.5px;color:#c2d4f0;margin-bottom:12px;">
        Drag with 1 finger to pan the valley, pinch to zoom out to flanking lanes, and tap build pads to fortify & upgrade.
      </p>
      <div class="modal-row">
        <button class="sheet-btn blue" id="btn-speed" type="button">Speed: ${speed}×</button>
        <button class="sheet-btn gold" id="btn-audio" type="button">Sound: ${muted ? "OFF" : "ON"}</button>
      </div>
      <div class="modal-row">
        <button class="sheet-btn primary" id="btn-resume" type="button">Resume Battle</button>
        <button class="sheet-btn danger" id="btn-restart" type="button">Restart</button>
      </div>
    `;
    this.$modalCard.querySelector("#modal-x").onclick = () => this.closeModal();
    this.$modalCard.querySelector("#btn-resume").onclick = () => this.closeModal();
    this.$modalCard.querySelector("#btn-speed").onclick = () => {
      this.engine.speedMult = this.engine.speedMult === 1 ? 2 : 1;
      this.openPauseModal();
    };
    this.$modalCard.querySelector("#btn-audio").onclick = () => {
      this.sfx?.toggle?.();
      this.openPauseModal();
    };
    this.$modalCard.querySelector("#btn-restart").onclick = () => {
      this.closeModal();
      this.engine.reset();
    };
  }

  openStoreModal() {
    this.engine.paused = true;
    this.$modalOverlay.classList.remove("hidden");
    this.$modalCard.innerHTML = `
      <div class="modal-title">
        <span>Royal Store</span>
        <button class="sheet-close" id="modal-x" type="button">✕</button>
      </div>
      <div class="store-item" style="border-color:rgba(116,240,152,0.55)">
        <div>
          <h4>Emergency Elite Drop</h4>
          <p>Watch a short rewarded video to deploy 4 Heavy Knights & 2 Archers immediately!</p>
        </div>
        <button class="store-buy ad" id="btn-ad-elite" type="button">Watch Ad</button>
      </div>
      ${IAP_PRODUCTS.map((p) => {
        const owned = p.oneTime && this.monet.isOwned(p.sku);
        return `
          <div class="store-item">
            <div>
              <h4>${p.name}</h4>
              <p>${p.description}</p>
            </div>
            <button class="store-buy" data-sku="${p.sku}" ${owned ? "disabled" : ""} type="button">${owned ? "Owned" : p.price}</button>
          </div>
        `;
      }).join("")}
      <div class="modal-row">
        <button class="sheet-btn blue" id="btn-restore" type="button">Restore Purchases</button>
        <button class="sheet-btn primary" id="btn-close-store" type="button">Back to Battle</button>
      </div>
    `;

    this.$modalCard.querySelector("#modal-x").onclick = () => this.closeModal();
    this.$modalCard.querySelector("#btn-close-store").onclick = () => this.closeModal();
    this.$modalCard.querySelector("#btn-ad-elite").onclick = async () => {
      this.closeModal();
      await this._runRewardedAd("ELITE_REINFORCEMENTS", () => {
        this.engine.grantEliteReinforcements();
      });
    };
    for (const btn of this.$modalCard.querySelectorAll("[data-sku]")) {
      btn.onclick = async () => {
        const res = await this.monet.purchaseProduct(btn.dataset.sku);
        if (res.success && res.grant) {
          if (res.grant.gold) this.engine.gold += res.grant.gold;
          if (res.grant.gems) this.engine.gems += res.grant.gems;
          this.engine._notifyHUD();
        }
        this.openStoreModal();
      };
    }
    this.$modalCard.querySelector("#btn-restore").onclick = async () => {
      await this.monet.restorePurchases();
      this.openStoreModal();
    };
  }

  openDefeatModal(waveNum) {
    this.$modalOverlay.classList.remove("hidden");
    this.$modalCard.innerHTML = `
      <div class="modal-title"><span>Citadel Fallen — Wave ${waveNum}</span></div>
      <p style="font-size:13px;color:#d2def5;margin-bottom:12px;">
        The Orcs breached the Keep! Repair your Bastion to 100% and push them back, or rally again from Wave 1.
      </p>
      <div class="modal-row">
        <button class="sheet-btn primary" id="btn-revive-ad" type="button">Repair & Revive (Ad)</button>
        <button class="sheet-btn danger" id="btn-defeat-restart" type="button">Restart</button>
      </div>
    `;
    this.$modalCard.querySelector("#btn-revive-ad").onclick = async () => {
      this.closeModal();
      await this._runRewardedAd("WALL_REPAIR_REVIVE", () => {
        this.engine.grantWallRepairAndRevive();
      });
    };
    this.$modalCard.querySelector("#btn-defeat-restart").onclick = () => {
      this.closeModal();
      this.engine.reset();
    };
  }

  async _runRewardedAd(placementKey, onGrant) {
    const prevPaused = this.engine.paused;
    this.engine.paused = true;
    this.$modalOverlay.classList.remove("hidden");
    this.$modalCard.innerHTML = `
      <div class="modal-title"><span>Rewarded Video</span></div>
      <p id="ad-status" style="font-size:13px;color:#d2def5;">Loading reward...</p>
      <div style="height:10px;border-radius:6px;background:#101624;margin-top:12px;overflow:hidden;">
        <div id="ad-bar" style="height:100%;width:10%;background:linear-gradient(90deg,#f5be35,#53d87a);transition:width 0.15s;"></div>
      </div>
    `;
    const res = await this.monet.showRewardedAd(placementKey, (pct, pl) => {
      const st = document.getElementById("ad-status");
      const bar = document.getElementById("ad-bar");
      if (st) st.textContent = `${pl.title} — ${Math.round(pct * 100)}%`;
      if (bar) bar.style.width = `${Math.round(pct * 100)}%`;
    });
    this.$modalOverlay.classList.add("hidden");
    this.engine.paused = prevPaused;
    if (res.rewarded && onGrant) onGrant();
  }

  closeModal() {
    this.$modalOverlay.classList.add("hidden");
    if (!this.engine.gameOver) this.engine.paused = false;
  }
}
