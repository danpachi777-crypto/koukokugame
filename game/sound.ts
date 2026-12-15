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
  if (kind === "drill-stall") {
    if (t - lastShot < 0.14) return;
    lastShot = t;
    const motor = ac.createOscillator(),
      gain = ac.createGain();
    motor.type = "triangle";
    motor.frequency.setValueAtTime(96, t);
    motor.frequency.exponentialRampToValueAtTime(43, t + 0.11);
    gain.gain.setValueAtTime(0.001, t);
    gain.gain.linearRampToValueAtTime(0.08, t + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    motor.connect(gain);
    gain.connect(ac.destination);
    motor.start(t);
    motor.stop(t + 0.122);
    return;
  }
  if (
    [
      "wood",
      "metal",
      "knock-wood",
      "knock-metal",
      "settle-wood",
      "settle-metal",
    ].includes(kind)
  ) {
    const metal = kind.endsWith("metal"),
      volume = kind.startsWith("settle-")
        ? 0.2
        : kind.startsWith("knock-")
          ? 0.57
          : 1;
    // A wooden knock has a short low body. The steel plate carries a pair
    // of inharmonic upper partials for a longer, audible tray ring.
    const partials = metal
      ? [
          [260, 0.15, 0.06],
          [785, 0.18, 0.033],
          [1262, 0.12, 0.021],
        ]
      : [
          [141, 0.073, 0.09],
          [344, 0.038, 0.046],
          [792, 0.018, 0.018],
        ];
    for (const [frequency, decay, gain] of partials) {
      const tone = ac.createOscillator(),
        envelope = ac.createGain();
      tone.type = metal ? "sine" : "triangle";
      tone.frequency.setValueAtTime(frequency, t);
      tone.frequency.exponentialRampToValueAtTime(
        frequency * (metal ? 0.978 : 0.72),
        t + decay,
      );
      envelope.gain.setValueAtTime(0.0001, t);
      envelope.gain.exponentialRampToValueAtTime(gain * volume, t + 0.002);
      envelope.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      tone.connect(envelope);
      envelope.connect(ac.destination);
      tone.start(t);
      tone.stop(t + decay + 0.002);
    }
    return;
  }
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
