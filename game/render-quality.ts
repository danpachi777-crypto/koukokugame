// Use successive windows so one resize, missed frame or tab switch cannot change detail.
export function createRenderQuality(
  apply: (high: boolean, ratio: number) => void,
) {
  let tier = 2,
    slow = 0,
    stable = 0,
    active = true;
  const samples: number[] = [];
  function setTier(next: number) {
    tier = next;
    const native = typeof devicePixelRatio === "number" ? devicePixelRatio : 1;
    apply(tier === 2, Math.min(native, tier === 0 ? 1.15 : 1.8));
  }
  setTier(tier);
  return {
    sample(dt: number) {
      if (!active || dt <= 0 || dt > 0.15) return;
      samples.push(dt);
      if (samples.length < 90) return;
      samples.sort((a, b) => a - b);
      const p75 = samples[67];
      samples.length = 0;
      slow = p75 > 0.023 ? slow + 1 : 0;
      stable = p75 < 0.0185 ? stable + 1 : 0;
      if (slow >= 2 && tier > 0) {
        setTier(tier - 1);
        slow = stable = 0;
      } else if (stable >= 10 && tier < 2) {
        setTier(tier + 1);
        slow = stable = 0;
      }
    },
    dispose() {
      active = false;
      samples.length = 0;
    },
  };
}
