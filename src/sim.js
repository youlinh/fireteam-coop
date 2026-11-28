import {createWorld, mixSeed, groundAt, canStand, openPoint, visible, nextWaypoint} from './world.js';

export const WEAPONS = {
  none: {name:'空手', clip:0, stock:0, damage:0, rate:1, range:0, heat:0, kick:0, reload:0},
  rifle: {name:'巡护步枪', clip:26, stock:156, damage:21, rate:.18, range:27, heat:4.8, kick:.18, reload:1.65},
  smg: {name:'轻型冲锋枪', clip:32, stock:160, damage:15, rate:.115, range:21, heat:4.4, kick:.14, reload:1.3},
  marksman: {name:'精确步枪', clip:12, stock:84, damage:39, rate:.43, range:35, heat:7, kick:.32, reload:1.9},
  mg: {name:'雪狼重机枪', clip:64, stock:192, damage:19, rate:.105, range:28, heat:6.9, kick:.29, reload:2.45}
};

export const SHOP_ITEMS = [
  {id:'ammo',name:'弹药补给',price:6,description:'补充两匣备用弹药'},
  {id:'light',name:'轻型装备包',price:14,description:'换装冲锋枪并补满弹药'},
  {id:'armor',name:'护甲维修',price:12,description:'恢复生命并获得临时护甲'},
  {id:'heavy',name:'重型装备包',price:26,description:'换装重机枪并补满弹药'},
  {id:'snow',name:'便携冰球',price:4,description:'增加三枚可用于降温的冰球'},
  {id:'beacon',name:'星核支援弹',price:48,description:'呼叫虚构核弹光波，清扫目标附近的敌群'}
];

const ROLES = ['police','swat','guard'], SKINS = ['camo','shadow','black','visor'];
const NAMES = ['星野','阿澈','小满','北辰','飞羽','云山','木槿','知夏','松子','海星','青禾','晓川','岩松','青鸥','南风','星河'];
const ENEMY_NAMES = {raider:'入侵步兵',scout:'游击哨兵',brute:'岩甲兽',crawler:'跳跳兽',shambler:'迷雾行者',wisp:'浮光虫',tank:'装甲巡游车'};
const ENEMY = {
  raider:{hp:48,speed:2.45,reach:13,damage:7,interval:1.3,r:.44},
  scout:{hp:36,speed:3.15,reach:11,damage:5.5,interval:1.02,r:.39},
  brute:{hp:84,speed:2.1,reach:1.95,damage:11,interval:1.4,r:.66},
  crawler:{hp:27,speed:3.95,reach:1.2,damage:5.5,interval:.93,r:.34},
  shambler:{hp:52,speed:2.55,reach:1.5,damage:7.5,interval:1.12,r:.47},
  wisp:{hp:24,speed:3.5,reach:5.8,damage:5,interval:1.17,r:.35},
  tank:{hp:148,speed:1.68,reach:16,damage:13,interval:2.2,r:.88}
};
const TAU = Math.PI * 2, NO_INPUT = Object.freeze({});
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const integer = (v, def, lo, hi) => Math.round(clamp(Number.isFinite(+v) ? +v : def, lo, hi));
const dist2 = (a,b) => (a.x - b.x) ** 2 + (a.z - b.z) ** 2;
const living = u => u.hp > 0;
const waiting = u => u.status === 'waiting';
const offset = (p,x,z) => ({x:p.x + x,z:p.z + z});
const aimAngle = (a,b) => Math.atan2(b.x - a.x,b.z - a.z);
const walks = new WeakMap();

function random(state) {
  state.rng = (Math.imul(state.rng, 1664525) + 1013904223) >>> 0;
  return state.rng / 4294967296;
}
function event(s, text) { s.event = {id:s.event.id + 1,text}; }
function effect(s,kind,from,to = from,life = .35,team = '') {
  if (s.effects.length >= 72) s.effects.shift();
  s.effects.push({id:++s.serial,kind,x:from.x,z:from.z,y:from.y ?? 0,
    tx:to.x,tz:to.z,ty:to.y ?? 0,life,maxLife:life,team});
}
function nearest(units, from, predicate = () => true) {
  let selected = null, best = Infinity;
  for (const unit of units) {
    if (!predicate(unit)) continue;
    const d = dist2(unit,from);
    if (d < best) { selected = unit; best = d; }
  }
  return selected;
}
function normalize(config) {
  const chapter = integer(config.chapter,1,1,5);
  return {chapter,stage:integer(config.stage,1,1,28+chapter),difficulty:integer(config.difficulty,0,0,19),
    weather:['auto','sun','rain','tornado','quake'].includes(config.weather) ? config.weather : 'auto',
    squadSize:integer(config.squadSize,4,1,12),seed:Number.isFinite(+config.seed) ? Number(config.seed) >>> 0 : 1,
    mode:config.mode === 'free' ? 'free' : 'campaign',
    task:['auto','rescue','search','escort','clear'].includes(config.task) ? config.task : 'auto'};
}
function arm(u, weapon) {
  u.weapon = weapon; u.ammo = WEAPONS[weapon].clip; u.reserve = WEAPONS[weapon].stock;
  u.reloading = 0; u.heat = 0; u.overheated = false; u.recoil = 0;
}
function makeAlly(s, human, slot, p, reinforcement = false) {
  const chosen = human || {}, cfg = s.config;
  const role = ROLES.includes(chosen.role) ? chosen.role : ROLES[slot % ROLES.length];
  const skin = SKINS.includes(chosen.skin) ? chosen.skin : SKINS[slot % SKINS.length];
  const requestWeapon = ['rifle','smg','marksman','mg'].includes(chosen.weapon) ? chosen.weapon : ['rifle','smg','rifle','marksman'][slot % 4];
  const armorRank = integer(chosen.armorRank,0,0,30), weaponRank = integer(chosen.weaponRank,0,0,30);
  const level=integer(chosen.level,1,1,99), experienceHp=Math.min(level-1,24)*2+Math.max(0,level-25);
  const maxHp = Math.round((role === 'guard' ? 118 : role === 'swat' ? 111 : 105) * (1 + armorRank * .023))+experienceHp;
  const u = {id:human ? String(chosen.id) : `bot-${slot+1}`,name:human ? String(chosen.name || '队员').slice(0,24) : NAMES[slot % NAMES.length],
    slot,kind:'ally',human:!!human,role,skin,level,weaponRank,armorRank,loadout:requestWeapon,
    x:p.x,z:p.z,y:groundAt(s.world,p.x,p.z),dropX:p.x,dropZ:p.z,planeNo:1,angle:Math.PI,
    hp:maxHp,maxHp,stamina:100,heat:0,snow:0,coins:cfg.chapter === 3 ? 24 : 18,shield:0,
    moving:false,firing:false,aiming:false,sprinting:false,reloading:0,cadence:0,flash:0,recoil:0,heatDelay:0,
    hitFlash:0,lastHurt:-8,downTime:0,revive:0,reviving:'',nearShop:false,interaction:'',interactionKind:'',
    salute:0,spawnShield:2.2,reinforcement,thinkIn:0,chillCd:0,aiTarget:'',aiGoal:null};
  arm(u, cfg.chapter === 3 && !reinforcement ? 'none' : requestWeapon);
  return u;
}

function addPickup(s, kind, at, extra = {}) {
  const p = openPoint(s.world,at.x,at.z,.42,true);
  const item = {id:`p-${++s.serial}`,kind,...p,y:groundAt(s.world,p.x,p.z),taken:false,respawnIn:0,...extra};
  s.pickups.push(item); return item;
}
function addCivilian(s, at, n) {
  const p = openPoint(s.world,at.x,at.z,.4,true);
  const hp = s.config.chapter === 5 ? 16 + n % 7 : 48;
  s.civilians.push({id:`c-${n+1}`,name:`幸存者 ${n+1}`,kind:'civilian',...p,y:groundAt(s.world,p.x,p.z),
    angle:n * 2.4,hp,maxHp:hp,status:'waiting',leader:'',moving:false,slot:n,hitFlash:0});
}
function waveSize(s,wave) {
  const {chapter,stage,difficulty} = s.config, extra = Math.floor((stage-1) / 7) + Math.floor(difficulty / 5);
  if (chapter === 5) return 6 + extra + Math.floor((s.mission.initialCount - 1) / 4) + wave;
  if (chapter === 4) return 4 + extra + Math.floor(wave / 2);
  if (chapter === 3) return 3 + extra + wave;
  return 3 + extra + Math.floor(wave / 2);
}
function populate(s) {
  const {chapter, stage} = s.config, w = s.world, type = s.mission.type;
  if (chapter === 1 && (type === 'escort' || type === 'rescue')) {
    const n = (type === 'escort' ? 2 : 3) + Math.floor((stage-1) / 11);
    const meeting = w.sites.find(p => dist2(p,w.safe) >= 150) || w.sites[0];
    for (let i = 0; i < n; i++) {
      const p = type === 'escort' ? offset(meeting,Math.cos(i * 2.4) * 1.3,Math.sin(i * 2.4) * 1.3) : w.sites[i];
      addCivilian(s,p,i);
    }
  }
  if (type === 'search') {
    const n = 3 + Math.floor((stage-1) / 10);
    for (let i = 0; i < n; i++) addPickup(s,'supply',w.sites[i]);
    s.mission.required = n;
  }
  if (chapter === 3) {
    for (const u of s.team) {
      const p = offset(u, u.x < 0 ? 1.8 : -1.8, u.z < 0 ? 2.2 : -2.2);
      addPickup(s,'gear',p,{owner:u.id,weapon:u.loadout});
    }
    const n = type === 'tornado' ? 4 + Math.floor((stage-1) / 10) : 2 + Math.floor((stage-1) / 13);
    for (let i=0; i<n; i++) addCivilian(s,w.sites[i],i);
  }
  if (chapter === 4) {
    addPickup(s,'mg',offset(w.spawn,2.5,-3.3));
    for (const p of [offset(w.spawn,-2.4,-4.1),w.sites[1],w.sites[2],w.sites[3]]) addPickup(s,'snow',p,{renew:14});
    addPickup(s,'mg',w.sites[4]);
  }
  if (chapter === 5) {
    for(const depot of w.depots) {
      depot.weapons.forEach((weapon,i)=>addPickup(s,'gear',offset(depot,i*1.25,0),{weapon,depot:depot.name}));
    }
    const n = 80 + Math.floor((stage-1)/3);
    for (let i=0; i<n; i++) {
      const camp = w.camps[i % w.camps.length], j = Math.floor(i / w.camps.length);
      const a = j * 2.39996 + i % w.camps.length, r = .75 + Math.sqrt(j + .4) * .93;
      addCivilian(s,offset(camp,Math.sin(a)*r,Math.cos(a)*r),i);
    }
  }
  if (s.civilians.length) s.mission.required = s.civilians.length;
  addPickup(s,'ammo',offset(w.shop,2.4,-1.7),{renew:24});
  addPickup(s,'ammo',w.sites[w.sites.length-2],{renew:24});
  addPickup(s,'coin',offset(w.rally,2,1),{amount:8});
  s.mission.plannedKills = 0;
  for (let i=1;i<=s.waveCount;i++) s.mission.plannedKills += waveSize(s,i);
}

export function createGame(inputConfig = {}, humans = []) {
  const config = normalize(inputConfig), {chapter,stage} = config;
  const roster = Array.isArray(humans) ? humans.filter(u => u && u.id !== undefined && u.id !== null) : [];
  const humanTeam = roster.length ? roster : [{id:'p1',name:'你',role:'police',skin:'camo',weapon:'rifle'}];
  const count = chapter === 5 ? Math.min(12,Math.max(config.squadSize,humanTeam.length)) : 4;
  const world = createWorld(config);
  const autoWeather = chapter === 3 ? ['sun','rain','tornado','quake'][mixSeed(world.seed,31469)%4] : 'sun';
  const weather = chapter===4 ? 'snow' : config.weather === 'auto' ? autoWeather : config.weather;
  const type = chapter === 1 ? (config.task !== 'auto' ? config.task : ['rescue','search','escort','clear'][(stage-1)%4]) :
    chapter === 2 ? (stage===30 || stage%7===3 ? 'infiltrate' : stage%5===0 ? 'pursuit' : stage%4===2 ? 'castle' : 'clear') :
    chapter === 3 ? (weather === 'tornado' ? 'tornado' : 'rally') : chapter === 4 ? 'snow' : 'outbreak';
  const waveCount = type === 'tornado' ? 0 : chapter === 5 ? 3 + Math.floor((stage-1)/9) + (config.difficulty >= 15 ? 1 : 0) :
    1 + Number(chapter === 2 || chapter === 4 || type === 'clear') + Math.floor((stage-1) / 13);
  const s = {config,world,phase:'plane',phaseTime:0,time:0,weather,
    phaseDurations:{plane:chapter === 3 ? 3.2 : chapter === 5 ? 1.9 : 2.4,drop:chapter === 3 ? 2.3 : chapter === 5 ? 1 : 1.8},
    team:[],enemies:[],civilians:[],pickups:[],effects:[],event:{id:1,text:chapter === 5 ? '运输机进场，即将低空投送' : '运输机进场，准备出发'},
    stats:{kills:0,captured:0,rescued:0,dead:0,coins:0,shots:0,hits:0},reward:{coins:0,xp:0},reinforced:false,supported:false,
    wave:0,waveCount,rng:mixSeed(world.seed,1759),serial:0,shopOpen:false,
    hazard:{kind:weather,active:false,x:0,z:0,radius:weather === 'tornado' ? 4.4 : 7},
    mission:{type,required:0,supplies:0,raised:false,breached:false,rallied:false,initialCount:count,
      nextWaveAt:-1,plannedKills:0,wavesComplete:waveCount===0,weatherAt:8,objectiveIn:0,lastCivilNotice:0},
    objective:{title:'乘机前往任务区',detail:'即将抵达',current:0,total:1,marker:null}};
  const planes = [1,2,3,4];
  for (let i=3;i>0;i--) { const j = Math.floor(random(s)*(i+1)); [planes[i],planes[j]]=[planes[j],planes[i]]; }
  for (let i=0;i<count;i++) {
    const spread = i ? offset(world.spawn,Math.sin(i*2.4)*(1.6+Math.floor(i/5)),Math.cos(i*2.4)*(1.6+Math.floor(i/5))) : world.spawn;
    const landing = chapter === 3 ? world.dropSites[planes[i]-1] : spread;
    const p = openPoint(world,landing.x,landing.z,.6,true), u = makeAlly(s,humanTeam[i],i,p);
    u.planeNo = chapter === 3 ? planes[i] : i+1; s.team.push(u);
  }
  populate(s); updateObjective(s);
  if(chapter===5) for(const u of s.team.filter(t=>!t.human)) {
    const depot=nearest(world.depots,u);
    arm(u,depot.weapons[Math.floor(random(s)*depot.weapons.length)]);
    u.depot=depot.name;
  }
  return s;
}

function chooseEnemyKind(s, index) {
  if (s.config.chapter === 5) {
    const base = ['crawler','shambler','wisp','raider','brute','scout'];
    return index === 6 && s.wave === s.waveCount ? 'tank' : base[(index+s.wave-1)%base.length];
  }
  if (s.config.chapter === 2 && s.wave === s.waveCount && index === 0 && s.config.stage >= 3) return 'tank';
  return (index + s.wave + s.config.stage) % 3 === 0 ? 'scout' : 'raider';
}
function spawnWave(s) {
  s.wave++; s.mission.nextWaveAt = -1;
  const w = s.world, n = waveSize(s,s.wave), chapter = s.config.chapter;
  const sites = w.sites.filter(p => dist2(p,w.spawn) > 150 && (chapter!==2 ||
    w.forts.every(f=>Math.abs(p.x-f.x)>f.w/2+4.5 || Math.abs(p.z-f.z)>f.d/2+4.5)));
  for (let i=0; i<n; i++) {
    const fugitive=chapter===2 && s.wave===1 && i===0 && ['pursuit','infiltrate'].includes(s.mission.type);
    const kind = fugitive?'scout':chooseEnemyKind(s,i), spec = ENEMY[kind];
    let site;
    if (fugitive) site = {x:6.8,z:8.8};
    else if (chapter === 5) site = w.camps[(i+s.wave-1)%w.camps.length];
    else if (chapter === 2 && s.mission.type === 'infiltrate' && i < 2) site = offset(w.forts[1].entrance,0,4.8);
    else site = sites[(i + s.wave * 2 + s.config.stage) % sites.length] || w.target;
    const angle = random(s)*TAU, radius = chapter === 5 ? 5.3 + random(s)*3 : 1.3 + random(s)*2.5;
    const p = openPoint(w,site.x + Math.sin(angle)*radius,site.z+Math.cos(angle)*radius, spec.r + .12,true);
    const maxHp = Math.round(spec.hp*(.82 + s.config.difficulty*.067 + (s.config.stage-1)*.006));
    s.enemies.push({id:`e-${++s.serial}`,kind,name:ENEMY_NAMES[kind],...p,y:groundAt(w,p.x,p.z),angle,
      hp:maxHp,maxHp,human:false,slot:i,homeX:p.x,homeZ:p.z,homeAngle:angle,targetId:'',targetSide:'',fugitive,surrendered:false,
      hunter:chapter===5 && i%4!==3,thinkIn:random(s)*.45,cadence:.8+random(s)*1.3,flash:0,firing:false,moving:false,
      hitFlash:0,aggro:0,corpse:0,patrol:0,strafe:random(s)<.5?-1:1});
    effect(s,'drop',p,p,.7,'enemy');
  }
  event(s,`第 ${s.wave}/${s.waveCount} 批敌方抵达，共 ${n} 个目标`);
}
function reinforcements(s) {
  s.reinforced = true;
  for (let i=0;i<4;i++) {
    const depot=s.world.depots[i];
    const u = makeAlly(s,null,s.team.length,depot,true);
    arm(u,depot.weapons[Math.floor(random(s)*depot.weapons.length)]);
    u.depot=depot.name;u.planeNo=u.slot+1;s.team.push(u);effect(s,'drop',u,u,.9,'ally');
  }
  event(s,s.mission.initialCount===12?'满编十二人已就位，四名援兵抵达':'四名援兵已抵达着陆区');
}
function finish(s,won,text) {
  if (s.phase === 'won' || s.phase === 'lost') return;
  s.phase = won ? 'won' : 'lost'; s.phaseTime = 0; s.resultReason = text;
  s.reward = won ? {coins:12 + s.config.chapter*4 + s.config.stage + s.stats.coins,
    xp:30 + s.config.chapter*12 + s.config.stage*3 + s.stats.kills*2 + s.stats.rescued*3} : {coins:0,xp:0};
  for (const u of s.team) { u.firing=false; u.moving=false; u.sprinting=false; }
  event(s,text); updateObjective(s);
}

function move(s, unit, dx, dz, distance, radius = .43) {
  const norm = Math.hypot(dx,dz);
  if (norm < .001 || distance <= 0) return false;
  const ox = unit.x, oz = unit.z, stride = distance/norm;
  const good = (x,z) => canStand(s.world,x,z,radius) && Math.abs(groundAt(s.world,x,z)-unit.y) <= .53;
  const xx = ox + dx*stride, zz = oz + dz*stride;
  if (good(xx,zz)) { unit.x=xx; unit.z=zz; }
  else if (good(xx,oz)) unit.x=xx;
  else if (good(ox,zz)) unit.z=zz;
  unit.y=groundAt(s.world,unit.x,unit.z);
  return Math.abs(unit.x-ox) + Math.abs(unit.z-oz) > .001;
}
function travel(s,u,target,speed,dt,stop=.42,radius=.43) {
  if (!target || dist2(u,target) <= stop*stop) return false;
  let path = walks.get(u);
  if (!path || path.until < s.time || dist2(path.target,target)>2.2**2 || dist2(u,path.point) < .49**2) {
    path = {point:nextWaypoint(s.world,u,target,radius),target:{x:target.x,z:target.z},until:s.time+.65}; walks.set(u,path);
  }
  const dx=path.point.x-u.x,dz=path.point.z-u.z,d=Math.hypot(dx,dz);
  if (d<.025) return false;
  const moved = move(s,u,dx,dz,Math.min(speed*dt,d),radius);
  if (!moved) path.until=0;
  if (moved) u.angle = Math.atan2(dx,dz);
  return moved;
}
function canSee(s,a,b) {
  return visible(s.world,a.x,a.z,a.y + (a.kind==='tank'?1.85:1.32),b.x,b.z,b.y + (b.kind==='crawler'?.6:1.08));
}
function targetInArc(s,from,range,dx,dz,cone = Math.PI) {
  let chosen=null,score=Infinity;
  const minDot=Math.cos(cone),r2=range*range;
  for (const e of s.enemies) {
    if (!living(e) || e.surrendered) continue;
    const ex=e.x-from.x,ez=e.z-from.z,d2=ex*ex+ez*ez;
    if (d2>r2 || d2 < .000001) continue;
    const d=Math.sqrt(d2),dot=clamp((ex*dx+ez*dz)/d,-1,1);
    if (cone < Math.PI && dot < minDot) continue;
    const cost=cone>=Math.PI ? d : Math.acos(dot)*18+d*.26;
    if (cost>=score || !canSee(s,from,e)) continue;
    chosen=e;score=cost;
  }
  return chosen;
}
function hurtEnemy(s,e,amount,from) {
  if (e.hp <= 0) return;
  if(e.fugitive) {
    if(e.surrendered)return;
    e.hp=Math.max(1,e.hp-amount);e.hitFlash=.2;
    if(e.hp<=e.maxHp*.55) {e.surrendered=true;e.moving=false;event(s,'逃敌已经投降，靠近后按互动完成抓捕');}
    return;
  }
  e.hp=Math.max(0,e.hp-amount);e.hitFlash=.2;e.aggro=8;
  effect(s,'hit',{...e,y:e.y+.85},undefined,.21,'enemy');
  if (e.hp > 0) return;
  e.corpse=1.4;e.firing=false;e.moving=false;s.stats.kills++;
  const reward = e.kind==='tank' ? 8 : e.kind==='brute' ? 4 : 2;
  s.stats.coins+=reward;
  for (const u of s.team) u.coins+=reward;
  if (from) from.kills=(from.kills||0)+1;
  if (s.stats.kills%4===0) addPickup(s,'ammo',e);
  else if (s.stats.kills%3===0) addPickup(s,'coin',e,{amount:4});
  effect(s,'down',e,e,.65,'enemy');
}
function hurtAlly(s,u,amount) {
  if (u.hp<=0 || u.spawnShield>0) return;
  const absorbed=Math.min(u.shield,amount*.65);u.shield-=absorbed;
  u.hp=Math.max(0,u.hp-(amount-absorbed)*(1-u.armorRank*.014));
  u.hitFlash=.26;u.lastHurt=s.time;
  if (u.hp>0) return;
  u.downTime=0;u.reloading=0;u.firing=false;u.moving=false;u.reviving='';
  effect(s,'down',u,u,.7,'ally');event(s,`${u.name} 等待队友救援`);
}
function hurtCivilian(s,c,amount) {
  if (c.status==='safe' || c.status==='dead') return;
  c.hp=Math.max(0,c.hp-amount);c.hitFlash=.3;
  if (c.hp>0) return;
  c.status='dead';c.moving=false;s.stats.dead++;
  effect(s,'down',c,c,.65,'civilian');
  if (s.config.chapter===5) {
    if (s.stats.dead>70) finish(s,false,'平民损失达到 71 人，守护行动结束');
    else if (s.stats.dead===1 || s.stats.dead%10===0 || s.stats.dead>=68) event(s,`平民损失 ${s.stats.dead}/70，聚居点需要支援`);
  } else finish(s,false,'有受保护人员失去联系，救援行动结束');
}

function reloadWeapon(s,u,announce) {
  const gun=WEAPONS[u.weapon];
  if (u.weapon==='none' || u.reloading>0 || u.ammo>=gun.clip) return false;
  if (u.reserve<=0) {
    if (announce) event(s,'备用弹药用尽，可拾取蓝色弹药箱或前往补给商人');
    return false;
  }
  u.reloading=gun.reload;return true;
}
function coolWeapon(s,u,announce) {
  if (u.snow<=0) { if (announce) event(s,s.config.chapter===4 ? '在雪地按互动可捏制雪球' : '停火片刻，武器会自然散热'); return; }
  if (u.heat<1 && !u.overheated) { if(announce) event(s,'武器温度正常'); return; }
  u.snow--;u.heat=Math.max(0,u.heat-58);u.recoil*=.35;
  if (u.heat<62) u.overheated=false;
  effect(s,'pulse',u,u,.48,'ice');if(announce) event(s,`已用冰球降温，当前热量 ${Math.round(u.heat)}%`);
}
function bulletEnd(s,from,to) {
  if (visible(s.world,from.x,from.z,from.y,to.x,to.z,to.y)) return to;
  let low=0,high=1;
  for (let i=0;i<7;i++) {
    const mid=(low+high)/2;
    if (visible(s.world,from.x,from.z,from.y,from.x+(to.x-from.x)*mid,from.z+(to.z-from.z)*mid,from.y+(to.y-from.y)*mid)) low=mid;
    else high=mid;
  }
  return {x:from.x+(to.x-from.x)*low,z:from.z+(to.z-from.z)*low,y:from.y+(to.y-from.y)*low};
}
function shoot(s,u,preferred) {
  if (u.cadence>0 || u.reloading>0 || u.overheated || u.weapon==='none' || u.hp<=0) return;
  if (u.ammo<=0) { reloadWeapon(s,u,false); return; }
  const gun=WEAPONS[u.weapon];
  u.ammo--;u.flash=.115;u.firing=true;u.heatDelay=.3;
  u.cadence=gun.rate*(u.human ? 1 : 2.65 + random(s)*.75);
  const spread=(.012+u.recoil*.028+(u.moving?.018:0)+(u.stamina<20?.025:0))*(u.aiming?.39:1)*(s.weather==='rain'?1.18:1);
  const dir=(preferred ? aimAngle(u,preferred) : u.angle)+(random(s)*2-1)*spread;
  u.angle=preferred ? aimAngle(u,preferred) : u.angle;
  const dx=Math.sin(dir),dz=Math.cos(dir),range=gun.range*(s.weather==='rain'?.86:1);
  let closest=range,hit=null;
  for (const e of s.enemies) {
    if (!living(e) || e.surrendered) continue;
    const ex=e.x-u.x,ez=e.z-u.z,along=ex*dx+ez*dz;
    if (along<-.1 || along>closest) continue;
    const width=ENEMY[e.kind].r+.13+along*(u.aiming?.006:.003);
    if (Math.abs(ex*dz-ez*dx)>width || !canSee(s,u,e)) continue;
    closest=Math.max(.05,along);hit=e;
  }
  const from={x:u.x,y:u.y+1.30,z:u.z};
  const to=hit ? {x:hit.x,z:hit.z,y:hit.y+(hit.kind==='crawler'?.6:1.06)} : bulletEnd(s,from,{x:u.x+dx*range,z:u.z+dz*range,y:from.y});
  effect(s,'shot',from,to,.12,'ally');s.stats.shots++;
  if (hit) {
    s.stats.hits++;
    hurtEnemy(s,hit,gun.damage*(1+u.weaponRank*.025)*(u.human?1:.52)*(.97+random(s)*.1),u);
  }
  u.heat=Math.min(100,u.heat+gun.heat*(s.config.chapter===4?1.19:.74)*(u.human?1:.82));
  u.recoil=Math.min(2.6,u.recoil+gun.kick*(u.aiming?.57:1));
  if(u.heat>=99.99) {
    u.overheated=true;
    if(u.human) event(s,`${u.name}的${gun.name}过热，${s.config.chapter===4?'可用雪球立即降温':'停火片刻可自然散热'}`);
  }
  if(!u.ammo && !u.overheated) reloadWeapon(s,u,false);
}
function updateAllyVitals(s,u,dt) {
  u.flash=Math.max(0,u.flash-dt);u.firing=u.flash>0;u.moving=false;u.sprinting=false;
  u.hitFlash=Math.max(0,u.hitFlash-dt);u.cadence=Math.max(0,u.cadence-dt);u.chillCd=Math.max(0,u.chillCd-dt);
  u.spawnShield=Math.max(0,u.spawnShield-dt);u.salute=Math.max(0,u.salute-dt);u.heatDelay=Math.max(0,u.heatDelay-dt);
  u.recoil=Math.max(0,u.recoil-dt*1.18);
  if (u.hp<=0) { u.downTime+=dt;u.aiming=false;return; }
  if (!u.heatDelay) u.heat=Math.max(0,u.heat-dt*(s.config.chapter===4?7:9));
  if (u.overheated && u.heat<=47) u.overheated=false;
  if (u.reloading>0) {
    u.reloading=Math.max(0,u.reloading-dt);
    if (!u.reloading) {
      const count=Math.min(WEAPONS[u.weapon].clip-u.ammo,u.reserve);
      u.ammo+=count;u.reserve-=count;
    }
  }
  if (s.time-u.lastHurt>6.5) u.hp=Math.min(u.maxHp,u.hp+dt*(s.config.difficulty<3?4.1:2.2));
  u.nearShop=dist2(u,s.world.shop)<4.7**2;
}

function collect(s,u,p) {
  if (p.taken) return false;
  const announce=u.human;
  if (p.kind==='gear') {
    if (p.owner && p.owner!==u.id) return false;
    arm(u,p.weapon || u.loadout);
    if(announce) event(s,p.depot?`已在${p.depot}拾取${WEAPONS[u.weapon].name}`:`${u.name}已取回${WEAPONS[u.weapon].name}，可以独立行动`);
  } else if (p.kind==='supply') {
    s.mission.supplies++; u.coins+=3;s.stats.coins+=3;
    event(s,`已回收物资 ${s.mission.supplies}/${s.mission.required}`);
  } else if (p.kind==='ammo') {
    if (u.weapon==='none') return false;
    u.reserve+=Math.max(24,WEAPONS[u.weapon].clip*2);
    if (announce) event(s,`弹药已补充，备用 ${u.reserve} 发`);
  } else if (p.kind==='mg') {
    arm(u,'mg');if(announce) event(s,'已装备雪狼重机枪，连续射击会积热');
  } else if (p.kind==='snow') {
    u.snow=Math.min(9,u.snow+3);if(announce) event(s,`拾取降温雪球，现有 ${u.snow} 枚`);
  } else if (p.kind==='coin') {
    const amount=p.amount||4;u.coins+=amount;s.stats.coins+=amount;
    if(announce) event(s,`拾取 ${amount} 枚行动金币`);
  }
  p.taken=true;p.respawnIn=p.renew||0;effect(s,'pulse',p,p,.45,'pickup');return true;
}
function buyItem(s,u,id) {
  const item=SHOP_ITEMS.find(i=>i.id===id);
  if(!item || !u.human || !living(u)) return;
  if((id==='snow'&&s.config.chapter!==4)||(id==='beacon'&&s.config.chapter!==3)) {event(s,'这个战区没有该项补给');return;}
  if(!u.nearShop) {event(s,'请靠近地图上的补给商人');return;}
  if(u.coins<item.price) {event(s,`金币不足，还差 ${item.price-u.coins} 枚`);return;}
  if(id==='ammo' && u.weapon==='none') {event(s,'先找回个人装备，或选购轻型装备包');return;}
  const strikeTarget = id==='beacon' ? nearest(s.enemies,u,living) : null;
  if(id==='beacon' && !strikeTarget) {event(s,'区域内暂时没有星核支援目标');return;}
  u.coins-=item.price;u.salute=1.25;
  if(id==='ammo') u.reserve+=WEAPONS[u.weapon].clip*2;
  if(id==='armor') {u.hp=u.maxHp;u.shield=Math.min(70,u.shield+35);}
  if(id==='light') arm(u,'smg');
  if(id==='heavy') arm(u,'mg');
  if(id==='snow') u.snow=Math.min(9,u.snow+3);
  if(strikeTarget) {
    const p={x:strikeTarget.x,z:strikeTarget.z,y:strikeTarget.y};
    effect(s,'pulse',p,{...p,y:p.y+10},1.3,'beacon');
    for(const e of s.enemies) if(living(e) && dist2(e,p)<16**2) hurtEnemy(s,e,230,u);
  }
  event(s,id==='beacon'?'商人敬礼，星核光波支援已抵达':`商人回礼，已交付${item.name}`);
}

function interaction(s,u) {
  const down=nearest(s.team,u,t=>t!==u && t.hp<=0 && dist2(t,u)<3.3**2);
  if(down) return {kind:'revive',target:down,label:`扶起${down.name}`};
  const mainPickup=nearest(s.pickups,u,p=>!p.taken && (p.kind==='supply' || p.kind==='gear' && p.owner===u.id) && dist2(p,u)<3.35**2);
  if(mainPickup) return {kind:'pickup',target:mainPickup,label:mainPickup.kind==='gear'?'取回个人装备':'回收任务物资'};
  const civil=nearest(s.civilians,u,c=>waiting(c)&&dist2(c,u)<4.4**2);
  if(civil) return {kind:'civilian',target:civil,label:'接应附近幸存者'};
  const localGear=nearest(s.pickups,u,p=>!p.taken&&p.depot&&dist2(p,u)<2.8**2);
  if(localGear)return {kind:'pickup',target:localGear,label:`拾取${WEAPONS[localGear.weapon].name}`};
  if(s.config.chapter===2) {
    const ally=s.world.forts[0],enemy=s.world.forts[1];
    const suspect=nearest(s.enemies,u,e=>e.fugitive&&living(e)&&dist2(u,e)<3.25**2 && Math.abs(u.y-e.y)<1.2 && canSee(s,u,e));
    if(suspect) return {kind:'capture',target:suspect,label:'抓捕逃敌'};
    if(!s.mission.raised && u.y>=ally.h-.65 && dist2(u,ally.beacon)<3.6**2)
      return {kind:'castle',target:ally.beacon,label:'点亮友方城堡信标'};
    if(s.mission.type==='infiltrate' && !s.mission.breached &&
      u.y>=enemy.h-.65 && dist2(u,enemy.beacon)<3.6**2) return {kind:'infiltrate',target:enemy.beacon,label:'接管敌堡控制台'};
  }
  if(s.mission.type==='rally' && !s.mission.rallied && dist2(u,s.world.rally)<5**2)
    return {kind:'rally',target:s.world.rally,label:'联络集合点支援'};
  const optional=nearest(s.pickups,u,p=>!p.taken && !['supply','gear'].includes(p.kind) &&
    !(p.kind==='ammo' && u.weapon==='none') && dist2(p,u)<2.85**2);
  if(optional) return {kind:'pickup',target:optional,label:{ammo:'拾取弹药',snow:'拾取雪球',mg:'拾取重机枪',coin:'拾取金币'}[optional.kind]};
  if(u.nearShop) return {kind:'shop',target:s.world.shop,label:'向商人敬礼补给'};
  if(s.config.chapter===4 && u.snow<9) return {kind:'snow',target:u,label:'捏制降温雪球'};
  if(dist2(u,s.world.safe)<4.5**2) return {kind:'safe',target:s.world.safe,label:'查看安全区'};
  return null;
}
function revive(s,helper,down) {
  down.hp=Math.round(down.maxHp*.48);down.revive=0;down.lastHurt=s.time;down.spawnShield=3;
  helper.reviving='';effect(s,'rescue',down,down,.85,'ally');event(s,`${helper.name}扶起了${down.name}`);
}
function doInteract(s,u,action) {
  if(!action) {event(s,'附近没有可互动目标，请靠近任务标记');return;}
  const m=s.mission,w=s.world;
  switch(action.kind) {
    case 'revive':revive(s,u,action.target);break;
    case 'pickup':collect(s,u,action.target);break;
    case 'civilian': {
      let count=0;
      for(const c of s.civilians) if(waiting(c) && dist2(c,u)<5.1**2) {
        c.status='following';c.leader=u.id;count++;
      }
      event(s,`已接应 ${count} 人，请带往绿色安全区`);break;
    }
    case 'castle':m.raised=true;effect(s,'pulse',u,u,1,'ally');event(s,'友方城堡信标已亮，高台射界已建立');break;
    case 'capture': {
      const suspect=action.target;suspect.hp=0;suspect.corpse=0;suspect.captured=true;
      s.stats.captured++;s.stats.coins+=7;for(const teammate of s.team)teammate.coins+=7;
      effect(s,'rescue',suspect,suspect,.8,'ally');event(s,'逃敌已被小队抓获');break;
    }
    case 'infiltrate':m.breached=true;effect(s,'pulse',u,u,1,'ally');event(s,'已接管敌堡控制台');break;
    case 'rally': {
      const ready=s.team.filter(t=>t.weapon!=='none' && living(t) && dist2(t,w.rally)<7.8**2).length;
      if(ready<s.team.length) {event(s,`集合点已有 ${ready}/${s.team.length} 人携装抵达`);break;}
      m.rallied=true;s.supported=true;
      for(const t of s.team) {t.coins+=8;t.hp=Math.min(t.maxHp,t.hp+25);t.reserve+=WEAPONS[t.weapon].clip;}
      addPickup(s,'ammo',offset(w.rally,-1.8,1.4));effect(s,'drop',w.rally,w.rally,1.1,'ally');
      event(s,'四名队员会合，空中支援已投下弹药');break;
    }
    case 'shop':u.salute=1.45;event(s,`商人回礼，${u.name}持有 ${u.coins} 枚金币`);break;
    case 'snow':if(!u.chillCd) {u.snow++;u.chillCd=.85;event(s,`捏好一枚雪球，现有 ${u.snow} 枚`);}break;
    case 'safe':event(s,`安全区已有 ${s.stats.rescued} 人获救`);break;
  }
}

function humanTurn(s,u,input,dt,pulse) {
  if(u.hp<=0) {u.interaction='等待队友救援';u.interactionKind='down';return;}
  const mx=clamp(Number(input.mx)||0,-1,1),mz=clamp(Number(input.mz)||0,-1,1);
  const ax=clamp(Number(input.ax)||0,-1,1),az=clamp(Number(input.az)||0,-1,1);
  const strength=Math.min(1,Math.hypot(mx,mz)),aimPower=Math.hypot(ax,az);
  u.aiming=!!input.aim;u.sprinting=!!input.sprint && strength>.09 && u.stamina>4 && !u.aiming && !input.fire;
  const walk=(u.aiming?3.0:u.sprinting?8.35:5.45)*(u.stamina<12 && !u.sprinting?.84:1);
  if(strength>.035) {u.moving=move(s,u,mx,mz,walk*dt*strength);if(aimPower<.08 && !input.fire) u.angle=Math.atan2(mx,mz);}
  u.stamina=clamp(u.stamina+(u.sprinting?-16:u.moving?8:13)*dt,0,100);
  if(aimPower>=.08) u.angle=Math.atan2(ax,az);
  if(input.fire && u.weapon!=='none') {
    let preferred=null;
    if(u.cadence<=0 && u.reloading<=0 && !u.overheated) {
      preferred=targetInArc(s,u,WEAPONS[u.weapon].range*(s.weather==='rain'?.86:1),
        aimPower>=.08?ax/aimPower:Math.sin(u.angle),aimPower>=.08?az/aimPower:Math.cos(u.angle),
        aimPower>=.08?(u.aiming?.20:.13):Math.PI);
    }
    shoot(s,u,preferred);
  }
  u.nearShop=dist2(u,s.world.shop)<4.7**2;
  const near=interaction(s,u);u.interaction=near?.label || '';u.interactionKind=near?.kind || '';
  if(pulse) {
    if(input.interact) doInteract(s,u,near);
    if(input.reload) reloadWeapon(s,u,true);
    if(input.cool) coolWeapon(s,u,true);
    if(input.buy) buyItem(s,u,input.buy);
  }
}

function chooseBotGoal(s,u) {
  const leader=nearest(s.team,u,t=>t.human && living(t)) || nearest(s.team,u,t=>t!==u&&living(t));
  const down=nearest(s.team,u,t=>t!==u && !living(t));
  if(down && (dist2(u,down)<17**2 || !s.team.some(t=>t.human&&living(t)))) return {point:down,kind:'revive',id:down.id};
  if(u.weapon==='none') {
    const gear=s.pickups.find(p=>p.kind==='gear' && p.owner===u.id && !p.taken);
    if(gear) return {point:gear,kind:'gear',id:gear.id};
  }
  if(s.mission.type==='rally' && !s.mission.rallied) {
    return {point:offset(s.world.rally,Math.sin(u.slot*2.4)*2.1,Math.cos(u.slot*2.4)*2.1),kind:'rally'};
  }
  if(u.ammo+u.reserve<7) {
    const ammo=nearest(s.pickups,u,p=>!p.taken&&p.kind==='ammo'&&dist2(p,u)<13**2);
    if(ammo) return {point:ammo,kind:'ammo',id:ammo.id};
  }
  if(!leader) return {point:u,kind:'hold'};
  const a=(u.slot+1)*2.39996, radius=2.2+Math.floor(u.slot/5)*.95;
  const p=openPoint(s.world,leader.x+Math.sin(a)*radius,leader.z+Math.cos(a)*radius,.52);
  return {point:p,kind:'follow'};
}
function botTurn(s,u,dt) {
  if(!living(u))return;
  u.thinkIn-=dt;
  if(u.thinkIn<=0) {
    u.thinkIn=.38+random(s)*.17;
    const goal=chooseBotGoal(s,u);
    u.aiGoal={x:goal.point.x,z:goal.point.z,kind:goal.kind,id:goal.id||''};
    const enemy=u.weapon==='none'?null:targetInArc(s,u,Math.min(WEAPONS[u.weapon].range,18),0,1);
    u.aiTarget=enemy?.id||'';
  }
  const g=u.aiGoal;
  if(!g) return;
  if(g.kind==='gear' || g.kind==='ammo') {
    const p=s.pickups.find(v=>v.id===g.id);
    if(p&&!p.taken&&dist2(u,p)<2.4**2) {collect(s,u,p);u.thinkIn=0;}
  }
  if(g.kind==='revive') {
    const other=s.team.find(t=>t.id===g.id);
    if(other && !living(other)&&dist2(u,other)<2.9**2) {
      u.reviving=other.id;other.revive+=dt;
      if(other.revive>=2.15) revive(s,u,other);
      return;
    }
  }
  u.reviving='';u.moving=travel(s,u,g,Math.max(5.5,g.kind==='follow'?6.75:5.5),dt,g.kind==='follow'?.85:.5);
  const target=u.aiTarget&&s.enemies.find(e=>e.id===u.aiTarget&&living(e));
  if(target && canSee(s,u,target)) {
    u.angle=aimAngle(u,target);u.aiming=!u.moving;shoot(s,u,target);
  } else u.aiming=false;
  if(!u.ammo) reloadWeapon(s,u,false);
  if(u.overheated && u.snow) coolWeapon(s,u,false);
}

function chooseEnemyTarget(s,e) {
  const ally=nearest(s.team,e,living),ad=ally?dist2(ally,e):Infinity;
  if(s.config.chapter===5) {
    const civilian=nearest(s.civilians,e,c=>c.status==='waiting' || c.status==='following');
    if(civilian && !(e.aggro>0 && ad<15**2) && (e.hunter || dist2(civilian,e)<ad*.75)) {
      e.targetId=civilian.id;e.targetSide='civilian';return;
    }
  }
  if(ally && (s.config.chapter===5 || e.aggro>0 || ad<(15+s.config.difficulty*.28)**2)) {
    e.targetId=ally.id;e.targetSide='ally';return;
  }
  e.targetId='';e.targetSide='';
}
function enemyAttack(s,e,target,isCivil) {
  const spec=ENEMY[e.kind],difficulty=s.config.difficulty;
  e.cadence=spec.interval*(.93+random(s)*.22)/Math.min(1.55,1+difficulty*.025);
  e.flash=.19;e.firing=true;e.angle=aimAngle(e,target);
  const ranged=spec.reach>4, chance=ranged ? clamp(.60+difficulty*.015-(target.moving?.13:0),.32,.94) : .95;
  const hit=random(s)<chance;
  if(ranged) {
    const from={x:e.x,z:e.z,y:e.y+(e.kind==='tank'?1.8:1.3)};
    const to={x:target.x+(hit?0:(random(s)-.5)*3),z:target.z+(hit?0:(random(s)-.5)*3),y:target.y+1};
    effect(s,'shot',from,to,.13,'enemy');
  } else effect(s,'hit',{x:target.x,y:target.y+.65,z:target.z},target,.18,'enemy-melee');
  if(!hit) return;
  const amount=spec.damage*(.59+difficulty*.067+(s.config.stage-1)*.0035);
  if(isCivil) hurtCivilian(s,target,spec.damage*(1+difficulty*.021));
  else hurtAlly(s,target,amount);
}
function enemyTurn(s,e,dt) {
  e.moving=false;e.flash=Math.max(0,e.flash-dt);e.firing=e.flash>0;e.hitFlash=Math.max(0,e.hitFlash-dt);
  if(e.hp<=0) {e.corpse=Math.max(0,e.corpse-dt);return;}
  if(e.fugitive) {
    if(e.surrendered)return;
    const escape=s.mission.type==='infiltrate'?s.world.forts[1].beacon:s.world.sites.find(p=>p.z<-12&&p.x>=0);
    if(escape)e.moving=travel(s,e,escape,3.15,dt,.7,.40);
    return;
  }
  e.aggro=Math.max(0,e.aggro-dt);e.cadence=Math.max(0,e.cadence-dt);e.thinkIn-=dt;
  if(e.thinkIn<=0) {e.thinkIn=.38+random(s)*.33;chooseEnemyTarget(s,e);}
  const isCivil=e.targetSide==='civilian';
  const group=isCivil?s.civilians:s.team;
  const target=e.targetId && group.find(t=>t.id===e.targetId && t.hp>0 && t.status!=='safe');
  const spec=ENEMY[e.kind],speed=spec.speed*(.91+s.config.difficulty*.019);
  if(!target) {
    e.patrol+=dt;
    const t=e.homeAngle+Math.floor(e.patrol/3.3)*1.43;
    const patrol=openPoint(s.world,e.homeX+Math.sin(t)*2.5,e.homeZ+Math.cos(t)*2.5,spec.r+.05);
    e.moving=travel(s,e,patrol,speed*.64,dt,.48,Math.min(.62,spec.r));return;
  }
  const d=Math.sqrt(dist2(e,target)),sight=canSee(s,e,target);
  const reach=spec.reach*(s.weather==='rain' && spec.reach>6 ? .85 : 1);
  if(d>reach*.87 || !sight) {
    e.moving=travel(s,e,target,speed,dt,Math.min(1.05,reach*.64),Math.min(.62,spec.r));
  } else if(reach>6 && !isCivil) {
    const dx=(target.x-e.x)/Math.max(.1,d),dz=(target.z-e.z)/Math.max(.1,d);
    const turn=Math.floor(s.time/2.6+e.slot)%2===0?e.strafe:-e.strafe;
    e.moving=move(s,e,dz*turn,-dx*turn,speed*.37*dt,Math.min(.62,spec.r));
  }
  if(d<=reach && sight && !e.cadence) enemyAttack(s,e,target,isCivil);
  else if(sight && !e.moving) e.angle=aimAngle(e,target);
}

function civilianTurn(s,c,dt) {
  c.moving=false;c.hitFlash=Math.max(0,c.hitFlash-dt);
  if(c.status!=='following') return;
  let lead=s.team.find(u=>u.id===c.leader&&living(u));
  if(!lead) {
    lead=nearest(s.team,c,u=>u.human&&living(u)) || nearest(s.team,c,living);
    if(!lead) return;c.leader=lead.id;
  }
  const safe=s.world.safe,approaching=dist2(lead,safe)<5**2;
  if(dist2(c,safe)<3.65**2 || (approaching && dist2(c,safe)<5.1**2)) {
    c.status='safe';c.hp=c.maxHp;s.stats.rescued++;
    const a=c.slot*2.4,r=1.25+(c.slot%4)*.35;
    const p=openPoint(s.world,safe.x+Math.sin(a)*r,safe.z+Math.cos(a)*r,.35,true);
    c.x=p.x;c.z=p.z;c.y=groundAt(s.world,p.x,p.z);
    effect(s,'rescue',c,c,.8,'civilian');event(s,`幸存者已进入安全区，累计 ${s.stats.rescued} 人`);return;
  }
  const a=c.slot*2.39996, r=.9+(c.slot%3)*.29;
  const target=approaching?safe:openPoint(s.world,lead.x+Math.cos(a)*r,lead.z+Math.sin(a)*r,.39);
  const pace=dist2(c,lead)>12**2 ? 6.55 : 5.18;
  c.moving=travel(s,c,target,pace,dt,approaching?.3:.85,.36);
}

function weatherTurn(s,dt) {
  const h=s.hazard,t=s.phaseTime,w=s.world;
  if(s.weather==='tornado') {
    h.active=true;h.x=Math.sin(t*.115+(w.seed%41)/11)*w.size*.39;h.z=1+Math.cos(t*.087)*w.size*.44;
    for(const u of s.team) if(living(u)) {
      const dx=u.x-h.x,dz=u.z-h.z,d=Math.hypot(dx,dz);
      if(d>=h.radius || d<.01) continue;
      const strength=(1-d/h.radius)*1.7;
      move(s,u,dz/d+.45*dx/d,-dx/d+.45*dz/d,dt*strength);
      u.stamina=Math.max(8,u.stamina-dt*strength*3.4);
    }
  } else if(s.weather==='quake') {
    const was=h.active;h.active=t>7.5 && (t-7.5)%15<2.2;
    if(h.active&&!was) {effect(s,'weather',w.rally,w.rally,1.6,'quake');event(s,'地震震动来临，请稳住脚步');}
    if(h.active) for(const u of s.team) if(living(u)) {
      move(s,u,Math.sin(t*8+u.slot),Math.cos(t*6+u.slot),dt*.65);u.recoil=Math.min(1.8,u.recoil+dt*.42);
    }
  } else {
    h.active=s.weather==='rain';
    if(h.active) for(const u of s.team) u.heat=Math.max(0,u.heat-.9*dt);
  }
}

const marker=(p,kind,label)=>p?{x:p.x,z:p.z,kind,label}:null;
function missionMarker(s,lead) {
  const m=s.mission,w=s.world;
  if(s.phase==='plane' || s.phase==='drop') return marker({x:lead.dropX,z:lead.dropZ},'drop','空降点');
  if(s.phase!=='active') return null;
  const rescueMarker=()=>{
    const following=s.civilians.some(c=>c.status==='following' && c.leader===lead.id);
    const next=nearest(s.civilians,lead,waiting);
    return following || !next ? marker(w.safe,'safe','安全区') : marker(next,'civilian','待救幸存者');
  };
  if(m.type==='rescue' || m.type==='escort' || m.type==='tornado') return rescueMarker();
  if(m.type==='search') return marker(nearest(s.pickups,lead,p=>p.kind==='supply' && !p.taken),'supply','任务物资');
  if(m.type==='rally') {
    if(!m.rallied) {
      if(lead.weapon==='none') return marker(s.pickups.find(p=>p.owner===lead.id&&!p.taken),'gear','个人装备');
      return marker(w.rally,'rally','支援集合点');
    }
    if(s.stats.rescued<m.required) return rescueMarker();
  }
  if(m.type==='castle' || m.type==='infiltrate' || m.type==='pursuit') {
    const fort=m.type==='castle'&&!m.raised ? w.forts[0] : m.type==='infiltrate'&&!m.breached ? w.forts[1] : null;
    if(fort) {
      const name=fort.side==='ally'?'友方城堡':'敌方城堡';
      const inCourt=Math.abs(lead.x-fort.x)<5.7 && lead.z>fort.z-5 && lead.z<fort.z+9.4;
      return inCourt?marker(fort.beacon,'fort',`${name}信标`):marker(fort.entrance,'fort',`${name}南门`);
    }
    const suspect=s.enemies.find(e=>e.fugitive&&living(e));
    if(suspect)return marker(suspect,'fugitive','逃敌');
  }
  const enemy=nearest(s.enemies,lead,living);
  return enemy?marker(enemy,'enemy',ENEMY_NAMES[enemy.kind]):marker(w.rally,'rally','防守集结点');
}
function updateObjective(s) {
  const m=s.mission,lead=s.team.find(u=>u.human&&living(u)) || s.team.find(living) || s.team[0];
  let title='守住行动区域',detail='',current=s.stats.kills,total=Math.max(1,m.plannedKills);
  if(s.phase==='plane' || s.phase==='drop') {
    title=s.phase==='plane'?'运输机出航':s.config.chapter===5?'低空快速着陆':'伞降任务区';
    detail=s.config.chapter===3?`同机出发，你是 ${lead.planeNo} 号队员，落地后寻找个人装备`:
      s.config.chapter===5?'一秒低空投送，着陆后守护平民聚居点':'留意绿色安全区与橙色任务标记';current=0;total=1;
  } else if(m.type==='rescue' || m.type==='escort' || m.type==='tornado') {
    title={rescue:'城市救援',escort:'护送幸存者',tornado:'龙卷风全员救援'}[m.type];
    detail=m.type==='tornado'?'接应全部遇险者并护送到绿色安全区即可撤离':'靠近幸存者按互动，再带他们进入绿色安全区';
    current=s.stats.rescued;total=m.required;
  } else if(m.type==='search') {
    title='搜寻城市物资';detail='前往标记位置，靠近物资箱按互动回收';current=m.supplies;total=m.required;
  } else if(m.type==='castle' || m.type==='infiltrate' || m.type==='pursuit') {
    if(m.type==='castle') {title='登上友方城堡';detail='从城堡南门走上斜坡，登台按互动点亮信标';current=Number(m.raised);total=1;}
    else if(m.type==='infiltrate'&&!m.breached) {title='突入敌方城堡';detail='进入敌堡南门，上坡接管平台控制台，再抓捕逃敌';current=0;total=2;}
    else {title='抓捕戈壁逃敌';detail='追踪标记，靠近逃敌按互动抓捕，命中可令其停下投降';current=s.stats.captured+Number(m.breached);total=m.type==='infiltrate'?2:1;}
  } else if(m.type==='rally' && !m.rallied) {
    title='空降队员会合';detail='各自取回装备，四人到蓝色集合点后按互动呼叫支援';
    current=s.team.filter(u=>living(u)&&u.weapon!=='none'&&dist2(u,s.world.rally)<7.8**2).length;total=s.team.length;
  } else if(m.type==='rally' && s.stats.rescued<m.required) {
    title='山地联合救援';detail='接应遇险者并护送至安全区，再清除余下敌方';current=s.stats.rescued;total=m.required;
  } else if(m.type==='snow') {
    title='雪原防守';detail=`击退 ${s.waveCount} 批来敌，重机枪和雪球可在雪地拾取`;
  } else if(m.type==='outbreak') {
    title='守护末日聚居点';detail=`敌方波次 ${s.wave}/${s.waveCount} · 平民损失 ${s.stats.dead}/70 · 第 71 人遇险即失败`;
  } else {title=s.config.chapter===2?'肃清戈壁来敌':m.type==='clear'?'清除城市来敌':'清除剩余敌方';detail=`寻找并击退全部 ${s.waveCount} 批来敌`;}
  if(s.phase==='won' || s.phase==='lost') {
    detail=s.resultReason;title=s.phase==='won'?'行动成功':'行动结束';if(s.phase==='won')current=total;
  }
  const destination=missionMarker(s,lead);
  s.objective={title,detail,current,total,marker:destination,target:destination};
  for(const u of s.team) if(u.human) u.targetMarker=u===lead?destination:missionMarker(s,u);
}
function checkMission(s) {
  const m=s.mission;
  if(s.config.chapter===5 && s.stats.dead>70) {finish(s,false,'平民损失达到 71 人，守护行动结束');return;}
  if(!s.team.some(living)) {finish(s,false,'全队失去行动能力');return;}
  const clear=s.wave>=s.waveCount && !s.enemies.some(living);
  m.wavesComplete=clear;
  let won=false;
  switch(m.type) {
    case 'rescue':case 'escort':case 'tornado':won=s.stats.rescued>=m.required;break;
    case 'search':won=m.supplies>=m.required;break;
    case 'castle':won=m.raised;break;
    case 'pursuit':won=s.stats.captured>0;break;
    case 'infiltrate':won=m.breached&&s.stats.captured>0;break;
    case 'rally':won=m.rallied&&s.stats.rescued>=m.required&&clear;break;
    default:won=clear;
  }
  if(won) {finish(s,true,m.type==='outbreak'?`全部 ${s.waveCount} 批来敌已清除，平民损失 ${s.stats.dead} 人`:
    m.type==='tornado'?'所有遇险者安全撤离，龙卷风救援成功':'全部任务目标已达成');return;}
  if(!s.enemies.some(living) && s.wave<s.waveCount) {
    if(m.nextWaveAt<0) {m.nextWaveAt=s.phaseTime+3.1;event(s,'本批目标已清除，下一批即将抵达');}
    else if(s.phaseTime>=m.nextWaveAt) spawnWave(s);
  }
}
function activeTick(s,inputs,dt,pulse) {
  if(s.config.chapter===5 && s.stats.dead>70) {checkMission(s);return;}
  for(const e of s.effects) e.life-=dt;
  s.effects=s.effects.filter(e=>e.life>0);
  for(const p of s.pickups) if(p.taken && p.renew) {
    p.respawnIn-=dt;if(p.respawnIn<=0) {p.taken=false;p.respawnIn=0;}
  }
  if(s.config.chapter===5 && !s.reinforced && s.phaseTime>=2) reinforcements(s);
  for(const u of s.team) updateAllyVitals(s,u,dt);
  for(const u of s.team) {
    if(u.human) humanTurn(s,u,inputs[u.id] || NO_INPUT,dt,pulse);
    else botTurn(s,u,dt);
  }
  for(const c of s.civilians)civilianTurn(s,c,dt);
  for(const e of s.enemies) {
    enemyTurn(s,e,dt);
    if(s.phase!=='active')return;
  }
  s.enemies=s.enemies.filter(e=>living(e)||e.corpse>0);
  weatherTurn(s,dt);checkMission(s);
  s.shopOpen=s.team.some(u=>u.human&&u.nearShop&&u.salute>0);
  s.mission.objectiveIn-=dt;
  if(s.mission.objectiveIn<=0 || pulse && Object.values(inputs).some(i=>i?.interact || i?.buy)) {
    updateObjective(s);s.mission.objectiveIn=.2;
  }
}

// A call may cross a flight boundary. Only one action pulse is consumed, even across simulation substeps.
export function stepGame(state, inputs = {}, dt = 1/30) {
  if(!state || !Number.isFinite(dt) || dt<=0 || state.phase==='won' || state.phase==='lost') return state;
  let remaining=dt,pulse=true;
  while(remaining>1e-8 && state.phase!=='won' && state.phase!=='lost') {
    const flight=state.phase==='plane'||state.phase==='drop';
    const boundary=flight?state.phaseDurations[state.phase]-state.phaseTime:Infinity;
    const delta=Math.min(remaining,.065,Math.max(0,boundary));
    remaining-=delta;state.time+=delta;state.phaseTime+=delta;
    if(flight) {
      if(state.phaseTime+1e-7>=state.phaseDurations[state.phase]) {
        const leaving=state.phase==='plane';state.phase=leaving?'drop':'active';state.phaseTime=0;
        if(leaving) event(state,state.config.chapter===5?'低空投送，一秒后着陆':'跳伞队员离舱');
        else {
          if(state.waveCount) spawnWave(state);
          const chapter=state.config.chapter;
          event(state,chapter===5?'全队无伤着陆，请守护各个聚居点':chapter===3?'分散着陆，个人装备已标记':`小队着陆，${state.waveCount} 批敌方进入任务区`);
        }
        updateObjective(state);
      }
    } else {activeTick(state,inputs || NO_INPUT,delta,pulse);pulse=false;}
  }
  return state;
}
