export const CHAPTERS = [
  { id: 1, name: '城市警戒', operation: '灰港警戒', en: 'GRAYPORT WATCH', code: 'URBAN', art: 'city', count: 29, icon: 'buildings', color: '#e79a48', brief: '随城市特勤小队空降灰港，在街区中搜集物资、护送幸存者，把被困市民带回安全区。', ground: '滨海城区', force: '城市特勤', weather: '晴朗', missions: '救援、搜索、护送与清场' },
  { id: 2, name: '戈壁抓捕', operation: '沙堡追缉', en: 'DUST CITADEL', code: 'DESERT', art: 'desert', count: 30, icon: 'castle-turret', color: '#dca459', brief: '穿过碎石戈壁，登上己方城堡。追踪逃往峡谷的敌人，部分行动需要进入敌堡完成抓捕。', ground: '戈壁堡垒', force: '联合抓捕队', weather: '干燥', missions: '登堡侦察与追缉' },
  { id: 3, name: '现代战场', operation: '风暴集结', en: 'STORM RENDEZVOUS', code: 'WARFARE', art: 'warfare', count: 31, icon: 'parachute', color: '#9eaf70', brief: '四名队员随机编号，空手分散伞降。就地搜寻装备、寻找队友，在风暴来临前完成救援。', ground: '山地军营', force: '现代作战队', weather: '多变', missions: '拾装、会合与灾害救援' },
  { id: 4, name: '雪地前线', operation: '极地回声', en: 'ARCTIC ECHO', code: 'ARCTIC', art: 'arctic', count: 32, icon: 'snowflake', color: '#8ab8cf', brief: '降落在飘雪的高地哨站，拾取机枪与雪球。持续开火会令枪管过热，用雪球降温后继续推进。', ground: '雪原哨站', force: '寒区分队', weather: '降雪', missions: '雪地清场与机枪冷却' },
  { id: 5, name: '僵尸末日', operation: '黎明救援', en: 'DAYBREAK RESCUE', code: 'OUTBREAK', art: 'outbreak', count: 33, icon: 'biohazard', color: '#be9385', brief: '救援队从飞机一秒落地，集合援兵清除所有来敌与怪物。守住市民，第 71 名平民遇难即告失败。', ground: '灾后城区', force: '蓝色救援队', weather: '晨雾', missions: '清除全部敌人并保护市民' }
];

export const DIFFICULTIES = ['低级', '中等', '高级', '王者', '星耀', '无敌', '无穷', '无处', '无数', '迷', '无无敌', '谷歌儿无数', '谷歌儿', '谷歌儿普罗克斯', '青铜', '超威王者', '青铜超威王者', '无数王者', '无敌无数王者', '无敌无数无数王者王者王者'];
export const TASKS = { auto: '按关卡安排', rescue: '营救被困市民', search: '搜索补给物资', escort: '护送幸存者', clear: '清除全部敌人' };
export const WEATHERS = { auto: '随机天气', sun: '晴天', rain: '暴雨', tornado: '龙卷风', quake: '地震', snow: '降雪' };
export const ROLES = { police: '城市警察', swat: '特警', guard: '武警' };
export const SKINS = { camo: '丛林迷彩', shadow: '暗影迷彩', black: '全黑特勤', visor: '护目镜头盔' };
export const LOADOUTS = { rifle: '制式步枪', smg: '轻型冲锋枪', marksman: '精确步枪', mg: '重机枪' };
export const STORAGE_KEY = 'fireteam-operations-v1';
export const defaultConfig = { chapter: 1, stage: 1, difficulty: 0, weather: 'auto', squadSize: 4, task: 'auto', mode: 'campaign' };
export const defaultSettings = { quality: 'standard', camera:'follow', sound: true, volume: 55, shake: true, autoAim: true };
export const TOTAL_STAGES = CHAPTERS.reduce((sum,chapter) => sum + chapter.count, 0);
const range = (value, low, high, fallback = low) => Number.isFinite(Number(value)) ? Math.max(low, Math.min(high, Math.floor(Number(value)))) : fallback;
const choice = (value, choices, fallback) => Object.hasOwn(choices, value) ? value : fallback;
export const pad = number => String(number).padStart(2, '0');
export const chapterOf = number => CHAPTERS[range(number,1,5) - 1];
export const xpLevel = xp => 1 + Math.floor((Math.sqrt(1 + 8 * Math.max(0,xp) / 100) - 1) / 2);
export const xpAt = level => 50 * level * (level - 1);
export const upgradeCost = rank => 75 + 50 * rank;
export const absoluteStage = (chapter,stage) => CHAPTERS.slice(0,chapter-1).reduce((n,c) => n + c.count,0) + stage;
export function locateStage(index) {
  let remaining = range(index,1,TOTAL_STAGES);
  for (const chapter of CHAPTERS) {
    if (remaining <= chapter.count) return {chapter:chapter.id,stage:remaining};
    remaining -= chapter.count;
  }
}
export function validConfig(raw = {}) {
  const chapter = chapterOf(raw.chapter);
  return { chapter: chapter.id, stage: range(raw.stage,1,chapter.count), difficulty: range(raw.difficulty,0,DIFFICULTIES.length - 1),
    weather: chapter.id === 3 ? choice(raw.weather,{auto:1,sun:1,rain:1,tornado:1,quake:1},'auto') : 'auto',
    squadSize: chapter.id === 5 ? range(raw.squadSize,1,12,4) : 4, task: chapter.id === 1 ? choice(raw.task,TASKS,'auto') : 'auto',
    mode: raw.mode === 'free' ? 'free' : 'campaign' };
}
export function cleanName(value) {
  return Array.from(String(value ?? '').replace(/[<>\u0000-\u001f]/g,'').trim()).slice(0,14).join('') || '先锋一号';
}
export function newSave() {
  return { name:'先锋一号', role:'police', skin:'camo', weapon:'rifle', coins:120, xp:0, weaponRank:0, armorRank:0,
    campaignCleared:0, wins:0, runs:0, kills:0, rescued:0, records:[], settings:{...defaultSettings}, config:{...defaultConfig} };
}
export function readSave() {
  const save = newSave();
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!data || typeof data !== 'object') return save;
    for (const key of ['coins','xp','wins','runs','kills','rescued']) save[key] = range(data[key],0,100000000,save[key]);
    save.weaponRank = range(data.weaponRank,0,30);
    save.armorRank = range(data.armorRank,0,30);
    save.campaignCleared = range(data.campaignCleared,0,TOTAL_STAGES);
    save.name = cleanName(data.name);
    save.role = choice(data.role,ROLES,'police');
    save.skin = choice(data.skin,SKINS,'camo');
    save.weapon = choice(data.weapon,LOADOUTS,'rifle');
    save.config = validConfig(data.config);
    const settings = data.settings || {};
    save.settings.quality = choice(settings.quality,{low:1,standard:1,high:1},'standard');
    save.settings.camera = choice(settings.camera,{follow:1,tactical:1},'follow');
    save.settings.volume = range(settings.volume,0,100,55);
    for (const key of ['sound','shake','autoAim']) if (typeof settings[key] === 'boolean') save.settings[key] = settings[key];
    save.records = Array.isArray(data.records) ? data.records.filter(r=>r && typeof r==='object' && Number.isFinite(r.at) && Number.isInteger(r.chapter) && r.chapter>=1 && r.chapter<=5).slice(0,40) : [];
  } catch {}
  return save;
}
export function writeSave(save) {
  try { localStorage.setItem(STORAGE_KEY,JSON.stringify(save)); return true; } catch { return false; }
}
export function battleProfile(save) {
  const {name,role,skin,weapon,weaponRank,armorRank} = save;
  return {name,role,skin,weapon,weaponRank,armorRank,level:Math.min(99,xpLevel(save.xp))};
}
export function recordResult(save,state,matchId) {
  const already = save.records.find(r=>r.id===matchId);
  if (already) return already;
  const won = state.phase === 'won';
  const c = state.config;
  const xp = range(state.reward?.xp,0,100000);
  const coins = range(state.reward?.coins,0,100000);
  const record = {id:matchId,at:Date.now(),chapter:c.chapter,stage:c.stage,mode:c.mode,won,coins,xp,kills:range(state.stats.kills,0,9999),rescued:range(state.stats.rescued,0,999),dead:range(state.stats.dead,0,999),seconds:Math.round(state.time)};
  save.coins += coins; save.xp += xp; save.runs++; save.wins += Number(won);
  save.kills += record.kills; save.rescued += record.rescued;
  if (won && c.mode === 'campaign' && absoluteStage(c.chapter,c.stage) === save.campaignCleared + 1) save.campaignCleared++;
  save.records = [record, ...save.records].slice(0,40);
  return record;
}
export function canPlayCampaign(save,chapter,stage) { return absoluteStage(chapter,stage) <= save.campaignCleared + 1; }
export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function icon(id) { return '<i aria-hidden="true" class="ph ph-'+id+'"></i>'; }
export function duration(seconds) { return Math.floor(seconds/60) + '′ ' + pad(Math.floor(seconds%60)) + '″'; }
