/**
 * Player settings: key bindings, volume, screen shake. Saved in localStorage
 * (per browser); everything works with defaults if storage is unavailable.
 *
 * Bindings use KeyboardEvent.code (physical keys), so they work the same on
 * Russian and English keyboard layouts. Mouse buttons are stored as "Mouse0".."Mouse4".
 */
import { audio } from './audio';

export type Action = 'up' | 'down' | 'left' | 'right' | 'basic' | 'skill1' | 'skill2' | 'ult' | 'dash' | 'pause';

export const ACTIONS: { id: Action; label: string; group: string }[] = [
  { id: 'up', label: 'Вверх', group: 'Движение' },
  { id: 'down', label: 'Вниз', group: 'Движение' },
  { id: 'left', label: 'Влево', group: 'Движение' },
  { id: 'right', label: 'Вправо', group: 'Движение' },
  { id: 'dash', label: 'Рывок', group: 'Движение' },
  { id: 'basic', label: 'Базовая атака', group: 'Бой' },
  { id: 'skill1', label: 'Умение 1', group: 'Бой' },
  { id: 'skill2', label: 'Умение 2', group: 'Бой' },
  { id: 'ult', label: 'Ультимейт', group: 'Бой' },
  { id: 'pause', label: 'Пауза', group: 'Прочее' },
];

/** Two binding slots per action; "" means empty. */
export const DEFAULT_BINDINGS: Record<Action, [string, string]> = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  dash: ['Space', 'ShiftLeft'],
  basic: ['Mouse0', 'KeyJ'],
  skill1: ['KeyQ', 'Mouse2'],
  skill2: ['KeyE', 'Digit2'],
  ult: ['KeyR', 'Digit3'],
  pause: ['KeyP', ''],
};

export interface Settings {
  version: 1;
  bindings: Record<Action, [string, string]>;
  /** 0..1 */
  volume: number;
  muted: boolean;
  shake: boolean;
}

const KEY = 'wildbond.settings.v1';

function defaults(): Settings {
  return { version: 1, bindings: cloneBindings(DEFAULT_BINDINGS), volume: 0.6, muted: false, shake: true };
}

function cloneBindings(b: Record<Action, [string, string]>): Record<Action, [string, string]> {
  const out = {} as Record<Action, [string, string]>;
  for (const a of ACTIONS) out[a.id] = [b[a.id]?.[0] ?? '', b[a.id]?.[1] ?? ''];
  return out;
}

function load(): Settings {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const s = JSON.parse(raw) as Partial<Settings>;
    return {
      version: 1,
      bindings: cloneBindings({ ...d.bindings, ...(s.bindings ?? {}) }),
      volume: typeof s.volume === 'number' ? Math.min(1, Math.max(0, s.volume)) : d.volume,
      muted: !!s.muted,
      shake: s.shake !== false,
    };
  } catch {
    return d;
  }
}

let current = load();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* storage unavailable: settings last for this session only */
  }
}

function applyAudio() {
  audio.volume = current.volume;
  audio.setMuted(current.muted);
}
applyAudio();

export function getSettings(): Readonly<Settings> {
  return current;
}

export function updateSettings(patch: Partial<Omit<Settings, 'version' | 'bindings'>>) {
  current = { ...current, ...patch };
  persist();
  applyAudio();
}

/**
 * Bind `code` to action slot. The same key is removed from wherever else it
 * was bound, and that action is returned so the UI can say so.
 */
export function setBinding(action: Action, slot: 0 | 1, code: string): Action | null {
  let stolenFrom: Action | null = null;
  if (code) {
    for (const a of ACTIONS) {
      const b = current.bindings[a.id];
      for (const i of [0, 1] as const) {
        if (b[i] === code && !(a.id === action && i === slot)) {
          b[i] = '';
          if (a.id !== action) stolenFrom = a.id;
        }
      }
    }
  }
  current.bindings[action][slot] = code;
  persist();
  return stolenFrom;
}

export function resetBindings() {
  current.bindings = cloneBindings(DEFAULT_BINDINGS);
  persist();
}

export function isBound(code: string): boolean {
  return ACTIONS.some((a) => current.bindings[a.id].includes(code));
}

/** Is any key or mouse button of the action held right now? */
export function isPressed(action: Action, keys: ReadonlySet<string>, mouseButtons: number): boolean {
  for (const code of current.bindings[action]) {
    if (!code) continue;
    if (code.startsWith('Mouse')) {
      if (mouseButtons & (1 << Number(code.slice(5)))) return true;
    } else if (keys.has(code)) return true;
  }
  return false;
}

const NAMES: Record<string, [string, string]> = {
  Mouse0: ['ЛКМ', 'ЛКМ'],
  Mouse1: ['Колесо мыши', 'СКМ'],
  Mouse2: ['ПКМ', 'ПКМ'],
  Mouse3: ['Мышь 4', 'М4'],
  Mouse4: ['Мышь 5', 'М5'],
  Space: ['Пробел', '␣'],
  ShiftLeft: ['Левый Shift', 'Shift'],
  ShiftRight: ['Правый Shift', 'RShift'],
  ControlLeft: ['Левый Ctrl', 'Ctrl'],
  ControlRight: ['Правый Ctrl', 'RCtrl'],
  AltLeft: ['Левый Alt', 'Alt'],
  AltRight: ['Правый Alt', 'RAlt'],
  ArrowUp: ['Стрелка вверх', '↑'],
  ArrowDown: ['Стрелка вниз', '↓'],
  ArrowLeft: ['Стрелка влево', '←'],
  ArrowRight: ['Стрелка вправо', '→'],
  Enter: ['Enter', 'Enter'],
  Tab: ['Tab', 'Tab'],
  CapsLock: ['Caps Lock', 'Caps'],
  Backquote: ['`', '`'],
  Minus: ['-', '-'],
  Equal: ['=', '='],
  BracketLeft: ['[', '['],
  BracketRight: [']', ']'],
  Semicolon: [';', ';'],
  Quote: ["'", "'"],
  Comma: [',', ','],
  Period: ['.', '.'],
  Slash: ['/', '/'],
  Backslash: ['\\', '\\'],
};

/** Human-readable name of a key code; `short` for tight spots like the HUD. */
export function keyLabel(code: string, short = false): string {
  if (!code) return '—';
  const n = NAMES[code];
  if (n) return short ? n[1] : n[0];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
  return code;
}

/** "Q / ПКМ" style text for an action. */
export function bindingText(action: Action, short = false): string {
  const b = current.bindings[action].filter(Boolean);
  return b.length ? b.map((c) => keyLabel(c, short)).join(' / ') : 'не назначено';
}

const SLOT_ACTIONS: Action[] = ['basic', 'skill1', 'skill2', 'ult'];

/** Primary key label for move slot 0..3 (used on cards and the HUD). */
export function slotKey(i: number): string {
  const b = current.bindings[SLOT_ACTIONS[i]].filter(Boolean);
  return b.length ? keyLabel(b[0], true) : '—';
}
