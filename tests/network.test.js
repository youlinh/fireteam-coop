import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import test from 'node:test';
import WebSocket from 'ws';
import { startServer } from '../server.mjs';
import { RoomClient } from '../src/net.js';

async function until(check, description, timeout = 5000) {
  const expiry = Date.now() + timeout;
  while (!check()) {
    if (Date.now() >= expiry) assert.fail('等待超时：' + description);
    await delay(12);
  }
}

async function setup(t, options = {}) {
  const server = await startServer({ host: '127.0.0.1', port: 0, ...options });
  const base = 'http://127.0.0.1:' + server.port;
  const clients = [];
  t.after(async () => {
    await Promise.allSettled(clients.map(client => client.leave()));
    await server.close();
  });

  function connect(ackDelay = 0) {
    const sockets = [], received = [], states = [], sentInputs = [], closures = [];
    class ObservedSocket extends WebSocket {
      constructor(url) {
        super(url);
        sockets.push(this);
        this.on('message', bytes => received.push(JSON.parse(bytes.toString())));
      }
      send(data, ...args) {
        const message = JSON.parse(data);
        if (message.type === 'input') sentInputs.push(message);
        return super.send(data, ...args);
      }
      addEventListener(type, listener, options) {
        if (type !== 'message' || !ackDelay) return super.addEventListener(type, listener, options);
        return super.addEventListener(type, event => {
          if (JSON.parse(event.data).type === 'inputAck') setTimeout(() => listener(event), ackDelay);
          else listener(event);
        }, options);
      }
    }
    const client = new RoomClient({
      url: 'ws://127.0.0.1:' + server.port + '/ws', WebSocketImpl: ObservedSocket,
      onState: state => states.push(state), onClose: event => closures.push(event),
    });
    clients.push(client);
    return { client, sockets, received, states, sentInputs, closures };
  }
  return { server, base, connect };
}

// This short round makes every accepted input and the exact finish tick observable.
// The transport, clock, room transitions and browser adapter are the production ones.
function shortRound() {
  let finish = false;
  return {
    finish() { finish = true; },
    createGame(config, humans) {
      finish = false;
      return {
        phase: 'active', time: 0, config, world: { seed: config.seed }, actions: [], held: {}, triggerDown: {},
        team: humans.map(h => ({ ...h, human: true })),
      };
    },
    stepGame(state, inputs, dt) {
      state.time += dt;
      for (const [id, input] of Object.entries(inputs)) {
        if (input.fire && !state.held[id]?.fire) state.triggerDown[id] = (state.triggerDown[id] || 0) + 1;
        state.held[id] = { mx: input.mx, mz: input.mz, fire: input.fire };
        if (input.buy || input.interact || input.reload || input.cool) {
          state.actions.push({ id, buy: input.buy, interact: input.interact, reload: input.reload, cool: input.cool });
        }
      }
      if (finish) state.phase = 'won';
    },
  };
}

test('HTTP serves the entry point and reports the bound port', async t => {
  const { server, base } = await setup(t);
  const info = await (await fetch(base + '/api/info')).json();
  assert.equal(info.status, 'online');
  assert.equal(info.port, server.port);
  assert.ok(info.version);
  assert.deepEqual(info.urls, [base + '/']);
  assert.deepEqual(info.lanUrls, []);
  const entry = await fetch(base + '/');
  assert.equal(entry.status, 200);
  assert.match(await entry.text(), /<!doctype html>/i);
  const head = await fetch(base + '/index.html', { method: 'HEAD' });
  assert.equal(head.status, 200);
  assert.equal(await head.text(), '');
  const style = await fetch(base + '/assets/style.css');
  assert.equal(style.status, 200);
  assert.match(style.headers.get('content-type'), /text\/css/);
  for (const resource of ['/src/sim.js', '/server.mjs', '/package.json', '/node_modules/ws/package.json']) {
    assert.equal((await fetch(base + resource)).status, 404, resource);
  }
  assert.equal((await fetch(base + '/api/info', { method: 'POST' })).status, 405);
});

test('two independent clients play the real simulation and share its static world', async t => {
  const { connect } = await setup(t);
  const a = connect(), b = connect();
  const created = await a.client.create({ name: '天线', role: 'swat', skin: 'visor', level: 42 },
    { chapter: 3, stage: 31, difficulty: 7, weather: 'tornado', mode: 'free', seed: 1824 });
  assert.match(created.code, /^[A-Z2-9]{6}$/);
  assert.equal(created.capacity, 4);
  const joined = await b.client.join(created.code.toLowerCase(), { id: a.client.id, name: '河岸', role: 'guard' });
  assert.notEqual(a.client.id, b.client.id);
  assert.equal(joined.hostId, a.client.id);
  assert.equal(joined.members.length, 2);
  assert.equal(joined.members.find(member => member.id === a.client.id).level, 42);
  assert.equal(joined.members.find(member => member.id === b.client.id).level, 1);
  assert.ok(joined.members.every(member => !Object.hasOwn(member, 'token')));
  await assert.rejects(b.client.start(), { code: 'host_only' });
  await assert.rejects(a.client.setConfig({ chapter: 5, squadSize: 1 }), { code: 'capacity' });
  await b.client.setProfile({ weapon: 'marksman', skin: 'shadow' });
  await a.client.start();
  await until(() => a.states.length >= 3 && b.states.length >= 3, '两人收到初始和动态快照');
  assert.equal(a.client.room.phase, 'playing');
  assert.equal(a.client.room.matchId, b.client.room.matchId);
  const first = a.states[0];
  assert.equal(first.config.chapter, 3);
  assert.equal(first.config.stage, 31);
  const humans = first.team.filter(unit => unit.human).map(unit => unit.id).sort();
  assert.deepEqual(humans, [a.client.id, b.client.id].sort());
  assert.deepEqual(a.states.slice(0, 3), b.states.slice(0, 3));
  for (const side of [a, b]) {
    const frames = side.received.filter(m => m.type === 'state');
    assert.ok(frames[0].state.world);
    assert.ok(frames.slice(1).every(m => !Object.hasOwn(m.state, 'world')));
    assert.ok(side.states.every(state => state.world === side.states[0].world));
  }
  const firstMatch = a.client.room.matchId;
  await a.client.backToLobby();
  await until(() => b.client.room.phase === 'lobby', '双端返回准备室');
  await a.client.setConfig({ chapter: 4, stage: 1, difficulty: 0 });
  await a.client.start();
  await until(() => b.client.state?.config && b.client.room.matchId !== firstMatch, '新一局的首个完整快照');
  assert.notEqual(b.client.state.world, b.states[0].world);
  assert.equal(b.client.room.members.length, 2);
  await until(() => a.client.state?.phase === 'active' && b.client.state?.phase === 'active', '两名实际玩家完成空降', 12_000);
  const ammo = (state, id) => state.team.find(unit => unit.id === id).ammo;
  const hostAmmo = ammo(a.client.state, a.client.id), guestAmmo = ammo(a.client.state, b.client.id);
  a.client.input({ ax: 1, fire: true });
  b.client.input({ az: -1, fire: true });
  await until(() => [a, b].every(side => ammo(side.client.state, a.client.id) < hostAmmo
    && ammo(side.client.state, b.client.id) < guestAmmo), '两名玩家分别开火且双端都看到弹量变化');
});

test('the outbreak room admits twelve distinct players into one real simulation', async t => {
  const { connect } = await setup(t);
  const host = connect();
  const { code, capacity } = await host.client.create({ name: '领队' }, { chapter: 5, squadSize: 12 });
  assert.equal(capacity, 12);
  const guests = Array.from({ length: 11 }, () => connect());
  await Promise.all(guests.map((guest, i) => guest.client.join(code, { name: '队员' + (i + 2) })));
  await until(() => host.client.room.members.length === 12, '十二席全部到齐');
  await assert.rejects(connect().client.join(code), { code: 'full' });
  await host.client.start();
  await until(() => guests.every(guest => guest.client.state), '十二端首帧');
  const ids = [host, ...guests].map(side => side.client.id).sort();
  assert.equal(new Set(ids).size, 12);
  for (const side of [host, ...guests]) {
    assert.deepEqual(side.client.state.team.filter(unit => unit.human).map(unit => unit.id).sort(), ids);
  }
});

test('input stays assigned to its sender and pulses survive delayed acknowledgements exactly once', async t => {
  const simulation = shortRound();
  const { connect } = await setup(t, { simulation });
  const a = connect(160), b = connect(), extra = connect();
  const { code } = await a.client.create({ name: '北' }, { chapter: 5, squadSize: 2, seed: 777 });
  await b.client.join(code, { name: '南' });
  await assert.rejects(extra.client.join(code), { code: 'full' });
  await a.client.start();
  await until(() => b.client.state?.phase === 'active', '来宾进入短局');
  a.client.input({ mx: 5, mz: -8, fire: true, buy: 'ammo' });
  a.client.input({ buy: 'armor', reload: true });
  a.client.input({ buy: 'ammo', cool: true });
  b.client.input({ mz: 0.25, interact: true });
  await until(() => a.client.state.actions.length >= 4 && a.states.some(s => s.held[a.client.id]?.fire), '补给和交互实际进入每帧输入');
  await until(() => a.sentInputs.filter(input => input.pulses.length).length >= 2, '等待确认时客户端重发操作');
  await delay(180);
  const state = a.client.state;
  const hostActions = state.actions.filter(action => action.id === a.client.id);
  assert.deepEqual(hostActions.map(action => action.buy), ['ammo', 'armor', 'ammo']);
  assert.equal(hostActions.filter(action => action.reload).length, 1);
  assert.equal(hostActions.filter(action => action.cool).length, 1);
  assert.deepEqual(state.actions.filter(action => action.id === b.client.id), [{ id: b.client.id, interact: true }]);
  assert.deepEqual(state.held[a.client.id], { mx: 1, mz: -1, fire: true });
  assert.deepEqual(state.held[b.client.id], { mx: 0, mz: 0.25, fire: false });
  const firstMatch = a.client.room.matchId;
  simulation.finish();
  await until(() => b.client.room.phase === 'ended' && a.client.room.phase === 'ended', '服务端结算同步');
  assert.equal(b.client.state.phase, 'won');
  await a.client.start();
  await until(() => b.client.state?.phase === 'active', '原班人马结算后再次开打');
  assert.notEqual(a.client.room.matchId, firstMatch);
  assert.notEqual(b.client.state.config.seed, 777);
  assert.deepEqual(b.client.state.actions, []);
  b.client.input({ buy: 'beacon' });
  await until(() => b.client.state.actions.some(action => action.buy === 'beacon'), '下一局从第一包起正常接收操作');
  b.client.input({ fire: true });
  b.client.input({ fire: false });
  await until(() => b.client.state.triggerDown[b.client.id] === 1 && !b.client.state.held[b.client.id].fire, '快于网络帧的短按仍能触发一次');
});

test('an interrupted host resumes the same player while the other member takes command', async t => {
  const { connect } = await setup(t, { simulation: shortRound() });
  const a = connect(), b = connect();
  const { code } = await a.client.create({ name: '原房主' });
  await b.client.join(code, { name: '队友' });
  await a.client.start();
  await until(() => b.client.state?.phase === 'active', '开始同一局');
  const originalId = a.client.id;
  const match = a.client.room.matchId;
  a.sockets[0].terminate();
  await until(() => b.client.room.hostId === b.client.id && b.client.room.members.some(m => m.id === originalId && !m.connected), '断线后房主迁移');
  await until(() => b.states.some(s => s.team.some(unit => unit.id === originalId && !unit.human)), 'AI 接管原房主');
  await until(() => a.sockets.length >= 2 && a.received.filter(m => m.type === 'state' && m.state.world).length >= 2, '恢复身份并重新取得完整世界');
  assert.equal(a.client.id, originalId);
  assert.equal(a.client.room.matchId, match);
  assert.ok(a.client.state.team.find(unit => unit.id === originalId).human);
  assert.equal(a.client.room.hostId, b.client.id);
  assert.equal(a.client.room.members.length, 2);
  assert.ok(a.closures.some(event => event.reconnecting));
  await assert.rejects(a.client.backToLobby(), { code: 'host_only' });
  await b.client.leave();
  await until(() => a.client.room.hostId === originalId && a.client.room.members.length === 1, '主动离开后释放席位并交还房主');
  assert.equal((await a.client.backToLobby()).phase, 'lobby');
});
