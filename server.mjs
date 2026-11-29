import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { open, realpath } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocket, WebSocketServer } from 'ws';
import { createGame, stepGame } from './src/sim.js';
import { cleanName, LOADOUTS, ROLES, SKINS, validConfig } from './src/data.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
export const VERSION = '1.1.0';
const STEP = 1 / 30;
const GRACE_MS = 30_000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BUY = new Set(['ammo', 'armor', 'light', 'heavy', 'snow', 'beacon']);
const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.avif': 'image/avif',
  '.ico': 'image/x-icon', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg',
  '.wav': 'audio/wav', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.ttf': 'font/ttf', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json',
};
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const choose = (value, catalog, fallback) => typeof value === 'string' && Object.hasOwn(catalog, value) ? value : fallback;

function integer(value, min, max, fallback) {
  if ((typeof value !== 'number' && typeof value !== 'string') || value === '') return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(min, Math.min(max, Math.trunc(number))) : fallback;
}

function profileOf(data) {
  const source = isObject(data) ? data : {};
  const name = typeof source.name === 'string'
    ? cleanName(source.name.replace(/[\x7f-\x9f\u202a-\u202e\u2066-\u2069]/gu, ''))
    : '';
  return {
    name: name || '队员',
    role: choose(source.role, ROLES, 'police'),
    skin: choose(source.skin, SKINS, 'camo'),
    weapon: choose(source.weapon, LOADOUTS, 'rifle'),
    level: integer(source.level, 1, 99, 1),
    weaponRank: integer(source.weaponRank, 0, 30, 0),
    armorRank: integer(source.armorRank, 0, 30, 0),
  };
}

function configOf(data) {
  const source = isObject(data) ? data : {};
  const config = validConfig(source);
  if (Number.isSafeInteger(source.seed) && source.seed >= 0 && source.seed <= 0xffffffff) {
    config.seed = source.seed;
  }
  return config;
}

function freshHeld(data = {}) {
  const axis = value => Number.isFinite(value) ? Math.max(-1, Math.min(1, value)) : 0;
  return {
    mx: axis(data.mx), mz: axis(data.mz), ax: axis(data.ax), az: axis(data.az),
    fire: data.fire === true, aim: data.aim === true, sprint: data.sprint === true,
  };
}

function roomView(room) {
  return {
    code: room.code, hostId: room.hostId, phase: room.phase, matchId: room.matchId,
    config: room.matchConfig || room.config, capacity: room.config.squadSize,
    members: Array.from(room.members.values(), m => ({
      id: m.id, ...m.profile, connected: Boolean(m.peer),
    })),
  };
}

function send(peer, message) {
  if (peer?.ws.readyState === WebSocket.OPEN) peer.ws.send(JSON.stringify(message));
}

function announce(room, except = null) {
  const message = { type: 'room', room: roomView(room) };
  for (const member of room.members.values()) {
    if (member.peer && member.peer !== except) send(member.peer, message);
  }
}

function broadcastState(room, reliable = false, only = null) {
  const { world, ...dynamic } = room.game;
  let full, update;
  for (const member of room.members.values()) {
    const peer = member.peer;
    if (!peer || (only && peer !== only) || peer.ws.readyState !== WebSocket.OPEN) continue;
    if (peer.ws.bufferedAmount > 4 * 1024 * 1024) {
      peer.ws.terminate();
      continue;
    }
    if (!reliable && peer.ws.bufferedAmount > 256 * 1024) continue;
    if (peer.worldMatch !== room.matchId) {
      full ??= JSON.stringify({ type: 'state', match: room.matchId, state: room.game });
      peer.ws.send(full);
      peer.worldMatch = room.matchId;
    } else {
      update ??= JSON.stringify({ type: 'state', match: room.matchId, state: dynamic });
      peer.ws.send(update);
    }
  }
}

function humanControl(room, member, isHuman) {
  const unit = room.game?.team?.find(candidate => candidate.id === member.id);
  if (unit) unit.human = isHuman;
}

function returnToLobby(room) {
  room.phase = 'lobby';
  room.game = room.matchConfig = room.matchId = null;
}

function electHost(room) {
  if (room.members.get(room.hostId)?.peer) return;
  const members = Array.from(room.members.values());
  room.hostId = (members.find(member => member.peer) || room.members.get(room.hostId) || members[0])?.id ?? null;
}

function detach(rooms, peer, intentional) {
  const { room, member } = peer;
  if (!room || !member || member.peer !== peer) return;
  peer.room = peer.member = null;
  member.peer = null;
  member.held = freshHeld();
  member.firePressed = false;
  member.inputAt = 0;
  humanControl(room, member, false);
  if (intentional) room.members.delete(member.id);
  else member.expiresAt = Date.now() + GRACE_MS;
  electHost(room);
  if (room.members.size) announce(room);
  else rooms.delete(room.code);
}

function bind(peer, room, member) {
  const previous = member.peer;
  if (previous && previous !== peer) {
    previous.room = previous.member = null;
    previous.ws.close(4001, 'Session resumed');
  }
  peer.room = room;
  peer.member = member;
  peer.worldMatch = null;
  peer.inputSeq = 0;
  member.peer = peer;
  member.expiresAt = 0;
  member.held = freshHeld();
  member.firePressed = false;
  humanControl(room, member, true);
  electHost(room);
}

function makeMember(profile) {
  return {
    id: randomUUID(), token: randomBytes(32).toString('base64url'), profile: profileOf(profile),
    peer: null, expiresAt: 0, held: freshHeld(), firePressed: false, inputAt: 0, pulses: [], pulseSeq: 0,
  };
}

function newCode(rooms) {
  let result;
  do {
    result = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  } while (rooms.has(result));
  return result;
}

class RoomError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

function requireRoom(condition, code, message) {
  if (!condition) throw new RoomError(code, message);
}

function accept(peer, requestId, room, identity = false) {
  const reply = { type: 'ok', requestId, room: room ? roomView(room) : null };
  if (identity) Object.assign(reply, { id: peer.member.id, token: peer.member.token, pulseAck: peer.member.pulseSeq });
  send(peer, reply);
  if (room) announce(room, peer);
}

function applyInput(peer, message) {
  const { room, member } = peer;
  if (!room || room.phase !== 'playing' || message.match !== room.matchId) return;
  if (!Number.isSafeInteger(message.seq) || message.seq <= peer.inputSeq || !isObject(message.held)) return;
  peer.inputSeq = message.seq;
  member.held = freshHeld(message.held);
  member.firePressed ||= member.held.fire;
  member.inputAt = performance.now();
  if (!Array.isArray(message.pulses) || !message.pulses.length) return;
  for (const p of message.pulses.slice(0, 12)) {
    if (!isObject(p) || !Number.isSafeInteger(p.seq) || p.seq <= member.pulseSeq) continue;
    if (p.seq !== member.pulseSeq + 1 || member.pulses.length >= 64) break;
    const event = {};
    for (const key of ['interact', 'reload', 'cool']) if (p[key] === true) event[key] = true;
    if (BUY.has(p.buy)) event.buy = p.buy;
    if (Object.keys(event).length) member.pulses.push(event);
    member.pulseSeq = p.seq;
  }
  send(peer, { type: 'inputAck', match: room.matchId, seq: member.pulseSeq });
}

function handleRequest(rooms, peer, m, simulation) {
  const rid = m.requestId;
  const room = peer.room;
  if (m.type === 'create' || m.type === 'join' || m.type === 'resume') {
    requireRoom(!room, 'in_room', '请先离开当前房间。');
    let next, member;
    if (m.type === 'create') {
      requireRoom(rooms.size < 72, 'busy', '当前房间已满，请稍后再试。');
      member = makeMember(m.profile);
      next = { code: newCode(rooms), hostId: member.id, config: configOf(m.config), phase: 'lobby',
        members: new Map(), game: null, matchId: null, matchConfig: null, previousSeed: null, tick: 0 };
      rooms.set(next.code, next);
    } else {
      const code = typeof m.code === 'string' ? m.code.trim().toUpperCase() : '';
      next = rooms.get(code);
      requireRoom(next, 'no_room', '未找到房间，请核对六位房间码。');
      if (m.type === 'resume') {
        member = Array.from(next.members.values()).find(item => item.token === m.token);
        requireRoom(member && (!member.expiresAt || member.expiresAt > Date.now()), 'no_session', '重连时间已到，请重新加入房间。');
      } else {
        requireRoom(next.phase !== 'playing', 'playing', '该房间正在执行任务，请等待下一局。');
        requireRoom(next.members.size < next.config.squadSize, 'full', '房间席位已满。');
        member = makeMember(m.profile);
      }
    }
    next.members.set(member.id, member);
    bind(peer, next, member);
    accept(peer, rid, next, true);
    if (m.type === 'resume' && next.game) broadcastState(next, true, peer);
    return;
  }

  requireRoom(room && peer.member?.peer === peer, 'outside', '请先创建或加入房间。');
  if (m.type === 'leave') {
    detach(rooms, peer, true);
    accept(peer, rid, null);
    return;
  }
  if (m.type === 'profile') {
    requireRoom(room.phase !== 'playing', 'playing', '执行任务时无法更换装备。');
    peer.member.profile = profileOf({ ...peer.member.profile, ...(isObject(m.profile) ? m.profile : {}) });
    accept(peer, rid, room);
    return;
  }
  requireRoom(peer.member.id === room.hostId, 'host_only', '仅房主可以执行此操作。');
  switch (m.type) {
    case 'config': {
      requireRoom(room.phase !== 'playing', 'playing', '请先返回准备室再调整任务。');
      const updated = configOf({ ...room.config, ...(isObject(m.config) ? m.config : {}) });
      requireRoom(updated.squadSize >= room.members.size, 'capacity', '设置的席位数少于现有成员。');
      room.config = updated;
      if (room.phase === 'ended') room.matchConfig = null;
      break;
    }
    case 'start': {
      requireRoom(room.phase !== 'playing', 'playing', '任务已经开始。');
      let seed = room.config.seed;
      if (seed === undefined) {
        do { seed = randomInt(0x100000000); } while (seed === room.previousSeed);
      }
      const config = { ...room.config, seed };
      const humans = Array.from(room.members.values(), member => ({ id: member.id, ...member.profile }));
      const game = simulation.createGame(config, humans);
      room.game = game;
      room.matchConfig = config;
      room.matchId = randomUUID();
      room.previousSeed = seed;
      delete room.config.seed;
      room.phase = 'playing';
      room.tick = 0;
      for (const member of room.members.values()) {
        member.pulses = [];
        member.pulseSeq = 0;
        member.held = freshHeld();
        member.firePressed = false;
        member.inputAt = 0;
        if (member.peer) member.peer.inputSeq = 0;
        humanControl(room, member, Boolean(member.peer));
      }
      break;
    }
    case 'lobby':
      returnToLobby(room);
      break;
    default:
      throw new RoomError('unknown', '未知房间操作。');
  }
  accept(peer, rid, room);
  if (m.type === 'start') broadcastState(room, true);
}

function advance(room, simulation, now) {
  if (room.phase !== 'playing') return;
  const inputs = Object.create(null);
  let connected = false;
  for (const member of room.members.values()) {
    if (!member.peer) continue;
    connected = true;
    const held = now - member.inputAt <= 650 ? member.held : freshHeld();
    inputs[member.id] = { ...held, fire: held.fire || member.firePressed, ...member.pulses.shift() };
    member.firePressed = false;
  }
  if (!connected) return;
  simulation.stepGame(room.game, inputs, STEP);
  room.tick++;
  if (room.game.phase === 'won' || room.game.phase === 'lost') {
    room.phase = 'ended';
    broadcastState(room, true);
    announce(room);
  } else if (room.tick % 2 === 0) broadcastState(room);
}

function inside(base, file) {
  const relative = path.relative(base, file);
  return relative !== '' && relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function serveFile(request, response, pathname, root) {
  const segments = pathname.split('/').slice(1);
  let target, allowed;
  if (pathname === '/' || pathname === '/index.html') {
    allowed = root;
    target = path.join(root, 'index.html');
  } else {
    if (!['assets', 'dist'].includes(segments[0]) || segments.length < 2
      || segments.some(part => !part || part.startsWith('.') || /[\\:\x00-\x1f]/u.test(part))) return false;
    allowed = path.join(root, segments[0]);
    target = path.join(root, ...segments);
  }
  let handle;
  try {
    const resolved = await realpath(target);
    if ((allowed === root && path.relative(target, resolved) !== '') || !inside(allowed, resolved)) return false;
    handle = await open(resolved, 'r');
    const stat = await handle.stat();
    if (!stat.isFile()) { await handle.close(); return false; }
    response.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(resolved).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size, 'Cache-Control': 'no-cache',
    });
    if (request.method === 'HEAD') { await handle.close(); response.end(); }
    else {
      const stream = handle.createReadStream();
      response.once('close', () => stream.destroy());
      stream.once('error', () => response.destroy());
      stream.pipe(response);
    }
    return true;
  } catch {
    if (handle) await handle.close().catch(() => {});
    return false;
  }
}

function serviceInfo(server) {
  const { address, port } = server.address();
  const wildcard = address === '0.0.0.0' || address === '::';
  const addresses = new Set();
  if (wildcard) {
    // Put a physical Wi-Fi/Ethernet address first on hosts that also run VPN adapters.
    const priority = name => {
      if (/vethernet|virtual|vpn|tun|tap|docker|veth|tailscale|mihomo/i.test(name)) return -1;
      return /wi-?fi|wlan|ethernet|^en\d|^enp|^eth\d|^wl|无线|以太网/i.test(name) ? 1 : 0;
    };
    const devices = Object.entries(networkInterfaces()).sort(([a], [b]) => priority(b) - priority(a));
    for (const nic of devices.flatMap(([, rows]) => rows || [])) {
      if (!nic || nic.internal) continue;
      if (nic.family === 'IPv4' || (address === '::' && nic.family === 'IPv6' && !/^fe[89ab]/i.test(nic.address))) {
        addresses.add(nic.address);
      }
    }
  } else if (address !== '::1' && !address.startsWith('127.')) addresses.add(address);
  const urlFor = host => 'http://' + (host.includes(':') ? '[' + host + ']' : host) + ':' + port + '/';
  const lanUrls = Array.from(addresses, urlFor);
  const localUrl = urlFor(wildcard ? '127.0.0.1' : address);
  return {
    server: '射击同玩', version: VERSION, status: 'online', port, localUrl, lanUrls,
    urls: lanUrls.length ? lanUrls : [localUrl],
  };
}

function sameOrigin(request) {
  if (!request.headers.origin) return true;
  try {
    const origin = new URL(request.headers.origin);
    return ['http:', 'https:'].includes(origin.protocol)
      && origin.host === new URL(origin.protocol + '//' + request.headers.host).host;
  } catch { return false; }
}

function budget(burst, perSecond) {
  let tokens = burst, previous = performance.now();
  return () => {
    const now = performance.now();
    tokens = Math.min(burst, tokens + (now - previous) * perSecond / 1000);
    previous = now;
    if (tokens < 1) return false;
    tokens--;
    return true;
  };
}

export async function startServer({
  host = process.env.HOST || '0.0.0.0', port = process.env.PORT ?? 4173,
  simulation = { createGame, stepGame },
} = {}) {
  const listenPort = Number(port);
  if (port === '' || !Number.isInteger(listenPort) || listenPort < 0 || listenPort > 65535) {
    throw new Error('端口必须是 0 至 65535 的整数。');
  }
  const root = await realpath(ROOT);
  const rooms = new Map();
  const peers = new Set();
  const server = createServer(async (request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    const fail = (status, body) => { response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' }); response.end(body); };
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.setHeader('Allow', 'GET, HEAD');
      return fail(405, 'Method not allowed');
    }
    let pathname;
    try { pathname = decodeURIComponent(request.url.split('?')[0]); }
    catch { return fail(400, 'Bad request'); }
    if (pathname === '/api/info') {
      response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      return response.end(request.method === 'HEAD' ? undefined : JSON.stringify(serviceInfo(server)));
    }
    if (!(await serveFile(request, response, pathname, root)) && !response.headersSent) fail(404, 'Not found');
  });
  const wss = new WebSocketServer({
    noServer: true, maxPayload: 8192,
    perMessageDeflate: {
      threshold: 1024, clientNoContextTakeover: true, serverNoContextTakeover: true,
      concurrencyLimit: 4, zlibDeflateOptions: { level: 1, memLevel: 5 },
    },
  });
  server.on('upgrade', (request, socket, head) => {
    if (request.url !== '/ws' || !sameOrigin(request) || peers.size >= 256) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    wss.handleUpgrade(request, socket, head, ws => wss.emit('connection', ws));
  });
  wss.on('connection', ws => {
    const peer = { ws, room: null, member: null, worldMatch: null, inputSeq: 0, alive: true, opened: Date.now() };
    peers.add(peer);
    const allowInput = budget(120, 75);
    const allowControl = budget(36, 10);
    ws.on('pong', () => { peer.alive = true; });
    ws.on('error', () => ws.terminate());
    ws.on('close', () => { peers.delete(peer); detach(rooms, peer, false); });
    ws.on('message', (bytes, binary) => {
      if (binary) return ws.close(1003, 'Text frames required');
      let message;
      try { message = JSON.parse(bytes.toString()); }
      catch { return ws.close(1007, 'Invalid JSON'); }
      if (!isObject(message) || typeof message.type !== 'string') return ws.close(1008, 'Invalid message');
      if (message.type === 'input') {
        if (!allowInput()) return ws.close(1008, 'Input rate exceeded');
        applyInput(peer, message);
        return;
      }
      if (!allowControl()) return ws.close(1008, 'Request rate exceeded');
      if (!Number.isSafeInteger(message.requestId) || message.requestId < 1) return ws.close(1008, 'Invalid request ID');
      try { handleRequest(rooms, peer, message, simulation); }
      catch (error) {
        send(peer, { type: 'error', requestId: message.requestId, code: error.code || 'internal',
          message: error instanceof RoomError ? error.message : '房间暂时无法完成该操作。' });
      }
    });
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, host, () => { server.off('error', reject); resolve(); });
  });
  let previous = performance.now(), accumulator = 0;
  const tick = setInterval(() => {
    const now = performance.now();
    accumulator = Math.min(accumulator + (now - previous) / 1000, STEP * 4);
    previous = now;
    while (accumulator >= STEP) {
      for (const room of rooms.values()) {
        try { advance(room, simulation, now); }
        catch (error) {
          console.error('房间仿真中断', error);
          returnToLobby(room);
          announce(room);
          for (const m of room.members.values()) send(m.peer, { type: 'error', message: '本局运行中断，已返回准备室。' });
        }
      }
      accumulator -= STEP;
    }
  }, 1000 / 30);
  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const room of rooms.values()) {
      let changed = false;
      for (const member of room.members.values()) {
        if (!member.peer && member.expiresAt <= now) { room.members.delete(member.id); changed = true; }
      }
      if (!room.members.size) rooms.delete(room.code);
      else if (changed) { electHost(room); announce(room); }
    }
  }, 1000);
  const heartbeat = setInterval(() => {
    for (const peer of peers) {
      if (!peer.alive || (!peer.room && Date.now() - peer.opened > 60_000)) peer.ws.terminate();
      else if (peer.ws.readyState === WebSocket.OPEN) { peer.alive = false; peer.ws.ping(); }
    }
  }, 15_000);
  let closing;
  function close() {
    if (closing) return closing;
    clearInterval(tick); clearInterval(cleanup); clearInterval(heartbeat);
    for (const peer of peers) peer.ws.terminate();
    wss.close();
    closing = new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    server.closeAllConnections();
    return closing;
  }
  return { port: server.address().port, host, info: () => serviceInfo(server), close };
}

function cliOptions(args) {
  const options = {};
  for (let index = 0; index < args.length; index++) {
    const arg = args[index], separator = arg.indexOf('=');
    const key = separator === -1 ? arg : arg.slice(0, separator);
    if (!['--host', '--port'].includes(key)) throw new Error('未知参数 ' + key);
    const value = separator === -1 ? args[++index] : arg.slice(separator + 1);
    if (!value || value.startsWith('--')) throw new Error(key + ' 缺少值。');
    options[key.slice(2)] = value;
  }
  return options;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    console.log('node server.mjs [--host 0.0.0.0] [--port 4173]');
  } else {
    try {
      const running = await startServer(cliOptions(process.argv.slice(2)));
      const info = running.info();
      console.log('射击同玩已启动  ' + info.localUrl);
      for (const url of info.lanUrls) console.log('局域网加入  ' + url);
      process.once('SIGINT', running.close);
      process.once('SIGTERM', running.close);
    } catch (error) {
      console.error('服务启动失败  ' + error.message);
      process.exitCode = 1;
    }
  }
}
