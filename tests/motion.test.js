import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, stepGame } from '../src/sim.js';
import { LocalMotion, SnapshotMotion } from '../src/render-motion.js';

const step = 1 / 30;
const world = { seed: 91 };
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
function snapshot(time) {
  const unit = (id, direction) => ({
    id, hp: 100, x: direction * 3 * time, z: 2 * time, y: .6 * time, angle: .2 * time, moving: true
  });
  return {
    world, config: { seed: world.seed }, phase: 'active', time, phaseTime: time,
    team: [unit('pilot', 1), unit('wing', -1)], enemies: [unit('raider', -1)], civilians: [unit('civilian', 1)]
  };
}

test('a 30 Hz solo simulation advances the moving player and animation clock on every display frame', () => {
  for (const hz of [24, 60, 120, 144]) {
    const state = createGame({ chapter: 1, seed: 91 }, [{ id: 'pilot' }]);
    stepGame(state, {}, state.phaseDurations.plane + state.phaseDurations.drop);
    const motion = new LocalMotion(state);
    let accumulator = 0, lastX, lastTime;
    for (let frame = 1; frame <= Math.floor(hz / 2); frame++) {
      accumulator += 1 / hz;
      while (accumulator >= step) {
        motion.beforeStep();
        stepGame(state, { pilot: { mx: 1 } }, step);
        accumulator -= step;
      }
      const draw = motion.sample(accumulator / step);
      if (frame / hz > .1) {
        near(draw.team[0].x - lastX, 5.45 / hz);
        near(draw.time - lastTime, 1 / hz);
      }
      lastX = draw.team[0].x;
      lastTime = draw.time;
    }
  }
});

test('intermediate poses follow each ID in three dimensions and take the short turn across pi', () => {
  const state = snapshot(0), motion = new LocalMotion(state);
  state.team[0].angle = Math.PI - .1;
  motion.beforeStep();
  const next = snapshot(step);
  next.team[0].angle = -Math.PI + .1;
  next.team[0].weapon = 'smg';
  next.team.reverse();
  Object.assign(state, next);
  const draw = motion.sample(.5);
  near(draw.time, step / 2);
  near(draw.phaseTime, step / 2);
  assert.deepEqual(draw.team.map(u => u.id), ['wing', 'pilot']);
  for (const unit of [...draw.team, ...draw.enemies, ...draw.civilians]) {
    near(unit.x, ['wing', 'raider'].includes(unit.id) ? -.05 : .05);
    near(unit.z, 1 / 30);
    near(unit.y, .01);
  }
  near(Math.abs(draw.team[1].angle), Math.PI);
  assert.equal(draw.team[1].weapon, 'smg');
  near(state.team[1].x, .1);
  near(state.team[1].angle, -Math.PI + .1);
  const intermediate = draw.team[1];
  assert.equal(motion.sample(.9).team[1], intermediate);
  near(intermediate.x, .09);
});

test('descending on a platform uses fractional flight time and lands directly in the active phase', () => {
  const state = snapshot(3), motion = new LocalMotion(state);
  state.phase = 'drop'; state.phaseTime = .5; state.phaseDurations = { drop: 1 };
  state.config.chapter = 5;
  Object.assign(state.team[0], { dropX: 11, dropZ: 7, y: 2 });
  motion.beforeStep();
  state.time += step; state.phaseTime += step;
  const draw = motion.sample(.5);
  near(draw.phaseTime, .5 + step / 2);
  near(draw.team[0].y, 2);
  motion.beforeStep();
  state.phase = 'active'; state.phaseTime = 0; state.time += step;
  Object.assign(state.team[0], { x: 11, z: 7 });
  const landed = motion.sample(.1);
  assert.equal(landed.phase, 'active');
  near(landed.team[0].x, 11); near(landed.team[0].y, 2); near(landed.team[0].z, 7);
});

test('teleports, revives, roster changes and a resumed solo game never blend from an obsolete position', () => {
  const state = snapshot(0), motion = new LocalMotion(state);
  state.team[1].hp = 0;
  motion.beforeStep();
  state.team[0].x = 20;
  Object.assign(state.team[1], { hp: 45, x: .7 });
  state.enemies = [{ ...state.enemies[0], id: 'new arrival', x: .8 }];
  state.time = state.phaseTime = step;
  let draw = motion.sample(.1);
  near(draw.team[0].x, 20); near(draw.team[1].x, .7); near(draw.enemies[0].x, .8);
  motion.beforeStep();
  state.team[0].x += .2; state.time += step; state.phaseTime += step;
  draw = motion.sample(.75);
  near(draw.team[0].x, 20.15);
  motion.reset();
  near(motion.sample(0).team[0].x, 20.2);
  motion.beforeStep();
  state.team[0].x += .2; state.time += step; state.phaseTime += step;
  near(motion.sample(.25).team[0].x, 20.25);
});

test('a jittery 15 Hz network stream advances the same time and three-dimensional pose at 60 and 144 Hz', () => {
  for (const hz of [60, 144]) {
    const timeline = new SnapshotMotion(snapshot(0), 0, 'match');
    const arrivals = Array.from({ length: 30 }, (_, i) => ({
      tick: (i + 1) / 15,
      at: (i + 1) * 1000 / 15 + [14, -10, 6, 19, -17, 1][i % 6]
    }));
    let i = 0, lastTime = 0;
    for (let frame = 0; frame < hz * 2; frame++) {
      const now = frame * 1000 / hz;
      while (i < arrivals.length && arrivals[i].at <= now) {
        timeline.push(snapshot(arrivals[i].tick), arrivals[i].at, 'match');
        i++;
      }
      const draw = timeline.sample(now);
      if (now > 180) {
        const speed = (draw.time - lastTime) * hz;
        assert.ok(speed > .85 && speed < 1.15, `${hz} Hz frame ${frame}: speed ${speed}`);
        near(draw.team[0].x, draw.time * 3);
        near(draw.team[1].x, draw.time * -3);
        near(draw.enemies[0].y, draw.time * .6);
        near(draw.civilians[0].z, draw.time * 2);
        near(draw.phaseTime, draw.time);
      }
      lastTime = draw.time;
    }
  }
});

test('network gaps stop at the last known position and reconnects or a new match discard old poses', () => {
  const timeline = new SnapshotMotion(snapshot(1), 0, 'one');
  timeline.push(snapshot(1 + 1 / 15), 66, 'one');
  near(timeline.sample(500).team[0].x, (1 + 1 / 15) * 3);
  const recovery = snapshot(3);
  recovery.team[0].x = 40;
  timeline.push(recovery, 2000, 'one');
  near(timeline.sample(2001).team[0].x, 40);
  assert.equal(timeline.push(snapshot(2.9), 2020, 'one'), false);
  near(timeline.sample(2021).team[0].x, 40);
  const next = snapshot(0);
  next.team[0].x = -30;
  timeline.push(next, 2100, 'two');
  near(timeline.sample(2101).time, 0);
  near(timeline.sample(2101).team[0].x, -30);
});
