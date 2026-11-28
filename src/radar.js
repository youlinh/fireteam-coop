const colors={self:'#fffdf0',ally:'#7dcbd6',enemy:'#ee806c',civilian:'#a7d3a1',item:'#f2c47b',safe:'#5ac5a1',shop:'#9fb7e3',target:'#ffac50'};
const terrainCache=new WeakMap();
export function targetFor(state,u){
  const obj=state.objective;
  if(state.config.chapter===3&&u?.weapon==='none'&&state.mission.type!=='tornado'){
    const gear=state.pickups.find(p=>!p.taken&&p.kind==='gear'&&p.owner===u.id);if(gear)return gear;
  }
  return u?.targetMarker||obj?.target||obj?.marker||null;
}
export function mapLegend(){return `<div class="map-legend">${[['self','自己'],['ally','队友'],['enemy','来敌'],['civilian','市民'],['item','物资'],['safe','安全区'],['shop','军需商人'],['target','任务目标']].map(([type,name])=>`<span><b style="background:${colors[type]}"></b>${name}</span>`).join('')}</div>`;}
function base(world) {
  let result=terrainCache.get(world);if(result)return result;
  result=document.createElement('canvas');result.width=result.height=384;
  const g=result.getContext('2d'),s=world.size,scale=384/(s*2);
  g.fillStyle='#182426';g.fillRect(0,0,384,384);
  g.lineWidth=1;g.strokeStyle='#304344';g.beginPath();
  for(let i=0;i<=384;i+=32){g.moveTo(i,0);g.lineTo(i,384);g.moveTo(0,i);g.lineTo(384,i);}g.stroke();
  for(const p of world.props){
    if(!p.solid&&p.kind!=='road'&&p.kind!=='platform')continue;
    g.fillStyle=p.kind==='road'?'#364244':p.kind==='building'||p.kind==='ruin'?'#53605d':'#405250';
    g.fillRect((p.x+s-p.w/2)*scale,(p.z+s-p.d/2)*scale,Math.max(1,p.w*scale),Math.max(1,p.d*scale));
  }
  terrainCache.set(world,result);return result;
}
export function drawMap(canvas,state,id,large=false) {
  if(!canvas||!state?.world)return;
  const ctx=canvas.getContext('2d'),size=state.world.size,w=canvas.width,padding=large?13:5;
  const scale=(w-padding*2)/(size*2),map=(x)=>(x+size)*scale+padding;
  ctx.clearRect(0,0,w,w);ctx.fillStyle='#142021';ctx.fillRect(0,0,w,w);ctx.drawImage(base(state.world),padding,padding,w-padding*2,w-padding*2);
  const unit=state.team.find(p=>p.id===id);
  function dot(p,color,r,square=false){if(!p)return;ctx.fillStyle=color;const x=map(p.x),z=map(p.z);if(square)ctx.fillRect(x-r,z-r,r*2,r*2);else{ctx.beginPath();ctx.arc(x,z,r,0,Math.PI*2);ctx.fill();}}
  const k=large?1.65:1;
  const safe=state.world.safe;
  if(safe){ctx.strokeStyle=colors.safe;ctx.lineWidth=1.8*k;ctx.beginPath();ctx.arc(map(safe.x),map(safe.z),4*k,0,Math.PI*2);ctx.stroke();}
  dot(state.world.shop,colors.shop,3*k,true);
  for(const p of state.pickups)if(!p.taken)dot(p,colors.item,1.55*k,true);
  for(const p of state.civilians)if(!['safe','dead'].includes(p.status))dot(p,colors.civilian,1.45*k);
  for(const p of state.enemies)if(p.hp>0)dot(p,colors.enemy,2.2*k);
  for(const p of state.team)if(p.id!==id&&p.hp>0)dot(p,colors.ally,2.25*k);
  const target=targetFor(state,unit);
  if(target){const x=map(target.x),y=map(target.z);ctx.strokeStyle=colors.target;ctx.lineWidth=1.55*k;ctx.beginPath();ctx.moveTo(x,y-5*k);ctx.lineTo(x+5*k,y);ctx.lineTo(x,y+5*k);ctx.lineTo(x-5*k,y);ctx.closePath();ctx.stroke();}
  if(unit){const x=map(unit.x),z=map(unit.z);ctx.save();ctx.translate(x,z);ctx.rotate(-unit.angle);ctx.fillStyle=colors.self;ctx.strokeStyle='#1a2421';ctx.lineWidth=1.15*k;ctx.beginPath();ctx.moveTo(0,5.1*k);ctx.lineTo(-3.4*k,-3.1*k);ctx.lineTo(0,-1.8*k);ctx.lineTo(3.4*k,-3.1*k);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();}
}
