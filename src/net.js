const BUY = new Set(['ammo', 'armor', 'light', 'heavy', 'snow', 'beacon']);
const NEUTRAL = { mx: 0, mz: 0, ax: 0, az: 0, fire: false, aim: false, sprint: false };
const RETRY_MS = [250, 500, 1000, 1500, 2200];

function defaultUrl() {
  const location = globalThis.location;
  if (!location || !['http:', 'https:'].includes(location.protocol)) {
    throw new Error('局域网联机需要从房主的 HTTP 游戏地址打开。');
  }
  const url = new URL('/ws', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

function errorWith(code, message) {
  return Object.assign(new Error(message), { code });
}

export class RoomClient {
  constructor({ onRoom, onState, onError, onClose, url, WebSocketImpl } = {}) {
    this.onRoom = onRoom;
    this.onState = onState;
    this.onError = onError;
    this.onClose = onClose;
    this.url = url;
    this.WebSocketImpl = WebSocketImpl || globalThis.WebSocket;
    this.id = this.room = this.state = null;
    this._socket = this._connecting = this._token = null;
    this._requests = new Map();
    this._requestId = 0;
    this._retry = this._pump = null;
    this._retryUntil = this._attempt = 0;
    this._entering = this._leaving = false;
    this._resetInput();
  }

  _resetInput() {
    this._held = { ...NEUTRAL };
    this._firePressed = false;
    this._dirty = false;
    this._sampleAt = this._seq = this._pulseSeq = 0;
    this._pulses = [];
  }

  _setRoom(room) {
    if (room?.matchId !== this.room?.matchId) {
      this.state = this._world = null;
      this._resetInput();
    }
    this.room = room;
    clearInterval(this._pump);
    this._pump = null;
    if (room?.phase === 'playing') {
      this._pump = setInterval(() => this._flush(), 1000 / 30);
      this._pump.unref?.();
    }
  }

  _clearSession() {
    clearTimeout(this._retry);
    this._retry = null;
    this._retryUntil = this._attempt = 0;
    this._setRoom(null);
    this.id = this.state = this._world = this._token = null;
    this._resetInput();
  }

  _closeSocket() {
    const socket = this._socket;
    this._socket = this._connecting = null;
    if (socket && socket.readyState < 2) socket.close();
  }

  _connect() {
    if (this._socket?.readyState === 1) return Promise.resolve(this._socket);
    if (this._connecting) return this._connecting;
    const url = this.url || defaultUrl();
    if (!this.WebSocketImpl) return Promise.reject(new Error('当前浏览器无法使用 WebSocket 联机。'));
    const socket = new this.WebSocketImpl(url);
    this._socket = socket;
    this._connecting = new Promise((resolve, reject) => {
      let opened = false;
      const deadline = setTimeout(() => {
        if (!opened) {
          reject(errorWith('timeout', '连接超时，请确认房主的服务地址。'));
          try { socket.close(); } catch { /* The transport may already have closed. */ }
        }
      }, 6000);
      socket.addEventListener('open', () => {
        clearTimeout(deadline);
        opened = true;
        if (this._socket !== socket) { socket.close(); reject(errorWith('closed', '连接已关闭。')); return; }
        this._connecting = null;
        resolve(socket);
      });
      socket.addEventListener('message', event => {
        if (this._socket === socket) this._message(event.data);
      });
      socket.addEventListener('error', () => {
        if (!opened) reject(errorWith('unreachable', '连接失败，请检查房主地址和局域网连接。'));
      });
      socket.addEventListener('close', event => {
        clearTimeout(deadline);
        if (!opened) reject(errorWith('closed', '未能连接到房间服务。'));
        for (const [key, request] of this._requests) {
          if (request.socket !== socket) continue;
          clearTimeout(request.timer);
          this._requests.delete(key);
          request.reject(errorWith('closed', '连接已中断。'));
        }
        if (this._socket !== socket) return;
        this._socket = this._connecting = null;
        clearInterval(this._pump);
        this._pump = null;
        this._held = { ...NEUTRAL };
        this._firePressed = false;
        this._dirty = false;
        if (!this._token || this._leaving) return;
        if (event.code === 4001 || event.code === 1008 || event.code === 1009) {
          const reason = event.code === 4001 ? '此席位已从其他连接恢复。' : '服务器已关闭连接。';
          this._clearSession();
          this.onClose?.({ reconnecting: false, reason });
        } else this._scheduleRetry();
      });
    });
    return this._connecting;
  }

  _scheduleRetry() {
    if (this._retry || this._leaving || !this._token) return;
    if (!this._retryUntil) {
      this._retryUntil = Date.now() + 28_000;
      this.onClose?.({ reconnecting: true, reason: '连接已中断，正在重连。' });
    }
    if (Date.now() >= this._retryUntil) {
      this._clearSession();
      this.onClose?.({ reconnecting: false, reason: '未能恢复连接，请重新加入房间。' });
      return;
    }
    const delay = RETRY_MS[Math.min(this._attempt++, RETRY_MS.length - 1)];
    this._retry = setTimeout(async () => {
      this._retry = null;
      if (!this.room || !this._token || this._leaving) return;
      try {
        await this._request('resume', { code: this.room.code, token: this._token });
        this._retryUntil = this._attempt = 0;
      } catch (error) {
        if (['no_room', 'no_session'].includes(error.code)) {
          this._clearSession();
          this._closeSocket();
          this.onClose?.({ reconnecting: false, reason: error.message });
        } else this._scheduleRetry();
      }
    }, delay);
    this._retry.unref?.();
  }

  _message(raw) {
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (!data || typeof data !== 'object') return;
    if (data.type === 'room') {
      this._setRoom(data.room);
      this.onRoom?.(this.room);
      return;
    }
    if (data.type === 'state' && data.match === this.room?.matchId && data.state) {
      if (data.state.world) this._world = data.state.world;
      if (!this._world) return;
      this.state = { ...data.state, world: this._world };
      this.onState?.(this.state);
      return;
    }
    if (data.type === 'inputAck' && data.match === this.room?.matchId) {
      this._pulses = this._pulses.filter(p => p.seq > data.seq);
      return;
    }
    if (data.type === 'error' && data.requestId === undefined) {
      this.onError?.(data.message);
      return;
    }
    const request = this._requests.get(data.requestId);
    if (!request || !['ok', 'error'].includes(data.type)) return;
    this._requests.delete(data.requestId);
    clearTimeout(request.timer);
    if (data.type === 'error') {
      request.reject(errorWith(data.code, data.message || '房间操作失败。'));
      return;
    }
    if (data.id && data.token) { this.id = data.id; this._token = data.token; }
    this._setRoom(data.room);
    if (Number.isSafeInteger(data.pulseAck)) {
      this._pulseSeq = Math.max(this._pulseSeq, data.pulseAck);
      this._pulses = this._pulses.filter(p => p.seq > data.pulseAck);
    }
    request.resolve(this.room);
    if (this.room) this.onRoom?.(this.room);
  }

  async _request(type, fields = {}) {
    const socket = await this._connect();
    if (socket.readyState !== 1 || socket !== this._socket) throw errorWith('closed', '连接已关闭。');
    const requestId = ++this._requestId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this._requests.delete(requestId);
        reject(errorWith('timeout', '房间响应超时，请检查网络连接。'));
        if (socket === this._socket && socket.readyState === 1) socket.close();
      }, 6500);
      this._requests.set(requestId, { socket, resolve, reject, timer });
      try { socket.send(JSON.stringify({ type, requestId, ...fields })); }
      catch (error) { clearTimeout(timer); this._requests.delete(requestId); reject(error); }
    });
  }

  _report(promise) {
    promise.catch(error => this.onError?.(error.message));
    return promise;
  }

  async _enter(type, fields) {
    if (this.room || this._entering || this._leaving) throw errorWith('in_room', '请先离开当前房间。');
    this._entering = true;
    try { return await this._request(type, fields); }
    finally { this._entering = false; }
  }

  create(profile = {}, config = {}) { return this._report(this._enter('create', { profile, config })); }
  join(code, profile = {}) { return this._report(this._enter('join', { code, profile })); }

  _action(type, fields) {
    if (!this.room || this._socket?.readyState !== 1 || this._retryUntil) {
      return this._report(Promise.reject(errorWith('outside', '当前没有可用的房间连接。')));
    }
    return this._report(this._request(type, fields));
  }

  setConfig(config) { return this._action('config', { config }); }
  setProfile(profile) { return this._action('profile', { profile }); }
  start() { return this._action('start'); }
  backToLobby() { return this._action('lobby'); }

  input(input) {
    if (!input || this.room?.phase !== 'playing' || this._socket?.readyState !== 1 || this._retryUntil) return;
    if (input.fire === true && !this._held.fire) this._firePressed = true;
    for (const axis of ['mx', 'mz', 'ax', 'az']) {
      if (axis in input) this._held[axis] = Number.isFinite(input[axis]) ? Math.max(-1, Math.min(1, input[axis])) : 0;
    }
    for (const key of ['fire', 'aim', 'sprint']) if (key in input) this._held[key] = input[key] === true;
    const pulse = {};
    for (const key of ['interact', 'reload', 'cool']) if (input[key] === true) pulse[key] = true;
    if (BUY.has(input.buy)) pulse.buy = input.buy;
    if (Object.keys(pulse).length) {
      if (this._pulses.length < 192) this._pulses.push({ ...pulse, seq: ++this._pulseSeq });
      else this.onError?.('排队中的操作过多，请稍后再试。');
    }
    this._dirty = true;
    this._sampleAt = Date.now();
  }

  _flush() {
    const socket = this._socket;
    if (socket?.readyState !== 1 || this._retryUntil || this.room?.phase !== 'playing') return;
    if ((!this._dirty && !this._pulses.length) || socket.bufferedAmount > 64 * 1024) return;
    const fresh = Date.now() - this._sampleAt <= 600;
    const held = fresh ? { ...this._held, fire: this._held.fire || this._firePressed } : NEUTRAL;
    socket.send(JSON.stringify({
      type: 'input', match: this.room.matchId, seq: ++this._seq, held, pulses: this._pulses.slice(0, 12),
    }));
    this._dirty = fresh && this._firePressed && !this._held.fire;
    this._firePressed = false;
  }

  leave() {
    if (this._leaving) return this._leavePromise;
    this._leaving = true;
    this._leavePromise = this._leaveRoom();
    return this._leavePromise;
  }

  async _leaveRoom() {
    clearTimeout(this._retry);
    this._retry = null;
    try {
      if (this.room && this._socket?.readyState === 1 && !this._retryUntil) await this._request('leave');
    } catch (error) {
      if (!['closed', 'outside', 'timeout', 'unreachable'].includes(error.code)) this.onError?.(error.message);
    } finally {
      this._clearSession();
      this._closeSocket();
      this._leaving = false;
    }
  }
}
