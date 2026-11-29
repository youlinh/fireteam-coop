import { slotColors } from './view-shapes.js';

const pi = Math.PI, tau = pi * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const slide = (a, b, f) => a + (b - a) * f;
const isPosition = p => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const skins = {
  camo: { shirt: 0x78886b, patch: 0x9c9d72, vest: 0x586a53, helm: 0x75846a, trouser: 0x6b7a62 },
  shadow: { shirt: 0x54636a, patch: 0x788281, vest: 0x404e54, helm: 0x5a6b6f, trouser: 0x59646a },
  black: { shirt: 0x424d50, patch: 0x656f70, vest: 0x343e40, helm: 0x4a5556, trouser: 0x475253 },
  visor: { shirt: 0x647878, patch: 0x879996, vest: 0x414f53, helm: 0x5b7073, trouser: 0x586967 },
  rival: { shirt: 0x987c60, patch: 0xb49066, vest: 0x6e5e50, helm: 0x8a785f, trouser: 0x7c7460 },
  heavy: { shirt: 0x887767, patch: 0xa38e78, vest: 0x665c52, helm: 0x877361, trouser: 0x736d61 },
  shop: { shirt: 0x789078, patch: 0xa9ac87, vest: 0x61765e, helm: 0x587b67, trouser: 0x677c68 },
};

export function viewedPlayer(state, id) {
  const team = state.team || [];
  return team.find(p => p.id === id) || team.find(p => p.human) || team[0] || state.world?.spawn || { x: 0, z: 0 };
}

export function phaseFraction(state) {
  const defaults = state.phase === 'plane' ? (state.config?.chapter === 3 ? 3.2 : state.config?.chapter === 5 ? 1.9 : 2.4) : (state.config?.chapter === 5 ? 1 : state.config?.chapter === 3 ? 2.3 : 1.8);
  return clamp((state.phaseTime || 0) / (state.phaseDurations?.[state.phase] || defaults), 0, 1);
}

export function flightPose(state, unit) {
  const p = phaseFraction(state), x = Number.isFinite(unit.dropX) ? unit.dropX : unit.x, z = Number.isFinite(unit.dropZ) ? unit.dropZ : unit.z;
  if (state.phase === 'plane') return { x: x - 4.9 + p * 4.9, y: 10.9 - p * .7, z: z + 5.4 - p * 5.4 };
  if (state.phase === 'drop') {
    const t = 1 - p, noChute = state.config?.chapter === 5;
    return { x: x - t * 1.15, y: (unit.y || 0) + (noChute ? (1 - p * p) : t * (.88 + .12 * t)) * 9, z: z + t * 1.38 };
  }
  return { x: unit.x, y: unit.y || 0, z: unit.z };
}

function idOffset(entity, fallback = 0) {
  let val = fallback * .73;
  const id = String(entity.id ?? '');
  for (let i = 0; i < id.length; i++) val = (val + id.charCodeAt(i) * (i + 1) * .073) % 9.347;
  return val;
}

function unitSlot(u, fallback) {
  const n = Number.isInteger(u.planeNo) && u.planeNo >= 1 && u.planeNo <= 4 ? u.planeNo - 1 : Number.isInteger(u.slot) ? u.slot : fallback;
  return (Math.abs(n) || 0) % 4;
}

function groundMark(b, x, y, z, size, color, focused = false) {
  b.root(null);
  b.put('disk', 'shadow', 0x162c2e, x + .11, y + .057, z + .13, size * .99, 1, size * .69);
  b.put('thinring', focused ? 'marker' : 'halo', color, x, y + .082, z, size, 1, size);
  if (focused) b.put('thinring', 'halo', color, x, y + .077, z, size + .21, 1, size + .21);
}

function tag(b, u, pos, side, color, slot, focus, full, frame) {
  const cameraPitch=frame.pitch;
  if(focus && !frame.tactical)return;
  b.root(null);
  const tank = u.kind === 'tank', h = tank ? 2.51 : u.kind === 'crawler' ? 1.32 : u.kind === 'wisp' ? 1.84 : 2.30;
  const vz=frame.camera.matrixWorldInverse.elements;
  const depth=-(vz[2]*pos.x+vz[6]*(pos.y+h)+vz[10]*pos.z+vz[14]);
  if(depth<1.6)return;
  if (side === 'team') {
    const size=frame.tactical?.37:Math.min(.23,depth*2*Math.tan(frame.camera.fov*Math.PI/360)*18/frame.height);
    b.put('sign/slot' + (u.planeNo || u.slot+1 || slot+1), frame.tactical?'badge':'sign', 0xffffff, pos.x, pos.y + h, pos.z,size,size*.92,1,-cameraPitch,frame.yaw);
  } else if (side === 'civil') {
    b.put('triangle', 'marker', u.status === 'following' ? 0xabedb8 : 0xeece83, pos.x, pos.y + 2.13, pos.z, .14, .17, 1, -cameraPitch,frame.yaw);
  } else {
    b.put('triangle', 'marker', 0xed9a78, pos.x, pos.y + h + .08, pos.z, tank ? .34 : .18, tank ? .28 : .15, 1, -cameraPitch,frame.yaw);
  }
  const health = typeof u.hp === 'number' && u.maxHp ? clamp(u.hp / u.maxHp, 0, 1) : 1;
  if (health < .985 && (full || focus || tank) && health > 0) {
    const bw = tank ? 1.42 : .75, y = pos.y + h - .16;
    b.box('always', 0x384743, pos.x, y, pos.z, bw + .055, .088, .055, 0, -cameraPitch);
    b.box('always', color, pos.x - bw * (1 - health) / 2, y + .025, pos.z + .029, bw * health, .052, .04, 0, -cameraPitch);
  }
}

function gun(b, kind, zShift, yShift, firing, detailed, heat = 0) {
  const length = kind === 'mg' ? 1.18 : kind === 'marksman' ? 1.16 : kind === 'smg' ? .73 : .91;
  const k = length / .91, x = -.13, y = 1.22 + yShift;
  const tx = z => z * k + zShift;
  b.box('equip', 0x364243, x, y, tx(.43), .17, .16, .42 * k);
  b.box('equip', kind === 'marksman' ? 0x8c8168 : 0x63706a, x, y - .024, tx(.19), .15, .16, .22 * k);
  b.rod('equip', 0x435052, x, y + .021, tx(.55), x, y + .021, tx(.97), kind === 'mg' ? .092 : .071);
  if(heat>66) b.rod('plain',heat>90?0xff9c53:0xbc6945,x,y+.021,tx(.82),x,y+.021,tx(.94),kind==='mg'?.096:.075);
  if (detailed) {
    b.box('equip', 0x63716a, x, y + .01, tx(.64), .145, .13, .24 * k);
    b.box('equip', 0x4d5958, x, y - .14, tx(.43), .107, kind === 'mg' ? .29 : .22, kind === 'mg' ? .22 : .13, 0, -.19);
    b.box('equip', 0x89958a, x, y + .105, tx(.46), .069, .065, kind === 'marksman' ? .23 : .10);
    if (kind === 'mg') b.rod('equip', 0x6b756d, x - .03, y - .01, tx(.80), x - .14, y - .21, tx(.86), .033);
  }
  if (firing) {
    b.put('jag', 'plain', 0xf8a958, x, y + .02, tx(1.02), .26, .24, .49 * k, .13, 0, .52);
    b.put('jag', 'plain', 0xffeac0, x, y + .02, tx(1.05), .13, .13, .38 * k, 0, 0, -.35);
  }
}

function soldier(b, u, side, t, color, detailed, airborne, noChute, offset, chapter = 1, seated = false) {
  const shop = side === 'merchant', enemy = side === 'enemy', big = u.kind === 'brute';
  const skin = shop ? skins.shop : enemy ? (big ? skins.heavy : skins.rival) : skins[u.skin] || skins.camo;
  const rescue = side==='team' && chapter===5;
  const patterned = !enemy && !rescue && (u.skin==='camo' || u.skin==='shadow');
  const fabric = patterned ? 'uniform' : 'actor';
  const shirt = rescue ? (u.skin==='black'?0x354e64:0x446f8e) : patterned ? (u.skin==='camo'?0xe0decb:0x8b9a97) : skin.shirt;
  const trouser = patterned ? (u.skin==='camo'?0xc2c4ac:0x84948f) : skin.trouser;
  const gunEquipped = !shop && (u.weapon !== null && u.weapon !== 'none' && u.weapon !== 'unarmed' && u.weapon !== 'fists' && u.armed !== false);
  const gait = t * (u.aiming ? 8 : 11.4) + offset;
  const stride = airborne ? (noChute ? .15 : .10) : u.moving ? .176 : .012;
  const walk = Math.sin(gait) * stride;
  const bob = airborne ? Math.sin(t * 7 + offset) * .018 : u.moving ? Math.abs(Math.cos(gait)) * .065 : Math.sin(t * 2.0 + offset) * .009;
  const firing = gunEquipped && !airborne && u.firing && (Math.sin(t * 54 + offset) > -.14);
  const reload = u.reloading > 0 ? .14 + Math.abs(Math.sin(t * 6.3)) * .13 : 0;
  const recoil = firing ? -.075 : 0;
  const face = side === 'enemy' ? 0xbe9b7e : [0xd1ad8a, 0xb99070, 0xd9b595, 0xc69a79][Math.floor(offset * 3) % 4];
  const chest = 1.18 + bob, crown = 1.80 + bob;
  const width = big ? .80 : .65;
  const boots = 0x414a43, straps = 0x4b564b, visor = u.skin === 'visor' ? 0x78b7c4 : 0x586c6a;
  for (const sideSign of [-1, 1]) {
    const x = sideSign * .17, step = sideSign * walk;
    const kneeZ = seated ? .40 : .047 + step * .72 + (airborne ? .07 : 0), footZ = seated ? .45 : step + (airborne ? -.10 : 0);
    const kneeY = seated ? .70 : .46;
    const fy = .14 + (u.moving && !airborne ? Math.max(step, 0) * .35 : 0);
    b.rod(fabric, trouser, x, .85 + bob, -.015, x + sideSign * .018, kneeY-.03 + bob, kneeZ, big ? .29 : .245);
    b.rod(fabric, trouser, x + sideSign * .018, kneeY+.04 + bob, kneeZ, x + sideSign * .027, fy + .025, footZ, .205);
    b.put('softbox','equip', boots, x + sideSign * .024, fy, footZ + .054, .23, .19, .36);
    if (detailed) b.put('ball', 'equip', skin.vest, x, .47 + bob, kneeZ + .064, .20, .21, .15);
  }
  b.put('torso',fabric,shirt,0,chest,0,width,.75,.46,-.045);
  b.put('softbox','actor',rescue?0x345469:skin.vest,0,chest+.018,.053,width*.89,.54,.415,-.035);
  b.box('equip', straps, 0, .88 + bob, .012, width + .015, .12, .44);
  b.put('ball',fabric,shirt,-.32,1.38+bob,0,.28,.255,.30);
  b.put('ball',fabric,shirt,.32,1.38+bob,0,.28,.255,.30);
  if(rescue){
    b.box('actor',0x9acbdb,-.36,1.36+bob,.079,.17,.095,.18);
    b.box('actor',0x9acbdb,.36,1.36+bob,.079,.17,.095,.18);
  }
  if (detailed) {
    for (const x of [-.21, .21]) {
      b.box('actor', skin.patch, x, chest + .20, .265, .072, .30, .045, 0, 0, x > 0 ? -.12 : .12);
      b.box('actor', skin.patch, x, chest - .13, .292, .13, .18, .075);
    }
    b.box('equip', 0x849083, -.16, .87 + bob, .243, .11, .082, .059);
    b.box('actor', color, .382, 1.37 + bob, .015, .053, .13, .21);
    b.box('actor', skin.vest, 0, chest + .012, -.271, .45, .53, .23);
    b.box('actor', skin.patch, 0, chest + .057, -.401, .35, .145, .055);
    b.box('equip', straps, -.15, chest, -.401, .057, .38, .044);
    b.rod('equip', 0x59655b, -.17, chest + .22, -.32, -.19, chest + .53, -.36, .028);
  }
  b.put('cyl', 'actor', face, 0, 1.49 + bob, .015, .25, .19, .24);
  b.put('ball', 'actor', face, 0, 1.68 + bob, .053, .45, .46, .42);
  if(detailed){
    b.put('ball','actor',face,0,1.643+bob,.249,.087,.102,.094);
    b.put('ball','actor',face,0,1.551+bob,.148,.276,.122,.241);
    b.box('actor',0x876c5b,0,1.575+bob,.237,.098,.012,.019);
  }
  if (shop) {
    b.put('ball', 'actor', skin.helm, -.024, crown + .012, .015, .51, .21, .47, .05, .12, -.10);
    b.box('equip', 0xc8c096, .083, crown + .022, .219, .075, .07, .026);
  } else {
    b.put('canopy',patterned?'uniform':'equip',patterned?shirt:skin.helm,0,crown-.095,.012,.54,.48,.53);
    b.put('cyl', 'equip', skin.helm, 0, crown - .105, .012, .52, .092, .51);
    b.box('equip', side === 'enemy' ? 0xa17757 : skin.patch, 0, crown + .10, .00, .099, .045, .30);
    const gogglesRaised = u.skin==='visor' && !u.aiming;
    const lensY = (gogglesRaised?1.861:1.72)+bob, lensZ=gogglesRaised?.218:.25;
    b.put('softbox','equip',0x3b4542,0,lensY,lensZ,.39,.135,.064,gogglesRaised?-.43:0);
    b.put('softbox','glass',visor,0,lensY+.008,lensZ+.031,.33,u.skin==='visor'?.115:.076,.023,gogglesRaised?-.43:0);
    if (detailed) {
      b.put('ball', 'equip', 0x515f58, -.226, 1.706 + bob, .028, .10, .18, .14);
      b.put('ball', 'equip', 0x515f58, .226, 1.706 + bob, .028, .10, .18, .14);
      if (u.role === 'police') b.box('actor', 0xc6ba82, -.143, chest + .16, .292, .078, .080, .021);
      if (u.role === 'swat' || u.skin === 'visor') b.box('equip', 0x526161, 0, crown - .028, .25, .16, .10, .07);
      if (u.role === 'guard' || u.skin === 'camo') b.put('jag', 'actor', skin.patch, .145, crown + .047, -.052, .16, .07, .23, .18, .35);
    }
  }
  if (shop) {
    const salute = clamp((Math.sin(t * 1.6 - .4) + .55) * 1.9, 0, 1);
    b.rod('actor', skin.shirt, -.34, 1.36 + bob, .015, -.43, 1.05 + bob, .03, .18);
    b.rod('actor', face, -.43, 1.05 + bob, .03, -.40, .89 + bob, .13, .145);
    const ey = slide(1.02, 1.38, salute) + bob, ex = slide(.42, .59, salute), ez = slide(.04, .12, salute);
    const hx = slide(.43, .20, salute), hy = slide(.92, 1.77, salute) + bob, hz = slide(.11, .22, salute);
    b.rod('actor', skin.shirt, .34, 1.36 + bob, 0, ex, ey, ez, .19);
    b.rod('actor', face, ex, ey, ez, hx, hy, hz, .14);
    b.put('ball', 'actor', face, hx, hy, hz, .15, .13, .17);
  } else if (gunEquipped && !airborne) {
    const gy = bob - reload;
    b.rod('actor', skin.shirt, -.34, 1.38 + bob, .016, -.40, 1.09 + bob, .13, .19);
    b.rod('actor', skin.shirt, -.40, 1.10 + bob, .13, -.15, 1.16 + gy, .35 + recoil, .155);
    b.rod('actor', skin.shirt, .34, 1.38 + bob, .018, .39, 1.08 + bob, .19, .19);
    b.rod('actor', skin.shirt, .39, 1.08 + bob, .19, -.065, 1.17 + gy, .59 + recoil, .15);
    for (const [x, z] of [[-.15, .35], [-.065, .59]]) b.put('ball', 'equip', boots, x, 1.17 + gy, z + recoil, .15, .15, .16);
    gun(b, u.weapon || 'rifle', recoil, gy, firing, detailed,u.heat);
  } else {
    for (const i of [-1, 1]) {
      const elbowX = i * (airborne ? .56 : .43), elbowY = (airborne ? 1.57 : 1.07) + bob, handY = (airborne ? (noChute ? 1.46 : 1.77) : .98) + bob, handZ = airborne ? .04 : .20 - i * walk;
      b.rod('actor', skin.shirt, i * .34, 1.37 + bob, .008, elbowX, elbowY, i * walk, .18);
      b.rod('actor', skin.shirt, elbowX, elbowY, i * walk, i * (airborne ? .68 : .35), handY, handZ, .14);
      b.put('ball', 'equip', boots, i * (airborne ? .68 : .35), handY, handZ, .15, .15, .15);
    }
  }
}

function civilian(b, u, t, offset, detailed, infected = false) {
  const i = Math.floor(offset * 7) % 5;
  const shirt = infected ? [0x6c9285, 0x81977c, 0x88a28c, 0x6b9392, 0x9baa7e][i] : [0xc99170, 0x81a395, 0xbba772, 0x809bae, 0xb09b9c][i];
  const face = infected ? 0x8fb9a2 : [0xc8a187, 0xd8b89c, 0xb88d71, 0xd1ac8e, 0xbc9679][i];
  const walk = Math.sin(t * (infected ? 6.8 : 9.1) + offset) * (u.moving ? .17 : .015);
  const bob = u.moving ? Math.abs(walk) * .25 : 0;
  for (const j of [-1, 1]) {
    b.rod('actor', infected ? 0x627775 : 0x697b81, j * .15, .88 + bob, 0, j * .17, .22, j * walk, .19);
    b.box('equip', 0x535c55, j * .17, .13, .045 + j * walk, .21, .16, .30);
    b.rod('actor', shirt, j * .29, 1.32 + bob, 0, j * .39, 1.05 + bob, infected ? .24 : -j * walk, .16);
    b.rod('actor', face, j * .39, 1.05 + bob, infected ? .24 : -j * walk, j * .33, (infected ? 1.13 : .90) + bob, infected ? .50 + j * walk : .12 - j * walk, .13);
  }
  b.put('taper', 'actor', shirt, 0, 1.16 + bob, 0, .62, .62, .43);
  b.put('ball', 'actor', face, 0, 1.65 + bob, .04, .43, .49, .41);
  b.put('canopy', 'actor', infected ? 0x6d8371 : [0x6c5a4a, 0x5f5b51, 0x8a7b64, 0x746353, 0x6d5c50][i], 0, 1.71 + bob, .018, .46, .34, .44);
  if (detailed) {
    b.box('actor', infected ? 0xb1be8b : 0xdbd2ab, 0, 1.38 + bob, .196, .20, .11, .065);
    b.rod('actor', infected ? 0x5e8270 : 0x8d7c63, -.21, 1.40 + bob, .176, .17, .89 + bob, .22, .059);
    if (infected) b.put('ball', 'plain', 0xb9e5a7, .11, 1.66 + bob, .222, .061, .055, .025);
  }
}

function drone(b, kind, t, offset) {
  if (kind === 'wisp') {
    const y = 1.16 + Math.sin(t * 3 + offset) * .17;
    b.put('stone', 'equip', 0x748b84, 0, y, 0, .95, .58, .85, .09, t * .75);
    b.put('ball', 'plain', 0x9addc6, 0, y + .01, .36, .34, .22, .20);
    for (let j = 0; j < 3; j++) {
      const a = j * tau / 3 + t * 1.8, x = Math.sin(a) * .61, z = Math.cos(a) * .61;
      b.rod('equip', 0x677d78, 0, y, 0, x, y + .075, z, .10);
      b.put('ring', 'marker', 0xa2ceb3, x, y + .076, z, .48, 1, .48);
    }
  } else {
    b.put('stone', 'actor', 0x84977e, 0, .52, 0, 1.12, .65, 1.16);
    b.put('jag', 'equip', 0xa7ad81, 0, .70, -.04, 1.05, .34, 1.05);
    b.put('ball', 'actor', 0x789c8e, 0, .52, .47, .68, .35, .53);
    for (const side of [-1, 1]) {
      b.put('ball', 'plain', 0xc7e8a3, side * .17, .56, .70, .11, .10, .09);
      for (let j = -1; j <= 1; j++) {
        const step = Math.sin(t * 8 + j * 1.63 + side) * .095;
        b.rod('actor', 0x6e8375, side * .36, .49, j * .27, side * .68, .31, j * .32 + step, .135);
        b.rod('actor', 0x8a9c83, side * .68, .31, j * .32 + step, side * .77, .08, j * .37 + step, .09);
      }
    }
  }
}

function armoredVehicle(b, u, t) {
  for (const s of [-1, 1]) {
    b.box('equip', 0x49564e, s * .84, .39, 0, .44, .63, 2.95);
    for (let j = -2; j <= 2; j++) {
      b.put('cyl', 'equip', 0x77816a, s * 1.067, .40, j * .52, .43, .057, .43, 0, 0, pi / 2);
      b.put('cyl', 'equip', 0x546458, s * 1.104, .40, j * .52, .19, .034, .19, 0, 0, pi / 2);
    }
    b.box('actor', 0x8f987a, s * .83, .81, 0, .54, .13, 3.04);
  }
  b.put('taper', 'actor', 0x838f73, 0, .84, 0, 2.05, .61, 3.10);
  b.box('actor', 0x899579, 0, .88, 0, 1.65, .52, 2.74);
  b.put('cyl', 'equip', 0x64755f, 0, 1.2, -.08, 1.30, .16, 1.36);
  b.put('taper', 'actor', 0x96a080, 0, 1.44, -.10, 1.43, .55, 1.49, 0, .15);
  b.put('cyl', 'equip', 0x73816a, -.16, 1.74, -.23, .51, .08, .50);
  b.rod('equip', 0x73816b, 0, 1.45, .35, 0, 1.48, 2.23, .18);
  b.rod('equip', 0x526357, 0, 1.47, 1.92, 0, 1.48, 2.27, .21);
  b.rod('equip', 0x65755f, .43, 1.60, -.38, .49, 2.15, -.40, .033);
  for (const s of [-1, 1]) b.box('plain', 0xd4ca8b, s * .68, 1.04, 1.38, .18, .10, .08);
  if (u.firing && Math.sin(t * 33) > -.35) b.put('jag', 'plain', 0xffc480, 0, 1.48, 2.48, .45, .42, .80);
}

function parachute(b, pos, color, t) {
  const sway = Math.sin(t * 2.2 + pos.x) * .065;
  b.root(pos.x, pos.y, pos.z, .22, sway * .25, sway);
  const y = 3.95;
  b.put('canopy', 'actor', color, 0, y, 0, 3.07, 1.98, 2.79);
  for (let i = 0; i < 4; i++) b.put('stripe', 'actor', 0xe4dcc0, 0, y + .006, 0, 3.07, 1.98, 2.79, 0, i * pi / 2);
  for (let i = 0; i < 8; i++) {
    const a = i * tau / 8 + .12, x = Math.sin(a), z = Math.cos(a);
    b.rod('equip', 0x676e61, x * .36, 1.48, z * .11, x * 1.49, y - .015, z * 1.36, .032);
  }
}

function airframe(b, state, unit, pose, t, slot = 0, distant = false) {
  const color = state.config?.chapter === 4 ? 0x85999a : 0x76887e;
  const light = state.config?.chapter === 4 ? 0xb2bec0 : 0xa7b0a0;
  b.root(pose.x, pose.y, pose.z, 2.51, .038, Math.sin(t * 1.4) * .031);
  b.put('ball', 'actor', color, 0, 0, 0, 1.83, 1.69, 8.0);
  b.box('actor', color, 0, -.07, -.20, 1.62, 1.12, 4.57);
  b.put('ball', 'actor', light, 0, -.22, 2.64, 1.65, 1.08, 2.25);
  b.put('ball', 'glass', 0x486971, 0, .25, 2.44, 1.51, .79, 1.78);
  b.box('actor', color, 0, .51, 2.93, .085, .29, .56, 0, .49);
  b.put('jag', 'actor', color, 0, .51, .04, 9.3, .35, 2.45);
  b.box('actor', color, 0, .52, .11, 6.98, .18, 1.21);
  for (const side of [-1, 1]) {
    b.box('actor', light, side * 3.18, .59, -.02, 1.19, .08, .25, side * .065);
    b.put('ball', 'actor', color, side * 2.12, .29, .56, .70, .76, 2.12);
    b.rod('equip', 0x586962, side * 2.12, .31, 1.30, side * 2.12, .31, 1.65, .21);
    for (let j = 0; j < 3; j++) {
      const a = j * pi / 3 + t * 37;
      b.box('equip', 0x58615b, side * 2.12, .30, 1.63, .094, 1.60, .065, 0, 0, a);
    }
    b.put('ball', 'plain', side < 0 ? 0xdd9581 : 0x98d3b6, side * 4.40, .52, -.13, .18, .115, .18);
    if (!distant) for (let j = 0; j < 5; j++) b.put('ball', 'glass', 0x4d6c6d, side * .815, .13, -1.54 + j * .58, .12, .27, .27);
  }
  b.put('jag', 'actor', color, 0, .59, -2.77, 3.82, .18, 1.18);
  b.box('actor', color, 0, 1.02, -2.83, .19, 1.83, 1.19, 0, -.26);
  b.box('actor', light, 0, 1.70, -3.02, .21, .17, .87, 0, -.26);
  b.box('equip', 0x52685e, 0, -.52, -2.58, 1.14, .13, 1.28, 0, .23);
  if (!distant) {
    b.sign('air', .105, 1.09, -2.80, .68, .40, pi / 2);
    b.sign('slot' + (slot + 1), -.03, .86, -.75, .58, .49, 0, -pi / 2);
    for (const j of [-1, 1]) b.box('actor', 0x8b9887, j * 1.30, .63, .09, .24, .052, 1.18);
  }
}

function aircraftScene(b, state, focal, t, frame) {
  const pose = flightPose(state, focal), slot = unitSlot(focal, 0);
  if (state.config.chapter === 3 && state.phaseTime>.75) {
    b.root(pose.x,pose.y,pose.z);
    b.put('softbox','metal',0x535f5d,0,-.16,0,3.90,.32,6.0);
    b.put('softbox','glass',0x546d76,0,.39,-3.0,3.15,1.55,1.75);
    b.put('jag','metal',0x83918a,0,-.11,-.46,9,.30,2.1);
    for(const side of [-1,1]){
      b.box('metal',0x7d8985,side*1.92,.63,0,.13,1.4,5.62);
      b.put('softbox','cloth',0x526353,side*1.18,.62,0,.62,.16,4.25);
      for(let row=0;row<5;row++){
        const z=row-2;
        b.box('metal',0x384946,side*1.83,.87,z,.13,1.7,.056);
        b.put('softbox','glass',0x97b4b7,side*1.805,1.19,z+.26,.07,.35,.43);
        b.box('cloth',0x99634b,side*1.47,1.04,z,.07,.65,.32);
      }
      b.box('plain',state.phaseTime>2.35?0x9ee78d:0xf4a471,side*1.78,1.64,2.36,.12,.18,.24);
    }
    for(let i=-5;i<=5;i++)b.box('metal',0x67736d,0,.021,i*.46,3.66,.033,.036);
    b.box('metal',0x68756a,0,-.27,3.05,3.2,.14,1.53,0,.28);
    for(const [i,u] of state.team.entries()){
      const side=i%2?1:-1;
      const at={x:pose.x+side*1.17,y:pose.y,z:pose.z+(i<2?-.94:.95)};
      const number=unitSlot(u,i);
      b.root(at.x,at.y,at.z,-side*pi/2);
      if(!frame.humans.draw(u,'team',at,-side*pi/2,'seated'))soldier(b,u,'team',t,slotColors[number],true,false,false,i,3,true);
      tag(b,u,at,'team',slotColors[number],number,u.id===focal.id,true,frame);
    }
  } else airframe(b,state,focal,pose,t,slot);
  b.root(null);
}

function pickup(b, p, t) {
  b.root(p.x, (p.y || 0) + .02, p.z);
  const color = p.kind === 'snow' ? 0xa3dcf0 : p.kind === 'coin' ? 0xe5c272 : p.kind === 'supply' ? 0xe8be77 : 0x83c6a5;
  b.put('thinring', 'marker', color, 0, .083, 0, .94, 1, .94);
  const lift = .13 + Math.sin(t * 3.2 + p.x) * .037;
  b.root(p.x, (p.y || 0) + lift, p.z, .23 + Math.sin(t * .7 + p.z) * .12);
  if (p.kind === 'snow') {
    for (const [x, y, z] of [[-.15, .13, .04], [.14, .13, .04], [0, .25, -.10]]) b.put('stone', 'actor', 0xe8f4f3, x, y, z, .34, .34, .34);
  } else if (p.kind === 'coin') {
    b.put('cyl', 'equip', 0xd8ad54, 0, .28, 0, .47, .10, .47, .96, t * 1.19);
  } else if (p.kind === 'mg') {
    b.box('equip', 0x526359, 0, .24, 0, .24, .28, .67, .35);
    b.rod('equip', 0x7d8977, .08, .29, .22, .26, .29, .68, .08);
    b.box('actor', 0x9ba57c, -.09, .15, -.32, .24, .21, .22);
  } else {
    const gear = p.kind === 'gear', supply = p.kind === 'supply';
    b.box('actor', gear ? 0x708f76 : supply ? 0xbe9a63 : 0x908b62, 0, .23, 0, .62, gear ? .48 : .38, .45);
    b.box('equip', gear ? 0x4f6b60 : 0x6b765c, 0, .39, 0, .65, .075, .48);
    for (const j of [-1, 1]) b.box('equip', supply ? 0xdfcca1 : 0xb9b88c, j * .18, .235, 0, .064, .43, .475);
    if (supply) b.sign('med', 0, .24, .243, .24, .19);
  }
}

function markObjective(b, state, t, frame, player) {
  const p = player.targetMarker || state.objective?.marker;
  if (!isPosition(p)) return;
  const h = frame.floor(p.x, p.z);
  const isThreat = ['enemy', 'hostile', 'capture', 'clear'].includes(p.kind);
  const color = isThreat ? 0xe4ad7d : 0xf0d58b, pulse = (t * .55) % 1, radius = 2.22 + pulse * .82;
  b.root(p.x, h, p.z);
  b.put('thinring', 'marker', color, 0, .10, 0, 2.16, 1, 2.16);
  b.put('thinring', 'halo', color, 0, .091, 0, radius, 1, radius);
  for (let i = 0; i < 4; i++) {
    const a = i * pi / 2 + pi / 4, x = Math.sin(a) * .84, z = Math.cos(a) * .84;
    b.put('jag', 'marker', color, x, .13, z, .15, .12, .20, 0, a);
  }
  b.put('jag', 'marker', color, 0, 2.84 + Math.sin(t * 3) * .10, 0, .55, .68, .55, 0, t * .64);
  b.rod('halo', color, 0, .22, 0, 0, 2.45, 0, .059);
}

function effects(b, state, visible) {
  b.root(null);
  for (const f of state.effects || []) {
    if (!isPosition(f)) continue;
    if (!visible(f.x, f.z, 6) && !visible(f.tx ?? f.x, f.tz ?? f.z, 6)) continue;
    const portion = clamp(f.maxLife ? f.life / f.maxLife : .7, 0, 1), y = f.y ?? .8;
    if (f.kind === 'shot') {
      const tx = f.tx ?? f.x, tz = f.tz ?? f.z, ty = f.ty ?? y;
      const after = .18 + (1 - portion) * .66, end = Math.min(1, after + .30 + .2 * portion);
      const color = f.team === 'enemy' || f.team === 'hostile' ? 0xf2af8c : 0xffe5aa;
      b.rod('halo', color, f.x, y, f.z, tx, ty, tz, .030);
      b.rod('plain', color, slide(f.x, tx, after), slide(y, ty, after), slide(f.z, tz, after), slide(f.x, tx, end), slide(y, ty, end), slide(f.z, tz, end), .047);
    } else if (f.kind === 'hit' || f.kind === 'down') {
      for (let j = 0; j < 4; j++) {
        const a = j * pi / 2 + f.x * .32, d = (1 - portion) * .54;
        b.put('jag', 'plain', j % 2 ? 0xc8bd91 : 0xe8d49e, f.x + Math.sin(a) * d, y + d * .62, f.z + Math.cos(a) * d, .09, .15, .09, a, a);
      }
    } else if (f.kind === 'rescue' || f.kind === 'pulse' || f.kind === 'drop' || f.kind === 'heal') {
      const r = .46 + (1 - portion) * 2.21;
      b.put('thinring', 'halo', f.kind === 'rescue' || f.kind === 'heal' ? 0x9ed9af : 0xf2d191, f.x, (f.y || 0) + .10, f.z, r, 1, r);
    }
  }
}

function weather(b, state, frame, t) {
  const type = state.weather || 'sun', hazard = state.hazard;
  const { x, z } = frame;
  b.root(null);
  if (type === 'rain' || type === 'snow' || state.config?.chapter === 4) {
    const snow = type === 'snow' || state.config?.chapter === 4, n = frame.low ? 26 : snow ? 58 : 54;
    const w = Math.max(14, frame.halfX * 2.3), d = Math.max(15, frame.halfZ * 2.15);
    const wrap = (val, span) => ((val % span) + span) % span;
    for (let i = 0; i < n; i++) {
      const fy = 9.2 - wrap(i * 1.752 + t * (snow ? .85 : 9.4), 9.2);
      const fx = x + wrap(i * 17.271 + t * (snow ? .22 : .29) + Math.sin(t * .61 + i) * (snow ? .4 : .02) - x, w) - w / 2;
      const fz = z + wrap(i * 23.833 + t * .13 - z, d) - d / 2;
      if (snow) b.put('jag', 'plain', 0xf2f7f1, fx, fy, fz, .071 + (i % 3) * .018, .071, .071, 0, i);
      else b.rod('mist', 0xa4c4c8, fx, fy, fz, fx - .15, fy + .64, fz - .10, .037);
    }
  }
  if (!isPosition(hazard) || !hazard.active) return;
  const r = hazard.radius || 2.7;
  b.root(hazard.x, 0, hazard.z);
  if (hazard.kind === 'tornado' || type === 'tornado') {
    b.put('thinring', 'halo', 0xacb89d, 0, .09, 0, r * 2, 1, r * 2);
    for (let j = 0; j < 10; j++) {
      const y = .27 + j * .51, rad = .21 + j * .125, a = t * (2.1 + j * .027) + j * .81;
      b.put('thinring', 'mist', j % 2 ? 0xa5ac96 : 0xc0c2a4, Math.sin(j * .40 + t) * .31, y, Math.cos(j * .30 + t) * .25, rad * 2.65, 1, rad * 2.1, .09, a, .12);
      for (let k = 0; k < 2; k++) b.put('jag', 'halo', 0x9fa589, Math.sin(a + k * pi) * rad, y, Math.cos(a + k * pi) * rad, .35, .13, .59, .13, a);
    }
  } else if (hazard.kind === 'quake' || type === 'quake') {
    for (let i = 0; i < 7; i++) {
      const a = i * 2.37, dx = Math.sin(a), dz = Math.cos(a), n = .7 + (i % 3) * .18;
      b.rod('soil', 0x80795e, dx * .35, .083, dz * .35, dx * r * .52 + .17, .083, dz * r * .52, .067);
      b.rod('soil', 0x80795e, dx * r * .52 + .17, .083, dz * r * .52, dx * r * n, .083, dz * r * n + .18, .059);
    }
    const ring = (.75 + (t * .54 % 1) * .36) * r * 2;
    b.put('thinring', 'halo', 0xd3b78c, 0, .097, 0, ring, 1, ring);
  }
}

export function drawActors(b, state, playerId, frame) {
  const local = viewedPlayer(state, playerId), t = state.time || 0, drop = state.phase === 'drop', noChute = state.config?.chapter === 5;
  const visible = (x, z, margin = 2.8) => Math.abs(x - frame.x) <= frame.halfX + margin && Math.abs(z - frame.z) <= frame.halfZ + margin;
  b.begin();
  if (state.phase === 'plane') {
    aircraftScene(b, state, local, t, frame);
    b.finish();
    return;
  }
  markObjective(b, state, t, frame, local);
  const shop = state.world?.shop;
  if (isPosition(shop) && visible(shop.x, shop.z)) {
    const sy = frame.floor(shop.x, shop.z);
    groundMark(b, shop.x, sy, shop.z, 1.10, 0xaace9d);
    b.root(shop.x, sy + .04, shop.z, .55);
    const merchant={id:'vendor',role:'guard',hp:100,weapon:'none'};
    if(!frame.humans.draw(merchant,'merchant',{x:shop.x,z:shop.z,y:sy},.55))soldier(b,merchant,'merchant',t,0xd2bf84,true,false,false,1);
  }
  for (const p of state.pickups || []) if (!p.taken && isPosition(p) && visible(p.x, p.z)) pickup(b, p, t);
  const team = state.team || [];
  for (let i = 0; i < team.length; i++) {
    const u = team[i], focused = u.id === local.id;
    if (!isPosition(u)) continue;
    const pos = drop ? flightPose(state, u) : { x: u.x, y: u.y || 0, z: u.z };
    if (!focused && !visible(pos.x, pos.z)) continue;
    const slot = unitSlot(u, i), color = slotColors[slot];
    if(!drop){b.root(null);b.put('groundCard','contact',0x161817,pos.x,pos.y+.063,pos.z,.81,1,.66,0,u.angle||0);}
    if(u.hp<=0){
      groundMark(b,pos.x,pos.y,pos.z,1.26,0xffb76d,focused);
      b.root(pos.x,pos.y+.28,pos.z,u.angle||0,Math.PI*.43);
      if(!frame.humans.draw(u,'team',pos,u.angle))soldier(b,{...u,firing:false,moving:false,weapon:'none'},'team',t,color,false,false,false,i,state.config.chapter);
      b.root(null);b.sign('med',pos.x,pos.y+1.45,pos.z,.48,.43,0,-frame.pitch);
      continue;
    }
    if(frame.tactical)groundMark(b, pos.x, drop ? frame.floor(pos.x, pos.z) : pos.y, pos.z, focused ? 1.60 : 1.22, color, focused);
    b.root(pos.x, pos.y + .03, pos.z, u.angle || 0, drop && noChute ? -.25 : 0);
    if(!frame.humans.draw(u,'team',pos,u.angle,drop?(noChute?'fall':'chute'):'ground'))soldier(b, u, 'team', t, color, true, drop, noChute, idOffset(u, i),state.config.chapter);
    if (drop && !noChute) parachute(b, pos, color, t);
    tag(b, u, pos, 'team', color, slot, focused, true, frame);
  }
  for (const [i, u] of (state.enemies || []).entries()) {
    if (!isPosition(u) || u.hp <= 0 || !visible(u.x, u.z, 3.5)) continue;
    const offset = idOffset(u, i), near = Math.hypot(u.x - local.x, u.z - local.z) < (frame.low ? 8.5 : 15.5);
    const pos = { x: u.x, y: u.y || 0, z: u.z };
    b.root(null);b.put('groundCard','contact',0x191b19,pos.x,pos.y+.061,pos.z,u.kind==='tank'?2.6:.78,1,u.kind==='tank'?2.0:.65,0,u.angle||0);
    if(frame.tactical)groundMark(b, pos.x, pos.y, pos.z, u.kind === 'tank' ? 2.98 : 1.04, 0xcf8d71);
    b.root(pos.x, pos.y + .025, pos.z, u.angle || 0);
    if (u.kind === 'tank') armoredVehicle(b, u, t);
    else if (u.kind === 'crawler' || u.kind === 'wisp') drone(b, u.kind, t, offset);
    else if(!frame.humans.draw(u,'enemy',pos,u.angle)){
      if(u.kind==='shambler')civilian(b,u,t,offset,near,true);
      else soldier(b,u,'enemy',t,0xd4916d,near,false,false,offset);
    }
    tag(b, u, pos, 'enemy', 0xe8a581, 0, false, near, frame);
  }
  for (const [i, u] of (state.civilians || []).entries()) {
    if (!isPosition(u) || u.status === 'dead' || u.status === 'safe' || u.hp <= 0 || !visible(u.x, u.z)) continue;
    const pos = { x: u.x, y: u.y || 0, z: u.z };
    const near = Math.hypot(u.x - local.x, u.z - local.z) < (frame.low ? 7 : 14);
    b.root(null);b.put('groundCard','contact',0x1a1b19,pos.x,pos.y+.061,pos.z,.68,1,.53,0,u.angle||0);
    if(frame.tactical)groundMark(b, pos.x, pos.y, pos.z, 1.06, 0xb7cfa5);
    b.root(pos.x, pos.y + .025, pos.z, u.angle || 0);
    if(!frame.humans.draw(u,'civil',pos,u.angle))civilian(b, u, t, idOffset(u, i), near);
    tag(b, u, pos, 'civil', 0xabcfaa, 0, false, near, frame);
  }
  effects(b, state, visible);
  weather(b, state, frame, t);
  b.finish();
}
