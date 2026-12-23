// Store-ready Monetization Abstraction (AdMob + StoreKit / Google Play Billing via Capacitor)
// Works seamlessly with live web preview mock flows when native Capacitor plugins aren't attached yet.

export const REWARDED_PLACEMENTS = {
  DOUBLE_WAVE_GOLD: {
    id: "reward_double_wave_gold",
    title: "2× Wave Gold",
    description: "Watch a short video to double your wave clear gold reward!",
    durationMs: 1400,
  },
  WALL_REPAIR_REVIVE: {
    id: "reward_wall_repair_revive",
    title: "Instant Wall Repair & Revive",
    description: "Restore Citadel HP & all Defensive Walls to 100% and push back the Orcs!",
    durationMs: 1400,
  },
  ELITE_REINFORCEMENTS: {
    id: "reward_elite_reinforcements",
    title: "Emergency Elite Drop",
    description: "Drop 4 Elite Heavy Knights & 2 Vanguard Footmen straight onto the battle line!",
    durationMs: 1400,
  },
};

export const IAP_PRODUCTS = [
  {
    sku: "com.hullander.hvorts.remove_ads",
    name: "Remove Forced Ads",
    price: "$4.99",
    badge: "POPULAR",
    color: "#2563eb",
    icon: "🚫",
    description: "Removes all forced interstitial ads forever. Optional rewarded videos stay available.",
    oneTime: true,
    grant: { adsRemoved: true, gems: 100 },
  },
  {
    sku: "com.hullander.hvorts.hero_starter",
    name: "Hero Commander Pack",
    price: "$2.99",
    badge: "BEST VALUE",
    color: "#d97706",
    icon: "👑",
    description: "+350 Gold, +150 Gems, and permanent +15% Human Squad Damage!",
    oneTime: true,
    grant: { gold: 350, gems: 150, commanderBuff: true },
  },
  {
    sku: "com.hullander.hvorts.gems_small",
    name: "Pouch of Gems",
    price: "$1.99",
    badge: "",
    color: "#7c3aed",
    icon: "💎",
    description: "200 Royal Gems for instant boosts & upgrades.",
    oneTime: false,
    grant: { gems: 200 },
  },
  {
    sku: "com.hullander.hvorts.gems_medium",
    name: "Chest of Gems",
    price: "$4.99",
    badge: "+20% BONUS",
    color: "#7c3aed",
    icon: "💎",
    description: "600 Royal Gems to accelerate your Citadel.",
    oneTime: false,
    grant: { gems: 600 },
  },
  {
    sku: "com.hullander.hvorts.gems_large",
    name: "Warlord Gem Vault",
    price: "$9.99",
    badge: "+50% BONUS",
    color: "#6d28d9",
    icon: "🏆",
    description: "1,500 Royal Gems for maximum battle power.",
    oneTime: false,
    grant: { gems: 1500 },
  },
];

const STORAGE_KEY = "hvo_rts_monetization_v1";

export class MonetizationService {
  constructor() {
    this.state = {
      adsRemoved: false,
      commanderBuff: false,
      ownedSkus: [],
      rewardedWatched: 0,
      lastPlacement: null,
    };
    this._load();
    this.provider = this._detectNativeProvider() ? "capacitor-native" : "web-preview";
  }

  _detectNativeProvider() {
    const cap = window.Capacitor;
    if (!cap || !cap.isNativePlatform || !cap.isNativePlatform()) return false;
    return Boolean(cap.Plugins && (cap.Plugins.AdMob || cap.Plugins.Purchases));
  }

  _load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) Object.assign(this.state, JSON.parse(raw));
    } catch {
      // ignore storage errors
    }
  }

  _save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // ignore
    }
  }

  isOwned(sku) {
    return this.state.ownedSkus.includes(sku);
  }

  /**
   * Show an opt-in rewarded video ad.
   * Uses native Capacitor AdMob plugin when packaged, or a crisp interactive preview overlay in web builds.
   */
  async showRewardedAd(placementKey, onProgress) {
    const placement = REWARDED_PLACEMENTS[placementKey];
    if (!placement) throw new Error(`Unknown placement: ${placementKey}`);

    if (this.provider === "capacitor-native" && window.Capacitor?.Plugins?.AdMob) {
      // Hook for @capacitor-community/admob
      await window.Capacitor.Plugins.AdMob.prepareRewardVideoAd({ adId: placement.id });
      const reward = await window.Capacitor.Plugins.AdMob.showRewardVideoAd();
      this.state.rewardedWatched += 1;
      this.state.lastPlacement = placement.id;
      this._save();
      return { rewarded: true, placement: placement.id, nativeReward: reward };
    }

    // Web preview simulation (clean, fast, testable)
    const steps = 6;
    const stepMs = Math.max(80, Math.floor(placement.durationMs / steps));
    for (let i = 1; i <= steps; i++) {
      if (onProgress) onProgress(i / steps, placement);
      await new Promise((r) => setTimeout(r, stepMs));
    }
    this.state.rewardedWatched += 1;
    this.state.lastPlacement = placement.id;
    this._save();
    return { rewarded: true, placement: placement.id, preview: true };
  }

  /**
   * Trigger an IAP purchase (StoreKit / Google Play Billing via Capacitor, or mock checkout in web preview).
   */
  async purchaseProduct(sku) {
    const product = IAP_PRODUCTS.find((p) => p.sku === sku);
    if (!product) throw new Error(`Unknown SKU: ${sku}`);
    if (product.oneTime && this.isOwned(sku)) {
      return { success: false, alreadyOwned: true, product };
    }

    if (this.provider === "capacitor-native" && window.Capacitor?.Plugins?.Purchases) {
      // Hook for RevenueCat / Capacitor StoreKit & Play Billing plugin
      await window.Capacitor.Plugins.Purchases.purchaseStoreProduct({ productIdentifier: sku });
    } else {
      await new Promise((r) => setTimeout(r, 320));
    }

    if (product.oneTime && !this.state.ownedSkus.includes(sku)) {
      this.state.ownedSkus.push(sku);
    }
    if (product.grant.adsRemoved) this.state.adsRemoved = true;
    if (product.grant.commanderBuff) this.state.commanderBuff = true;
    this._save();
    return { success: true, product, grant: product.grant, preview: this.provider === "web-preview" };
  }

  async restorePurchases() {
    this._load();
    return { restored: this.state.ownedSkus.length, ownedSkus: [...this.state.ownedSkus] };
  }
}
