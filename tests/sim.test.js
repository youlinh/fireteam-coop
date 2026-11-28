import test from 'node:test';
import assert from 'node:assert/strict';
import {createGame, stepGame, SHOP_ITEMS, WEAPONS} from '../src/sim.js';
import {canStand, canWalkLine, groundAt, nextWaypoint, visible} from '../src/world.js';

const human={id:'pilot',name:'测试队员',role:'police',skin:'visor',weapon:'rifle'};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const act=(s,input={},seconds=.05)=>stepGame(s,{pilot:input},seconds);
function deploy(config,roster=[human]) {
  const s=createGame({seed:639,...config},roster);
  stepGame(s,{},s.phaseDurations.plane+s.phaseDurations.drop);
  assert.equal(s.phase,'active');return s;
}

// The smoke pilot follows only the same public map marker, paths, and input actions as a player.
// Flight, team autonomy, civilians, hits, waves, and victory all run through the ordinary tick.
function playWithMarkers(s,seconds=225) {
  const u=s.team.find(p=>p.id==='pilot');
  const end=s.time+seconds;
  while(s.phase==='active' && s.time<end) {
    const target=u.targetMarker || s.objective.target;
    let mx=0,mz=0;
    if(target && target.kind!=='drop') {
      const ranged=target.kind==='enemy' && visible(s.world,u.x,u.z,u.y+1.32,target.x,target.z,groundAt(s.world,target.x,target.z)+1.08);
      const stop=ranged?9:target.kind==='gear'||target.kind==='supply'?1.8:.58;
      if(distance(u,target)>stop) {
        const wp=nextWaypoint(s.world,u,target),d=distance(wp,u);
        if(d>.035) {mx=(wp.x-u.x)/d;mz=(wp.z-u.z)/d;}
      }
    }
    const pick=(u.interactionKind==='pickup' && (u.weapon==='none' || target?.kind==='supply'));
    const interact=pick || ['civilian','castle','infiltrate','capture','rally','revive'].includes(u.interactionKind);
    act(s,{mx,mz,fire:!!u.weapon && u.weapon!=='none',interact,cool:u.overheated&&u.snow>0},.13);
  }
  return s;
}
function requireWin(s) {
  assert.equal(s.phase,'won',JSON.stringify({at:s.time,objective:s.objective,event:s.event,stats:s.stats,
    team:s.team.map(u=>[u.id,Math.round(u.x),Math.round(u.z),u.weapon,u.hp.toFixed(0)]),
    living:s.enemies.filter(u=>u.hp>0).map(e=>[e.kind,e.x.toFixed(1),e.z.toFixed(1),e.hp.toFixed(0)])}));
  assert.ok(s.reward.coins>0 && s.reward.xp>0);
}

test('155 stage-specific deterministic worlds, 20 difficulty settings, airborne launch in every chapter',()=>{
  const keys=new Set();
  for(let chapter=1;chapter<=5;chapter++) {
    for(let stage=1;stage<=28+chapter;stage++) {
      const s=createGame({chapter,stage,seed:13},[human]);
      assert.equal(s.config.stage,stage); assert.equal(s.phase,'plane');keys.add(s.world.seed);
      assert.ok(s.world.props.length>25);
      assert.ok(s.world.sites.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z)));
    }
    const s=createGame({chapter},[human]);
    stepGame(s,{},s.phaseDurations.plane);assert.equal(s.phase,'drop');
    stepGame(s,{},s.phaseDurations.drop);assert.equal(s.phase,'active');
  }
  assert.equal(keys.size,155);
  const a=deploy({chapter:1,stage:12}),b=deploy({chapter:1,stage:12});
  assert.deepEqual(a,b); assert.deepEqual(JSON.parse(JSON.stringify(a)),a);
  const harder=deploy({chapter:1,stage:12,difficulty:19});
  assert.equal(harder.config.difficulty,19);assert.ok(harder.enemies[0].maxHp>a.enemies[0].maxHp);
  const last=deploy({chapter:1,stage:29});assert.ok(last.mission.plannedKills>a.mission.plannedKills);
});

test('solo plus three AI can finish every city task with ordinary controls',()=>{
  for(const task of ['rescue','escort','search','clear']) {
    const state=deploy({chapter:1,stage:1,task,mode:'free'});
    assert.equal(state.team.filter(p=>p.human).length,1);assert.equal(state.team.length,4);
    requireWin(playWithMarkers(state));
    if(task==='clear')assert.equal(state.stats.kills,state.mission.plannedKills);
    if(task==='search')assert.equal(state.mission.supplies,state.mission.required);
    if(['rescue','escort'].includes(task))assert.ok(state.civilians.every(c=>c.status==='safe'));
  }
});

test('forts use a continuous traversable ramp and stop passage through walls or platform edges',()=>{
  const s=deploy({chapter:2,stage:2}),f=s.world.forts[0],x=f.x;
  assert.ok(!canStand(s.world,x-6.05,f.z));
  assert.ok(!visible(s.world,x-8,f.z,1.2,x-3,f.z,1.2));
  assert.ok(visible(s.world,x-8,f.z,5.9,x-3,f.z,5.9));
  assert.ok(canWalkLine(s.world,f.entrance.x,f.entrance.z,f.beacon.x,f.beacon.z));
  assert.ok(!canWalkLine(s.world,x-4.5,f.z-1.9,x,f.z-1.9));
  assert.equal(groundAt(s.world,x,f.z-2),f.h);
  const mid=groundAt(s.world,x,f.z+3.28);assert.ok(mid>.9&&mid<2);
});

test('desert clear, lookout, pursuit and enemy fort entry have distinct reachable victory conditions',()=>{
  for(const [stage,type] of [[1,'clear'],[2,'castle'],[3,'infiltrate'],[5,'pursuit']]) {
    const s=deploy({chapter:2,stage});assert.equal(s.mission.type,type);
    requireWin(playWithMarkers(s));
    if(type==='clear') {assert.equal(s.mission.raised,false);assert.equal(s.stats.kills,s.mission.plannedKills);}
    if(type==='castle')assert.ok(s.mission.raised);
    if(type==='pursuit'||type==='infiltrate')assert.equal(s.stats.captured,1);
    if(type==='infiltrate')assert.ok(s.mission.breached);
  }
});

test('four numbered drops scatter unarmed teammates; isolated players can equip and shoot before rallying',()=>{
  const four=[human,...['b','c','d'].map(id=>({...human,id}))];
  const s=deploy({chapter:3,weather:'rain'},four);
  assert.equal(new Set(s.team.map(u=>u.planeNo)).size,4);
  assert.ok(s.team.every(u=>u.weapon==='none'));
  for(const other of s.team.slice(1))assert.ok(distance(s.team[0],other)>20);
  act(s,{interact:true});assert.equal(s.team[0].weapon,'rifle');assert.equal(s.mission.rallied,false);
  const ammo=s.team[0].ammo;act(s,{fire:true});assert.equal(s.team[0].ammo,ammo-1);
  assert.ok(s.team.slice(1).every(u=>u.weapon==='none'));
  const ids=new Set(),weather=new Set();
  for(let seed=1;seed<=32;seed++) {
    const t=createGame({chapter:3,stage:1,seed},four);
    ids.add(t.team.map(u=>u.planeNo).join(''));weather.add(t.weather);
  }
  assert.ok(ids.size>8);assert.deepEqual([...weather].sort(),['quake','rain','sun','tornado']);
});

test('all four AI-assisted meetup, support delivery and rescue can be completed in heavy rain',()=>{
  const s=deploy({chapter:3,weather:'rain',stage:1});requireWin(playWithMarkers(s));
  assert.ok(s.mission.rallied && s.supported);assert.equal(s.stats.rescued,s.mission.required);
  assert.equal(s.stats.kills,s.mission.plannedKills);
});

test('tornado extraction alone wins even with four unarmed humans and zero kills',()=>{
  const four=[human,...['two','three','four'].map(id=>({...human,id}))];
  const s=deploy({chapter:3,weather:'tornado'},four);
  // Leave the gear at each drop. The human pilot only accepts civilian interactions in this fixture.
  const end=s.time+190,u=s.team[0];
  while(s.phase==='active'&&s.time<end) {
    const goal=u.targetMarker || s.objective.target,wp=nextWaypoint(s.world,u,goal),d=distance(u,wp);
    act(s,{mx:d>.65?(wp.x-u.x)/d:0,mz:d>.65?(wp.z-u.z)/d:0,interact:u.interactionKind==='civilian'},.13);
  }
  requireWin(s);assert.equal(s.stats.kills,0);assert.equal(s.stats.rescued,s.civilians.length);
  assert.equal(s.mission.rallied,false);assert.ok(s.team.every(u=>u.weapon==='none'));
});

test('snow weapon pickup, finite ammunition, overheat lock, ice cooling and manual reload',()=>{
  const s=deploy({chapter:4,weather:'sun'}),u=s.team[0];assert.equal(s.weather,'snow');
  const gun=s.pickups.find(p=>p.kind==='mg'),snow=s.pickups.find(p=>p.kind==='snow');
  Object.assign(u,{x:gun.x,z:gun.z,y:0});act(s,{interact:true});assert.equal(u.weapon,'mg');
  Object.assign(u,{x:snow.x,z:snow.z,y:0});act(s,{interact:true});assert.equal(u.snow,3);
  const loaded=u.ammo;
  for(let i=0;i<80&&!u.overheated;i++)act(s,{fire:true},.07);
  assert.ok(u.overheated);assert.ok(u.ammo<loaded);assert.ok(u.recoil>0);
  const hot=u.heat,stalled=u.ammo;act(s,{fire:true},.17);assert.equal(u.ammo,stalled);
  act(s,{cool:true});assert.ok(!u.overheated&&u.heat<hot-48);assert.equal(u.snow,2);
  const pre=u.ammo+u.reserve;act(s,{reload:true});assert.ok(u.reloading>0);
  act(s,{},WEAPONS.mg.reload+.05);assert.equal(u.ammo,WEAPONS.mg.clip);assert.equal(u.ammo+u.reserve,pre);
  const sprinter=deploy({chapter:4}),a=sprinter.team[0],aimed=deploy({chapter:4}),b=aimed.team[0];
  const start={x:a.x,z:a.z};act(sprinter,{mz:-1,sprint:true},1);act(aimed,{mz:-1,aim:true},1);
  assert.ok(a.stamina<90 && b.stamina===100);assert.ok(distance(a,start)>distance(b,start)*1.8);
  requireWin(playWithMarkers(s));
});

test('saluting, priced shop items, finite coins, real support strike and range enforcement',()=>{
  const s=deploy({chapter:3,weather:'sun'}),u=s.team[0];
  assert.ok(SHOP_ITEMS.every(p=>p.id&&p.price>0&&p.description));
  const before=u.coins;act(s,{buy:'heavy'});assert.equal(u.coins,before);assert.equal(u.weapon,'none');
  Object.assign(u,s.world.shop);act(s,{interact:true});assert.ok(u.salute>0&&u.nearShop);
  act(s,{buy:'light'});assert.equal(u.weapon,'smg');assert.equal(u.coins,before-SHOP_ITEMS.find(p=>p.id==='light').price);
  act(s,{buy:'heavy'});assert.equal(u.weapon,'smg');
  u.coins=90;act(s,{buy:'heavy'});assert.equal(u.weapon,'mg');
  const live=s.enemies.filter(e=>e.hp>0).length;act(s,{buy:'beacon'});
  assert.ok(s.enemies.filter(e=>e.hp>0).length<live);assert.ok(s.effects.some(e=>e.team==='beacon'));
});

test('outbreak one-second unharmed deployment, four finite reinforcements and varied civilian-hunting mobs',()=>{
  for(const squadSize of [1,7,12]) {
    const s=createGame({chapter:5,stage:1,squadSize,seed:67},[human]);
    assert.equal(s.team.length,squadSize);stepGame(s,{},s.phaseDurations.plane);
    stepGame(s,{},.99);assert.equal(s.phase,'drop');stepGame(s,{},.01);assert.equal(s.phase,'active');
    assert.ok(s.team.every(u=>u.hp===u.maxHp));assert.ok(s.civilians.length>70);
    assert.ok(['crawler','shambler','wisp','raider','brute'].every(kind=>s.enemies.some(e=>e.kind===kind)));
    stepGame(s,{},3);assert.equal(s.team.length,squadSize+4);assert.equal(s.team.filter(u=>u.reinforcement).length,4);
    stepGame(s,{},4);assert.equal(s.team.length,squadSize+4);
  }
  const abandoned=deploy({chapter:5,squadSize:1,stage:1,seed:67});
  stepGame(abandoned,{},150);assert.equal(abandoned.phase,'lost');assert.equal(abandoned.stats.dead,71);
  assert.equal(abandoned.civilians.filter(c=>c.status==='dead').length,71);
});

test('outbreak can be won by one novice, and 70 losses are accepted only once the last finite wave clears',()=>{
  const s=deploy({chapter:5,stage:1,squadSize:1});requireWin(playWithMarkers(s,220));
  assert.equal(s.wave,s.waveCount);assert.equal(s.stats.kills,s.mission.plannedKills);assert.ok(s.stats.dead<=70);
  const edge=deploy({chapter:5,squadSize:4});
  for(const c of edge.civilians.slice(0,70)){c.status='dead';c.hp=0;}edge.stats.dead=70;
  act(edge,{});assert.equal(edge.phase,'active');
  // Isolate the exact end-of-final-batch boundary after the complete playable route above.
  edge.wave=edge.waveCount;for(const e of edge.enemies){e.hp=0;e.corpse=0;}
  act(edge,{});requireWin(edge);assert.equal(edge.stats.dead,70);
  const award={...edge.reward};stepGame(edge,{},120);assert.deepEqual(edge.reward,award);
});
test('reinforcements draw varied weapons that the player can collect from their own supply sites',()=>{
  const loadouts=new Set();
  for(let seed=1;seed<=8;seed++){
    const s=deploy({chapter:5,stage:1,seed,squadSize:12});
    stepGame(s,{},2.2);
    const helpers=s.team.filter(u=>u.reinforcement);
    assert.equal(helpers.length,4);
    assert.equal(new Set(helpers.map(u=>u.depot)).size,4);
    for(const u of helpers)assert.ok(s.pickups.some(p=>p.depot===u.depot&&p.weapon===u.weapon));
    loadouts.add(helpers.map(u=>u.weapon).join('/'));
  }
  assert.ok(loadouts.size>1);
});

test('persistent experience and each of the 30 paid ranks improve distinct in-game attributes',()=>{
  let lastHp=0,lastDamage=0;
  for(let rank=0;rank<=30;rank++) {
    const s=deploy({chapter:1,task:'clear'},[{...human,armorRank:rank,weaponRank:rank}]);
    const u=s.team[0],e=s.enemies[0];
    assert.ok(u.maxHp>lastHp);lastHp=u.maxHp;
    // Same seed, character, clearing and distance leave only the weapon upgrade variable in the shot.
    Object.assign(e,{x:u.x,z:u.z-3,y:0,hp:250,maxHp:250});
    act(s,{az:-1,fire:true},.01);const damage=250-e.hp;
    assert.ok(damage>lastDamage,`rank ${rank} damage ${damage} vs ${lastDamage}`);lastDamage=damage;
  }
  const hp=level=>createGame({chapter:1},[{...human,level}]).team[0].maxHp;
  assert.ok(hp(2)>hp(1) && hp(25)>hp(2) && hp(99)>hp(98));
});
test('a low-difficulty campaign playthrough reaches a win in all 155 stages using normal inputs and earned upgrades',()=>{
  const misses=[];
  let coins=120,xp=0,armorRank=0,weaponRank=0;
  for(let chapter=1;chapter<=5;chapter++){
    for(let stage=1;stage<=28+chapter;stage++){
      const level=1+Math.floor((Math.sqrt(1+8*xp/100)-1)/2);
      const profile={...human,level,armorRank,weaponRank};
      const seed=400*stage+911+chapter;
      const s=deploy({chapter,stage,seed,squadSize:4,difficulty:0},[profile]);
      playWithMarkers(s,260);
      if(s.phase!=='won'){
        const actor=s.team[0];
        misses.push({chapter,stage,seed,phase:s.phase,task:s.mission.type,objective:s.objective.title,
          pos:[actor.x,actor.z].map(Math.round),target:actor.targetMarker,info:s.resultReason||s.event.text});
        continue;
      }
      coins+=s.reward.coins;xp+=s.reward.xp;
      const rank=Math.min(armorRank,weaponRank),price=75+50*rank;
      if(rank<30&&coins>=price){coins-=price;if(weaponRank<=armorRank)weaponRank++;else armorRank++;}
    }
  }
  assert.deepEqual(misses,[]);
});
