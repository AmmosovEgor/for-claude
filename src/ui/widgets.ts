import { ELEMENTS } from '../data/elements';
import { getMod } from '../data/modifiers';
import { getMove } from '../data/moves';
import { getSpecies, xpToNext, type SpeciesDef } from '../data/species';
import { renderPortrait } from '../render/creatureArt';
import { runStat } from '../run/run';
import type { RunState } from '../run/types';
import { elChip, esc, modIcon, moveTip, pct } from './dom';

export const SLOT_KEYS = ['ЛКМ', 'Q', 'E', 'R'];

export function portraitInto(host: HTMLElement | null, speciesId: string, size: number, silhouette = false) {
  if (!host) return;
  host.innerHTML = '';
  const c = renderPortrait(getSpecies(speciesId).art, size, { silhouette });
  c.classList.add('portrait');
  host.appendChild(c);
}

export function statBars(sp: SpeciesDef): string {
  const rows: [string, number, number][] = [
    ['Здоровье', sp.base.hp, 110], ['Атака', sp.base.atk, 110], ['Защита', sp.base.def, 115], ['Скорость', sp.base.spd, 100],
  ];
  return rows.map(([l, v, max]) => `<div class="statline"><span class="muted">${l}</span><div class="bar"><i style="width:${(v / max) * 100}%;background:#ffcf4d"></i></div><span>${v}</span></div>`).join('');
}

export function moveRow(id: string | null, key: string): string {
  if (!id) return `<div class="move" style="opacity:.4"><span class="key">${key}</span><div><b>—</b><span class="tiny muted">пусто</span></div></div>`;
  const m = getMove(id);
  return `<div class="move" data-tip="${esc(moveTip(id))}"><span class="key">${key}</span><div><b>${ELEMENTS[m.element].icon} ${esc(m.name)}</b><span class="tiny muted">${esc(m.desc)}</span></div></div>`;
}

export function creaturePanel(run: RunState): string {
  const c = run.creature;
  const sp = getSpecies(c.speciesId);
  const next = sp.evolvesTo ? `<div class="tiny muted">Эволюция на ур. ${sp.evolveLevel}</div>` : '';
  const training = Object.entries(c.training).filter(([, n]) => n > 0);
  return `
    <div class="panel col">
      <div class="row" style="gap:10px;align-items:center">
        <div data-portrait="${sp.id}" data-size="96"></div>
        <div class="col" style="gap:4px">
          <h3 style="margin:0">${esc(c.nickname)}</h3>
          <div class="row" style="gap:4px">${sp.elements.map(elChip).join('')}</div>
          <div class="small">Уровень <b>${c.level}</b></div>
          ${next}
        </div>
      </div>
      <div class="small">❤️ Здоровье: ${pct(c.hpFrac)}</div>
      <div class="bar hp"><i style="width:${pct(c.hpFrac)}"></i></div>
      <div class="small">⭐ Опыт: ${c.xp} / ${xpToNext(c.level)}</div>
      <div class="bar xp"><i style="width:${pct(c.xp / xpToNext(c.level))}"></i></div>
      <div class="movelist">${c.moves.map((m, i) => moveRow(m, SLOT_KEYS[i])).join('')}</div>
      <div class="small muted">Предметы</div>
      <div class="modicons">${c.items.map((i) => modIcon(i)).join('') || '<span class="tiny muted">пока нет</span>'}</div>
      <div class="small muted">Черты</div>
      <div class="modicons">${c.traits.map((i) => modIcon(i)).join('')}${training.map(([id, n]) => modIcon(id, '', n)).join('') || (c.traits.length ? '' : '<span class="tiny muted">пока нет</span>')}</div>
    </div>`;
}

export function trainerPanel(run: RunState): string {
  const t = run.trainer;
  const effects = run.effects.map((e) => modIcon(e.id, '', e.fights)).join('');
  const allies = run.allies.map((a) => `<span class="chip">🤝 ${esc(a.nickname ?? getSpecies(a.speciesId).name)} (${a.fights})</span>`).join('');
  const luck = runStat(run, 'luck') + runStat(run, 'eventLuck');
  return `
    <div class="panel col">
      <h3 style="margin:0">🧢 Тренер ${esc(t.name)}</h3>
      <div class="modicons">${t.traits.map((id) => modIcon(id)).join('')}</div>
      <div class="small">💞 Узы: ${t.bond}/100 ${t.bond >= 70 ? '<span class="green">(спасёт от поражения)</span>' : ''}</div>
      <div class="bar bond"><i style="width:${t.bond}%"></i></div>
      <div class="row small" style="gap:8px">
        <span class="chip">🪙 ${t.money}</span><span class="chip">🧪 ${t.potions}</span><span class="chip">⚗️ ${t.superPotions}</span><span class="chip">🧃 ${t.tonics}</span>
      </div>
      ${effects ? `<div class="small muted">Благословения и проклятия (боёв осталось)</div><div class="modicons">${effects}</div>` : ''}
      ${allies ? `<div class="small muted">Союзники</div><div class="row">${allies}</div>` : ''}
      ${luck ? `<div class="tiny muted">Удача: ${luck > 0 ? '+' : ''}${Math.round(luck * 100)}%</div>` : ''}
    </div>`;
}

export function hydratePortraits(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>('[data-portrait]').forEach((el) => {
    portraitInto(el, el.dataset.portrait!, Number(el.dataset.size ?? 96), el.dataset.sil === '1');
  });
}

export function modCard(id: string, extra = ''): string {
  const d = getMod(id);
  return `<div class="row" style="gap:8px">${modIcon(id)}<div><b class="rar-${d.rarity ?? 'common'}">${esc(d.name)}</b><div class="tiny muted">${esc(d.desc)}</div>${extra}</div></div>`;
}
