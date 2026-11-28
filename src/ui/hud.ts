import { ELEMENTS } from '../data/elements';
import { getBiome } from '../data/biomes';
import { getMod, MODIFIERS } from '../data/modifiers';
import { getMove } from '../data/moves';
import { TOD_LABEL, SEASON_LABEL } from '../run/types';
import type { WorldState } from '../sim/types';
import { INTRO_TIME, isActive } from '../sim/world';
import { esc, modTip } from './dom';
import { bindingText, slotKey } from '../game/settings';


/** DOM heads-up display for battles. Rebuilt per battle, updated per frame. */
export class Hud {
  private built = false;
  private els: Record<string, HTMLElement> = {};
  private lastKey: Record<string, string> = {};
  onPause: (() => void) | null = null;
  onMute: (() => void) | null = null;

  constructor(private root: HTMLElement, private localSlot: string, private title: string) {}

  build(s: WorldState) {
    const r = this.root;
    r.classList.remove('hidden');
    const env = s.env;
    const chips = [
      { id: `b_${env.biome}`, label: getBiome(env.biome).name },
      { id: env.weather },
      { id: `tod_${env.timeOfDay}`, label: TOD_LABEL[env.timeOfDay] },
      { id: `season_${env.season}`, label: SEASON_LABEL[env.season] },
      ...env.rules.map((id) => ({ id })),
      ...(env.extraGlobal ?? []).map((id) => ({ id })),
    ];
    r.innerHTML = `
      <div class="tl"><div class="envchips">${chips
        .filter((c) => MODIFIERS[c.id])
        .map((c) => {
          const d = getMod(c.id);
          return `<span class="chip" data-tip="${esc(modTip(d))}">${d.icon} ${esc(c.label ?? d.name)}</span>`;
        })
        .join('')}</div></div>
      <div class="tc"><div class="hudbox enemybar"><div class="hudname"><b data-k="ename"></b><span data-k="etitle" class="muted small"></span></div>
        <div class="bar"><i data-k="ehp"></i></div><div class="pips" data-k="pips" style="margin-top:6px"></div></div></div>
      <div class="tr"><span class="chip" data-k="net" style="display:none"></span><span class="chip" data-k="timer">0:00</span><button class="iconbtn" data-k="mute" title="Звук">🔊</button><button class="iconbtn" data-k="pause" title="Пауза (Esc)">⏸</button></div>
      <div class="bl hudbox">
        <div class="hudname"><b data-k="pname"></b><span data-k="plvl" class="muted"></span></div>
        <div class="bar hpbig"><i data-k="php"></i><span class="sh" data-k="psh"></span><span class="hptext" data-k="phpt"></span></div>
        <div class="statuses" data-k="pst"></div>
      </div>
      <div class="bc">${[0, 1, 2, 3].map((i) => `<div class="skill ${i === 3 ? 'ult' : ''}" data-k="s${i}"><span class="k">${esc(slotKey(i))}</span><span data-k="si${i}"></span><span class="cd" data-k="sc${i}"></span><span class="cdn" data-k="sn${i}"></span><span class="nm" data-k="sm${i}"></span></div>`).join('')}
        <div class="skill" data-k="dash" style="width:52px;height:52px"><span class="k">${esc(bindingText('dash', true).split(' / ')[0])}</span>💨<span class="cd" data-k="dc"></span></div></div>
      <div class="br hudbox">
        <div class="hudname"><b data-k="tname"></b><span class="muted small">тренер</span></div>
        <div class="small" data-k="tbag"></div>
        <div class="row small" style="gap:6px;margin-top:4px"><span>💞</span><div class="bar bond grow"><i data-k="tbond"></i></div></div>
        <div class="small" data-k="tshout" style="margin-top:6px;min-height:18px;color:#ffe9a8"></div>
      </div>
      <div data-k="banner"></div>`;
    r.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => (this.els[el.dataset.k!] = el));
    this.els.pause.addEventListener('click', () => this.onPause?.());
    this.els.mute.addEventListener('click', () => this.onMute?.());
    this.built = true;
  }

  /** Rebuild on next update (e.g. after key bindings changed during pause). */
  invalidate() {
    this.built = false;
    this.lastKey = {};
  }

  /** Network quality chip (online duels only); null hides it. */
  setNet(text: string | null) {
    const el = this.els.net;
    if (!el) return;
    const v = text ?? '';
    if (this.lastKey.net === v) return;
    this.lastKey.net = v;
    el.textContent = v;
    el.style.display = v ? '' : 'none';
  }

  setMuted(m: boolean) {
    if (this.els.mute) this.els.mute.textContent = m ? '🔇' : '🔊';
  }

  private set(k: string, html: string) {
    if (this.lastKey[k] === html) return;
    this.lastKey[k] = html;
    this.els[k].innerHTML = html;
  }

  private style(k: string, prop: string, v: string) {
    const key = `${k}.${prop}`;
    if (this.lastKey[key] === v) return;
    this.lastKey[key] = v;
    this.els[k].style.setProperty(prop, v);
  }

  update(s: WorldState) {
    if (!this.built) this.build(s);
    const slot = s.slots.find((x) => x.id === this.localSlot);
    const me = s.creatures.find((c) => c.slotId === this.localSlot && c.alive) ?? s.creatures.filter((c) => c.slotId === this.localSlot).pop();
    const t = Math.floor(s.time);
    this.set('timer', `⏱ ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);

    if (me) {
      this.set('pname', esc(me.name));
      this.set('plvl', `ур. ${me.level}`);
      this.style('php', 'width', `${Math.max(0, (me.hp / me.maxHp) * 100)}%`);
      this.style('psh', 'width', `${Math.min(100, (me.shield / me.maxHp) * 100)}%`);
      this.set('phpt', `${Math.ceil(Math.max(0, me.hp))} / ${me.maxHp}`);
      this.set('pst', me.mods.filter((m) => m.time > 0 && MODIFIERS[m.id]).map((m) => `<span title="${esc(getMod(m.id).name)}">${getMod(m.id).icon}${m.stacks > 1 ? m.stacks : ''}</span>`).join(''));
      for (let i = 0; i < 4; i++) {
        const ms = me.moves[i];
        const sk = this.els[`s${i}`];
        if (!ms?.id) {
          sk.classList.add('empty');
          this.set(`si${i}`, '');
          this.set(`sm${i}`, '');
          this.style(`sc${i}`, '--p', '0%');
          this.set(`sn${i}`, '');
          continue;
        }
        sk.classList.remove('empty');
        const mv = getMove(ms.id);
        this.set(`si${i}`, ELEMENTS[mv.element].icon);
        this.set(`sm${i}`, esc(mv.name));
        const total = mv.cd * (1 - (me.stats.cdr ?? 0)) / (mv.tier === 'basic' ? me.stats.attackSpeed ?? 1 : 1);
        const cd = ms.cd > 100 ? total : Math.max(0, ms.cd);
        this.style(`sc${i}`, '--p', `${Math.min(100, (cd / total) * 100)}%`);
        this.set(`sn${i}`, cd > 0.05 && mv.tier !== 'basic' ? cd.toFixed(cd < 1 ? 1 : 0) : '');
        sk.style.borderColor = cd <= 0 ? ELEMENTS[mv.element].color : '';
      }
      const dashTotal = 1.15 * (me.stats.dashCd ?? 1);
      this.style('dc', '--p', `${Math.min(100, (Math.max(0, me.dashCd) / dashTotal) * 100)}%`);
    }
    if (slot?.trainer) {
      const tr = slot.trainer;
      this.set('tname', esc(tr.name));
      this.set('tbag', `🧪 ${tr.potions} · ⚗️ ${tr.superPotions} · 🧃 ${tr.tonics}`);
      this.style('tbond', 'width', `${tr.bond}%`);
      this.set('tshout', tr.shout ? `«${esc(tr.shout)}»` : '');
    }

    // Enemy panel
    const myTeam = slot?.team ?? 0;
    const enemySlots = s.slots.filter((x) => x.team !== myTeam);
    const trainerSlot = enemySlots.find((x) => x.trainer);
    if (trainerSlot) {
      const tr = trainerSlot.trainer!;
      this.set('ename', esc(tr.name));
      this.set('etitle', esc(tr.title ?? ''));
      const act = trainerSlot.active !== null ? s.creatures.find((c) => c.id === trainerSlot.active) : undefined;
      this.style('ehp', 'width', act && act.alive ? `${(act.hp / act.maxHp) * 100}%` : '0%');
      const pips = trainerSlot.roster.map((_, i) => {
        const fainted = s.creatures.some((c) => c.slotId === trainerSlot.id && c.rosterIndex === i && !c.alive);
        return `<span class="pip ${fainted ? 'out' : ''}"></span>`;
      });
      this.set('pips', pips.join(''));
    } else {
      const alive = enemySlots.filter((x) => !x.defeated).length;
      this.set('ename', 'Дикие существа');
      this.set('etitle', `осталось: ${alive}`);
      const living = s.creatures.filter((c) => c.team !== myTeam && isActive(c));
      const frac = living.length ? living.reduce((a, c) => a + c.hp / c.maxHp, 0) / living.length : 0;
      this.style('ehp', 'width', `${frac * 100}%`);
      this.set('pips', enemySlots.map((x) => `<span class="pip ${x.defeated ? 'out' : ''}"></span>`).join(''));
    }

    // Banners
    if (s.phase === 'intro') {
      const left = Math.ceil(INTRO_TIME - s.phaseTime);
      this.set('banner', `<div class="banner">${left > 0 ? left : 'В бой!'}<small>${esc(this.title)}</small></div>`);
    } else if (s.phase === 'fight' && s.time < 0.8) {
      this.set('banner', `<div class="banner">В бой!</div>`);
    } else if (s.phase === 'over') {
      const won = s.winnerTeam === myTeam;
      this.set('banner', `<div class="banner" style="color:${won ? '#9dffb8' : '#ff8f9a'}">${won ? 'ПОБЕДА!' : 'ПОРАЖЕНИЕ'}</div>`);
    } else this.set('banner', '');
  }

  destroy() {
    this.root.innerHTML = '';
    this.root.classList.add('hidden');
    this.built = false;
    this.els = {};
    this.lastKey = {};
  }
}
