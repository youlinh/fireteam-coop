import { stepGame, WEAPONS, SHOP_ITEMS } from './sim.js';
import { visible } from './world.js';
import { createView } from './view.js';
import { CHAPTERS, DIFFICULTIES, WEATHERS, TOTAL_STAGES, absoluteStage, chapterOf, pad, duration, icon, escapeHtml as esc } from './data.js';
import { helpContent, portrait } from './menu.js';
import { drawMap, mapLegend, targetFor } from './radar.js';
import { LocalMotion, SnapshotMotion } from './render-motion.js';

const emptyInput=()=>({mx:0,mz:0,ax:0,az:-1,fire:false,aim:false,sprint:false});
const norm=(x,z)=>{const d=Math.hypot(x,z);return d>.0001?{x:x/d,z:z/d}:{x:0,z:0};};
const direction=(dx,dz)=>['↑','↗','→','↘','↓','↙','←','↖'][Math.round(Math.atan2(dx,-dz)/(Math.PI/4)+8)%8];
const touchButton=(key,label,glyph)=>`<button class="touch-key" data-act="${key}" aria-label="${label}">${icon(glyph)}<small>${label}</small></button>`;
function battleHTML(initial) {
  const ch=chapterOf(initial.config.chapter);
  return `<canvas class="world-canvas" aria-label="三维行动战场"></canvas><div class="damage-glass"></div><div class="hud">
    <div class="mission-box hudplate"><div class="hud-code"><span class="hud-dot"></span> SECTOR ${pad(ch.id)} <b>/</b> ${ch.name} · ${pad(initial.config.stage)}</div><h2 id="mission-name">空降部署</h2><div id="mission-line"></div><div class="mission-meter"><b></b></div><div class="mission-bottom"><span id="objective-progress"></span><span id="objective-bearing"></span></div><div class="field-info"></div></div>
    <div class="bearing-strip" aria-hidden="true">┊ ┊ <b>北</b> ┊ ┊</div>
    <div class="radar-wrap"><button class="minimap" data-act="map" aria-label="打开战术地图"><canvas width="170" height="170"></canvas><span>N</span><i class="ph ph-corners-out"></i></button><div class="radar-caption"><span id="battle-weather"></span><b id="battle-clock">00:00</b></div></div>
    <button class="hud-menu" data-act="menu" aria-label="行动菜单">${icon('pause')}</button>
    <button class="camera-switch" data-act="camera" title="V 切换视角" aria-label="切换视角">${icon('video-camera')}<span>视角</span></button>
    <div class="phase-card"><small>FIRETEAM / AIRBORNE</small><h3></h3><p></p></div><div class="radio-message"><i class="ph ph-radio"></i><span></span></div>
    <div class="vitals hudplate"><div class="avatar-hud portrait"></div><div class="vital-info"><div class="vital-name"><strong></strong><small></small></div><div class="hp-line"><b></b></div><div class="stamina-line"><b></b></div><div class="vital-numbers"><span id="hp-number"></span><span id="team-number"></span></div></div></div>
    <div class="ammo hudplate"><div class="gun-label"></div><div class="ammo-values"><b></b><em>/</em><span></span></div><div class="heat-line"><b></b></div><small class="heat-label"></small></div>
    <div class="context-row"><button data-act="interact" class="action-hint"><kbd>E</kbd><span>互动</span></button><button data-act="shop" class="action-hint" hidden><kbd>B</kbd><span>军需交易</span></button></div>
    <div class="key-guide"><span><kbd>WASD</kbd> 移动</span><span><kbd>鼠标</kbd> 瞄准开火</span><span><kbd>中键拖动</kbd> 环顾</span><span><kbd>R</kbd> 换弹</span><span><kbd>M</kbd> 地图</span></div>
    <div class="touch-controls"><div class="stick movement" role="group" aria-label="移动摇杆"><span></span></div><div class="touch-tools">${touchButton('reload','换弹','arrows-clockwise')}${touchButton('cool','降温','snowflake')}${touchButton('aim','精瞄','crosshair')}${touchButton('sprint','冲刺','sneaker-move')}</div><button class="fire-pad" data-hold="fire" aria-label="按住射击，拖动瞄准">${icon('crosshair-simple')}<small>开火</small></button></div>
  </div><section class="battle-cover" role="dialog" aria-modal="true" hidden><div class="battle-window"></div></section>`;
}
export function beginBattle({root,initial,id,client,settings,audio,onResult,onAction,onCamera}) {
  const abort=new AbortController(),listen=(node,event,handler,opts={})=>node.addEventListener(event,handler,{...opts,signal:abort.signal});
  root.innerHTML=battleHTML(initial);
  const q=s=>root.querySelector(s),hud=q('.hud'),canvas=q('.world-canvas'),cover=q('.battle-cover'),windowBox=q('.battle-window');
  const view=createView(canvas,settings);
  const refs={};
  for(const k of ['mission-name','mission-line','objective-progress','objective-bearing','battle-weather','battle-clock','hp-number','team-number']) refs[k]=q('#'+k);
  let state=initial,shownEvent=-1,radioUntil=0,panel=null,settled=false,exiting=false,disposed=false;
  const motion=client?new SnapshotMotion(state,performance.now(),client.room?.matchId):new LocalMotion(state);
  let last=performance.now(),accum=0,uiAt=-1000,raf=0,oldHp=null,hitUntil=0,lastAudioAmmo=null,keyboardFire=false,touchFire=false,touchAim=false,touchSprint=false;
  let mousePoint=null,mouseFire=false,mouseAim=false,aimDrag=null,stick={x:0,z:0},lastAim={x:0,z:-1},pulses={},keys=new Set(),result=null,pendingShop=false;
  const me=()=>state.team.find(p=>p.id===id);
  const set=(node,value)=>{const text=String(value);if(node.textContent!==text)node.textContent=text;};
  const button=(key,label,glyph='')=>`<button class="button ${key==='resume'||key==='next'||key==='again'?'primary':''}" data-act="${key}">${glyph?icon(glyph):''}${esc(label)}</button>`;
  function resetControls(){keys.clear();mouseFire=mouseAim=keyboardFire=touchFire=touchSprint=touchAim=false;aimDrag=null;stick={x:0,z:0};pulses={};q('.movement span').style.transform='translate(-50%,-50%)';q('.fire-pad').classList.remove('held');if(client&&!settled)client.input(emptyInput());}
  function closePanel(){
    if(panel==='result')return;
    panel=null;cover.hidden=true;windowBox.innerHTML='';last=performance.now();accum=0;
    if(!client)motion.reset(state);
    hud.classList.remove('covered');
  }
  function openPanel(type){
    if(settled&&type!=='result')return;
    if(type==='shop'&&!me()?.nearShop){radio('靠近地图上的军需商人可打开交易。');return;}
    resetControls();panel=type;cover.hidden=false;hud.classList.add('covered');
    const header=(en,title)=>`<div class="modal-head"><div><div class="kicker">${en}</div><h2>${title}</h2></div>${type==='result'?'':`<button class="icon-button" data-act="resume" aria-label="返回行动">${icon('x')}</button>`}</div>`;
    if(type==='menu')windowBox.innerHTML=header('FIELD CONTROL',client?'行动菜单':'行动暂停')+`<p class="subcopy">${chapterOf(state.config.chapter).operation} · 第 ${pad(state.config.stage)} 关 · ${DIFFICULTIES[state.config.difficulty]}${client?'。房间内的行动继续进行。':''}</p><div class="battle-options">${button('resume','继续行动','play')}${button('map','战术地图','map-trifold')}${button('help','操作指南','keyboard')}${button('quit',client?'离开房间':'撤回大厅','sign-out')}</div>`;
    if(type==='help')windowBox.innerHTML=header('FIELD MANUAL','操作指南')+helpContent()+'<div class="modal-foot">'+button('resume','继续行动','play')+'</div>';
    if(type==='map'){
      const roster=state.team.map(member=>`<li><b>${pad(member.planeNo||member.slot+1)}</b><span>${esc(member.name)}${member.id===id?'（我）':''}</span><small>${esc(WEAPONS[member.weapon]?.name||'空手')}${member.depot?' · '+esc(member.depot):''}</small></li>`).join('');
      windowBox.innerHTML=header('TACTICAL MAP','战术地图')+`<canvas class="large-radar" width="520" height="520" aria-label="实时战术地图"></canvas>${mapLegend()}<p class="hint">${esc(state.objective?.detail||'')}</p><details class="map-team"><summary>小队装备 · ${state.team.length} 人</summary><ul>${roster}</ul></details>`;
      drawMap(q('.large-radar'),state,id,true);
    }
    if(type==='shop'){
      const u=me(),items=SHOP_ITEMS.filter(it=>(it.id!=='snow'||state.config.chapter===4)&&(it.id!=='beacon'||state.config.chapter===3));
      windowBox.innerHTML=header('QUARTERMASTER','战地军需')+`<p class="subcopy">行动金币 <strong class="orange mono">${u.coins}</strong></p><div>${items.map(it=>`<div class="row-set"><div><strong>${esc(it.name)}</strong><small>${esc(it.description)}</small></div><button class="small-button" data-buy="${it.id}" ${u.coins<it.price?'disabled':''}>${icon('coins')} ${it.price}</button></div>`).join('')}</div>`;
    }
    if(type==='result'){
      const won=state.phase==='won',record=result??{},ch=chapterOf(state.config.chapter);
      windowBox.innerHTML=header('AFTER ACTION REPORT',won?'行动胜利':'行动未完成')+`<div class="result-banner ${won?'win':'loss'}">${icon(won?'medal':'shield-chevron')}<div><strong>${ch.operation} · 第 ${pad(state.config.stage)} 关</strong><p>${esc(state.event?.text||state.objective?.title||'')}</p></div></div><div class="metric-row compact">${[[state.stats.kills,'清除'],[state.stats.rescued,'获救'],[state.stats.dead,'遇难'],[duration(state.time),'用时']].map(([v,k])=>`<div class="metric"><strong>${esc(v)}</strong><span>${k}</span></div>`).join('')}</div><div class="rewards"><span>${icon('coins')} +${record.coins??0} 金币</span><span>${icon('trend-up')} +${record.xp??0} XP</span></div><div class="modal-foot">${client?button('lobby','返回小队房间','users-three'):button('quit','返回大厅','house')+button(won&&absoluteStage(ch.id,state.config.stage)<TOTAL_STAGES?'next':'again',won&&absoluteStage(ch.id,state.config.stage)<TOTAL_STAGES?'下一行动':'再次出动','play')}</div>`;
    }
  }
  function radio(text){if(!text)return;set(q('.radio-message span'),text);q('.radio-message').classList.add('visible');radioUntil=performance.now()+3000;}
  function nearestAim(p){
    let best=null,bestDistance=Infinity;
    for(const e of state.enemies){if(e.hp<=0)continue;const dx=e.x-p.x,dz=e.z-p.z,d=dx*dx+dz*dz;if(d<bestDistance&&visible(state.world,p.x,p.z,(p.y||0)+1,e.x,e.z,(e.y||0)+1)){best=e;bestDistance=d;}}
    return best?norm(best.x-p.x,best.z-p.z):null;
  }
  function getInput(){
    const u=me();if(panel||!u)return emptyInput();
    let mx=stick.x+Number(keys.has('KeyD')||keys.has('ArrowRight'))-Number(keys.has('KeyA')||keys.has('ArrowLeft'));
    let mz=stick.z+Number(keys.has('KeyS')||keys.has('ArrowDown'))-Number(keys.has('KeyW')||keys.has('ArrowUp'));
    const size=Math.hypot(mx,mz);if(size>1){mx/=size;mz/=size;}
    const motion=view.screenVector(mx,mz);mx=motion.x;mz=motion.z;
    let aim=null;
    if(aimDrag)aim=view.screenVector(aimDrag.x,aimDrag.z);
    else if((keyboardFire||touchFire)&&settings.autoAim)aim=nearestAim(u);
    if(!aim&&mousePoint){const target=view.aimAt(mousePoint.x,mousePoint.y);if(target)aim=norm(target.x-u.x,target.z-u.z);}
    if(!aim&&size>.1)aim=norm(mx,mz);
    if(aim&&(aim.x||aim.z))lastAim=aim;
    return {mx,mz,ax:lastAim.x,az:lastAim.z,fire:mouseFire||keyboardFire||touchFire,aim:mouseAim||touchAim,sprint:touchSprint||keys.has('ShiftLeft')||keys.has('ShiftRight')};
  }
  function switchAction(key){
    if(!key||disposed||exiting)return;
    if(['quit','again','next','lobby'].includes(key)){
      exiting=true;Promise.resolve(onAction(key,state)).catch(e=>{exiting=false;radio(e.message);});return;
    }
    if(key==='resume'){closePanel();return;}
    if(['menu','map','shop','help'].includes(key)){if(panel===key)closePanel();else openPanel(key);return;}
    if(panel)return;
    if(key==='camera'){
      if(canvas.dataset.renderer!=='webgl')return;
      const mode=view.mode==='follow'?'tactical':'follow';
      view.setMode(mode);onCamera?.(mode);
      radio(mode==='follow'?'近距跟随 · 拖动战场旋转镜头':'战术俯视');
      return;
    }
    if(key==='aim'){touchAim=!touchAim;q('[data-act="aim"]').classList.toggle('selected',touchAim);return;}
    if(key==='sprint'){touchSprint=!touchSprint;q('[data-act="sprint"]').classList.toggle('selected',touchSprint);return;}
    if(['interact','cool','reload'].includes(key)){pulses[key]=true;if(key==='reload')audio.click();if(key==='interact'&&me()?.interactionKind==='shop')pendingShop=true;}
  }
  listen(root,'click',e=>{
    const b=e.target.closest('button');if(!b||b.disabled)return;
    if(b.dataset.buy){pulses={buy:b.dataset.buy};closePanel();audio.click();return;}
    switchAction(b.dataset.act);
  });
  const actionKeys={KeyE:'interact',KeyR:'reload',KeyF:'cool',KeyB:'shop',KeyM:'map',KeyV:'camera',Escape:'menu'};
  listen(window,'keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey)return;
    if(e.code==='Space'||e.code.startsWith('Arrow')||actionKeys[e.code])e.preventDefault();
    if(e.repeat)return;
    if(e.code==='Escape'&&panel){closePanel();return;}
    if(actionKeys[e.code]){switchAction(actionKeys[e.code]);return;}
    if(panel)return;
    keys.add(e.code);if(e.code==='Space')keyboardFire=true;
  });
  listen(window,'keyup',e=>{keys.delete(e.code);if(e.code==='Space')keyboardFire=false;});
  listen(root,'contextmenu',e=>e.preventDefault());
  const onBattleSurface=e=>e.target.tagName==='CANVAS'&&!e.target.closest('button,.battle-cover');
  let orbitDrag=null;
  listen(root,'pointermove',e=>{
    if(panel)return;
    if(orbitDrag?.id===e.pointerId){
      const dx=e.clientX-orbitDrag.x,dy=e.clientY-orbitDrag.y;
      view.orbit(dx*.006,-dy*.004);orbitDrag.x=e.clientX;orbitDrag.y=e.clientY;mousePoint=null;
      return;
    }
    if(e.pointerType==='mouse'&&onBattleSurface(e))mousePoint={x:e.clientX,y:e.clientY};
  });
  listen(root,'pointerdown',e=>{
    if(!onBattleSurface(e)||panel)return;
    if(canvas.dataset.renderer==='webgl'&&(e.button===1||e.pointerType==='touch')){
      e.preventDefault();orbitDrag={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);return;
    }
    if(e.pointerType==='mouse'){mousePoint={x:e.clientX,y:e.clientY};if(e.button===2)mouseAim=true;if(e.button===0)mouseFire=true;}
  });
  listen(window,'pointerup',e=>{if(e.pointerType==='mouse'){if(e.button===2)mouseAim=false;if(e.button===0)mouseFire=false;}});
  const endOrbit=e=>{if(orbitDrag?.id===e.pointerId)orbitDrag=null;};
  listen(window,'pointerup',endOrbit);listen(window,'pointercancel',endOrbit);listen(canvas,'lostpointercapture',endOrbit);
  const joy=q('.movement'),knob=joy.firstElementChild,fire=q('.fire-pad');
  let joyId=null,fireId=null,fireStart=null;
  function joyMove(e){if(e.pointerId!==joyId)return;const b=joy.getBoundingClientRect(),r=b.width*.37,dx=e.clientX-b.left-b.width/2,dz=e.clientY-b.top-b.height/2;
    const ratio=Math.min(1,r/(Math.hypot(dx,dz)||1));stick={x:dx*ratio/r,z:dz*ratio/r};knob.style.transform=`translate(calc(-50% + ${dx*ratio}px),calc(-50% + ${dz*ratio}px))`;}
  listen(joy,'pointerdown',e=>{if(joyId!==null)return;e.preventDefault();joyId=e.pointerId;joy.setPointerCapture(e.pointerId);joyMove(e);});
  listen(joy,'pointermove',joyMove);
  const joyEnd=e=>{if(joyId!==e.pointerId)return;joyId=null;stick={x:0,z:0};knob.style.transform='translate(-50%,-50%)';};
  listen(joy,'pointerup',joyEnd);listen(joy,'pointercancel',joyEnd);listen(joy,'lostpointercapture',joyEnd);
  listen(fire,'pointerdown',e=>{if(fireId!==null||panel)return;e.preventDefault();fireId=e.pointerId;fire.setPointerCapture(e.pointerId);fireStart={x:e.clientX,y:e.clientY};aimDrag=null;touchFire=true;fire.classList.add('held');});
  listen(fire,'pointermove',e=>{if(fireId!==e.pointerId||!fireStart)return;const dx=e.clientX-fireStart.x,dy=e.clientY-fireStart.y;aimDrag=Math.hypot(dx,dy)>9?norm(dx,dy):null;});
  const fireEnd=e=>{if(fireId!==e.pointerId)return;fireId=null;aimDrag=null;touchFire=false;fire.classList.remove('held');};
  listen(fire,'pointerup',fireEnd);listen(fire,'pointercancel',fireEnd);listen(fire,'lostpointercapture',fireEnd);
  listen(window,'blur',()=>{resetControls();});
  listen(document,'visibilitychange',()=>{if(document.hidden){resetControls();if(!client&&!panel&&!settled)openPanel('menu');}});
  listen(window,'resize',()=>view.resize());
  function updateHud(now){
    const u=me();if(!u)return;
    const obj=state.objective??{},phase=state.phase,active=phase==='active';
    root.dataset.phase=phase;root.dataset.chapter=state.config.chapter;
    root.dataset.camera=view.mode;
    q('[data-act="camera"]').hidden=canvas.dataset.renderer!=='webgl';
    const headings=['北','西北','西','西南','南','东南','东','东北'];
    set(q('.bearing-strip b'),headings[(Math.round(view.yaw/(Math.PI/4))+8)%8]);
    set(refs['mission-name'],active?(obj.title||'执行任务'):(phase==='plane'?'乘机出发':phase==='drop'?'空降部署':obj.title||'行动结算'));
    set(refs['mission-line'],phase==='plane'&&state.config.chapter===3?`你的随机编号为 ${u.planeNo}，分散落地后先拾取个人装备。`:(obj.detail||chapterOf(state.config.chapter).missions));
    const current=obj.current??0,total=obj.total??0;
    q('.mission-meter b').style.width=`${total?Math.min(100,current/total*100):0}%`;
    set(refs['objective-progress'],total?`任务 ${current} / ${total}`:'行动简报');
    const dest=targetFor(state,u);
    const bearing=dest?view.worldVector(dest.x-u.x,dest.z-u.z):null;
    set(refs['objective-bearing'],active&&dest?`${direction(bearing.x,bearing.z)} ${Math.round(Math.hypot(dest.x-u.x,dest.z-u.z))} m`:'');
    set(refs['battle-weather'],WEATHERS[state.weather]||chapterOf(state.config.chapter).weather);
    set(refs['battle-clock'],pad(Math.floor(state.time/60))+':'+pad(Math.floor(state.time%60)));
    q('.avatar-hud').style.cssText=portrait(u.skin);set(q('.vital-name strong'),u.name);set(q('.vital-name small'),'NO.'+pad(state.config.chapter===3?u.planeNo:u.slot+1));
    const hp=Math.max(0,Math.ceil(u.hp));
    q('.hp-line b').style.width=`${Math.max(0,hp/u.maxHp*100)}%`;
    q('.stamina-line b').style.width=`${u.stamina??100}%`;
    set(refs['hp-number'],`HP ${hp} / ${u.maxHp}`);set(refs['team-number'],`${state.team.filter(p=>p.hp>0).length}/${state.team.length} 人`);
    if(oldHp!==null&&hp<oldHp&&settings.shake){q('.damage-glass').classList.add('hit');hitUntil=now+180;}
    oldHp=hp;if(now>hitUntil)q('.damage-glass').classList.remove('hit');
    set(q('.gun-label'),WEAPONS[u.weapon]?.name||'徒手 · 寻找装备');set(q('.ammo-values b'),u.weapon==='none'?'—':pad(u.ammo||0));set(q('.ammo-values span'),String(u.reserve??0));
    q('.heat-line b').style.width=`${u.heat||0}%`;q('.heat-line').classList.toggle('hot',u.heat>=75);
    set(q('.heat-label'),u.reloading>0?`换弹 ${u.reloading.toFixed(1)}s`:`热量 ${Math.round(u.heat||0)}%${state.config.chapter===4?'  ❄ '+(u.snow||0):''}`);
    const interact=q('.context-row [data-act="interact"]'),canInteract=Boolean(u.interaction);
    interact.classList.toggle('ready',canInteract);set(interact.querySelector('span'),u.interaction||'互动');q('.context-row [data-act="shop"]').hidden=!u.nearShop;
    set(q('.field-info'),state.config.chapter===5?(state.reinforced?'四名援兵已到达':'等待四名援兵'):state.config.chapter===3?`行动金币 ${u.coins||0}`:'');
    q('[data-act="cool"]').hidden=state.config.chapter!==4;
    if(active&&u.ammo<lastAudioAmmo&&lastAudioAmmo!==null&&u.firing)audio.shot(u.weapon);
    lastAudioAmmo=u.ammo;if(active&&u.moving&&u.hp>0&&!panel)audio.foot();
    const phaseBox=q('.phase-card');phaseBox.hidden=!['plane','drop'].includes(phase);
    if(!phaseBox.hidden){
      set(phaseBox.querySelector('h3'),phase==='plane'?'运输机出航':state.config.chapter===5?'无伞速降':'降落伞展开');
      set(phaseBox.querySelector('p'),phase==='plane'?`${chapterOf(state.config.chapter).operation} · ${state.team.length} 人出勤`:(state.config.chapter===5?'一秒着陆 · 无落地伤害':'正在接近行动区域'));
    }
    if(state.event?.id!==undefined&&state.event.id!==shownEvent){shownEvent=state.event.id;if(state.event.text){radio(state.event.text);audio.radio();}}
    if(now>radioUntil)q('.radio-message').classList.remove('visible');
    if(pendingShop&&u.salute>0&&!panel&&!settled){pendingShop=false;openPanel('shop');}
    drawMap(q('.minimap canvas'),state,id);
    if(panel==='map')drawMap(q('.large-radar'),state,id,true);
    if((phase==='won'||phase==='lost')&&!settled){
      settled=true;result=onResult(state);audio.finish(phase==='won');openPanel('result');
    }
  }
  function frame(t){
    if(disposed)return;
    const elapsed=Math.min(.34,Math.max(0,(t-last)/1000));last=t;
    if(!panel&&!settled){const turn=Number(keys.has('KeyC'))-Number(keys.has('KeyQ'));if(turn)view.orbit(turn*elapsed*1.9,0);}
    const input=getInput();
    if(!settled&&(client||!panel)){
      if(client){client.input({...input,...pulses});pulses={};}
      else{
        accum+=elapsed;
        while(accum>=1/30){motion.beforeStep();stepGame(state,{[id]:{...input,...pulses}},1/30);pulses={};accum-=1/30;}
      }
    }
    view.render(client?motion.sample(t):(panel||settled?state:motion.sample(accum*30)),id,elapsed);
    if(t-uiAt>=78||(!settled&&(state.phase==='won'||state.phase==='lost'))){uiAt=t;updateHud(t);}
    if(!disposed)raf=requestAnimationFrame(frame);
  }
  raf=requestAnimationFrame(frame);
  return {
    push(next){if(disposed||!next)return;const n=performance.now();if(!motion.push(next,n,client.room?.matchId))return;state=next;if(!settled&&(next.phase==='won'||next.phase==='lost'))updateHud(n);},
    dispose(){if(disposed)return;disposed=true;abort.abort();cancelAnimationFrame(raf);resetControls();view.dispose();root.replaceChildren();delete root.dataset.phase;delete root.dataset.chapter;}
  };
}
