import { groundAt } from './world.js';
import { flightPose, phaseFraction, viewedPlayer } from './view-actors.js';
import { regionStyles, slotColors } from './view-shapes.js';

const pi = Math.PI, tau = pi * 2, v = .79, lift = .61;
const valid = p => p && Number.isFinite(p.x) && Number.isFinite(p.z);
const css = c => typeof c === 'number' ? '#' + c.toString(16).padStart(6, '0') : c;
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));
const hash = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const tints = new Map();
function tone(color, f) {
  const key = color + '/' + f;
  if (tints.has(key)) return tints.get(key);
  const rgb = typeof color === 'number' ? color : parseInt(color.slice(1), 16);
  const value = 'rgb(' + [rgb >> 16, rgb >> 8 & 255, rgb & 255].map(n => Math.round(clamp(n * f, 0, 255))).join(',') + ')';
  tints.set(key, value);
  return value;
}

function drawing(canvas) {
  const ctx = canvas.getContext('2d', {alpha: false});
  const poly = (coords, fill, stroke, weight = .04) => {
    if (!coords.length) return;
    ctx.beginPath(); ctx.moveTo(coords[0][0], coords[0][1]);
    for (let i = 1; i < coords.length; i++) ctx.lineTo(coords[i][0], coords[i][1]);
    ctx.closePath();
    if (fill) {ctx.fillStyle = css(fill); ctx.fill();}
    if (stroke) {ctx.strokeStyle = css(stroke); ctx.lineWidth = weight; ctx.stroke();}
  };
  const line = (x1, y1, x2, y2, color, width) => {
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.strokeStyle = css(color); ctx.lineWidth = width; ctx.stroke();
  };
  const ellipse = (x, y, rx, ry, color, border, width = .04) => {
    ctx.beginPath(); ctx.ellipse(x, y, Math.max(.007, rx), Math.max(.007, ry), 0, 0, tau);
    if (color) {ctx.fillStyle = css(color); ctx.fill();}
    if (border) {ctx.strokeStyle = css(border); ctx.lineWidth = width; ctx.stroke();}
  };
  const rect = (x, y, w, h, c) => { ctx.fillStyle = css(c); ctx.fillRect(x, y, w, h); };
  const box = (x, z, base, w, d, h, color) => {
    const front = (z + d / 2) * v - base * lift, back = (z - d / 2) * v - base * lift, shift = -.055 * h;
    const left = x - w / 2, right = x + w / 2, drop = h * lift;
    poly([[left,front],[right,front],[right+shift,front-drop],[left+shift,front-drop]],tone(color,.77));
    poly([[right,front],[right,back],[right+shift,back-drop],[right+shift,front-drop]],tone(color,.66));
    poly([[left+shift,front-drop],[right+shift,front-drop],[right+shift,back-drop],[left+shift,back-drop]],tone(color,1.055));
  };
  const glyph = (text, x, y, size, color, bg, width) => {
    ctx.font = `700 ${size}px "Segoe UI","Microsoft YaHei",sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (bg) rect(x - width / 2, y - size * .60, width, size * 1.22, bg);
    ctx.fillStyle = css(color); ctx.fillText(text, x, y + .018, width);
  };
  return { ctx, poly, line, ellipse, rect, box, glyph };
}

function propShape(pen, p, style, chapter) {
  const { ctx, box, rect, poly, ellipse: el, line, glyph } = pen;
  const w = p.w || 1, d = p.d || 1, h = p.h || 1, kind = p.kind, base = p.base || 0;
  ctx.save(); ctx.translate(p.x, p.z * v - base * lift);
  const color = style.wall[Math.abs(p.variant || 0) % style.wall.length];
  if (kind === 'tree' || kind === 'conifer' || kind === 'palm' || kind === 'cactus') {
    const y = -h * lift, rad = Math.min(Math.max(w * .58, .72), 1.9);
    el(.19, .07, rad * 1.11, rad * .55, '#35473b35');
    if (kind === 'cactus') {
      line(0, 0, 0, y, '#7d976f', .36);
      for (const j of [-1, 1]) {line(0, y * (.45 + j * .09), j * .36, y * (.47 + j * .07), '#829973', .21); line(j * .36, y * (.47 + j * .07), j * .36, y * (.7 + j * .08), '#829973', .22);}
    } else if (kind === 'palm') {
      line(0, 0, .18, y * .84, '#8c795b', .22);
      for (let i = 0; i < 9; i++) {const a = i * tau / 9, xx = Math.sin(a), zz = Math.cos(a); poly([[.18,y*.84],[.18+xx*rad*.50-zz*.17,y*.84+zz*rad*.31-.14],[.18+xx*rad*1.17,y*.84+zz*rad*.71+.18],[.18+xx*rad*.56+zz*.13,y*.84+zz*rad*.29]], i%2?'#78936a':'#8da371');}
    } else if (kind === 'conifer') {
      box(0, 0, 0, .25, .30, h * .55, 0x7d806e);
      for (let i=0;i<3;i++) {const yy = y * (.34 + i * .22), r = rad * (1 - i * .24); poly([[-r,yy],[0,yy+y*.43],[r,yy],[r*.25,yy+.14],[-r*.5,yy+.09]],i%2?'#52776b':'#496d62'); if(chapter===4)poly([[-r*.74,yy+y*.10],[0,yy+y*.43],[r*.74,yy+y*.10],[r*.16,yy+y*.15],[-r*.27,yy+y*.09]],'#d5e4e3');}
    } else {
      line(.04, 0, 0, y * .66, '#84765c', .27);
      for (let i=0;i<4;i++) {const a=i*2.43; el(Math.sin(a)*rad*.38,y*(.68+(i===3?.18:0))+Math.cos(a)*rad*.19,rad*.71,rad*.61,['#78916a','#8d9f73','#788d63','#91a878'][i]);}
    }
  } else if (kind==='building'||kind==='house'||kind==='wall'||kind==='tower'||kind==='ruin'||kind==='platform') {
    el(.24,d*.11,w*.64,d*v*.58,'#33403a29');
    if(kind==='ruin') {
      box(0,0,0,w,d,.35,color);
      for(let i=0;i<4;i++)box((i-1.5)*w/4,-d*.35,0,w/4+.02,.48,h*(.38+hash(i,p.x)*.55),style.wall[i]);
      box(-w*.40,.04,0,.49,d*.72,h*.48,style.wall[1]); glyph('EVAC',w*.26,0,.28,'#f6ebce','#ad8054',.94);
    } else {
      box(0,0,0,w,d,h,color);
      const top=-h*lift, front=d*v/2, edge=-h*.055;
      if(kind==='building'||kind==='house') {
        box(edge,0,h-.12,w+.16,d+.13,.17,chapter===4?0xe1e9e5:style.roof);
        const rows=clamp(Math.round(h/2.45),1,4), cols=clamp(Math.floor(w/1.65),1,7);
        for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const wx=(i+.5)*w/cols-w/2+edge*.53, wy=front+(j+.62)*(top/rows);rect(wx-.32,wy-.25,.64,.44,'#527374');rect(wx-.34,wy+.16,.68,.06,'#c4c5b3');}
        rect(edge-w*.27,front-1.68*lift,.76,1.66*lift,'#465b54');
        if(chapter===3){poly([[edge-w*.60,top+d*v*.51],[edge,top-h*.15+d*v*.51],[edge,top-h*.15-d*v*.51],[edge-w*.60,top-d*v*.51]],'#829383');poly([[edge,top-h*.15+d*v*.51],[edge+w*.59,top+d*v*.51],[edge+w*.59,top-d*v*.51],[edge,top-h*.15-d*v*.51]],'#6c8074');}
        else {box(edge+w*.22,-d*.15,h+.03,Math.min(w*.29,1.15),.66,.31,0x98a29a); rect(edge-w*.5,top+d*v*.48,w,.11,chapter===4?'#e4eeee':'#c7c4af');}
        glyph(chapter===3?'FIELD OPS':chapter===4?'NORTH':chapter===5?'AID':p.variant%2?'METRO':'POLICE',w*.21,front-Math.min(h*.75,2.44)*lift,.24,'#f6f0d9',style.accent,Math.min(1.5,w*.40));
      }else if(kind==='wall'||kind==='tower') {
        box(0,0,h-.16,w+.14,d+.14,.21,chapter===2?0xd9b487:style.verge);
        if(chapter===2){if(w>=d||kind==='tower')for(let i=-w/2+.28;i<w/2;i+=1.06)box(i,d/2-.18,h,.56,.4,.40,color);if(d>w||kind==='tower')for(let i=-d/2+.25;i<d/2;i+=1.07)box(w*.5-.23,i,h,.50,.51,.38,color);}
        if(kind==='tower'){line(0,top,0,top-.87,'#765f49',.066);poly([[0,top-.87],[.61,top-.77],[.47,top-.51],[0,top-.60]],p.side==='enemy'?'#ad7456':'#678d79');}
      }else{for(let z=-d/2+.95;z<d/2;z+=1.1)line(-w/2,z*v+top,w/2,z*v+top,'#b99e76',.027);}
    }
  } else if(kind==='ramp') {
    const north = Math.cos(p.angle||0) < 0, high=north?-1:1;
    const lowZ=-high*d*v/2, highZ=high*d*v/2-h*lift;
    poly([[-w/2,lowZ],[w/2,lowZ],[w/2,highZ],[-w/2,highZ]],'#d6ae80');
    for(let i=0;i<=8;i++){const y=lowZ+(highZ-lowZ)*i/8;line(-w*.48,y,w*.48,y,'#ebc69a',.06);}
  } else if(['car','policeCar','truck'].includes(kind)) {
    const longX=w>d, len=Math.max(w,d), wide=Math.min(w,d), police=kind==='policeCar', truck=kind==='truck';
    el(.11,.12,w*.59,d*v*.60,'#33403a33');
    const bh=h*.4, c=truck?0x829078:police?0xe0e5d9:0xa7b6aa;
    box(0,0,.16,w,d,bh,c);
    box(0,0,.16+bh,longX?len*.53:wide*.82,longX?wide*.82:len*.53,h*.34,0x66888d);
    box(0,-.02,.15+h*.75,longX?len*.31:wide*.80,longX?wide*.80:len*.31,h*.08,c);
    if(police){box(-.14,0,h*.86,.26,.20,.12,0xc58377);box(.13,0,h*.86,.26,.2,.12,0x76b8d2);rect(-w*.40,d*v*.5-h*.27,w*.8,.065,'#416779');}
    if(truck)box(longX?-len*.22:0,longX?0:-len*.22,h*.48,longX?len*.53:wide*.92,longX?wide*.92:len*.53,h*.49,0x829277);
    for(const j of [-1,1]) {el(j*w*.34,d*v*.43,.18,.13,'#435047');el(j*w*.34,d*v*.43,.09,.07,'#92998a');}
  } else if(kind==='crate'||kind==='container'||kind==='barrier'||kind==='sandbag') {
    const c=kind==='crate'?0xa69471:kind==='container'?0x839584:style.verge;
    box(0,0,0,w,d,h,c);
    if(kind==='container'){for(let x=-w/2+.23;x<w/2-.05;x+=.32)line(x,d*v/2-h*lift,x,d*v/2,'#6d7f73',.055);glyph('CARGO',0,d*v*.5-h*.32,.20,'#ede6c7','#65796c',.79);}
    else {for(const j of [-1,1]){line(j*w*.32,d*v*.5,j*w*.32,d*v*.5-h*lift,kind==='crate'?'#6b775f':'#bc9b67',.10);line(j*w*.32,d*v*.5-h*lift,j*w*.32,-d*v*.5-h*lift,'#7d856c',.08);}}
  } else if(kind==='rock') {
    el(.12,.09,w*.55,d*v*.54,'#36443831');
    const c=chapter===4?0xa1b4b4:chapter===2?0xba9c77:0x929984;
    const fp=[[-w*.5,d*v*.12],[-w*.27,-d*v*.30-h*.20],[.02,-h*.62],[w*.40,-h*.38],[w*.51,d*v*.19],[w*.17,d*v*.40],[-w*.28,d*v*.32]];
    poly(fp,tone(c,.88));poly([fp[1],fp[2],fp[3],[w*.10,-h*.18]],chapter===4?'#dce9e6':tone(c,1.1));
  } else if(kind==='lamp'||kind==='antenna'||kind==='beacon') {
    line(0,0,0,-h*lift,'#6a7c70',kind==='antenna'?.16:.095);
    if(kind==='lamp'){line(0,-h*lift,.52,-h*lift-.12,'#75877c',.10);el(.55,-h*lift-.10,.20,.08,'#eadbab');}
    else if(kind==='antenna'){for(const j of [-1,1])line(j*.37,0,0,-h*lift,'#7b887d',.075);el(.17,-h*lift*.72,.29,.27,'#a9b29d');}
    else poly([[0,-h*lift],[.51,-h*lift+.04],[.45,-h*lift+.32],[0,-h*lift+.26]],p.side==='enemy'?'#b07a5d':'#6b9b85');
  } else if(kind==='ice') el(0,0,w/2,d*v/2,'#a5cbd3','#cce1e0',.085);
  else if(p.solid) box(0,0,0,w,d,h,color);
  ctx.restore();
}

function groundRoad(pen,p,style,chapter) {
  const {rect,line}=pen, w=p.w,d=p.d,x=p.x,y=p.z*v;
  rect(x-w/2,y-d*v/2,w,d*v,style.road);
  const hori=w>d, len=hori?w:d, width=hori?d:w, urban=chapter===1||chapter===5;
  for(let a=-len/2+.70;a<len/2-.12;a+=2.8){
    if(urban) {
      if(hori)line(x+a,y,x+a+1.25,y,'#d4c597',.081);else line(x,y+a*v,x,y+(a+1.25)*v,'#d4c597',.081);
      for(const j of [-1,1])if(hori)line(x+a,y+j*width*v/2,x+a+2.67,y+j*width*v/2,'#bfc1ae',.13);else line(x+j*width/2,y+a*v,x+j*width/2,y+(a+2.67)*v,'#bfc1ae',.13);
    }else for(const j of [-1,1]) if(hori)line(x+a,y+j*width*.2*v,x+a+2.6,y+j*width*.2*v,tone(style.road,.92),.09);else line(x+j*width*.2,y+a*v,x+j*width*.2,y+(a+2.6)*v,tone(style.road,.92),.09);
  }
}

function chute(pen,x,y,z,color,t) {
  const {poly,line,ellipse:el}=pen, by=z*v-y*lift, top=by-3.91*lift, sway=Math.sin(t*2+x)*.09;
  for(const dir of [-1,1]){line(x+dir*.36,by-.98,x+sway+dir*1.28,top+.11,'#6c7469',.034);line(x+dir*.30,by-.94,x+sway+dir*.62,top+.30,'#6c7469',.029);}
  el(x+sway,top-.03,1.43,.66,color,'#62796b',.038);
  for(const a of [-.75,0,.75])poly([[x+sway+a*1.25,top+.45],[x+sway+a*.65,top-.58],[x+sway+a*.90+.17,top-.51],[x+sway+a*1.3+.20,top+.42]],'#e0d6b5');
}

function person(pen,u,side,pos,t,slot,focus,drop,chapter) {
  const {ctx,rect,poly,line,ellipse:el,glyph}=pen;
  const a=u.angle||0, dx=Math.sin(a),dz=Math.cos(a)*v, py=pos.z*v-pos.y*lift, x=pos.x;
  const enemy=side==='enemy', civ=side==='civil', shop=side==='merchant', color=side==='team'?slotColors[slot]:civ?0xc4d29e:shop?0xb7c79c:0xe4a180;
  const wave=t*10.1+slot*1.7, stride=u.moving?Math.sin(wave)*.12:0, bob=u.moving?Math.abs(stride)*.3:0;
  const infected=u.kind==='shambler', gear=enemy?0x997c62:civ?([0xb99370,0x84a29b,0xb3a77f,0x839ca9][slot]):shop?0x82967e:({black:0x4c5556,shadow:0x5d6d72,visor:0x667e7f,camo:0x819071}[u.skin]||0x83947a);
  const suit=infected?0x8fa795:chapter===5&&side==='team'?0x466d84:gear, face=infected?0x9dc6a7:[0xcda986,0xb99175,0xd4b298,0xc5a184][slot];
  const by=py-bob;
  el(pos.x+.12,pos.z*v+.08,.53,.29,'#233c3836');
  if(!drop && (focus||side==='team'||shop))el(x,py,.64+(focus?.16:0),.47+(focus?.09:0),null,color,focus?.073:.042);
  if(u.hp<=0&&side==='team'){
    el(x-.14,by-.15,.41,.18,'#63796a');el(x+.31,by-.18,.19,.17,tone(suit,1));glyph('+',x,by-.8,.47,'#e4f0c8','#617b64',.53);return;
  }
  if(u.kind==='tank'){
    ctx.save();ctx.translate(x,by-.32);ctx.rotate(-a);rect(-1.03,-1.41,.39,2.81,'#47564e');rect(.64,-1.41,.39,2.81,'#47564e');rect(-.88,-1.37,1.76,2.72,'#919d80');el(0,-.11,.69,.75,'#a2ac89','#71806b',.10);line(0,.19,0,2.18,'#6a7a65',.18);el(-.21,-.31,.23,.20,'#7c8a70');ctx.restore();return;
  }
  if(u.kind==='crawler'||u.kind==='wisp'){
    const float=u.kind==='wisp'?Math.sin(t*3)*.14-.48:-.24; for(const j of [-1,1])for(const k of [-1,0,1])line(x+j*.32,by+float+k*.15,x+j*.75,by+float+k*.24+.13,'#698775',.10);
    el(x,by+float,.56,.37,u.kind==='wisp'?'#8daead':'#92a47e','#647d6e',.065);el(x+dx*.36,by+float+dz*.31,.23,.15,'#c3e3a2');return;
  }
  for(const j of [-1,1]){
    line(x+j*.15,by-.57,x+j*.17+dx*j*stride,by-.12+dz*j*stride,tone(suit,.80),.19);el(x+j*.17+dx*j*stride+.012,by-.10+dz*j*stride,.12,.10,'#485348');
  }
  el(x,by-.78,.36,.34,suit,tone(suit,.77),.04);
  if(!civ){rect(x-.27,by-.94,.54,.34,tone(suit,.75));rect(x-.19,by-.73,.13,.12,tone(suit,1.16));rect(x+.07,by-.73,.13,.12,tone(suit,1.16));}
  const muzzleX=x+dx*.88,muzzleY=by-.83+dz*.88;
  if(shop||u.salute>0){const up=shop?clamp((Math.sin(t*1.6)+.63)*1.7,0,1):1;line(x+.29,by-.86,x+.48,by-.67-up*.24,suit,.17);line(x+.48,by-.67-up*.24,x+.18,by-.54-up*.70,face,.125);}
  else if(civ||u.weapon==='none'||drop||infected){for(const j of [-1,1])line(x+j*.29,by-.87,x+j*(drop?.51:.38)+dx*j*stride,by-(drop?1.12:.59)+dz*j*stride,suit,.15);}
  else {line(x+.23,by-.79,x+dx*.52,by-.81+dz*.50,suit,.15);line(x-.21,by-.81,x+dx*.25,by-.83+dz*.27,suit,.15);line(x+dx*.22,by-.83+dz*.22,muzzleX,muzzleY,'#354546',.095);line(x+dx*.23,by-.83+dz*.23,x+dx*.55,by-.83+dz*.55,'#5a695e',.16);if(u.firing)el(muzzleX,muzzleY,.13,.12,'#ffdf99');}
  el(x,by-1.11,.23,.237,face);el(x,by-1.22,.255,.182,civ||infected?'#7d715e':tone(suit,.93),tone(suit,.75),.033);
  if(!civ&&!shop&&!infected){line(x+dx*.17-dz*.13,by-1.19+dz*.13+dx*.04,x+dx*.17+dz*.13,by-1.19+dz*.13-dx*.04,u.skin==='visor'?'#a3cbd0':'#546561',.074);}
  if(side==='team')glyph(String(u.planeNo||u.slot+1||slot+1),x,by-1.66,focus?.36:.29,'#29413c',color,focus?.44:.36);
  else if(civ||enemy)poly([[x-.11,by-1.61],[x+.11,by-1.61],[x,by-1.44]],color);
  if(u.hp<u.maxHp&&u.hp>0){rect(x-.34,by-1.47,.68,.054,'#47574d');rect(x-.34,by-1.47,.68*u.hp/u.maxHp,.054,color);}
  if(drop&&chapter!==5)chute(pen,x,pos.y,pos.z,color,t);
}

function plane(pen,pose,t,slot,chapter) {
  const {ctx,poly,line,rect,ellipse:el,glyph}=pen;
  ctx.save();ctx.translate(pose.x,pose.z*v-pose.y*lift);ctx.rotate(-2.49);ctx.scale(1,v);
  const color=chapter===4?'#8fa1a0':'#849789';
  poly([[-4.62,-.45],[-.6,-.69],[-.55,.85],[-4.3,.37]],color,'#647a71',.07);
  poly([[4.62,-.45],[.6,-.69],[.55,.85],[4.3,.37]],color,'#647a71',.07);
  for(const j of [-1,1]){el(j*2.03,.39,.41,1.01,'#6e8479');line(j*2.03-.72*Math.cos(t*35),1.36-.72*Math.sin(t*35),j*2.03+.72*Math.cos(t*35),1.36+.72*Math.sin(t*35),'#42564d',.11);rect(j*3.1-.10,-.34,.2,.74,'#bfc6ae');}
  poly([[-1.88,-3.00],[-.21,-3.49],[.21,-3.49],[1.88,-3.00],[1.8,-2.60],[0,-2.82],[-1.8,-2.60]],color,'#788a7c',.05);
  el(0,0,.85,3.90,color,'#637a6f',.095);el(0,2.30,.62,.81,'#53797d','#9bb0a2',.08);
  line(-.08,2.08,-.08,2.97,'#91a397',.10);for(const j of [-1,1])for(let i=0;i<5;i++)el(j*.72,-1.48+i*.58,.08,.14,'#4e6a68');
  rect(-.10,-3.28,.21,1.20,'#a7b29c');glyph(String(slot+1),0,-.79,.46,'#f4ecd2','#667e68',.65);ctx.restore();
}

export function createCanvasView(original, initial = {}) {
  let canvas = original, overlay = false;
  try { if (!canvas.getContext('2d', {alpha:false})) canvas = null; } catch { canvas = null; }
  if (!canvas) {
    overlay=true; canvas=document.createElement('canvas');
    canvas.setAttribute('aria-hidden','true'); canvas.dataset.renderer='canvas2d';
    Object.assign(canvas.style,{position:'absolute',inset:'0',width:'100%',height:'100%',pointerEvents:'none',display:'block'});
    original.insertAdjacentElement('afterend',canvas);
  }
  const pen=drawing(canvas), {ctx,rect,ellipse:el,line,poly,glyph}=pen;
  let width=1,height=1,dpr=1,scale=35,fx=0,fy=0,fz=0,world=null,sceneKey='',started=false,settings={...initial};
  const resize=()=>{const r=original.getBoundingClientRect();width=Math.max(1,Math.round(r.width||original.clientWidth||1));height=Math.max(1,Math.round(r.height||original.clientHeight||1));dpr=Math.min(window.devicePixelRatio||1,settings.quality==='high'?1.65:1.25,Math.max(.70,Math.sqrt(1500000/(width*height))));const pw=Math.round(width*dpr),ph=Math.round(height*dpr);if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}};
  function render(state,id,dt=1/60){
    if(!state?.world)return;if(width<=1||height<=1)resize();if(width<=1||height<=1)return;
    const key=[state.config?.chapter,state.config?.stage,state.world.seed].join('/');if(key!==sceneKey){world=state.world;sceneKey=key;started=false;}
    const p=viewedPlayer(state,id),pose=flightPose(state,p),aerial=state.phase==='plane'||state.phase==='drop',air=state.phase==='plane',chapter=state.config?.chapter||1,st=regionStyles[chapter]||regionStyles[1],t=state.time||0;
    const mix=started?1-Math.exp(-clamp(dt||.016,.002,.18)*12):1,lead=aerial?0:p.aiming?1.5:.13;
    fx+=(pose.x+Math.sin(p.angle||0)*lead-fx)*mix;fz+=(pose.z+Math.cos(p.angle||0)*lead-(aerial?.64:1.1)-fz)*mix;fy+=(pose.y+(air?-.15:aerial?.85:.5)-fy)*mix;
    const span=Math.max(air?16:p.aiming?14.2:18.2,(air?14.4:p.aiming?11.6:13.8)/(width/height));scale=started?scale+(height/span-scale)*mix:height/span;started=true;
    const k=dpr*scale;ctx.setTransform(k,0,0,k,canvas.width/2-fx*k,canvas.height/2-(fz*v-fy*lift)*k);ctx.lineCap='round';ctx.lineJoin='round';
    const hh=height/(scale*2),hw=width/(scale*2),zc=fz-fy*lift/v,visible=(x,z,r=3)=>Math.abs(x-fx)<hw+r&&Math.abs(z-zc)<hh/v+r;
    rect(fx-hw-.2,zc*v-hh-.2,2*hw+.4,hh*2+.4,st.ground);
    for(let iz=Math.floor(zc-hh/v)-1;iz<zc+hh/v+1;iz++)for(let ix=Math.floor(fx-hw)-1;ix<fx+hw+1;ix++){const h=hash(ix,iz);if(h>.37)continue;const x=ix+h*1.3,z=(iz+hash(iz,ix)*.81)*v;line(x,z,x+.055+h*.46,z+.025,tone(st.ground,.94),.024+h*.052);}
    for(const prop of world.props||[])if(prop.kind==='road'&&visible(prop.x,prop.z,Math.max(prop.w,prop.d)))groundRoad(pen,prop,st,chapter);
    const safe=world.safe;if(valid(safe)){el(safe.x,safe.z*v,2.4,2.4*v,null,'#75aa8c',.071);for(const j of [-1,1])for(const k of [-1,1])el(safe.x+j*1.74,(safe.z+k*1.74)*v,.10,.08,'#d7d8ab','#739480',.038);}
    const objects=[];
    for(const prop of world.props||[])if(prop.kind!=='road'&&visible(prop.x,prop.z,Math.max(prop.w,prop.d,prop.h)+2))objects.push({z:prop.z+prop.d*.46,prop});
    if(!air){
      (state.team||[]).forEach((u,i)=>{const position=aerial?flightPose(state,u):{x:u.x,y:u.y||0,z:u.z};if(valid(u)&&visible(position.x,position.z,6))objects.push({z:position.z+(aerial?8:0),u,pos:position,side:'team',slot:Math.max(0,(u.planeNo||u.slot+1||i+1)-1)%4});});
      for(const [i,u] of (state.enemies||[]).entries())if(valid(u)&&u.hp>0&&visible(u.x,u.z))objects.push({z:u.z,u,pos:{x:u.x,y:u.y||0,z:u.z},side:'enemy',slot:i%4});
      for(const [i,u] of (state.civilians||[]).entries())if(valid(u)&&u.hp>0&&!['safe','dead'].includes(u.status)&&visible(u.x,u.z))objects.push({z:u.z,u,pos:{x:u.x,y:u.y||0,z:u.z},side:'civil',slot:i%4});
      for(const item of state.pickups||[])if(!item.taken&&valid(item)&&visible(item.x,item.z))objects.push({z:item.z,item});
      if(valid(world.shop)&&visible(world.shop.x,world.shop.z))objects.push({z:world.shop.z,u:{...world.shop,angle:.53,kind:'merchant'},pos:{...world.shop,y:0},side:'merchant',slot:0});
    }
    objects.sort((a,b)=>a.z-b.z);
    for(const obj of objects){
      if(obj.prop){const pp=obj.prop;if(!aerial&&pp.solid&&pp.h>2.25&&pp.z+pp.d*.5>p.z&&pp.z-pp.d*.5<p.z+pp.h*lift/v+.5&&Math.abs(pp.x-p.x)<pp.w*.5+.46)ctx.globalAlpha=.39;propShape(pen,pp,st,chapter);ctx.globalAlpha=1;}
      else if(obj.u){person(pen,obj.u,obj.side,obj.pos,t,obj.slot,obj.u.id===p.id,state.phase==='drop'&&obj.side==='team',chapter);if(obj.side==='merchant')glyph('军需',obj.pos.x+.84,obj.pos.z*v-.76,.29,'#f0eacb','#5b7c65',.85);}
      else{const it=obj.item,x=it.x,y=it.z*v-(it.y||0)*lift;el(x,y,.47,.33,null,it.kind==='snow'?'#bce4e8':'#8cc6a2',.054);if(it.kind==='snow'){for(const j of [-1,0,1])el(x+j*.14,y-.11-(j===0?.09:0),.16,.14,'#eaf5f1');}else{pen.box(x,it.z,(it.y||0)+.10,.55,.39,.32,it.kind==='supply'?0xbf9c69:0x819077);rect(x-.105,y-.27,.21,.08,'#d9cba0');}}
    }
    if(air){
      plane(pen,pose,t,Math.max(0,(p.planeNo||1)-1)%4,chapter);
      if(chapter===3&&state.phaseTime>.75){for(const [i,u] of state.team.entries())glyph(String(u.planeNo),pose.x+(i%2?.36:-.36),(pose.z+(i<2?-.55:.55))*v-pose.y*lift,.34,'#183235',slotColors[(u.planeNo-1)%4],.43);}
    } else {
      const obj=state.objective?.marker;if(valid(obj)){const y=obj.z*v-groundAt(world,obj.x,obj.z)*lift, pulse=.88+(t*.52%1)*.35;el(obj.x,y,pulse,pulse*v,null,'#edd18c',.075);const ty=y-1.86+Math.sin(t*3)*.066;poly([[obj.x,ty-.22],[obj.x+.17,ty],[obj.x,ty+.22],[obj.x-.17,ty]],'#f2d68a','#9b8c63',.033);}
      for(const f of state.effects||[])if(f.kind==='shot'&&valid(f)){const x1=f.x,y1=f.z*v-(f.y||0)*lift,x2=f.tx,y2=f.tz*v-(f.ty||0)*lift;line(x1,y1,x2,y2,f.team==='enemy'?'#e3ae84aa':'#fae0a4b0',.037);line(x1+(x2-x1)*.52,y1+(y2-y1)*.52,x2,y2,'#fce6af',.057);}
      const h=state.hazard;if(valid(h)&&h.active&&(h.kind==='tornado'||h.kind==='quake')){const rr=h.radius||3;el(h.x,h.z*v,rr,rr*v,null,'#a89e7988',.085);if(h.kind==='tornado')for(let j=0;j<8;j++)el(h.x+Math.sin(t+j*.48)*.18,h.z*v-j*.32,.24+j*.13,.11+j*.07,null,'#9aab988c',.09);else for(let i=0;i<5;i++){const a=i*2.2;line(h.x,h.z*v,h.x+Math.sin(a)*rr,(h.z+Math.cos(a)*rr)*v,'#91896d',.067);}}
      if(state.weather==='rain'||state.weather==='snow'||chapter===4){const snow=chapter===4||state.weather==='snow';for(let i=0;i<(settings.quality==='low'?22:44);i++){const xx=fx-hw+((i*17.32+t*.28)%(hw*2)),yy=zc*v-hh+((i*13.78+t*(snow?.66:5))%(hh*2));if(snow)el(xx,yy,.045,.045,'#f3f9f4');else line(xx,yy,xx-.10,yy+.33,'#bbd2d5b0',.032);}}
    }
  }
  function aimAt(clientX,clientY){const r=original.getBoundingClientRect();let x=(clientX-r.left-width/2)/scale+fx,z=((clientY-r.top-height/2)/scale+fz*v-fy*lift)/v;if(world){for(let i=0;i<2;i++)z=((clientY-r.top-height/2)/scale+fz*v-fy*lift+groundAt(world,x,z)*lift)/v;}return{x,z};}
  resize();return {render,aimAt,resize,setSettings(next){settings={...settings,...next};resize();},dispose(){if(overlay)canvas.remove();}};
}
