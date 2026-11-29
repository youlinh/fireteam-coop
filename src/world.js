// All coordinates are metres in the horizontal x/z plane. Positive z is south.
const cache = new WeakMap();
const CELL = 6;
const NAV_STEP = 1.45;
const TAU = Math.PI * 2;

export function mixSeed(a, b) {
  let value = (Number(a) >>> 0) ^ Math.imul(Number(b) >>> 0, 0x9e3779b1);
  value = Math.imul(value ^ (value >>> 16), 0x85ebca6b);
  value = Math.imul(value ^ (value >>> 13), 0xc2b2ae35);
  return (value ^ (value >>> 16)) >>> 0;
}

function generator(seed) {
  let value = seed;
  return () => {
    value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
    return value / 4294967296;
  };
}

const point = (x, z) => ({x, z});
const squared = (a, b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));

function add(world, kind, x, z, w, d, h, solid, extra = {}) {
  const prop = {kind, x, z, w, d, h, solid, variant: world.props.length % 5, ...extra};
  world.props.push(prop);
  return prop;
}

function reserved(world, x, z, pad = 2) {
  return world.protected.some(p => squared(p, {x, z}) < (p.r + pad) ** 2);
}

function makeCity(world, random) {
  const {size} = world;
  for (const v of [-16, 0, 16]) {
    add(world, 'road', v, 0, v === 0 ? 7.5 : 5.3, size * 2, 0.03, false);
    add(world, 'road', 0, v, size * 2, v === 0 ? 7.5 : 5.3, 0.04, false);
  }
  const blocks = [-24, -8, 8, 24];
  for (const bx of blocks) {
    for (const bz of blocks) {
      const x = bx + (random() - .5) * 1.9;
      const z = bz + (random() - .5) * 1.9;
      const w = 7 + random() * 3.2, d = 6.5 + random() * 3.2;
      if (reserved(world, x, z, Math.max(w, d) * .51)) continue;
      add(world, 'building', x, z, w, d, 4.2 + random() * 7.4, true,
        {variant: Math.floor(random() * 8)});
    }
  }
  const cars = [[-4.7, 10], [4.8, -11], [16.9, 7.2], [-22, -2.8], [7.4, 18.4], [-15, -23]];
  cars.forEach(([x, z], i) => {
    x += (random() - .5) * 2;
    const alongX = i === 3 || i === 4;
    if (reserved(world, x, z, 2)) return;
    add(world, i === 0 ? 'policeCar' : i === 5 ? 'truck' : 'car', x, z,
      alongX ? 3.9 : 1.85, alongX ? 1.85 : 3.9, i === 5 ? 2.5 : 1.35, true,
      {angle: alongX ? Math.PI / 2 : 0});
  });
  for (const x of [-4.8, 4.8]) for (const z of [-24, -7, 8, 23]) {
    if (!reserved(world, x, z, .4)) add(world, 'lamp', x, z, .35, .35, 3.6, false);
  }
  // Street trees have a narrow trunk collider; the canopy can shade a sidewalk
  // without denying pedestrians the full width of the planted strip.
  for(const x of [-4.85,4.85])for(const z of [-27,-12,12,28]){
    if(reserved(world,x,z,.8)||world.props.some(p=>p.solid&&Math.abs(p.x-x)<p.w/2+.7&&Math.abs(p.z-z)<p.d/2+.7))continue;
    add(world,'tree',x,z,3.25,3.1,4.35,true,{hitW:.32,hitD:.32,variant:Math.abs(Math.round(z))%6});
  }
}

function buildFort(world, cx, cz, side) {
  const h = side === 'ally' ? 2.6 : 2.9;
  const style = {side};
  for (const sign of [-1, 1]) {
    add(world, 'wall', cx + sign * 6.05, cz, 1, 11.6, 3.2, true, style);
    add(world, 'wall', cx + sign * 4.55, cz + 5.6, 3.25, .95, 2.8, true, style);
    for (const edge of [-1, 1]) {
      add(world, 'tower', cx + sign * 6.05, cz + edge * 5.65, 2.05, 2.05, 5.1, true, style);
    }
  }
  add(world, 'wall', cx, cz - 5.65, 12, 1, 3.4, true, style);
  add(world, 'platform', cx, cz - 2, 7.3, 4.6, h, false, {...style, walkable: true});
  add(world, 'ramp', cx, cz + 3.28, 3.5, 6, h, false,
    {...style, angle: Math.PI, walkable: true});
  const beacon = point(cx, cz - 2.35), entrance = point(cx, cz + 7.15);
  add(world, 'beacon', cx + 2.4, cz - 2.7, .65, .65, 1.4, false, {side, base: h});
  world.forts.push({x: cx, z: cz, side, h, beacon, entrance, w: 13.5, d: 13.5});
}

function scatter(world, random, definitions, count, keep) {
  let made = 0;
  for (let attempt = 0; made < count && attempt < count * 10; attempt++) {
    const x = (random() * 2 - 1) * (world.size - 3.4);
    const z = (random() * 2 - 1) * (world.size - 3.4);
    const [kind, min, span, height] = definitions[Math.floor(random() * definitions.length)];
    const width = min + random() * span;
    const depth = width * (.78 + random() * .43);
    if (reserved(world, x, z, Math.max(width, depth) / 2) || (keep && !keep(x, z))) continue;
    if (world.props.some(p => p.solid && Math.abs(x - p.x) < (width + p.w) * .5 + 1.1 &&
      Math.abs(z - p.z) < (depth + p.d) * .5 + 1.1)) continue;
    const trunk = ['tree', 'conifer', 'palm', 'cactus'].includes(kind);
    add(world, kind, x, z, width, depth, height * (.8 + random() * .45), true,
      {variant: Math.floor(random() * 8), hitW: trunk ? width * .37 : width, hitD: trunk ? depth * .37 : depth});
    made++;
  }
}

function makeTerrain(world, chapter, random) {
  if (chapter === 1) return makeCity(world, random);
  if (chapter === 2) {
    const shift = Math.round(random() * 5) - 2;
    buildFort(world, -16 - shift, 3 + shift, 'ally');
    if (world.variant===30 || world.variant%7===3) buildFort(world, 17 + shift, -15 + shift, 'enemy');
    for (const fort of world.forts) world.protected.push({...fort, r: 10.8});
    add(world, 'road', 0, 0, 5.6, world.size * 2, .025, false);
    scatter(world, random, [['rock', 1.45, 3.5, 2.2], ['cactus', 1.2, 1.3, 2.9],
      ['palm', 2, 1.3, 5], ['crate', 1.3, .8, 1.35]], 41, (x) => Math.abs(x) > 3.8);
  } else if (chapter === 3) {
    scatter(world, random, [['tree', 2.2, 1.6, 5.8], ['rock', 1.4, 2.6, 2.2],
      ['crate', 1.2, .9, 1.3], ['building', 3, 2.7, 3.8]], 47,
      (x, z) => Math.abs(x) > 3.7 || Math.abs(z) > 17);
    add(world, 'antenna', world.rally.x + 2.8, world.rally.z + .8, .7, .7, 4.4, false);
  } else if (chapter === 4) {
    for (const p of [point(-12, 8), point(19, -10), point(-8, -20)]) {
      add(world, 'ice', p.x, p.z, 7 + random() * 5, 6 + random() * 3, .045, false);
    }
    scatter(world, random, [['conifer', 2.15, 1.85, 5.7], ['conifer', 2, 1.2, 4.9],
      ['rock', 1.4, 2.7, 1.9], ['container', 2.5, 1.4, 2.55], ['crate', 1.3, .8, 1.3]], 46);
  } else {
    add(world, 'road', 0, 0, 8.3, world.size * 2, .03, false);
    add(world, 'road', 0, 0, world.size * 2, 6.8, .04, false);
    scatter(world, random, [['ruin', 3.1, 3.8, 4], ['container', 2.2, 2.1, 2.75],
      ['barrier', 1.8, 1.2, 1.25], ['rock', 1.25, 2.3, 1.7], ['tree', 2, 1.4, 4.2]], 52,
      (x, z) => Math.abs(x) > 5.1 && Math.abs(z) > 4.5);
  }
}

export function createWorld(config) {
  const chapter = config.chapter, stage = config.stage;
  const size = [0, 32, 38, 36, 34, 42][chapter];
  const seed = mixSeed(config.seed, chapter * 991 + stage * 53);
  const random = generator(seed);
  const spawn = point(0, size - 6), safe = point(0, size - 7.5);
  const shop = point(-6.2, size - 10), rally = point(0, chapter === 3 ? 2 : 4);
  const sites = [point(-16, -16), point(0, -22), point(16, -16), point(19, 0),
    point(-19, 0), point(11, 16), point(-13, 16), point(0, -8), point(0, 10)];
  for (let i = sites.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [sites[i], sites[j]] = [sites[j], sites[i]];
  }
  const camps = [point(-22, -20), point(20, -18), point(-22, 7), point(22, 8), point(0, -26)];
  const scale = .53 * size;
  const dropSites = [point(-scale, scale), point(scale, scale), point(-scale, -scale), point(scale, -scale)]
    .map(p=>chapter===3?point(p.x+(random()-.5)*7,p.z+(random()-.5)*7):p);
  const world = {size, seed, variant: stage, theme: ['','city','desert','highland','snow','outbreak'][chapter],
    props: [], spawn, safe, shop, rally, target: sites[0], sites, camps, dropSites, forts: [], protected: []};
  for (const p of [spawn, safe, shop, rally]) world.protected.push({...p, r: 3.1});
  for (const p of sites) world.protected.push({...p, r: 1.7});
  if (chapter === 3) for (const p of dropSites) world.protected.push({...p, r: 4.7});
  if (chapter === 5) for (const p of camps) world.protected.push({...p, r: 5.8});
  makeTerrain(world, chapter, random);
  for (const [dx, dz] of [[-2.8, -2.3], [3.1, 2.4]]) {
    add(world, 'beacon', safe.x + dx, safe.z + dz, .43, .43, .8, false, {side: 'safe'});
  }
  if (chapter === 2) world.target = (world.forts[1] || world.forts[0]).beacon;
  if (chapter === 5) {
    const locations=[
      ['救援车队',-7,0,['smg','rifle']], ['前哨岗亭',6,-2,['rifle','marksman']],
      ['补给货场',-8,-7,['mg','rifle']], ['观察哨',7,-8,['marksman','smg']]
    ];
    world.depots=locations.map(([name,dx,dz,weapons])=>({
      ...openPoint(world,spawn.x+dx,spawn.z+dz,.6,true),name,weapons
    }));
  }
  delete world.protected;
  return world;
}

function geometry(world) {
  let g = cache.get(world);
  if (g) return g;
  const buckets = new Map(), elevations = [], obstacles = [];
  for (const p of world.props) {
    if (p.walkable) elevations.push(p);
    if (!p.solid && p.kind !== 'platform') continue;
    const hw = (p.hitW ?? p.w) / 2, hd = (p.hitD ?? p.d) / 2;
    const box = {p, left:p.x - hw, right:p.x + hw, top:p.z - hd, bottom:p.z + hd, high:(p.base || 0) + p.h};
    obstacles.push(box);
    for (let x = Math.floor(box.left / CELL); x <= Math.floor(box.right / CELL); x++) {
      for (let z = Math.floor(box.top / CELL); z <= Math.floor(box.bottom / CELL); z++) {
        const key = x * 1000 + z;
        if (!buckets.has(key)) buckets.set(key, []);
        buckets.get(key).push(box);
      }
    }
  }
  g = {buckets, elevations, obstacles, fields: new Map()};
  cache.set(world, g);
  return g;
}

export function groundAt(world, x, z) {
  let height = 0;
  for (const p of geometry(world).elevations) {
    const dx = x - p.x, dz = z - p.z;
    if (Math.abs(dx) > p.w / 2 || Math.abs(dz) > p.d / 2) continue;
    const fraction = p.kind === 'ramp' ? clamp(.5 + (dx * Math.sin(p.angle) + dz * Math.cos(p.angle)) / p.d, 0, 1) : 1;
    height = Math.max(height, p.h * fraction);
  }
  return height;
}

export function canStand(world, x, z, radius = .43) {
  const bound = world.size - radius - .25;
  if (Math.abs(x) > bound || Math.abs(z) > bound) return false;
  const buckets = geometry(world).buckets;
  for (let bx = Math.floor((x - radius) / CELL); bx <= Math.floor((x + radius) / CELL); bx++) {
    for (let bz = Math.floor((z - radius) / CELL); bz <= Math.floor((z + radius) / CELL); bz++) {
      const boxes = buckets.get(bx * 1000 + bz);
      if (!boxes) continue;
      for (const b of boxes) {
        if (!b.p.solid) continue;
        const dx = x - clamp(x, b.left, b.right), dz = z - clamp(z, b.top, b.bottom);
        if (dx * dx + dz * dz < radius * radius) return false;
      }
    }
  }
  return true;
}

export function openPoint(world, x, z, radius = .53, floorOnly = false) {
  x = clamp(x, -world.size + 1.3, world.size - 1.3);
  z = clamp(z, -world.size + 1.3, world.size - 1.3);
  if (canStand(world, x, z, radius) && (!floorOnly || groundAt(world, x, z) < .15)) return {x, z};
  for (let ring = 1; ring <= 20; ring++) {
    const count = 8 + ring * 2;
    for (let j = 0; j < count; j++) {
      const a = j * TAU / count + ring * .36;
      const px = x + Math.sin(a) * ring * .67, pz = z + Math.cos(a) * ring * .67;
      if (canStand(world, px, pz, radius) && (!floorOnly || groundAt(world, px, pz) < .15)) return {x:px, z:pz};
    }
  }
  return {...world.spawn};
}

// Entry and exit distances are kept separate so a shot from a high platform can clear a low wall.
export function visible(world, ax, az, ay, bx, bz, by) {
  const dx = bx - ax, dz = bz - az, dy = by - ay;
  for (const box of geometry(world).obstacles) {
    if ((ax < box.left && bx < box.left) || (ax > box.right && bx > box.right) ||
      (az < box.top && bz < box.top) || (az > box.bottom && bz > box.bottom) ||
      Math.min(ay, by) > box.high + .02) continue;
    let lo = 0, hi = 1;
    if (Math.abs(dx) > .0001) {
      const a = (box.left - ax) / dx, b = (box.right - ax) / dx;
      lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b));
    }
    if (Math.abs(dz) > .0001) {
      const a = (box.top - az) / dz, b = (box.bottom - az) / dz;
      lo = Math.max(lo, Math.min(a,b)); hi = Math.min(hi, Math.max(a,b));
    }
    if (hi >= lo && hi > .002 && lo < .998 && Math.min(ay + dy * lo, ay + dy * hi) <= box.high + .015) return false;
  }
  return true;
}

export function canWalkLine(world, ax, az, bx, bz, radius = .43) {
  const d = Math.hypot(bx - ax, bz - az), segments = Math.max(1, Math.ceil(d / .65));
  let height = groundAt(world, ax, az);
  for (let i = 1; i <= segments; i++) {
    const x = ax + (bx - ax) * i / segments, z = az + (bz - az) * i / segments;
    if (!canStand(world, x, z, radius)) return false;
    const next = groundAt(world, x, z);
    if (Math.abs(height - next) > .56) return false;
    height = next;
  }
  return true;
}

function navigation(world) {
  const g = geometry(world);
  if (g.nav) return g.nav;
  const origin = -world.size + 1, n = Math.floor((world.size * 2 - 2) / NAV_STEP) + 1;
  const n2 = n * n, heights = new Float32Array(n2), open = new Uint8Array(n2);
  const neighbours = Array.from({length:n2}, () => []);
  for (let index = 0; index < n2; index++) {
    const x = origin + (index % n) * NAV_STEP, z = origin + Math.floor(index / n) * NAV_STEP;
    open[index] = Number(canStand(world, x, z, .56)); heights[index] = groundAt(world, x, z);
  }
  for (let index = 0; index < n2; index++) {
    if (!open[index]) continue;
    const col = index % n, row = Math.floor(index / n);
    for (const [dx,dz] of [[1,0],[0,1],[1,1],[-1,1]]) {
      const xx = col + dx, zz = row + dz, other = zz * n + xx;
      if (xx < 0 || xx >= n || zz < 0 || zz >= n || !open[other]) continue;
      if (Math.abs(heights[index] - heights[other]) > 1.2) continue;
      if (dx && dz && (!open[row * n + xx] || !open[zz * n + col])) continue;
      if (!canWalkLine(world, origin + col * NAV_STEP, origin + row * NAV_STEP,
        origin + xx * NAV_STEP, origin + zz * NAV_STEP, .51)) continue;
      neighbours[index].push(other); neighbours[other].push(index);
    }
  }
  g.nav = {origin,n,n2,open,neighbours}; return g.nav;
}

function nearestNode(world, nav, x, z, radius) {
  const cx = clamp(Math.round((x - nav.origin) / NAV_STEP), 0, nav.n - 1);
  const cz = clamp(Math.round((z - nav.origin) / NAV_STEP), 0, nav.n - 1);
  const reachable=(i,j)=>canWalkLine(world,x,z,nav.origin+i*NAV_STEP,nav.origin+j*NAV_STEP,radius);
  if (nav.open[cz * nav.n + cx] && reachable(cx,cz)) return cz * nav.n + cx;
  for (let ring = 1; ring < 7; ring++) {
    let best = -1, bestDistance = Infinity;
    for (let j = Math.max(0,cz-ring); j <= Math.min(nav.n-1,cz+ring); j++) {
      for (let i = Math.max(0,cx-ring); i <= Math.min(nav.n-1,cx+ring); i++) {
        const id = j * nav.n + i;
        if (!nav.open[id]) continue;
        const d = (nav.origin + i * NAV_STEP - x) ** 2 + (nav.origin + j * NAV_STEP - z) ** 2;
        if (d < bestDistance && reachable(i,j)) { best = id; bestDistance = d; }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

// Static reverse routes are shared by escorts and squadmates; caches never enter a multiplayer snapshot.
export function nextWaypoint(world, from, target, radius = .43) {
  if (canWalkLine(world, from.x, from.z, target.x, target.z, radius)) return {x:target.x,z:target.z};
  const g = geometry(world), nav = navigation(world);
  const start = nearestNode(world,nav,from.x,from.z,radius), end = nearestNode(world,nav,target.x,target.z,radius);
  if (start < 0 || end < 0) return {x:from.x,z:from.z};
  let field = g.fields.get(end);
  if (!field) {
    field = new Int32Array(nav.n2); field.fill(-1); field[end] = end;
    const queue = new Int32Array(nav.n2); queue[0] = end;
    let front = 0, back = 1;
    while (front < back) {
      const node = queue[front++];
      for (const other of nav.neighbours[node]) if (field[other] < 0) {
        field[other] = node; queue[back++] = other;
      }
    }
    if (g.fields.size >= 40) g.fields.delete(g.fields.keys().next().value);
    g.fields.set(end, field);
  }
  if (field[start] < 0) return {x:from.x,z:from.z};
  const location = index => ({x:nav.origin + index % nav.n * NAV_STEP,
    z:nav.origin + Math.floor(index / nav.n) * NAV_STEP});
  const first = location(field[start]);
  if (!canWalkLine(world, from.x, from.z, first.x, first.z, radius)) return location(start);
  let chosen = field[start];
  for (let i = 0; i < 3 && field[chosen] !== chosen; i++) {
    const candidate = field[chosen], p = location(candidate);
    if (!canWalkLine(world, from.x, from.z, p.x, p.z, radius)) break;
    chosen = candidate;
  }
  return location(chosen);
}
