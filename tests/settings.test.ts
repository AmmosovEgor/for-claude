import { describe, expect, it } from 'vitest';
import { bindingText, isPressed, keyLabel, resetBindings, setBinding, slotKey } from '../src/game/settings';

describe('key bindings', () => {
  it('rebinds keys and moves a taken key away from its old action', () => {
    resetBindings();
    expect(slotKey(1)).toBe('Q');
    const stolen = setBinding('skill1', 0, 'KeyW');
    expect(stolen).toBe('up');
    expect(bindingText('up')).toBe('Стрелка вверх');
    expect(slotKey(1)).toBe('W');
    expect(isPressed('skill1', new Set(['KeyW']), 0)).toBe(true);
    expect(isPressed('up', new Set(['KeyW']), 0)).toBe(false);
    resetBindings();
  });

  it('supports mouse buttons and clearing a slot', () => {
    resetBindings();
    setBinding('dash', 1, 'Mouse4');
    expect(isPressed('dash', new Set(), 1 << 4)).toBe(true);
    setBinding('dash', 0, '');
    setBinding('dash', 1, '');
    expect(bindingText('dash')).toBe('не назначено');
    expect(keyLabel('Mouse2', true)).toBe('ПКМ');
    resetBindings();
  });
});
