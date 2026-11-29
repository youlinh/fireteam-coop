const actorGroups = ['team', 'enemies', 'civilians'];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const inactive = unit => unit.hp <= 0 || unit.status === 'dead' || unit.status === 'safe';
const finished = state => state.phase === 'won' || state.phase === 'lost';

// Keep render copies separate from the simulation. A roster slot can be reused
// for a different actor, or a newer snapshot can omit an optional property.
function copyFields(target, source) {
  for (const key in target) if (!Object.hasOwn(source, key)) delete target[key];
  return Object.assign(target, source);
}

class PosePair {
  constructor() {
    this.groups = actorGroups.map(key => ({ key, starts: [], byId: new Map(), slots: [], output: [] }));
    this.moving = [];
    this.draw = {};
  }

  capture(state) {
    this.startTime = state.time;
    this.startPhase = state.phase;
    this.startPhaseTime = state.phaseTime;
    for (const group of this.groups) {
      const units = state[group.key];
      let changed = units.length !== group.starts.length;
      for (let i = 0; i < units.length; i++) {
        const unit = units[i], pose = group.starts[i] ??= {};
        if (pose.id !== unit.id) changed = true;
        pose.id = unit.id;
        pose.x = unit.x; pose.y = unit.y ?? 0; pose.z = unit.z;
        pose.angle = unit.angle ?? 0;
        pose.inactive = inactive(unit);
      }
      if (changed) {
        group.starts.length = units.length;
        group.byId.clear();
        for (const pose of group.starts) group.byId.set(pose.id, pose);
      }
    }
  }

  prepare(state) {
    this.end = state;
    this.duration = state.time - this.startTime;
    this.cut = state.phase !== this.startPhase || this.duration <= 0 || finished(state);
    if (this.cut) return;
    this.moving.length = 0;
    copyFields(this.draw, state);
    // Sprinting covers 8.35 m/s. Allow for slopes and skip discontinuities.
    const maxTravel = 1 + this.duration * 12;
    for (const group of this.groups) {
      const units = state[group.key];
      this.draw[group.key] = group.output;
      group.output.length = group.slots.length = units.length;
      for (let i = 0; i < units.length; i++) {
        const unit = units[i], start = group.byId.get(unit.id);
        group.output[i] = unit;
        if (!start || start.inactive !== inactive(unit)) continue;
        const dx = unit.x - start.x, dy = (unit.y ?? 0) - start.y, dz = unit.z - start.z;
        const turn = (unit.angle ?? 0) - start.angle;
        if ((!dx && !dy && !dz && !turn) || dx * dx + dy * dy + dz * dz > maxTravel * maxTravel) continue;
        const track = group.slots[i] ??= { unit: {} };
        copyFields(track.unit, unit);
        track.start = start;
        track.dx = dx; track.dy = dy; track.dz = dz;
        track.turn = Math.abs(turn) <= Math.PI ? turn : Math.atan2(Math.sin(turn), Math.cos(turn));
        group.output[i] = track.unit;
        this.moving.push(track);
      }
    }
  }

  sample(fraction) {
    if (this.cut || fraction >= 1) return this.end;
    const a = Math.max(0, fraction);
    this.draw.time = this.startTime + this.duration * a;
    this.draw.phaseTime = this.startPhaseTime + (this.end.phaseTime - this.startPhaseTime) * a;
    for (const track of this.moving) {
      const { unit, start } = track;
      unit.x = start.x + track.dx * a;
      unit.y = start.y + track.dy * a;
      unit.z = start.z + track.dz * a;
      unit.angle = start.angle + track.turn * a;
    }
    return this.draw;
  }
}

export class LocalMotion {
  constructor(state) {
    this.pair = new PosePair();
    this.reset(state);
  }
  reset(state = this.state) {
    this.state = state;
    this.ready = this.dirty = false;
  }
  beforeStep() {
    this.pair.capture(this.state);
    this.ready = this.dirty = true;
  }
  sample(fraction) {
    if (!this.ready) return this.state;
    if (this.dirty) {
      this.pair.prepare(this.state);
      this.dirty = false;
    }
    return this.pair.sample(fraction);
  }
}

// The host sends 15 snapshots/s. A 100 ms holdback covers a full packet
// interval plus jitter. Clock corrections are gradual so arrivals never restart
// an in-flight blend. A stalled connection stops at the last confirmed pose.
const bufferSeconds = .1;
const maxGapSeconds = .45;
const maxSnapshots = 8;

export class SnapshotMotion {
  constructor(state, now, matchId) {
    this.reset(state, now, matchId);
  }
  reset(state, now, matchId) {
    this.matchId = matchId;
    this.queue = [state];
    this.pair = new PosePair();
    this.from = this.to = null;
    this.cursor = state.time;
    this.receivedAt = this.sampledAt = now;
    this.offset = this.observedOffset = state.time - now / 1000;
  }
  push(state, now, matchId) {
    const queue = this.queue, last = queue[queue.length - 1];
    if (matchId === this.matchId && state.time < last.time) return false;
    if (matchId !== this.matchId || state.world !== last.world || finished(state) ||
        (now - this.receivedAt) / 1000 > maxGapSeconds || state.time - last.time > maxGapSeconds) {
      this.reset(state, now, matchId);
      return true;
    }
    this.receivedAt = now;
    if (state.time === last.time) {
      queue[queue.length - 1] = state;
    } else {
      this.observedOffset += (state.time - now / 1000 - this.observedOffset) * .12;
      if (queue.length >= maxSnapshots) queue.shift();
      queue.push(state);
    }
    return true;
  }
  sample(now) {
    const queue = this.queue, last = queue[queue.length - 1];
    const correction = Math.max(0, now - this.sampledAt) / 1000 * .08;
    this.sampledAt = now;
    this.offset += clamp(this.observedOffset - this.offset, -correction, correction);
    const target = now / 1000 + this.offset - bufferSeconds;
    this.cursor = clamp(target, Math.max(this.cursor, queue[0].time), last.time);
    while (queue.length > 1 && queue[1].time <= this.cursor) queue.shift();
    const from = queue[0], to = queue[1];
    if (!to || this.cursor <= from.time) return from;
    if (this.from !== from || this.to !== to) {
      this.pair.capture(from);
      this.pair.prepare(to);
      this.from = from; this.to = to;
    }
    return this.pair.sample((this.cursor - from.time) / (to.time - from.time));
  }
}
