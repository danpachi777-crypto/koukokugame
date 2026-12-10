let ac: AudioContext | undefined,
  muted = false,
  lastShot = 0;
export function unlock() {
  try {
    ac ??= new AudioContext();
    if (ac.state === "suspended") void ac.resume().catch(() => {});
  } catch {}
}
export function mute(b: boolean) {
  muted = b;
}
export function quiet() {
  if (ac?.state === "running") void ac.suspend().catch(() => {});
}
export function sound(kind: string) {
  if (muted || !ac || ac.state !== "running") return;
  const t = ac.currentTime;
  if (/shot|drill|mine/.test(kind)) {
    if (t - lastShot < 0.14) return;
    lastShot = t;
  }
  const rise = /gain|win|sell|upgrade|absorb|coin|rescue|clear/.test(kind),
    heavy = /drop|break|rock|impact|fall|wood|metal|lava/.test(kind),
    water = /water|splash|flow/.test(kind);
  const f = rise
      ? 490
      : water
        ? 770
        : heavy
          ? kind.includes("metal")
            ? 235
            : 112
          : kind === "shot"
            ? 182
            : 420,
    d = rise ? 0.17 : heavy ? 0.13 : water ? 0.19 : 0.06;
  const osc = ac.createOscillator(),
    amp = ac.createGain();
  osc.type = heavy ? "triangle" : water ? "sine" : rise ? "sine" : "triangle";
  osc.frequency.setValueAtTime(f, t);
  osc.frequency.exponentialRampToValueAtTime(
    f * (rise ? 1.82 : water ? 0.28 : 0.52),
    t + d,
  );
  amp.gain.setValueAtTime(0.001, t);
  amp.gain.exponentialRampToValueAtTime(
    kind === "shot" ? 0.025 : 0.095,
    t + 0.004,
  );
  amp.gain.exponentialRampToValueAtTime(0.0001, t + d);
  osc.connect(amp);
  amp.connect(ac.destination);
  osc.start(t);
  osc.stop(t + d + 0.01);
}
