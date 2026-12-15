export type End = { win: boolean; score: number; reason: string };
export interface Panel {
  stat: (text: string) => void;
  hint: (text: string) => void;
  sound: (kind: string) => void;
  end: (result: End) => void;
  actions: (
    buttons: { label: string; run: () => void; disabled?: boolean }[],
  ) => void;
  start: () => void;
}
export interface Scene {
  step: (dt: number) => void;
  draw: (alpha: number) => void;
  quality?: (frameSeconds: number) => void;
  reset: () => void;
  cancel: () => void;
  dispose: () => void;
}
export type Mount = (
  host: HTMLElement,
  id: string,
  ui: Panel,
) => Promise<Scene>;
