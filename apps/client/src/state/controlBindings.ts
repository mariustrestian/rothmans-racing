export type RaceAction =
  | "throttle"
  | "brake"
  | "clutch"
  | "gearUp"
  | "gearDown"
  | "launchHold"
  | "nitrous"
  | "restart"
  | "pause"
  | "telemetry";

export type ControlBindings = Record<RaceAction, string>;

export const DEFAULT_CONTROL_BINDINGS: ControlBindings = {
  throttle: "KeyW",
  brake: "KeyS",
  clutch: "ShiftLeft",
  gearUp: "KeyE",
  gearDown: "KeyQ",
  launchHold: "Space",
  nitrous: "KeyF",
  restart: "KeyR",
  pause: "Escape",
  telemetry: "Tab",
};

export const RACE_ACTION_LABELS: Record<RaceAction, string> = {
  throttle: "ГАЗ",
  brake: "ТОРМОЗ",
  clutch: "СЦЕПЛЕНИЕ",
  gearUp: "ПОВЫСИТЬ ПЕРЕДАЧУ",
  gearDown: "ПОНИЗИТЬ ПЕРЕДАЧУ",
  launchHold: "УДЕРЖАНИЕ СТАРТА",
  nitrous: "ЗАКИСЬ АЗОТА",
  restart: "ПЕРЕЗАПУСК ЗАЕЗДА",
  pause: "ПАУЗА",
  telemetry: "ТЕЛЕМЕТРИЯ",
};

export const RACE_ACTIONS: readonly RaceAction[] = [
  "throttle", "brake", "clutch", "gearUp", "gearDown",
  "launchHold", "nitrous", "restart", "pause", "telemetry",
];

const STORAGE_KEY = "rothmans-racing:controls:v1";

export function loadControlBindings(): ControlBindings {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CONTROL_BINDINGS };
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return { ...DEFAULT_CONTROL_BINDINGS };
    }

    const saved = parsed as Partial<Record<RaceAction, unknown>>;
    const result = { ...DEFAULT_CONTROL_BINDINGS };
    for (const action of RACE_ACTIONS) {
      const value = saved[action];
      if (typeof value === "string" && value.length > 0 && value.length <= 40) {
        result[action] = value;
      }
    }
    return result;
  } catch {
    return { ...DEFAULT_CONTROL_BINDINGS };
  }
}

export function saveControlBindings(bindings: ControlBindings): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch (error) {
    console.warn("[Rothmans Racing] Could not save control bindings:", error);
  }
}

export function formatKeyCode(code: string): string {
  const aliases: Record<string, string> = {
    Space: "SPACE",
    ShiftLeft: "L SHIFT",
    ShiftRight: "R SHIFT",
    ControlLeft: "L CTRL",
    ControlRight: "R CTRL",
    AltLeft: "L ALT",
    AltRight: "R ALT",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
    Escape: "ESC",
    Tab: "TAB",
    Enter: "ENTER",
    Backspace: "BACKSPACE",
    CapsLock: "CAPS",
  };
  if (aliases[code]) return aliases[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  if (code.startsWith("Numpad")) return `NUM ${code.slice(6)}`;
  return code.toUpperCase();
}
