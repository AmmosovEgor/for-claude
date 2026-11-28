import { STARTERS, getSpecies } from '../data/species';
import type { App } from '../game/app';
import { esc, toast } from '../ui/dom';
import { NetBattle } from './netBattle';
import { DEFAULT_PORT, PROTOCOL_VERSION, type ClientMsg, type LobbyPlayer, type ServerMsg } from './protocol';
import { WebSocketTransport, type Transport } from './transport';

/** Experimental online duel lobby (connects to `npm run server`). */
export class NetLobby {
  private transport: Transport<ServerMsg, ClientMsg> | null = null;
  private slotId = '';
  private players: LobbyPlayer[] = [];
  private status = 'Не подключено';
  private species = STARTERS[0].id;
  private name = 'Игрок';
  private url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname || 'localhost'}:${DEFAULT_PORT}`;
  private battle: NetBattle | null = null;

  constructor(private app: App) {}

  show() {
    const connected = !!this.transport?.open;
    const starters = STARTERS.map((s) => `<button class="btn ${s.id === this.species ? '' : 'secondary'} small" data-act="sp" data-id="${s.id}">${esc(s.name)}</button>`).join('');
    const players = this.players.map((p) => `<div class="bslot ${p.slotId === this.slotId ? 'me' : ''}"><span>${esc(p.name)} · ${esc(getSpecies(p.speciesId).name)}</span><span>${p.ready ? '✅' : '⏳'}</span></div>`).join('');
    this.app.renderScreen(`
      <h2 class="title">🌐 Сетевая дуэль</h2>
      <p class="sub">Экспериментальный режим: авторитарный сервер гоняет ту же симуляцию, что и одиночная игра, пустые места занимают боты.
      Запусти сервер командой <span class="kbd">npm run server</span>.</p>
      <div class="panel col" style="width:min(560px,100%)">
        <label class="small muted">Адрес сервера</label>
        <input class="text" id="net-url" value="${esc(this.url)}" ${connected ? 'disabled' : ''}/>
        <label class="small muted">Имя</label>
        <input class="text" id="net-name" value="${esc(this.name)}" maxlength="20" ${connected ? 'disabled' : ''}/>
        <label class="small muted">Существо (уровень 20)</label>
        <div class="row" style="gap:6px">${starters}</div>
        <div class="small">Статус: <b>${esc(this.status)}</b></div>
        ${players ? `<div class="col">${players}</div>` : ''}
        <div class="row">
          ${connected ? `<button class="btn green" data-act="ready">Готов (ждать игрока)</button><button class="btn secondary" data-act="bot">Против бота</button><button class="btn red small" data-act="disc">Отключиться</button>`
            : '<button class="btn" data-act="conn">Подключиться</button>'}
        </div>
      </div>
      <button class="btn secondary" data-act="back">Назад</button>`,
      {
        sp: (el) => { this.species = el.dataset.id!; this.readInputs(); this.show(); },
        conn: () => { this.readInputs(); this.connect(); },
        ready: () => this.transport?.send({ t: 'ready' }),
        bot: () => this.transport?.send({ t: 'ready', vsBot: true }),
        disc: () => { this.transport?.close(); },
        back: () => { this.transport?.close(); this.app.showTitle(); },
      });
  }

  private readInputs() {
    const u = document.getElementById('net-url') as HTMLInputElement | null;
    const n = document.getElementById('net-name') as HTMLInputElement | null;
    if (u && !u.disabled) this.url = u.value.trim();
    if (n && !n.disabled) this.name = n.value.trim() || 'Игрок';
  }

  private connect() {
    this.status = 'Подключение…';
    this.show();
    let t: Transport<ServerMsg, ClientMsg>;
    try {
      t = new WebSocketTransport<ServerMsg, ClientMsg>(this.url);
    } catch {
      this.status = 'Неверный адрес';
      this.show();
      return;
    }
    this.transport = t;
    t.onMessage((m) => this.onMsg(m));
    t.onClose(() => {
      if (this.battle && !this.battle.done) {
        this.battle.stop();
        this.battle = null;
        toast('Соединение потеряно');
      }
      this.transport = null;
      this.players = [];
      this.status = 'Отключено';
      if (!this.battle) this.show();
    });
    t.send({ t: 'hello', v: PROTOCOL_VERSION, name: this.name, speciesId: this.species });
  }

  private onMsg(m: ServerMsg) {
    switch (m.t) {
      case 'welcome':
        this.slotId = m.slotId;
        this.status = `В комнате ${m.room}`;
        this.show();
        break;
      case 'lobby':
        this.players = m.players;
        if (!this.battle) this.show();
        break;
      case 'error':
        this.status = m.message;
        toast(esc(m.message));
        this.show();
        break;
      case 'start': {
        this.app.ui.innerHTML = '';
        const canvas = this.app.canvas;
        this.battle = new NetBattle(canvas, this.app.hudEl, this.transport!, m.slotId, (winner, team) => {
          this.battle = null;
          const won = winner === team;
          this.app.renderScreen(`
            <h2 class="title" style="color:${won ? '#9dffb8' : '#ff8f9a'}">${won ? 'Победа!' : winner === null ? 'Ничья' : 'Поражение'}</h2>
            <p class="sub">Сетевая дуэль завершена.</p>
            <button class="btn" data-act="back">В лобби</button>`, { back: () => { this.transport?.close(); this.transport = null; this.status = 'Не подключено'; this.show(); } });
        });
        this.battle.start();
        break;
      }
    }
  }
}
