import { STARTERS, getSpecies } from '../data/species';
import type { App } from '../game/app';
import { esc, toast } from '../ui/dom';
import { NetBattle } from './netBattle';
import { joinP2P, normalizeCode, P2PHost } from './p2p';
import { DEFAULT_PORT, PROTOCOL_VERSION, type ClientMsg, type LobbyPlayer, type ServerMsg } from './protocol';
import { WebSocketTransport, type Transport } from './transport';

type Mode = 'idle' | 'connecting' | 'host' | 'guest' | 'server';

/** Set by the double-click LAN program (server/lan-app.ts) when it serves the page. */
const LAN = (globalThis as unknown as { __LAN__?: { addresses: string[] } }).__LAN__ ?? null;

/** "Play with a friend": create a room (you host it in your tab) or join by code. */
export class NetLobby {
  private transport: Transport<ServerMsg, ClientMsg> | null = null;
  private host: P2PHost | null = null;
  private leave: (() => void) | null = null;
  private route: (() => Promise<string>) | null = null;
  private mode: Mode = 'idle';
  private slotId = '';
  private players: LobbyPlayer[] = [];
  private status = '';
  private species = STARTERS[0].id;
  private name = 'Игрок';
  private code = '';
  private ready = false;
  private serverUrl = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname || 'localhost'}:${DEFAULT_PORT}`;
  private battle: NetBattle | null = null;

  constructor(private app: App, inviteCode = '') {
    this.code = normalizeCode(inviteCode);
  }

  private inviteLink(): string | null {
    if (!/^https?:$/.test(location.protocol) || !this.host) return null;
    return `${location.origin}${location.pathname}#join-${this.host.code}`;
  }

  show() {
    // Debug hook, like window.app.
    (window as unknown as { lobby?: NetLobby }).lobby = this;
    if (this.battle) return;
    const busy = this.mode !== 'idle';
    const starters = STARTERS.map((s) => `<button class="btn ${s.id === this.species ? '' : 'secondary'} small" data-act="sp" data-id="${s.id}" ${busy ? 'disabled' : ''}>${esc(s.name)}</button>`).join('');
    const players = this.players.map((p) => `<div class="bslot ${p.slotId === this.slotId ? 'me' : ''}"><span>${esc(p.name)} · ${esc(getSpecies(p.speciesId).name)}</span><span>${p.ready ? '✅ готов' : '⏳'}</span></div>`).join('');
    const link = this.inviteLink();
    let body = '';
    if (LAN && (this.mode === 'idle' || this.mode === 'connecting')) {
      const addrs = LAN.addresses;
      body = `
        ${addrs.length ? `<div class="small muted">Другу (в той же сети) открыть в браузере:</div>
          ${addrs.map((a, i) => `<div class="row" style="flex-wrap:nowrap"><input class="text" readonly id="lan-addr-${i}" value="${esc(a)}" style="min-width:0"/><button class="btn secondary small" data-act="copyaddr" data-i="${i}">Скопировать</button></div>`).join('')}` : ''}
        <div class="row"><button class="btn" data-act="lanconnect" ${busy ? 'disabled' : ''}>Подключиться</button></div>`;
    } else if (this.mode === 'idle' || this.mode === 'connecting') {
      body = `
        <div class="row">
          <button class="btn" data-act="host" ${busy ? 'disabled' : ''}>Создать комнату</button>
        </div>
        <div class="small muted">или войти по коду друга:</div>
        <div class="row" style="flex-wrap:nowrap">
          <input class="text" id="net-code" placeholder="Код комнаты" maxlength="8" value="${esc(this.code)}" autocomplete="off" style="text-transform:uppercase;letter-spacing:3px;min-width:0" ${busy ? 'disabled' : ''}/>
          <button class="btn green" data-act="join" ${busy ? 'disabled' : ''}>Войти</button>
        </div>
        <details class="small muted" ${this.mode === 'idle' && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname) ? 'open' : ''}><summary>По локальной сети (свой сервер)</summary>
          <div class="col" style="margin-top:8px">
            <span>На одном компьютере запустите <span class="kbd">npm run lan</span>, оба откройте адрес, который он покажет, и подключитесь сюда. Интернет не нужен.</span>
            <div class="row" style="flex-wrap:nowrap"><input class="text" id="net-url" value="${esc(this.serverUrl)}" style="min-width:0" ${busy ? 'disabled' : ''}/><button class="btn secondary small" data-act="server" ${busy ? 'disabled' : ''}>Подключиться</button></div>
          </div>
        </details>`;
    } else {
      const alone = this.players.length < 2;
      body = `
        ${this.host ? `
          <div class="roomcode"><span class="small muted">Код комнаты</span><b>${esc(this.host.code)}</b></div>
          ${link ? `<div class="row" style="flex-wrap:nowrap"><input class="text" id="net-link" readonly value="${esc(link)}" style="min-width:0"/><button class="btn secondary small" data-act="copy">Скопировать</button></div>` : ''}
          <div class="small muted">Отправьте ${link ? 'ссылку или код' : 'код'} другу. Бой считается в этой вкладке, не сворачивайте её во время игры.</div>` : ''}
        ${players ? `<div class="col">${players}</div>` : ''}
        <div class="row">
          ${this.ready
            ? `<span class="chip">Ждём ${alone ? 'второго игрока' : 'готовности соперника'}…</span>`
            : `<button class="btn green" data-act="ready" ${alone && this.mode !== 'server' ? 'disabled' : ''}>⚔️ Готов к бою</button>${alone ? '<button class="btn secondary" data-act="bot">Сыграть с ботом</button>' : ''}`}
          <button class="btn red small" data-act="disc">${this.host ? 'Закрыть комнату' : 'Выйти'}</button>
        </div>`;
    }
    this.app.renderScreen(`
      <h2 class="title">🌐 ${LAN ? 'Игра по локальной сети' : 'Игра с другом'}</h2>
      <p class="sub">${LAN
        ? 'Дуэль один на один. Оба игрока открывают адрес этой игры в браузере и нажимают «Подключиться». Интернет не нужен.'
        : 'Дуэль один на один по сети, напрямую между браузерами. Без регистрации: один создаёт комнату, второй входит по коду.'}</p>
      <div class="panel col" style="width:min(580px,100%)">
        <label class="small muted" for="net-name">Ваше имя</label>
        <input class="text" id="net-name" value="${esc(this.name)}" maxlength="20" ${busy ? 'disabled' : ''}/>
        <span class="small muted">Существо (уровень 20)</span>
        <div class="row" style="gap:6px">${starters}</div>
        ${body}
        ${this.status ? `<div class="small">${this.status}</div>` : ''}
      </div>
      <button class="btn secondary" data-act="back">В главное меню</button>`,
      {
        sp: (el) => { this.readInputs(); this.species = el.dataset.id!; this.show(); },
        host: () => { this.readInputs(); void this.startHost(); },
        join: () => { this.readInputs(); void this.startJoin(); },
        server: () => { this.readInputs(); this.startServer(); },
        ready: () => { this.ready = true; this.transport?.send({ t: 'ready' }); this.show(); },
        bot: () => { this.ready = true; this.transport?.send({ t: 'ready', vsBot: true }); this.show(); },
        copy: () => this.copyLink(),
        copyaddr: (el) => this.copyText(LAN?.addresses[Number(el.dataset.i)] ?? '', `lan-addr-${el.dataset.i}`),
        lanconnect: () => { this.readInputs(); this.serverUrl = `ws://${location.host}`; this.startServer(); },
        disc: () => { this.disconnect('Вы вышли из комнаты.'); },
        back: () => { this.disconnect(''); this.app.showTitle(); },
      });
    const codeInput = document.getElementById('net-code') as HTMLInputElement | null;
    codeInput?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { this.readInputs(); void this.startJoin(); } });
  }

  private readInputs() {
    const n = document.getElementById('net-name') as HTMLInputElement | null;
    const c = document.getElementById('net-code') as HTMLInputElement | null;
    const u = document.getElementById('net-url') as HTMLInputElement | null;
    if (n && !n.disabled) this.name = n.value.trim().slice(0, 20) || 'Игрок';
    if (c && !c.disabled) this.code = normalizeCode(c.value);
    if (u && !u.disabled) this.serverUrl = u.value.trim();
  }

  private copyLink() {
    const link = this.inviteLink();
    if (link) this.copyText(link, 'net-link');
  }

  private copyText(text: string, inputId: string) {
    if (!text) return;
    const input = document.getElementById(inputId) as HTMLInputElement | null;
    const manual = () => { input?.select(); toast('Скопируйте вручную (Ctrl+C)'); };
    if (!navigator.clipboard) { manual(); return; }
    navigator.clipboard.writeText(text).then(() => toast('Скопировано'), manual);
  }

  private async startHost() {
    this.mode = 'connecting';
    this.status = 'Создаём комнату…';
    this.show();
    try {
      this.host = await P2PHost.create(20);
    } catch (e) {
      this.mode = 'idle';
      this.status = `<span class="red">${esc((e as Error).message)}</span>`;
      this.show();
      return;
    }
    this.host.onGuestsChanged = () => { if (!this.battle) this.show(); };
    this.mode = 'host';
    this.status = '';
    const host = this.host;
    this.route = () => host.route();
    this.attach(host.local, () => host.close());
  }

  private async startJoin() {
    if (this.code.length < 4) {
      this.status = '<span class="red">Введите код комнаты от друга.</span>';
      this.show();
      return;
    }
    this.mode = 'connecting';
    this.status = `Подключаемся к комнате ${esc(this.code)}…`;
    this.show();
    try {
      const { transport, close } = await joinP2P(this.code);
      this.mode = 'guest';
      this.status = '';
      this.route = () => transport.route();
      this.attach(transport, close);
    } catch (e) {
      this.mode = 'idle';
      this.status = `<span class="red">${esc((e as Error).message)}</span>`;
      this.show();
    }
  }

  private startServer() {
    let t: Transport<ServerMsg, ClientMsg>;
    try {
      t = new WebSocketTransport<ServerMsg, ClientMsg>(this.serverUrl);
    } catch {
      this.status = '<span class="red">Неверный адрес сервера.</span>';
      this.show();
      return;
    }
    this.mode = 'server';
    this.status = 'Подключение к серверу…';
    this.attach(t, () => t.close());
  }

  /** Common path for every connection type once a transport exists. */
  private attach(t: Transport<ServerMsg, ClientMsg>, leave: () => void) {
    this.transport = t;
    this.leave = leave;
    this.ready = false;
    t.onMessage((m) => this.onMsg(m));
    t.onClose(() => {
      if (this.transport !== t) return;
      this.battle?.stop();
      const wasInBattle = !!this.battle;
      this.battle = null;
      this.reset();
      this.status = '<span class="red">Соединение с другом потеряно.</span>';
      if (wasInBattle) toast('Соединение потеряно');
      this.show();
    });
    this.hello();
  }

  private hello() {
    this.ready = false;
    this.transport?.send({ t: 'hello', v: PROTOCOL_VERSION, name: this.name, speciesId: this.species });
    this.show();
  }

  private reset() {
    this.transport = null;
    this.leave = null;
    this.route = null;
    this.host = null;
    this.mode = 'idle';
    this.players = [];
    this.ready = false;
    this.slotId = '';
  }

  private disconnect(status: string) {
    const leave = this.leave;
    const t = this.transport;
    this.reset();
    this.status = status;
    t?.send({ t: 'leave' });
    leave?.();
    this.show();
  }

  private onMsg(m: ServerMsg) {
    switch (m.t) {
      case 'welcome':
        this.slotId = m.slotId;
        if (this.mode === 'server') this.status = LAN ? 'Подключено.' : `Комната ${esc(m.room)} на сервере.`;
        this.show();
        break;
      case 'lobby':
        this.players = m.players;
        this.ready = !!m.players.find((p) => p.slotId === this.slotId)?.ready;
        this.show();
        break;
      case 'error':
        this.status = `<span class="red">${esc(m.message)}</span>`;
        toast(esc(m.message));
        this.show();
        break;
      case 'start': {
        this.app.ui.innerHTML = '';
        const host = this.host;
        const opts = {
          // The room owner draws the authoritative world directly: no network delay at all.
          direct: host ? () => host.room.world?.state ?? null : undefined,
          route: this.route ?? undefined,
        };
        this.battle = new NetBattle(this.app.canvas, this.app.hudEl, this.transport!, m.slotId, (winner, team) => {
          this.battle = null;
          const won = winner === team;
          this.app.renderScreen(`
            <h2 class="title" style="color:${won ? '#9dffb8' : '#ff8f9a'}">${won ? 'Победа!' : winner === null ? 'Ничья' : 'Поражение'}</h2>
            <p class="sub">Дуэль окончена.</p>
            <div class="row center"><button class="btn" data-act="again">Реванш</button><button class="btn secondary" data-act="out">Выйти</button></div>`,
            {
              again: () => this.hello(),
              out: () => this.disconnect(''),
            });
        }, opts);
        this.battle.start();
        break;
      }
    }
  }
}
