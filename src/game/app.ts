import { Rng, randomSeed } from '../core/rng';
import { clamp } from '../core/math';
import { ARENAS, CHAMPION } from '../data/arenas';
import { getBiome } from '../data/biomes';
import { ELEMENT_LIST, ELEMENTS, strongAgainst } from '../data/elements';
import { getEvent, type GameEvent } from '../data/events';
import { getMod, MODIFIERS } from '../data/modifiers';
import { getMove } from '../data/moves';
import { getSpecies, LEGENDS, SPECIES, STARTERS, evolveForLevel } from '../data/species';
import { ambushEncounter, buildEncounter, PLAYER_SLOT, type EncounterInfo } from '../run/encounters';
import { makeApi, pickEvent, resolveChoice, type EventOutcome } from '../run/eventRunner';
import {
  addLog, addXp, applyChoice, availableNodes, changeBond, currentArena, defaultMoves,
  levelUpChoices, moveSlotsFor, newRun, randomTrainerProfile, runStat, seasonOf, travelTo,
  addItem, winArena, advanceAfterArena, type LevelChoice, type LevelResult,
} from '../run/run';
import { loadMeta, loadRun, noteSpecies, saveMeta, saveRun } from '../run/save';
import { buy, generateShop, type ShopOffer } from '../run/shop';
import { applyBattleResult } from '../run/rewards';
import { ARENA_COUNT, SEASON_LABEL, TOD_LABEL, type MapNode, type RunState } from '../run/types';
import type { MatchConfig } from '../sim/types';
import { bind, elChip, esc, hideTip, modIcon, modTip, moveTip, pct, toast } from '../ui/dom';
import { creaturePanel, hydratePortraits, modCard, moveRow, statBars, trainerPanel } from '../ui/widgets';
import { ACTIONS, bindingText, getSettings, keyLabel, resetBindings, setBinding, slotKey, updateSettings, type Action } from './settings';
import { audio } from './audio';
import { BattleScene, type BattleOutcome } from './battleScene';
import { NetLobby } from '../net/lobby';

const NODE_ICON: Record<string, string> = { wild: '🐾', trainer: '🧢', event: '❓', shop: '🛒', rest: '🏕️', training: '🥋', rival: '😏', arena: '🏟️' };
const NODE_NAME: Record<string, string> = { wild: 'Дикие земли', trainer: 'Тренер', event: 'Событие', shop: 'Лавка', rest: 'Привал', training: 'Тренировка', rival: 'Соперник', arena: 'Арена' };
const NODE_DESC: Record<string, string> = {
  wild: 'Бой со стаей диких существ. Опыт и немного монет.',
  trainer: 'Бой с местным тренером. Больше опыта и монет.',
  event: 'Что-то случится в жизни тренера.',
  shop: 'Предметы, свитки приёмов, зелья.',
  rest: 'Отдых, тренировка или вечер у костра.',
  training: 'Бесплатное улучшение на выбор.',
  rival: 'Соперник Рэн. Сложно, но щедрая награда.',
  arena: 'Турнир арены: полуфинал и бой с Мастером.',
};

/** Current binding of an action as keyboard-key chips. */
const kbd = (a: Action) => bindingText(a).split(' / ').map((k) => `<span class="kbd">${esc(k)}</span>`).join(' / ');

export class App {
  ui = document.getElementById('ui')!;
  hudEl = document.getElementById('hud')!;
  canvas = document.getElementById('game') as HTMLCanvasElement;
  run: RunState | null = null;
  battle: BattleScene | null = null;
  attract: BattleScene | null = null;

  start(restored: RunState | null = null) {
    // Invite link: #join-CODE opens the friend lobby with the code filled in.
    const invite = /^#join-([A-Za-z0-9]{4,8})$/.exec(location.hash);
    if (invite && __NET_ENABLED__) {
      history.replaceState(null, '', location.pathname + location.search);
      new NetLobby(this, invite[1]).show();
      return;
    }
    if (restored && restored.status === 'active') {
      this.run = restored;
      this.showMap();
      return;
    }
    this.showTitle();
  }

  // ==================================================================
  // Helpers
  // ==================================================================
  private render(html: string, handlers: Record<string, (el: HTMLElement) => void> = {}, cls = 'screen') {
    hideTip();
    this.ui.innerHTML = `<div class="${cls}">${html}</div>`;
    hydratePortraits(this.ui);
    bind(this.ui, (() => {
      const wrapped: Record<string, (el: HTMLElement) => void> = {};
      for (const [k, fn] of Object.entries(handlers)) wrapped[k] = (el) => { audio.play('click'); fn(el); };
      return wrapped;
    })());
    this.ui.scrollTop = 0;
  }

  private save() {
    if (this.run && this.run.status === 'active') saveRun(this.run);
  }

  // ==================================================================
  // Attract mode: AI battle behind the title screen
  // ==================================================================
  private startAttract() {
    this.stopAttract();
    const r = new Rng(randomSeed());
    const lvl = r.int(8, 34);
    const biome = r.pick(['meadow', 'forest', 'volcano', 'coast', 'peaks', 'canyon', 'glacier', 'ruins', 'cliffs', 'swamp']);
    const mk = () => {
      const sp = getSpecies(evolveForLevel(r.pick(STARTERS).id, lvl));
      return { speciesId: sp.id, level: lvl, moves: defaultMoves(sp, lvl), mods: [] };
    };
    const cfg: MatchConfig = {
      seed: r.int(1, 1e9), kind: 'pvp',
      env: { biome, weather: r.pick(Object.keys(getBiome(biome).weather)), timeOfDay: r.pick(['dawn', 'day', 'dusk', 'night']), season: 'summer', rules: [] },
      slots: [
        { id: 'a', team: 0, name: 'A', controller: 'bot', skill: 0.8, roster: [mk(), mk()], trainer: { ...randomTrainerProfile(r), bond: 50, potions: 1, superPotions: 0, tonics: 0, potionPower: 0 } },
        { id: 'b', team: 1, name: 'B', controller: 'bot', skill: 0.8, roster: [mk(), mk()], trainer: { ...randomTrainerProfile(r), bond: 50, potions: 1, superPotions: 0, tonics: 0, potionPower: 0 } },
      ],
    };
    this.attract = new BattleScene(this.canvas, this.hudEl, cfg, '__none__', { onEnd: () => this.startAttract(), onPause: () => {} }, '', true);
    this.attract.start();
  }

  private stopAttract() {
    if (this.attract) {
      this.attract.abort();
      this.attract = null;
    }
  }

  // ==================================================================
  // Title
  // ==================================================================
  showTitle() {
    this.battle?.abort();
    this.battle = null;
    if (!this.attract) this.startAttract();
    const saved = loadRun();
    const meta = loadMeta();
    const touchOnly = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
    this.render(`
      <div style="height:6vh"></div>
      <h1 class="title">Узы Стихий</h1>
      <p class="sub" style="font-size:18px;font-weight:800;color:#ffe9a8">Лига Шести Арен</p>
      <p class="sub">2D-рогалик в реальном времени. Ты — стихийное существо, твой тренер — бот со своей жизнью.
      Пройди турнир шести арен и одолей Чемпиона.</p>
      <div class="menu panel">
        ${saved ? `<button class="btn green" data-act="continue">▶ Продолжить забег<br><span class="tiny">${esc(saved.creature.nickname)}, ур. ${saved.creature.level} · арена ${Math.min(saved.arenaIndex + 1, 7)}</span></button>` : ''}
        <button class="btn" data-act="new">✦ Новый забег</button>
        ${__NET_ENABLED__ ? '<button class="btn secondary" data-act="net">🌐 Игра с другом</button>' : ''}
        <button class="btn secondary" data-act="help">❔ Как играть</button>
        <button class="btn secondary" data-act="settings">⚙️ Настройки</button>
        <button class="btn secondary" data-act="dex">📖 Бестиарий</button>
      </div>
      ${touchOnly ? '<p class="sub small" style="color:#ffcf6b">Играть нужно на компьютере: управление клавиатурой и мышью.</p>' : ''}
      <div class="row center small muted">
        <span class="chip">Забегов: ${meta.runs}</span><span class="chip">Побед в Лиге: ${meta.wins}</span><span class="chip">Лучший результат: ${meta.bestArena >= 7 ? 'Чемпион' : `${meta.bestArena} арен`}</span><span class="chip">Эмблем: ${meta.badges.length}</span>
      </div>`,
      {
        continue: () => { this.run = saved; this.stopAttract(); this.showMap(); },
        new: () => this.showNewRun(),
        help: () => this.showHelp(() => this.showTitle()),
        settings: () => this.showSettings(() => this.showTitle()),
        dex: () => this.showDex(),
        ...(__NET_ENABLED__ ? { net: () => { this.stopAttract(); new NetLobby(this).show(); } } : {}),
      },
      'screen titlescreen',
    );
  }

  showHelp(back: () => void) {
    const chart = ELEMENT_LIST.map((e) => `<div>${elChip(e)} → ${strongAgainst(e).map((x) => ELEMENTS[x].icon).join(' ')}</div>`).join('');
    this.render(`
      <h2 class="title">Как играть</h2>
      <div class="panel help">
        <h3>Управление</h3>
        <ul>
          <li>${kbd('up')} ${kbd('left')} ${kbd('down')} ${kbd('right')} — движение, мышь — прицел</li>
          <li>${kbd('basic')} — базовая атака (можно держать)</li>
          <li>${kbd('skill1')}, ${kbd('skill2')} — умения, ${kbd('ult')} — ультимейт</li>
          <li>${kbd('dash')} — рывок с неуязвимостью</li>
          <li><span class="kbd">Esc</span>${getSettings().bindings.pause.some(Boolean) ? ` / ${kbd('pause')}` : ''} — пауза</li>
        </ul>
        <p class="small muted">Клавиши можно поменять в настройках.</p>
        </ul>
        <h3>Ты — существо, а не тренер</h3>
        <p>Тренер — бот со своим характером. В бою он сам даёт зелья, подбадривает и кричит «Уворачивайся!».
        Чем крепче ваши <b>узы</b>, тем сильнее поддержка; при узах от 70 он один раз за бой спасёт тебя от поражения.</p>
        <h3>Забег</h3>
        <p>Между аренами — маршрут с развилками: дикие земли, тренеры, события, лавки, привалы. Время идёт: дни, времена года, погода и время суток меняются.
        Каждая арена — турнир: полуфинал и бой с Мастером. Поражение означает конец забега.</p>
        <h3>Модификаторы повсюду</h3>
        <p>Погода, биом, время суток, сезон, правило арены, предметы, черты, характер тренера, благословения и проклятия влияют на бой.
        Наведи курсор на значок, чтобы увидеть эффект.</p>
        <h3>Стихии (сильна против)</h3>
        <div class="typegrid">${chart}</div>
        <p class="small muted">Реакции: Искра по промокшему ×1.4 · Огонь по замороженному ×1.5 · Лёд по промокшему — мгновенный озноб · 4 стака озноба — заморозка.</p>
      </div>
      <button class="btn" data-act="back">Назад</button>`, { back }, 'screen dim');
  }

  // ==================================================================
  // Settings
  // ==================================================================
  showSettings(back: () => void, capturing: { action: Action; slot: 0 | 1 } | null = null) {
    const st = getSettings();
    const groups = [...new Set(ACTIONS.map((a) => a.group))];
    const rows = groups.map((g) => `
      <div class="setgroup">${esc(g)}</div>
      ${ACTIONS.filter((a) => a.group === g).map((a) => `
        <div class="bindrow">
          <span class="bindname">${esc(a.label)}</span>
          ${([0, 1] as const).map((i) => {
            const code = st.bindings[a.id][i];
            const active = capturing && capturing.action === a.id && capturing.slot === i;
            return `<button class="bindbtn ${active ? 'capturing' : ''} ${code ? '' : 'empty'}" data-act="bind" data-a="${a.id}" data-i="${i}">${active ? 'Нажмите клавишу…' : esc(keyLabel(code))}</button>`;
          }).join('')}
        </div>`).join('')}`).join('');
    const vol = Math.round(st.volume * 100);
    this.render(`
      <h2 class="title">⚙️ Настройки</h2>
      <div class="panel col settings">
        <h3>Управление</h3>
        <p class="small muted" style="margin:0">${capturing
          ? '<b class="gold">Нажмите клавишу или кнопку мыши.</b> Esc — отмена, Backspace — очистить.'
          : 'Нажмите на клавишу, чтобы переназначить её. У каждого действия два варианта. Esc всегда ставит игру на паузу.'}</p>
        <div class="bindings">${rows}</div>
        <div class="row"><button class="btn secondary small" data-act="reset">Вернуть клавиши по умолчанию</button></div>
        <h3>Звук и экран</h3>
        <div class="setline">
          <label for="set-volume">Громкость</label>
          <input id="set-volume" type="range" min="0" max="100" step="5" value="${vol}" />
          <span id="set-volume-val" class="tnum">${vol}%</span>
        </div>
        <div class="setline">
          <span>Звук</span>
          <button class="btn small ${st.muted ? 'secondary' : 'green'}" data-act="mute">${st.muted ? 'Выключен' : 'Включён'}</button>
        </div>
        <div class="setline">
          <span>Тряска экрана</span>
          <button class="btn small ${st.shake ? 'green' : 'secondary'}" data-act="shake">${st.shake ? 'Включена' : 'Выключена'}</button>
        </div>
      </div>
      <button class="btn" data-act="back">Готово</button>`,
      {
        bind: (el) => this.showSettings(back, { action: el.dataset.a as Action, slot: Number(el.dataset.i) as 0 | 1 }),
        reset: () => { resetBindings(); toast('Клавиши сброшены'); this.showSettings(back); },
        mute: () => { updateSettings({ muted: !st.muted }); this.showSettings(back); },
        shake: () => { updateSettings({ shake: !st.shake }); this.showSettings(back); },
        back: () => { this.stopCapture?.(); back(); },
      }, 'screen dim');
    const slider = document.getElementById('set-volume') as HTMLInputElement | null;
    slider?.addEventListener('input', () => {
      updateSettings({ volume: Number(slider.value) / 100 });
      const v = document.getElementById('set-volume-val');
      if (v) v.textContent = `${slider.value}%`;
    });
    slider?.addEventListener('change', () => audio.play('coin'));
    this.stopCapture?.();
    this.stopCapture = null;
    if (capturing) this.captureKey(capturing, back);
  }

  private stopCapture: (() => void) | null = null;

  /** Wait for the next key or mouse button and bind it. */
  private captureKey(target: { action: Action; slot: 0 | 1 }, back: () => void) {
    const block = (e: Event) => { e.preventDefault(); e.stopImmediatePropagation(); };
    const listen = (on: boolean) => {
      const f = on ? window.addEventListener.bind(window) : window.removeEventListener.bind(window);
      f('keydown', onKey as EventListener, true);
      f('mousedown', onMouse as EventListener, true);
      f('contextmenu', block, true);
      f('click', block, true);
      f('auxclick', block, true);
    };
    const done = (code: string | null, byMouse = false) => {
      listen(false);
      this.stopCapture = null;
      if (byMouse) {
        // The button is still held: swallow the click/context menu that follow its release,
        // so it does not land on the re-rendered screen.
        const swallow = (e: Event) => { block(e); };
        window.addEventListener('click', swallow, true);
        window.addEventListener('auxclick', swallow, true);
        window.addEventListener('contextmenu', swallow, true);
        const release = () => {
          window.removeEventListener('mouseup', release, true);
          setTimeout(() => {
            window.removeEventListener('click', swallow, true);
            window.removeEventListener('auxclick', swallow, true);
            window.removeEventListener('contextmenu', swallow, true);
          }, 50);
        };
        window.addEventListener('mouseup', release, true);
      }
      if (code !== null) {
        const stolen = setBinding(target.action, target.slot, code);
        if (stolen && code) {
          const from = ACTIONS.find((a) => a.id === stolen)!.label;
          toast(`«${esc(keyLabel(code))}» снята с действия «${esc(from)}»`);
        }
      }
      this.showSettings(back);
    };
    const onKey = (e: KeyboardEvent) => {
      block(e);
      if (e.code === 'Escape') done(null);
      else if (e.code === 'Backspace' || e.code === 'Delete') done('');
      else done(e.code);
    };
    const onMouse = (e: MouseEvent) => {
      block(e);
      done(`Mouse${e.button}`, true);
    };
    // Start listening only after the click that opened the capture has finished.
    const t = setTimeout(() => listen(true), 0);
    this.stopCapture = () => { clearTimeout(t); listen(false); this.stopCapture = null; };
  }

  showDex() {
    const meta = loadMeta();
    const cards = Object.values(SPECIES).map((s) => {
      const seen = meta.seenSpecies.includes(s.id) || s.starter;
      return `<div class="card static" style="width:150px;padding:8px">
        <div data-portrait="${s.id}" data-size="120" ${seen ? '' : 'data-sil="1"'}></div>
        <div class="center" style="font-weight:900">${seen ? esc(s.name) : '???'}</div>
        <div class="row center" style="gap:3px">${seen ? s.elements.map((e) => `<span title="${ELEMENTS[e].name}">${ELEMENTS[e].icon}</span>`).join('') : ''}</div>
        ${seen ? `<div class="tiny muted">${esc(s.desc)}</div>` : ''}
      </div>`;
    }).join('');
    this.render(`<h2 class="title">Бестиарий</h2><p class="sub">Встреченные существа: ${meta.seenSpecies.length}/${Object.keys(SPECIES).length}</p>
      <div class="cards" style="max-width:1300px">${cards}</div><button class="btn" data-act="back">Назад</button>`, { back: () => this.showTitle() }, 'screen dim');
  }

  // ==================================================================
  // New run
  // ==================================================================
  showNewRun(seed = randomSeed(), rerolls = 2) {
    const r = new Rng(seed);
    const trainer = randomTrainerProfile(r);
    const starters = r.sample(STARTERS, 3);
    const cards = starters.map((s) => `
      <div class="card" data-act="pick" data-id="${s.id}">
        <div data-portrait="${s.id}" data-size="150"></div>
        <div class="name">${esc(s.name)}</div>
        <div class="row center" style="gap:4px">${s.elements.map(elChip).join('')}</div>
        <div class="desc">${esc(s.desc)}</div>
        ${statBars(s)}
        <div class="movelist">${moveRow(s.basic, slotKey(0))}${moveRow(s.startMoves[0], slotKey(1))}</div>
        <div class="tiny muted center">Эволюция: ${esc(getSpecies(s.evolvesTo!).name)} → ${esc(getSpecies(getSpecies(s.evolvesTo!).evolvesTo!).name)}</div>
      </div>`).join('');
    this.render(`
      <h2 class="title">Выбери себя</h2>
      <p class="sub">Тебя ${trainer.fem ? 'приютила юная' : 'приютил юный'} тренер. Судьба предлагает три существа: ты будешь одним из них.</p>
      <div class="panel row" style="max-width:760px;width:100%">
        <div class="grow col" style="gap:4px">
          <b style="font-size:18px">🧢 Тренер: ${esc(trainer.name)}</b>
          <div class="modicons">${trainer.traits.map((t) => modIcon(t)).join('')}</div>
          <div class="tiny muted">${trainer.traits.map((t) => `<b>${esc(getMod(t).name)}</b>: ${esc(getMod(t).desc)}`).join('<br>')}</div>
        </div>
        <button class="btn secondary small" data-act="reroll" ${rerolls <= 0 ? 'disabled' : ''}>🎲 Другая судьба (${rerolls})</button>
      </div>
      <div class="cards">${cards}</div>
      <button class="btn secondary" data-act="back">Назад</button>`,
      {
        pick: (el) => {
          this.run = newRun(seed ^ 0x5bd1e995, el.dataset.id!, trainer);
          const meta = loadMeta();
          meta.runs++;
          saveMeta(meta);
          this.save();
          this.stopAttract();
          this.showStory();
        },
        reroll: () => this.showNewRun(randomSeed(), rerolls - 1),
        back: () => this.showTitle(),
      }, 'screen dim');
  }

  showStory() {
    const run = this.run!;
    const firstArena = currentArena(run)!;
    this.render(`
      <div style="height:4vh"></div>
      <div data-portrait="${run.creature.speciesId}" data-size="180"></div>
      <h2 class="title">${esc(run.trainer.name)} и ${esc(run.creature.nickname)}</h2>
      <div class="panel event"><p class="sub" style="text-align:left">
        ${esc(run.trainer.name)} мечтает стать ${run.trainer.fem ? 'Чемпионкой' : 'Чемпионом'}. Впереди шесть арен, каждая — со своим Мастером, стихией и странными правилами.
        Дорога займёт недели: будут ливни и снегопады, ночёвки у костра, деньги на исходе и встречи с соперником Рэном.<br><br>
        Ты — ${esc(run.creature.nickname)}. Тренер будет рядом, но драться придётся тебе. Первая арена: <b>${esc(firstArena.name)}</b>.
      </p></div>
      <button class="btn" data-act="go">В путь!</button>`, { go: () => this.showMap() }, 'screen');
  }

  // ==================================================================
  // Map
  // ==================================================================
  showMap() {
    const run = this.run!;
    this.save();
    const avail = new Set(availableNodes(run).map((n) => n.id));
    const leg = run.leg;
    const layers = Math.max(...leg.nodes.map((n) => n.layer)) + 1;
    const pos = (n: MapNode) => ({ x: ((n.layer + 0.5) / layers) * 100, y: n.type === 'arena' ? 50 : 14 + n.col * 72 });
    const lines = leg.nodes.flatMap((n) => n.next.map((id) => {
      const m = leg.nodes.find((x) => x.id === id)!;
      const a = pos(n);
      const b = pos(m);
      const active = n.id === leg.currentId && avail.has(m.id);
      const walked = n.done && (m.done || m.id === leg.currentId);
      return `<line x1="${a.x}%" y1="${a.y}%" x2="${b.x}%" y2="${b.y}%" stroke="${active ? '#ffcf4d' : walked ? '#6be3a4' : 'rgba(255,255,255,.18)'}" stroke-width="${active ? 4 : 3}" stroke-dasharray="${active ? '0' : '8 8'}"/>`;
    })).join('');
    const arena = currentArena(run);
    const nodes = leg.nodes.map((n) => {
      const p = pos(n);
      const isArena = n.type === 'arena';
      const label = isArena ? (arena ? arena.name.replace('Арена ', '') : 'Зал Чемпионов') : NODE_NAME[n.type];
      const icon = isArena ? (arena ? arena.badge.icon : '👑') : NODE_ICON[n.type];
      const w = getMod(n.weather);
      const tip = `<b>${esc(NODE_NAME[n.type])}</b><br>${esc(NODE_DESC[n.type])}<br>📍 ${esc(getBiome(n.biome).name)}<br>${w.icon} ${esc(w.name)} · ${esc(TOD_LABEL[n.tod])}<br>🕒 Дорога: ${n.travelDays} дн.`;
      const cls = ['node', isArena ? 'arena' : '', avail.has(n.id) ? 'avail' : '', n.done ? 'done' : '', n.id === leg.currentId ? 'current' : ''].join(' ');
      return `<div class="${cls}" style="left:${p.x}%;top:${p.y}%" data-tip="${esc(tip)}" ${avail.has(n.id) ? `data-act="node" data-id="${n.id}"` : ''}>${icon}<span class="wx">${w.icon}</span><span class="lbl">${esc(label)}</span></div>`;
    }).join('');
    const badges = run.arenaOrder.map((id, i) => {
      const a = ARENAS.find((x) => x.id === id)!;
      const got = run.badges.includes(id);
      return `<span class="badge ${got ? 'got' : ''} ${i === run.arenaIndex ? 'cur' : ''}" data-tip="${esc(`<b>${a.name}</b><br>${a.master.title} ${a.master.name}<br>Правило: ${getMod(run.arenaRules[i]).name} — ${getMod(run.arenaRules[i]).desc}`)}">${got ? a.badge.icon : i + 1}</span>`;
    }).join('') + `<span class="badge ${run.arenaIndex >= ARENA_COUNT ? 'cur' : ''}" data-tip="Финал Лиги: Чемпион ${CHAMPION.name}">👑</span>`;
    const season = seasonOf(run);
    const arenaInfo = arena
      ? `<div class="panel col small"><b>🏟️ ${esc(arena.name)}</b><span>${esc(arena.master.title)} ${esc(arena.master.name)} · ${elChip(arena.element)}</span>
         <span data-tip="${esc(modTip(getMod(run.arenaRules[run.arenaIndex])))}">Правило: ${getMod(run.arenaRules[run.arenaIndex]).icon} <b>${esc(getMod(run.arenaRules[run.arenaIndex]).name)}</b></span></div>`
      : `<div class="panel col small"><b>👑 Финал Лиги</b><span>Чемпион ${esc(CHAMPION.name)} ждёт.</span></div>`;
    const journal = run.log.slice().reverse().slice(0, 30).map((l) => `<div><span class="muted">День ${l.day}</span> ${l.icon} ${esc(l.text)}</div>`).join('');
    this.render(`
      <div class="topbar">
        <div class="row"><span class="chip">📅 День ${run.day}</span><span class="chip">${getMod(`season_${season}`).icon} ${SEASON_LABEL[season]}</span><span class="chip">📍 ${esc(getBiome(leg.biome).name)}</span><span class="chip gold">🪙 ${run.trainer.money}</span></div>
        <div class="badges">${badges}</div>
        <div class="row"><button class="btn secondary small" data-act="help" title="Как играть">❔</button><button class="btn secondary small" data-act="settings" title="Настройки">⚙️</button><button class="btn secondary small" data-act="menu">☰ Меню</button></div>
      </div>
      <div class="mapwrap">
        <div>${creaturePanel(run)}</div>
        <div class="col">
          <div class="route"><svg>${lines}</svg>${nodes}</div>
          <div class="sub small">Выбери следующую точку маршрута. Наведи на неё, чтобы увидеть прогноз погоды и время в пути.</div>
          ${arenaInfo}
        </div>
        <div class="col">${trainerPanel(run)}<div class="panel"><h3>📓 Дневник</h3><div class="journal">${journal}</div></div></div>
      </div>`,
      {
        node: (el) => this.enterNode(leg.nodes.find((n) => n.id === el.dataset.id)!),
        menu: () => { this.save(); this.showTitle(); },
        help: () => this.showHelp(() => this.showMap()),
        settings: () => this.showSettings(() => this.showMap()),
      });
  }

  private enterNode(node: MapNode) {
    const run = this.run!;
    // Re-entering the current node (e.g. an arena after reloading a save) does not cost travel time.
    if (node.id !== run.leg.currentId) {
      const prev = run.leg.nodes.find((n) => n.id === run.leg.currentId);
      if (prev) prev.done = true;
      const { seasonChanged } = travelTo(run, node);
      if (seasonChanged) toast(`${getMod(`season_${seasonChanged}`).icon} Наступила ${SEASON_LABEL[seasonChanged].toLowerCase()}!`);
    }
    this.save();
    const finish = () => {
      node.done = true;
      this.save();
      this.showMap();
    };
    switch (node.type) {
      case 'wild':
      case 'trainer':
      case 'rival':
        this.showEncounter(buildEncounter(run, node), finish);
        break;
      case 'event':
        this.showEvent(pickEvent(run), finish);
        break;
      case 'shop':
        this.showShop(generateShop(run), finish);
        break;
      case 'rest':
        this.showRest(finish);
        break;
      case 'training':
        this.showTraining(finish);
        break;
      case 'arena':
        this.showArena(node);
        break;
    }
  }

  // ==================================================================
  // Encounters & battles
  // ==================================================================
  private rosterPreview(cfg: MatchConfig): string {
    const enemies = cfg.slots.filter((s) => s.team !== 0);
    const builds = enemies.flatMap((s) => s.roster);
    const known = loadMeta().seenSpecies;
    return `<div class="row center">${builds.map((b, i) => {
      const seen = known.includes(b.speciesId) || i === 0;
      return `<div class="col center" style="gap:2px"><div data-portrait="${b.speciesId}" data-size="90" ${seen ? '' : 'data-sil="1"'}></div><span class="small">${seen ? esc(getSpecies(b.speciesId).name) : '???'} · ур.${b.level}</span></div>`;
    }).join('')}</div>`;
  }

  private envChips(cfg: MatchConfig): string {
    const e = cfg.env;
    const ids = [`b_${e.biome}`, e.weather, `tod_${e.timeOfDay}`, `season_${e.season}`, ...e.rules];
    return `<div class="row center">${ids.filter((id) => MODIFIERS[id]).map((id) => {
      const d = getMod(id);
      return `<span class="chip" data-tip="${esc(modTip(d))}">${d.icon} ${esc(id.startsWith('b_') ? getBiome(e.biome).name : d.name)}</span>`;
    }).join('')}</div>`;
  }

  showEncounter(info: EncounterInfo, after: () => void, onLose?: () => void) {
    this.render(`
      <div style="height:4vh"></div>
      <h2 class="title">${esc(info.title)}</h2>
      <p class="sub">${esc(info.subtitle)}</p>
      ${this.rosterPreview(info.config)}
      ${this.envChips(info.config)}
      <button class="btn" data-act="fight">⚔️ В бой!</button>`,
      { fight: () => this.startBattle(info, after, onLose) }, 'screen dim');
  }

  startBattle(info: EncounterInfo, after: () => void, onLose?: () => void) {
    this.stopAttract();
    this.ui.innerHTML = '';
    noteSpecies(info.config.slots.flatMap((s) => s.roster.map((b) => b.speciesId)));
    this.battle = new BattleScene(this.canvas, this.hudEl, info.config, PLAYER_SLOT, {
      onEnd: (o) => {
        this.battle = null;
        this.onBattleEnd(info, o, after, onLose);
      },
      onPause: (p) => (p ? this.showPause() : (this.ui.innerHTML = '')),
    }, info.title);
    this.battle.start();
  }

  private showPause() {
    this.render(`
      <h2 class="title">Пауза</h2>
      <div class="menu panel">
        <button class="btn" data-act="resume">Продолжить</button>
        <button class="btn secondary" data-act="settings">⚙️ Настройки</button>
        <button class="btn secondary" data-act="help">❔ Как играть</button>
        <button class="btn secondary" data-act="mute">${audio.muted ? '🔇 Включить звук' : '🔊 Выключить звук'}</button>
        <button class="btn red" data-act="quit">Сдаться</button>
      </div>`,
      {
        resume: () => { this.ui.innerHTML = ''; this.battle?.setPaused(false); },
        help: () => this.showHelp(() => this.showPause()),
        settings: () => this.showSettings(() => { this.battle?.hud.invalidate(); this.showPause(); }),
        mute: () => { updateSettings({ muted: !audio.muted }); this.battle?.hud.setMuted(audio.muted); this.showPause(); },
        quit: () => {
          const b = this.battle;
          if (!b) return;
          b.world.state.phase = 'over';
          b.world.state.winnerTeam = 1;
          b.setPaused(false);
          this.ui.innerHTML = '';
        },
      }, 'screen dim');
  }

  private onBattleEnd(info: EncounterInfo, o: BattleOutcome, after: () => void, onLose?: () => void) {
    const run = this.run!;
    const sum = applyBattleResult(run, info, o.world.state);
    if (!sum.won) {
      if (onLose) { onLose(); return; }
      this.gameOver(info);
      return;
    }
    this.save();
    const lootHtml = sum.loot.map((id) => modCard(id)).join('');
    this.render(`
      <h2 class="title" style="color:#9dffb8">Победа!</h2>
      <div data-portrait="${run.creature.speciesId}" data-size="140"></div>
      <div class="panel col" style="width:min(520px,100%)">
        <div class="row center"><span class="chip">⭐ +${sum.xp} опыта</span>${sum.money ? `<span class="chip gold">🪙 +${sum.money}</span>` : ''}<span class="chip">⚔️ Повержено: ${sum.kills}</span><span class="chip">💥 Урон: ${sum.damage}</span></div>
        ${lootHtml ? `<div class="small muted">Добыча</div>${lootHtml}` : ''}
        <div class="small">❤️ После боя тренер подлатал ${esc(run.creature.nickname)}: ${pct(run.creature.hpFrac)}</div>
      </div>
      <button class="btn" data-act="next">Дальше</button>`,
      { next: () => this.afterLevel(sum.level, after) }, 'screen dim');
  }

  private gameOver(info: EncounterInfo | null) {
    const run = this.run!;
    run.status = 'lost';
    saveRun(null);
    const meta = loadMeta();
    meta.bestArena = Math.max(meta.bestArena, run.badges.length);
    for (const b of run.badges) if (!meta.badges.includes(b)) meta.badges.push(b);
    saveMeta(meta);
    this.render(`
      <div style="height:4vh"></div>
      <div data-portrait="${run.creature.speciesId}" data-size="160"></div>
      <h2 class="title" style="color:#ff8f9a">Забег окончен</h2>
      <p class="sub">${esc(run.creature.nickname)} не смог продолжать бой${info ? ` против: ${esc(info.opponentName)}` : ''}.
      ${esc(run.trainer.name)} бережно уносит напарника в лечебницу. Турнир для вас закончен… в этот раз.</p>
      ${this.runSummary(run)}
      <div class="row center"><button class="btn" data-act="again">Новый забег</button><button class="btn secondary" data-act="title">В меню</button></div>`,
      { again: () => this.showNewRun(), title: () => this.showTitle() }, 'screen dim');
  }

  private runSummary(run: RunState): string {
    const st = run.stats;
    return `<div class="panel col" style="width:min(560px,100%)">
      <div class="row center">
        <span class="chip">📅 Дней в пути: ${run.day}</span><span class="chip">🏅 Эмблем: ${run.badges.length}</span><span class="chip">⭐ Уровень ${run.creature.level}</span>
        <span class="chip">⚔️ Побед: ${st.wins}/${st.fights}</span><span class="chip">💀 Повержено: ${st.kills}</span><span class="chip">💥 Урон: ${st.damage}</span>
        <span class="chip">❓ Событий: ${st.events}</span><span class="chip">✨ Эволюций: ${st.evolutions}</span><span class="chip">🪙 Заработано: ${st.moneyEarned}</span>
      </div>
      <div class="badges center">${run.badges.map((b) => `<span class="badge got">${ARENAS.find((a) => a.id === b)!.badge.icon}</span>`).join('')}</div>
    </div>`;
  }

  // ==================================================================
  // Level ups & evolution
  // ==================================================================
  private afterLevel(lv: LevelResult | null, done: () => void) {
    if (!lv || lv.levels <= 0) { done(); return; }
    let remaining = lv.levels;
    const nextChoice = () => {
      if (remaining <= 0) { this.save(); done(); return; }
      remaining--;
      this.showLevelUp(levelUpChoices(this.run!), nextChoice);
    };
    audio.play('levelup');
    if (lv.evolvedFrom && lv.evolvedTo) this.showEvolution(lv.evolvedFrom, this.run!.creature.speciesId, nextChoice);
    else nextChoice();
  }

  private showEvolution(from: string, to: string, done: () => void) {
    this.render(`
      <h2 class="title">Что? ${esc(getSpecies(from).name)} эволюционирует!</h2>
      <div class="evo"><div class="a" data-portrait="${from}" data-size="260"></div><div class="b" data-portrait="${to}" data-size="260"></div></div>
      <p class="sub" id="evotext" style="opacity:0;transition:opacity .5s">Теперь это <b>${esc(getSpecies(to).name)}</b>! ${esc(getSpecies(to).desc)}</p>
      <button class="btn" data-act="ok">Потрясающе!</button>`, { ok: done }, 'screen dim');
    this.ui.querySelector('.evo .a')!.firstElementChild?.classList.add('a');
    this.ui.querySelector('.evo .b')!.firstElementChild?.classList.add('b');
    setTimeout(() => { const t = document.getElementById('evotext'); if (t) t.style.opacity = '1'; audio.play('levelup'); }, 1800);
  }

  private choiceCard(ch: LevelChoice, i: number): string {
    if (ch.kind === 'move') {
      const m = ch.move;
      return `<div class="card" data-act="choose" data-i="${i}">
        <span class="tag" style="align-self:flex-start">Новый приём · ${m.tier === 'ult' ? 'ультимейт' : 'умение'}</span>
        <div class="name" style="font-size:20px">${ELEMENTS[m.element].icon} ${esc(m.name)}</div>
        <div class="desc">${esc(m.desc)}</div>
        <div class="tiny muted" data-tip="${esc(moveTip(m.id))}">Сила ${m.power || '—'} · перезарядка ${m.cd} с</div></div>`;
    }
    const d = ch.mod;
    return `<div class="card" data-act="choose" data-i="${i}">
      <span class="tag" style="align-self:flex-start">${ch.kind === 'trait' ? 'Черта' : 'Тренировка'}</span>
      <div style="font-size:42px;text-align:center">${d.icon}</div>
      <div class="name" style="font-size:20px">${esc(d.name)}</div>
      <div class="desc">${esc(d.desc)}</div></div>`;
  }

  private showLevelUp(choices: LevelChoice[], done: () => void) {
    const run = this.run!;
    this.render(`
      <h2 class="title">Уровень ${run.creature.level}!</h2>
      <p class="sub">Выбери улучшение для ${esc(run.creature.nickname)}.</p>
      <div class="cards">${choices.map((c, i) => this.choiceCard(c, i)).join('')}</div>`,
      {
        choose: (el) => {
          const ch = choices[Number(el.dataset.i)];
          if (ch.kind === 'move') {
            const slots = moveSlotsFor(run, ch.move);
            const free = slots.find((s) => !run.creature.moves[s]);
            if (free === undefined && slots.length > 1) {
              this.pickSlot(ch.move.id, slots, (slot) => { if (slot >= 0) applyChoice(run, ch, slot); done(); });
              return;
            }
          }
          applyChoice(run, ch);
          done();
        },
      }, 'screen dim');
  }

  private pickSlot(moveId: string, slots: number[], cb: (slot: number) => void) {
    const run = this.run!;
    this.render(`
      <h2 class="title">Заменить приём?</h2>
      <p class="sub">Новый приём: <b>${esc(getMove(moveId).name)}</b>. Какой забыть?</p>
      <div class="panel col" style="width:min(520px,100%)">
        ${slots.map((s) => `<button class="btn secondary choice" data-act="slot" data-s="${s}">${moveRow(run.creature.moves[s], slotKey(s))}</button>`).join('')}
        <button class="btn red small" data-act="skip">Не учить</button>
      </div>`,
      { slot: (el) => cb(Number(el.dataset.s)), skip: () => cb(-1) }, 'screen dim');
  }

  // ==================================================================
  // Events
  // ==================================================================
  showEvent(ev: GameEvent, after: () => void, header = '') {
    const run = this.run!;
    const { api } = makeApi(run);
    const text = ev.text(api);
    const choices = ev.choices.map((c, i) => {
      const ok = !c.req || c.req(run);
      return `<button class="btn ${ok ? 'secondary' : 'secondary'} choice" data-act="ch" data-i="${i}" ${ok ? '' : 'disabled'}>
        <span>${esc(c.label)}</span>${c.hint || !ok ? `<small>${esc(ok ? c.hint ?? '' : c.reqText ?? 'Недоступно')}</small>` : ''}</button>`;
    }).join('');
    this.render(`
      ${header}
      <div class="panel event col">
        <div class="icon">${ev.icon}</div>
        <h2 class="title">${esc(ev.title)}</h2>
        <p class="sub" style="text-align:left">${esc(text)}</p>
        <div class="col">${choices}</div>
      </div>`,
      { ch: (el) => this.resolveEvent(ev, Number(el.dataset.i), after) }, 'screen dim');
  }

  private resolveEvent(ev: GameEvent, idx: number, after: () => void) {
    const run = this.run!;
    const out: EventOutcome = resolveChoice(run, ev, idx);
    this.save();
    const proceed = () => {
      if (out.fight) {
        const node = run.leg.nodes.find((n) => n.id === run.leg.currentId) ?? run.leg.nodes[0];
        const info = ambushEncounter(run, node, out.fight.line, out.fight.count);
        this.showEncounter(info, () => this.afterLevel(out.level, after));
      } else this.afterLevel(out.level, after);
    };
    this.render(`
      <div class="panel event col">
        <div class="icon">${ev.icon}</div>
        <h2 class="title">${esc(ev.title)}</h2>
        <p class="sub" style="text-align:left">${esc(out.text)}</p>
        <div class="changes">${out.changes.map((c) => `<span class="chip">${esc(c)}</span>`).join('')}</div>
        <button class="btn" data-act="ok">${out.fight ? '⚔️ К бою!' : 'Дальше'}</button>
      </div>`, { ok: proceed }, 'screen dim');
  }

  // ==================================================================
  // Shop / rest / training
  // ==================================================================
  showShop(offers: ShopOffer[], after: () => void) {
    const run = this.run!;
    const cards = offers.map((o, i) => {
      const sold = 'sold' in o && o.sold;
      const afford = run.trainer.money >= o.price;
      let body = '';
      if (o.kind === 'item') body = `<div style="font-size:40px;text-align:center">${o.mod.icon}</div><div class="name rar-${o.mod.rarity}" style="font-size:18px">${esc(o.mod.name)}</div><div class="desc">${esc(o.mod.desc)}</div>`;
      else if (o.kind === 'scroll') body = `<div style="font-size:40px;text-align:center">📜</div><div class="name" style="font-size:18px">Свиток: ${esc(o.move.name)}</div><div class="desc">${ELEMENTS[o.move.element].icon} ${esc(o.move.desc)}</div>`;
      else if (o.kind === 'candy') body = `<div style="font-size:40px;text-align:center">🍬</div><div class="name" style="font-size:18px">Конфета опыта</div><div class="desc">Мгновенно даёт много опыта.</div>`;
      else if (o.kind === 'cleanse') body = `<div style="font-size:40px;text-align:center">🕊️</div><div class="name" style="font-size:18px">Очищение</div><div class="desc">Снимает все проклятия и проклятые предметы.</div>`;
      else body = `<div style="font-size:40px;text-align:center">${o.icon}</div><div class="name" style="font-size:18px">${esc(o.label)}</div><div class="desc">${esc(o.desc)} У тренера: ${run.trainer[o.kind]}</div>`;
      return `<div class="card ${sold ? 'sold' : ''}" style="width:210px;${afford ? '' : 'opacity:.6'}" data-act="buy" data-i="${i}"><span class="price">🪙 ${o.price}</span>${body}</div>`;
    }).join('');
    this.render(`
      <h2 class="title">🛒 Лавка</h2>
      <p class="sub">У тренера <b class="gold">🪙 ${run.trainer.money}</b>. Продавец подмигивает тебе, а не тренеру.</p>
      <div class="cards">${cards}</div>
      <button class="btn" data-act="leave">Уйти</button>`,
      {
        buy: (el) => {
          const o = offers[Number(el.dataset.i)];
          if (o.kind === 'scroll' && run.trainer.money >= o.price) {
            const slots = moveSlotsFor(run, o.move);
            const free = slots.find((s) => !run.creature.moves[s]);
            if (free === undefined && slots.length > 1) {
              this.pickSlot(o.move.id, slots, (slot) => {
                if (slot >= 0) buy(run, o, slot);
                this.showShop(offers, after);
              });
              return;
            }
          }
          const err = buy(run, o);
          if (err) { toast(err); return; }
          audio.play('coin');
          this.save();
          if (o.kind === 'candy') {
            const lv = addXp(run, 120 + run.creature.level * 14);
            toast('🍬 Ням! +опыт');
            this.afterLevel(lv, () => this.showShop(offers, after));
            return;
          }
          this.showShop(offers, after);
        },
        leave: after,
      }, 'screen dim');
  }

  showRest(after: () => void) {
    const run = this.run!;
    const heal = 0.5 + runStat(run, 'restHeal');
    const xp = 30 + run.creature.level * 12;
    this.render(`
      <div class="panel event col">
        <div class="icon">🏕️</div>
        <h2 class="title">Привал</h2>
        <p class="sub">${esc(run.trainer.name)} разводит костёр. Можно отдохнуть, потренироваться или просто поговорить.</p>
        <button class="btn secondary choice" data-act="rest"><span>😴 Отдохнуть</span><small>+${Math.round(heal * 100)}% здоровья</small></button>
        <button class="btn secondary choice" data-act="train"><span>🥊 Потренироваться</span><small>+${xp} опыта, −10% здоровья</small></button>
        <button class="btn secondary choice" data-act="talk"><span>🔥 Посидеть у костра</span><small>+10 уз, +20% здоровья</small></button>
      </div>`,
      {
        rest: () => { run.creature.hpFrac = clamp(run.creature.hpFrac + heal, 0, 1); addLog(run, '😴', 'Хороший отдых на привале.'); after(); },
        train: () => { run.creature.hpFrac = clamp(run.creature.hpFrac - 0.1, 0.05, 1); addLog(run, '🥊', 'Тренировка на привале.'); this.afterLevel(addXp(run, xp), after); },
        talk: () => { changeBond(run, 10); run.creature.hpFrac = clamp(run.creature.hpFrac + 0.2, 0, 1); addLog(run, '🔥', 'Вечер у костра сблизил вас.'); after(); },
      }, 'screen dim');
  }

  showTraining(after: () => void) {
    const run = this.run!;
    const choices = levelUpChoices(run, 3);
    this.render(`
      <h2 class="title">🥋 Тренировочная площадка</h2>
      <p class="sub">Местный инструктор предлагает одно занятие бесплатно.</p>
      <div class="cards">${choices.map((c, i) => this.choiceCard(c, i)).join('')}</div>
      <button class="btn secondary" data-act="skip">Пропустить</button>`,
      {
        choose: (el) => {
          const ch = choices[Number(el.dataset.i)];
          if (ch.kind === 'move') {
            const slots = moveSlotsFor(run, ch.move);
            if (slots.every((s) => run.creature.moves[s]) && slots.length > 1) {
              this.pickSlot(ch.move.id, slots, (slot) => { if (slot >= 0) applyChoice(run, ch, slot); after(); });
              return;
            }
          }
          applyChoice(run, ch);
          after();
        },
        skip: after,
      }, 'screen dim');
  }

  // ==================================================================
  // Arena tournament
  // ==================================================================
  showArena(node: MapNode) {
    const run = this.run!;
    const arena = currentArena(run);
    if (!arena) { this.showChampion(node); return; }
    const rule = getMod(run.arenaRules[run.arenaIndex]);
    const semi = buildEncounter(run, node, 0);
    this.render(`
      <h2 class="title">${arena.badge.icon} ${esc(arena.name)}</h2>
      <p class="sub">${esc(arena.master.title)} <b>${esc(arena.master.name)}</b>: «${esc(arena.master.quote)}»</p>
      <div class="panel col center" style="width:min(680px,100%)">
        <span data-tip="${esc(modTip(rule))}" class="chip" style="font-size:15px">${rule.icon} Правило арены: <b>${esc(rule.name)}</b> — ${esc(rule.desc)}</span>
        <h3>Турнирная сетка</h3>
        <div class="bracket">
          <div class="col">
            <div class="match"><div class="bslot me">🧢 ${esc(run.trainer.name)} <span>${esc(run.creature.nickname)}</span></div><div class="vs small">против</div><div class="bslot">🧢 ${esc(semi.opponentName)}</div></div>
            <div class="match"><div class="bslot win">👑 ${esc(arena.master.name)}</div><div class="vs small">против</div><div class="bslot lose">🧢 Участник из другой сетки</div></div>
          </div>
          <div class="vs" style="font-size:28px">→</div>
          <div class="match"><div class="bslot">🏆 Финал</div><div class="bslot">❔ Победитель полуфинала</div><div class="vs small">против</div><div class="bslot">👑 ${esc(arena.master.name)}</div></div>
        </div>
      </div>
      <button class="btn" data-act="go">⚔️ К полуфиналу</button>`,
      { go: () => this.showEncounter(semi, () => this.arenaFinal(node)) }, 'screen dim');
  }

  private arenaFinal(node: MapNode) {
    const run = this.run!;
    const arena = currentArena(run)!;
    run.creature.hpFrac = clamp(run.creature.hpFrac + 0.35, 0, 1);
    const fin = buildEncounter(run, node, 1);
    this.save();
    this.render(`
      <h2 class="title">Финал арены</h2>
      <p class="sub">Полуфинал позади! Между раундами тренер подлечил тебя (+35%). Впереди — ${esc(arena.master.title)} ${esc(arena.master.name)}.</p>
      ${this.rosterPreview(fin.config)}
      <button class="btn" data-act="go">⚔️ В финал!</button>`,
      { go: () => this.showEncounter(fin, () => this.arenaWon(node)) }, 'screen dim');
  }

  private arenaWon(node: MapNode) {
    const run = this.run!;
    const arena = currentArena(run)!;
    const { money, trophies: items } = winArena(run);
    const meta = loadMeta();
    if (!meta.badges.includes(arena.id)) meta.badges.push(arena.id);
    meta.bestArena = Math.max(meta.bestArena, run.badges.length);
    saveMeta(meta);
    this.save();
    this.render(`
      <h2 class="title">${arena.badge.icon} ${esc(arena.badge.name)}!</h2>
      <p class="sub">${esc(arena.master.name)}: «${esc(arena.master.defeat)}» · <span class="gold">🪙 +${money}</span> · 💞 +10</p>
      <p class="sub">Мастер разрешает выбрать один трофей:</p>
      <div class="cards">${items.map((id, i) => {
        const d = getMod(id);
        return `<div class="card" data-act="take" data-i="${i}"><div style="font-size:48px;text-align:center">${d.icon}</div><div class="name rar-${d.rarity}" style="font-size:19px">${esc(d.name)}</div><div class="desc">${esc(d.desc)}</div></div>`;
      }).join('')}</div>`,
      {
        take: (el) => {
          addItem(run, items[Number(el.dataset.i)]);
          node.done = true;
          this.interlude();
        },
      }, 'screen dim');
  }

  /** Time passes between arenas; life happens to the trainer. */
  private interlude() {
    const run = this.run!;
    const { days, before, after } = advanceAfterArena(run);
    this.save();
    const next = currentArena(run);
    const seasonLine = after !== before ? `<p class="sub">${getMod(`season_${after}`).icon} За это время наступила <b>${SEASON_LABEL[after].toLowerCase()}</b>. Погода в пути изменится.</p>` : '';
    const ev = pickEvent(run);
    this.render(`
      <div class="icon" style="font-size:64px">🗓️</div>
      <h2 class="title">Прошло ${days} дней</h2>
      ${seasonLine}
      <p class="sub">${esc(run.trainer.name)} ${run.trainer.fem ? 'отпраздновала победу, выспалась, постирала вещи и наконец ответила' : 'отпраздновал победу, выспался, постирал вещи и наконец ответил'} на письма.
      Впереди новые земли: <b>${esc(getBiome(run.leg.biome).name)}</b>, а за ними — ${next ? `<b>${esc(next.name)}</b>` : '<b>Зал Чемпионов</b>'}.</p>
      <p class="sub">Тем временем в жизни тренера случилось кое-что…</p>
      <button class="btn" data-act="go">Что же?</button>`,
      { go: () => this.showEvent(ev, () => this.showMap()) }, 'screen dim');
  }

  private showChampion(node: MapNode) {
    const run = this.run!;
    const info = buildEncounter(run, node, 0);
    run.creature.hpFrac = 1;
    this.render(`
      <div class="icon" style="font-size:72px">👑</div>
      <h2 class="title">Зал Чемпионов</h2>
      <p class="sub">${esc(CHAMPION.title)} <b>${esc(CHAMPION.name)}</b>: «${esc(CHAMPION.quote)}»</p>
      <p class="sub">Тренер дал тебе полностью восстановиться. Это последний бой.</p>
      ${this.rosterPreview(info.config)}
      <button class="btn" data-act="go">⚔️ За титул!</button>`,
      { go: () => this.startBattle(info, () => this.victory()) }, 'screen dim');
  }

  private victory() {
    const run = this.run!;
    run.status = 'won';
    saveRun(null);
    const meta = loadMeta();
    meta.wins++;
    meta.bestArena = 7;
    meta.champions.push(run.creature.speciesId);
    saveMeta(meta);
    this.render(`
      <div style="height:3vh"></div>
      <div data-portrait="${run.creature.speciesId}" data-size="200"></div>
      <h1 class="title">Новый Чемпион!</h1>
      <p class="sub">${esc(CHAMPION.name)}: «${esc(CHAMPION.defeat)}»</p>
      <p class="sub">${esc(run.trainer.name)} и ${esc(run.creature.nickname)} вписаны в Зал Славы Лиги. За ${run.day} дней вы прошли путь от лугов до вершины.</p>
      ${this.runSummary(run)}
      <div class="row center"><button class="btn" data-act="again">Новый забег</button><button class="btn secondary" data-act="title">В меню</button></div>`,
      { again: () => this.showNewRun(), title: () => this.showTitle() }, 'screen dim');
  }

  /** Used by the network lobby to start a non-run battle. */
  startStandalone(config: MatchConfig, localSlot: string, title: string, done: (o: BattleOutcome) => void) {
    this.stopAttract();
    this.ui.innerHTML = '';
    this.battle = new BattleScene(this.canvas, this.hudEl, config, localSlot, {
      onEnd: (o) => { this.battle = null; done(o); },
      onPause: (p) => (p ? this.showPause() : (this.ui.innerHTML = '')),
    }, title);
    this.battle.start();
  }

  renderScreen(html: string, handlers: Record<string, (el: HTMLElement) => void>) {
    this.render(html, handlers, 'screen dim');
  }
}

// Ensure legendary list is referenced (champion picks from it).
void LEGENDS;
void getEvent;
