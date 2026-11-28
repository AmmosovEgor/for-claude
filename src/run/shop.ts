import { getMod, type ModifierDef } from '../data/modifiers';
import { getMove, learnableMoves, type MoveDef } from '../data/moves';
import { getSpecies } from '../data/species';
import { addItem, addLog, priceOf, rngOf, rollItem } from './run';
import type { RunState } from './types';

export type ShopOffer =
  | { kind: 'item'; mod: ModifierDef; price: number; sold?: boolean }
  | { kind: 'scroll'; move: MoveDef; price: number; sold?: boolean }
  | { kind: 'potions' | 'superPotions' | 'tonics'; price: number; label: string; icon: string; desc: string; sold?: boolean }
  | { kind: 'cleanse'; price: number; sold?: boolean }
  | { kind: 'candy'; price: number; sold?: boolean };

const RARITY_PRICE = { common: 60, rare: 110, epic: 180, legendary: 260, cursed: 70 };

export function generateShop(run: RunState): ShopOffer[] {
  return rngOf(run, (r) => {
    const offers: ShopOffer[] = [];
    const taken = new Set<string>();
    for (let i = 0; i < 3; i++) {
      for (let tries = 0; tries < 10; tries++) {
        const m = rollItem(r, run, i === 2 && run.arenaIndex >= 2 ? 'rare' : 'common');
        if (taken.has(m.id)) continue;
        taken.add(m.id);
        offers.push({ kind: 'item', mod: m, price: priceOf(run, RARITY_PRICE[m.rarity ?? 'common']) });
        break;
      }
    }
    const sp = getSpecies(run.creature.speciesId);
    const known = new Set(run.creature.moves);
    const pool = learnableMoves(sp.elements).filter((m) => m.tier !== 'basic' && !known.has(m.id) && (m.tier !== 'ult' || run.creature.level >= 16));
    if (pool.length) {
      const mv = r.pick(pool);
      offers.push({ kind: 'scroll', move: mv, price: priceOf(run, mv.tier === 'ult' ? 150 : 85) });
    }
    offers.push({ kind: 'potions', price: priceOf(run, 30), label: 'Зелье', icon: '🧪', desc: 'Тренер вылечит 35% здоровья в бою.' });
    offers.push({ kind: 'superPotions', price: priceOf(run, 65), label: 'Суперзелье', icon: '⚗️', desc: 'Тренер вылечит 60% здоровья в бою.' });
    offers.push({ kind: 'tonics', price: priceOf(run, 40), label: 'Тоник', icon: '🧃', desc: 'Снимает негативные эффекты и бодрит.' });
    offers.push({ kind: 'candy', price: priceOf(run, 55), });
    if (run.effects.some((e) => getMod(e.id).category === 'curse') || run.creature.items.some((i) => getMod(i).rarity === 'cursed')) {
      offers.push({ kind: 'cleanse', price: priceOf(run, 50) });
    }
    return offers;
  });
}

export function buy(run: RunState, o: ShopOffer, slot?: number): string | null {
  if (o.sold) return 'Уже продано';
  if (run.trainer.money < o.price) return 'Не хватает монет';
  run.trainer.money -= o.price;
  switch (o.kind) {
    case 'item':
      addItem(run, o.mod.id);
      o.sold = true;
      break;
    case 'scroll': {
      const s = slot ?? (o.move.tier === 'ult' ? 3 : [1, 2].find((i) => !run.creature.moves[i]) ?? 1);
      run.creature.moves[s] = o.move.id;
      addLog(run, '📜', `Свиток: выучен приём «${o.move.name}».`);
      o.sold = true;
      break;
    }
    case 'potions':
    case 'superPotions':
    case 'tonics':
      run.trainer[o.kind]++;
      break;
    case 'candy':
      o.sold = true;
      break;
    case 'cleanse':
      run.effects = run.effects.filter((e) => getMod(e.id).category !== 'curse');
      run.creature.items = run.creature.items.filter((i) => getMod(i).rarity !== 'cursed');
      addLog(run, '🕊️', 'Все проклятия сняты.');
      o.sold = true;
      break;
  }
  return null;
}

export function moveName(id: string | null) {
  return id ? getMove(id).name : '—';
}
