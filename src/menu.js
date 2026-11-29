import { CHAPTERS, DIFFICULTIES, TASKS, WEATHERS, ROLES, SKINS, LOADOUTS, TOTAL_STAGES, chapterOf, pad, xpLevel, xpAt, upgradeCost, escapeHtml as esc, icon, duration } from './data.js';

const asset = name => `./assets/art/${name}.webp`;
const releaseUrl = 'https://github.com/youlinh/fireteam-coop/releases/latest';
export const portrait = skin => `background-image:url('${asset(Object.hasOwn(SKINS,skin) ? skin : 'camo')}')`;
const art = chapter => `background-image:url('${asset(chapter.art)}')`;
export const action = (key,label,glyph,primary=false,extra='') => `<button class="button ${primary?'primary':''}" data-do="${key}" ${extra}>${glyph?icon(glyph):''}${label}</button>`;
const textLink = (key,label) => `<button class="text-link" data-do="${key}">${label}${icon('arrow-up-right')}</button>`;
export const head = (en,title,aside='') => `<div class="page-head"><div><div class="kicker">${en}</div><h1>${title}</h1></div>${aside?`<div class="head-aside">${aside}</div>`:''}</div>`;
const panelHead = (title,extra='') => `<div class="panel-head"><h2>${title}</h2>${extra}</div>`;
const modeName = config => config.mode === 'campaign' ? '战役推进' : '自由行动';
export const squadCount = config => config.chapter === 5 ? config.squadSize : 4;
export const modalHead = (en,title) => `<header class="modal-head"><div><div class="kicker">${en}</div><h2>${title}</h2></div><button class="icon-button" data-do="close" aria-label="关闭">${icon('x')}</button></header>`;
const group = (title,body) => `<div class="form-group"><span class="group-title">${title}</span>${body}</div>`;
const options = (map,val) => Object.entries(map).map(([key,name])=>`<option value="${key}"${String(val)===key?' selected':''}>${esc(name)}</option>`).join('');
const fieldSelect = (title,id,choices,value) => `<label class="field"><span>${title}</span><select data-field="${id}">${options(choices,value)}</select></label>`;
const segment = (key,value,name,selected) => `<button type="button" class="segment ${selected?'selected':''}" aria-pressed="${selected}" data-pick="${key}" data-value="${esc(value)}">${esc(name)}</button>`;
const segments = (key,choices,value) => `<div class="segments">${Object.entries(choices).map(([id,name])=>segment(key,id,name,String(value)===id)).join('')}</div>`;
export function identity(save) {
  return `<span class="coin-chip" title="基地金币">${icon('coins')} ${save.coins.toLocaleString('zh-CN')}</span><button class="profile-chip" data-page="gear" aria-label="打开队员整备"><span class="portrait tiny" style="${portrait(save.skin)}"></span><span><strong>${esc(save.name)}</strong><small>LV.${pad(xpLevel(save.xp))}</small></span>${icon('caret-down')}</button>`;
}
export function hall(save,c,room) {
  const ch=chapterOf(c.chapter), personal=room?.members?.length ?? 1, size=squadCount(c);
  const zoneCards=CHAPTERS.map(z=>`<button class="zone ${c.chapter===z.id?'chosen':''}" data-zone="${z.id}" aria-label="选择战区${z.id} ${z.name}" aria-pressed="${c.chapter===z.id}"><span class="zone-bg" style="${art(z)}"></span><span class="zone-num">${pad(z.id)} / 05</span>${c.chapter===z.id?`<span class="zone-check">${icon('check')}</span>`:''}<span class="zone-info"><strong>${z.name}</strong><small>${z.code} · ${z.count} 关</small></span></button>`).join('');
  const members=[save.skin,'shadow','black','visor'];
  return head('OPERATIONS HUB','行动大厅',`${icon('radio')}<span>小队待命</span>`) +
    `<section class="hero" aria-label="当前行动"><span class="hero-image" style="${art(ch)}"></span><span class="hero-corner"></span><div class="hero-content"><div class="hero-tags"><span class="sector-tag">${icon('crosshair-simple')} SECTOR ${pad(ch.id)}</span><span class="chapter-label">${modeName(c)} · 第 ${pad(c.stage)} 关</span></div><h2>${ch.operation}</h2><div class="hero-en">${ch.en}</div><p>${ch.brief}</p><div class="hero-actions">${action('deploy',room?'前往房间':'开始行动','play',true)}<button class="button ghost" data-do="configure">${icon('sliders-horizontal')}任务配置</button></div></div><div class="hero-nav"><output>${pad(ch.id)} / 05</output><button class="icon-button" data-do="prev-zone" aria-label="上一个战区">${icon('caret-left')}</button><button class="icon-button" data-do="next-zone" aria-label="下一个战区">${icon('caret-right')}</button></div></section>
    <div class="section-top"><h2>战区选择</h2><span class="muted">5 个战区 <span class="count-chip">/</span> ${TOTAL_STAGES} 关行动</span></div><div class="zone-list" aria-label="五个战区">${zoneCards}</div>
    <div class="lower-grid"><section class="panel">${panelHead('行动简报',textLink('configure','配置'))}<div class="summary-line"><span>${icon('flag-pennant')}${modeName(c)}</span><span>${icon('mountains')}${DIFFICULTIES[c.difficulty]}</span><span>${icon('map-pin')}${ch.ground}</span></div><div class="progress-meta"><span>战役通关进度</span><b>${pad(save.campaignCleared)} / ${TOTAL_STAGES}</b></div><div class="bar"><b style="width:${save.campaignCleared/TOTAL_STAGES*100}%"></b></div></section>
    <section class="panel">${panelHead('出勤小队',textLink('room-page','小队联机'))}<div class="squad-row">${members.slice(0,Math.min(size,4)).map((skin,i)=>`<div class="squad-tile portrait" style="${portrait(skin)}"><span>${i<personal?'P'+(i+1):'AI'}</span></div>`).join('')}<div class="squad-meta"><strong>${size} 人小队</strong><small>${personal} 名玩家 · ${Math.max(0,size-personal)} 名 AI</small></div></div></section></div>`;
}
export function configSheet(draft,save) {
  const ch=chapterOf(draft.chapter);
  const firstIndex=CHAPTERS.slice(0,ch.id-1).reduce((n,z)=>n+z.count,0);
  const available=draft.mode==='free'?ch.count:Math.max(1,Math.min(ch.count,save.campaignCleared-firstIndex+1));
  const stages = Object.fromEntries(Array.from({length:available},(_,i)=>[i+1,`第 ${pad(i+1)} 关`]));
  return modalHead('MISSION SETUP','任务配置') +
    `<div class="segments">${segment('mode','campaign','战役推进',draft.mode==='campaign')}${segment('mode','free','自由行动',draft.mode==='free')}</div><div class="inset">${draft.mode==='campaign'?`战役按顺序解锁，城市 29 关起步。已通过 ${save.campaignCleared} / ${TOTAL_STAGES} 关。`:'全部战区和关卡均可选择。自由行动也能获得经验与基地金币。'}</div>
    <div class="config-grid stack-gap">${fieldSelect('战区','chapter',Object.fromEntries(CHAPTERS.filter(z=>draft.mode==='free'||CHAPTERS.slice(0,z.id-1).reduce((n,ch)=>n+ch.count,0)<=save.campaignCleared).map(z=>[z.id,z.name])),draft.chapter)}${fieldSelect('行动关卡','stage',stages,draft.stage)}
    ${ch.id===1?fieldSelect('任务类型','task',TASKS,draft.task):''}${ch.id===3?fieldSelect('战场天气','weather',Object.fromEntries(Object.entries(WEATHERS).filter(([k])=>k!=='snow')),draft.weather):''}
    ${ch.id===5?fieldSelect('开局队伍人数','squadSize',Object.fromEntries(Array.from({length:12},(_,i)=>[i+1,(i+1)+' 人'])),draft.squadSize):''}</div>
    ${group('难度段位',`<div class="option-grid">${DIFFICULTIES.map((v,i)=>segment('difficulty',i,v,i===draft.difficulty)).join('')}</div>`)}
    <footer class="modal-foot">${action('close','取消')}${action('apply-config','保存配置','check',true)}</footer>`;
}
export function gear(save) {
  const lvl=xpLevel(save.xp);
  const rankRow=(key,title,desc)=>`<div class="row-set"><div><strong>${title} <span class="orange mono">+${save[key]}</span></strong><small>${desc}</small></div><button class="small-button" data-upgrade="${key}" ${save[key]>=30||save.coins<upgradeCost(save[key])?'disabled':''}>${icon('coins')}${save[key]>=30?'已满级':upgradeCost(save[key])+' 升级'}</button></div>`;
  return head('LOADOUT','装备整备',`${icon('coins')} 基地金币 ${save.coins}`)+
    `<div class="gear-grid"><div class="operator-card" style="${portrait(save.skin)}"><div class="operator-id"><small>OPERATOR / LV.${pad(lvl)}</small><h2>${esc(save.name)}</h2><p>${ROLES[save.role]} · ${SKINS[save.skin]}</p><div class="progress-meta"><span>角色经验</span><b>${save.xp-xpAt(lvl)} / ${xpAt(lvl+1)-xpAt(lvl)} XP</b></div><div class="bar"><b style="width:${100*(save.xp-xpAt(lvl))/(xpAt(lvl+1)-xpAt(lvl))}%"></b></div></div></div>
    <div class="gear-stack"><section class="panel">${panelHead('队员装具',textLink('rename','修改呼号'))}${group('职业',segments('role',ROLES,save.role))}${group('外观',segments('skin',SKINS,save.skin))}${group('首选装备',segments('weapon',LOADOUTS,save.weapon))}<p class="hint stack-gap">现代战场空手降落，装备需在落点附近拾取。</p></section><section class="panel">${panelHead('永久升级')}${rankRow('weaponRank','武器强化','提升角色装备的射击伤害。')}${rankRow('armorRank','护具强化','提升出勤队员的生命上限。')}<p class="hint stack-gap">行动结算获得基地金币。战地军需商人使用本局挣取的行动金币。</p></section></div></div>`;
}
export function roomScreen(save,room,id,info,canConnect) {
  const heading=head('SQUAD NETWORK','小队联机',`${icon('broadcast')} 同一局域网`);
  const addresses=info?.lanUrls?.filter(url=>/^https?:\/\//.test(url)) ?? [];
  const guide=`<section class="panel">${panelHead('与朋友一起加入')}<ul class="plain-list"><li>将设备接入同一个 Wi-Fi，在电脑上打开「启动联机.cmd」。</li><li>朋友在浏览器打开房主电脑显示的地址，进入「小队联机」，输入房间码。</li><li>普通战区固定四人，缺员由 AI 补位。末日战区可由房主设置开局人数。</li></ul>${addresses.length?`<div class="stack-gap">${addresses.map(url=>`<div class="address-link">${esc(url)}</div>`).join('')}</div>`:canConnect?'':`<p class="stack-gap"><a href="${releaseUrl}" target="_blank" rel="noopener noreferrer">下载局域网联机版 ${icon('arrow-up-right')}</a></p>`}</section>`;
  if (!room) return heading+`<div class="two-col"><section class="panel">${panelHead('局域网房间')}<p>一名玩家创建房间，其他玩家使用房间码加入同场行动。</p>${canConnect?'':`<div class="inset">${location.protocol==='file:'?'当前已打开离线版。双击项目中的「启动联机.cmd」即可进入联机大厅。':'此地址提供静态游戏。启动配套的局域网服务后即可组队。'}</div>`}<div class="room-entry">${action('create-room','创建房间','users-three',true,canConnect?'':'disabled')}</div><div class="form-group"><label class="field"><span>加入已有房间</span></label><form class="room-entry" id="join-form"><input class="code-input" name="room-code" aria-label="房间码" placeholder="房间码" autocomplete="off" maxlength="8" required><button class="button" ${canConnect?'':'disabled'}>${icon('sign-in')}加入</button></form></div></section>${guide}</div>`;
  const isHost = room.hostId === id, c=room.config, ch=chapterOf(c.chapter), count=squadCount(c);
  return heading+`<div class="two-col"><section class="panel">${panelHead('小队准备室',`<span class="badge">${room.phase==='playing'?'行动中':room.phase==='ended'?'行动结束':'等待出动'}</span>`)}<div class="progress-meta"><span>房间码</span><span>真人 ${room.members.length} / ${count}</span></div><div class="room-code">${esc(room.code)}</div><div class="member-list">${room.members.map(m=>`<div class="member"><span class="portrait tiny" style="${portrait(m.skin)}"></span><strong>${esc(m.name)}</strong><span class="muted">${m.id===id?'我':''}</span><span class="badge">${m.id===room.hostId?'房主':'队员'}</span></div>`).join('')}</div><p class="hint">空余 ${Math.max(0,count-room.members.length)} 个位置由 AI 队友补齐。</p><div class="room-entry">${isHost?action(room.phase==='ended'?'reset-room':'start-room',room.phase==='ended'?'返回准备室':'全队出动','play',true,room.phase==='playing'?'disabled':''):''}${action('leave-room','离开房间','sign-out')}</div></section><div class="column"><section class="panel">${panelHead('本次行动',isHost&&room.phase==='lobby'?textLink('configure','配置'):'')}<h3>${ch.operation} · 第 ${pad(c.stage)} 关</h3><p class="stack-gap">${modeName(c)} · ${DIFFICULTIES[c.difficulty]} · ${count} 人出勤</p></section>${guide}</div></div>`;
}
export function history(save) {
  const metrics=[['出勤次数',save.runs],['行动胜利',save.wins],['清除目标',save.kills],['获救市民',save.rescued]];
  return head('SERVICE RECORD','行动记录')+`<div class="metric-row">${metrics.map(([k,v])=>`<div class="metric"><strong>${pad(v)}</strong><span>${k}</span></div>`).join('')}</div><section class="panel">${panelHead('最近行动',`<small class="muted">保留最近 40 次</small>`)}${save.records.length?`<table class="record-table"><thead><tr><th>结果</th><th>战区 / 关卡</th><th>用时</th><th>基地金币</th><th>日期</th></tr></thead><tbody>${save.records.map(r=>`<tr><td>${r.won?'胜利':'未完成'}</td><td>${chapterOf(r.chapter).name} / ${pad(Number(r.stage))}</td><td>${duration(r.seconds)}</td><td>+${Number(r.coins)||0}</td><td>${new Date(r.at).toLocaleDateString('zh-CN',{month:'numeric',day:'numeric'})}</td></tr>`).join('')}</tbody></table>`:`<p class="empty">完成第一次行动后，可在这里查看战果、奖励和用时。</p>${action('home','进入行动大厅','arrow-right')}`}</section>`;
}
export function helpContent() {
  return `<div class="row-set"><div><strong>移动与冲刺</strong><small>WASD 或方向键移动，按住 Shift 冲刺。鼠标中键拖动或 Q、C 转动镜头。手机用左摇杆移动，滑动战场空白处环顾。</small></div>${icon('sneaker-move')}</div><div class="row-set"><div><strong>瞄准与射击</strong><small>移动鼠标瞄准，左键开火，右键精瞄。空格或手机开火键可配合辅助瞄准。手机拖动开火键调整方向。</small></div>${icon('crosshair')}</div><div class="row-set"><div><strong>互动与补给</strong><small>E 拾取、营救和操作目标，R 换弹，F 使用雪球降温。靠近军需商人按 B 交易。手机使用同名按钮。</small></div>${icon('hand-grabbing')}</div><div class="row-set"><div><strong>地图与菜单</strong><small>按 V 或点镜头按钮可切换近距跟随与战术俯视。按 M 查看地图，Esc 打开行动菜单。</small></div>${icon('map-trifold')}</div>`;
}
export function settings(save) {
  const s=save.settings;
  function toggle(key,title){return `<div class="switch-line"><strong>${title}</strong><button class="toggle ${s[key]?'on':''}" role="switch" aria-label="${title}" aria-checked="${s[key]}" data-toggle="${key}"></button></div>`;}
  return head('PREFERENCES','游戏设置')+`<div class="two-col"><section class="panel">${panelHead('画面与控制')}${group('画质',segments('quality',{low:'流畅',standard:'标准',high:'精细'},s.quality))}${group('默认镜头',segments('camera',{follow:'近距跟随',tactical:'战术俯视'},s.camera))}${toggle('shake','镜头震动')}${toggle('autoAim','键盘与触屏辅助瞄准')}${toggle('sound','游戏音效')}<label class="field stack-gap"><span>音量 <output id="volume-value">${s.volume}%</output></span><input type="range" min="0" max="100" value="${s.volume}" aria-label="音量" id="volume"></label></section><section class="panel">${panelHead('操作指南')}${helpContent()}</section></div>`;
}
