import { ELEMENTS, type Element } from '../data/elements';
import { getMod, RARITY_LABEL, type ModifierDef } from '../data/modifiers';
import { getMove, MOVE_KIND_LABEL, TIER_LABEL } from '../data/moves';
import { formatStat } from '../data/stats';

export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function elChip(e: Element): string {
  const d = ELEMENTS[e];
  return `<span class="chip el" style="background:${d.color}">${d.icon} ${d.name}</span>`;
}

export function modTip(d: ModifierDef): string {
  const lines = [`<b>${esc(d.icon)} ${esc(d.name)}</b>`];
  if (d.rarity) lines.push(`<span class="rar-${d.rarity}">${RARITY_LABEL[d.rarity]}</span>`);
  lines.push(esc(d.desc));
  if (d.stats) {
    const st = Object.entries(d.stats).map(([k, v]) => formatStat(k, v)).join(', ');
    if (st && !d.desc.includes('%')) lines.push(`<span class="muted">${esc(st)}</span>`);
  }
  return lines.join('<br>');
}

export function modIcon(id: string, extra = '', n?: number): string {
  const d = getMod(id);
  const cls = d.category === 'curse' || d.rarity === 'cursed' ? 'curse' : d.category === 'blessing' ? 'bless' : '';
  return `<span class="modicon ${cls} ${extra}" data-tip="${esc(modTip(d))}">${d.icon}${n !== undefined ? `<span class="n">${n}</span>` : ''}</span>`;
}

export function moveTip(id: string): string {
  const m = getMove(id);
  const parts = [`<b>${esc(m.name)}</b> ${ELEMENTS[m.element].icon}`, `${TIER_LABEL[m.tier]} · ${MOVE_KIND_LABEL[m.kind]}`, esc(m.desc)];
  const stats: string[] = [];
  if (m.power) stats.push(`Сила ${m.power}`);
  stats.push(`Перезарядка ${m.cd} с`);
  parts.push(`<span class="muted">${stats.join(' · ')}</span>`);
  return parts.join('<br>');
}

let tipEl: HTMLDivElement | null = null;
export function initTooltips() {
  tipEl = document.createElement('div');
  tipEl.id = 'tip';
  tipEl.style.display = 'none';
  document.body.appendChild(tipEl);
  document.addEventListener('mouseover', (e) => {
    const t = (e.target as HTMLElement).closest('[data-tip]') as HTMLElement | null;
    if (!t || !tipEl) {
      if (tipEl) tipEl.style.display = 'none';
      return;
    }
    tipEl.innerHTML = t.dataset.tip ?? '';
    tipEl.style.display = 'block';
  });
  document.addEventListener('mousemove', (e) => {
    if (!tipEl || tipEl.style.display === 'none') return;
    const w = tipEl.offsetWidth;
    const h = tipEl.offsetHeight;
    let x = e.clientX + 14;
    let y = e.clientY + 14;
    if (x + w > window.innerWidth - 8) x = e.clientX - w - 14;
    if (y + h > window.innerHeight - 8) y = e.clientY - h - 14;
    tipEl.style.left = `${Math.max(4, x)}px`;
    tipEl.style.top = `${Math.max(4, y)}px`;
  });
}

export function hideTip() {
  if (tipEl) tipEl.style.display = 'none';
}

export function toast(text: string, ms = 2200) {
  const box = document.getElementById('toasts');
  if (!box) return;
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = text;
  box.appendChild(t);
  setTimeout(() => t.remove(), ms);
}

/** Bind all [data-act] buttons inside root to handlers. */
export function bind(root: HTMLElement, handlers: Record<string, (el: HTMLElement) => void>) {
  root.querySelectorAll<HTMLElement>('[data-act]').forEach((el) => {
    const act = el.dataset.act!;
    const fn = handlers[act];
    if (fn) el.addEventListener('click', () => fn(el));
  });
}

export function pct(v: number) {
  return `${Math.round(Math.max(0, Math.min(1, v)) * 100)}%`;
}
