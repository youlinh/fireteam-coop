const tau=Math.PI*2;
const pick=(items,rnd)=>items[Math.floor(rnd()*items.length)];

function limb(s,from,to,width,tint) {
  s.rod('wood',tint,...from,...to,width,width*.83);
}

export function vegetation(s,p,chapter,rnd,low) {
  const h=Math.max(1.4,p.h), width=Math.min(h*.85,Math.max(p.w,p.d)*1.22);
  const winter=chapter===4, spruce=p.kind==='conifer'||winter;
  const bark=winter?0x736c62:0x74624a;
  const dx=(rnd()-.5)*width*.14,dz=(rnd()-.5)*width*.12;
  s.put('groundCard','contact',0x19201b,0,.033,0,width*1.32,1,width*1.06);
  if(p.kind==='cactus') {
    const trunk=width*.18, high=h*.89, cactus=pick([0x657b53,0x77845d,0x688362],rnd);
    s.put('taper','cloth',cactus,0,high*.5,0,trunk,high,trunk);
    s.put('ball','cloth',cactus,0,high,0,trunk*.74,trunk*.84,trunk*.74);
    for(let i=0;i<7;i++) {
      const a=i*tau/7, sin=Math.sin(a),cos=Math.cos(a);
      s.rod('wood',0x818457,sin*trunk*.49,.13,cos*trunk*.49,sin*trunk*.37,high-.07,cos*trunk*.37,.016);
    }
    for(const side of [-1,1]) {
      const y=h*(side<0?.36:.56),span=width*(side<0?.35:.27),top=y+h*(side<0?.28:.19);
      limb(s,[side*trunk*.32,y,0],[side*span,y+.20,.04],trunk*.58,cactus);
      s.rod('cloth',cactus,side*span,y+.14,.04,side*span,top,.04,trunk*.63);
      s.put('ball','cloth',cactus,side*span,top,.04,trunk*.63,trunk*.66,trunk*.63);
    }
    return;
  }
  if(p.kind==='palm') {
    const y=h*.76,wx=width*.12,wz=width*.04;
    limb(s,[0,0,0],[wx*.17,y*.42,wz*.14],h*.055,0x816e54);
    limb(s,[wx*.17,y*.42,wz*.14],[wx,y,wz],h*.048,0x8d7451);
    for(let j=1;j<=10;j++) {
      const t=j/11;
      s.put('taper','wood',0x776548,wx*t*t,y*t,wz*t*t,h*(.057-t*.01),.062,h*(.057-t*.01),0,t*2.4);
    }
    for(let j=0;j<(low?12:17);j++) {
      const a=j*2.399+rnd()*.22, lower=j%3!==0;
      s.put('sprig/3','foliage',lower?pick([0xa2a575,0xa9ad8b,0xb2b775],rnd):0xd3dbab,wx,y,wz,
        width*(lower?.31:.25),width*(lower?.66:.56),width*(lower?.75:.43),lower?1.40+rnd()*.35:.71+rnd()*.31,a);
    }
    return;
  }
  const trunk=h*(spruce?.041:.047);
  limb(s,[0,.01,0],[dx*.20,h*.43,dz*.20],trunk,bark);
  limb(s,[dx*.20,h*.43,dz*.20],[dx,h*(spruce?.95:.80),dz],trunk*.69,bark);
  if(spruce) {
    const layers=low?5:6,arms=low?4:5,phase=rnd()*tau;
    for(let layer=0;layer<layers;layer++) {
      const t=layer/(layers-1),y=h*(.28+t*.63),spread=width*(.45*(1-t)+.12);
      for(let j=0;j<arms;j++) {
        const a=phase+j*tau/arms+layer*2.21+rnd()*.35, lean=1.33-t*.59+rnd()*.17;
        s.put('sprig/'+(winter?2:1),'foliage',winter?pick([0xdbe2e5,0xf3f4ed,0xdbe6e4],rnd):pick([0xb4c3b1,0xbec8b4,0xa5b59e],rnd),
          dx*(.22+.75*t),y+rnd()*.12,dz*(.22+.75*t),spread*(1.22+rnd()*.24),spread*(1.22+rnd()*.21),spread*(.50+rnd()*.19),lean,a);
      }
    }
    return;
  }
  const arms=low?7:10,offset=rnd()*tau;
  for(let j=0;j<arms;j++) {
    const t=j/(arms-1),a=offset+j*2.399,rad=width*(.33-.20*t)*(.89+rnd()*.19);
    const base=[dx*.24,h*(.34+.30*t),dz*.24],mid=[dx*.55+Math.sin(a)*rad*.57,h*(.48+.28*t),dz*.55+Math.cos(a)*rad*.57];
    const tip=[dx+Math.sin(a)*rad,h*(.57+.30*t),dz+Math.cos(a)*rad];
    limb(s,base,mid,trunk*(.52-t*.18),bark);limb(s,mid,tip,trunk*.29,bark);
    for(let k=0;k<3;k++) {
      const spin=a+(k-1)*1.07+rnd()*.24, l=width*(.41-t*.09)*(.91+rnd()*.19);
      s.put('sprig/0','foliage',pick([0xc5cca6,0xc3d1ac,0xb2bf93,0xd3d4aa],rnd),tip[0],tip[1]-(k===0?.16:0),tip[2],l*1.17,l,l*.52,.58+k*.31,spin);
    }
  }
}

export function outcrop(s,p,chapter,rnd) {
  const snow=chapter===4;
  s.put('groundCard','contact',0x272923,0,.037,0,p.w*1.46,1,p.d*1.48);
  const material=snow?'snowRock':'granite';
  const color=snow?0xbcc7c8:chapter===2?pick([0xe9c39d,0xe8c09b,0xdbb898],rnd):pick([0xcac9b5,0xbbbeaa,0xbebbb1],rnd);
  const kind='outcrop/'+(p.variant%3||0);
  s.put(kind,material,color,0,p.h*.38,0,p.w*.98,p.h*1.46,p.d*.96,.05,rnd()*.4-.2,.055);
  // Smaller pieces remain within the original bounding footprint.
  for(let j=0;j<3;j++) {
    const a=j*2.12+rnd()*.39,rad=.32;
    s.put('outcrop/'+j,material,color,Math.sin(a)*p.w*rad,p.h*.09,Math.cos(a)*p.d*rad,p.w*(.20+rnd()*.21),p.h*(.25+rnd()*.22),p.d*(.22+rnd()*.16),rnd()*.3,a);
  }
}

function addGrass(s,x,z,rnd,winter,desert) {
  const count=desert?3:4;
  for(let j=0;j<count;j++) {
    const dx=(rnd()-.5)*.29,dz=(rnd()-.5)*.22,h=.09+rnd()*.17;
    const tint=winter?0x9b987a:desert?pick([0xa48c55,0x8d8659,0xb29d73],rnd):pick([0x737b4d,0x7c8353,0x898453,0x7c875a],rnd);
    // Narrow, differently angled leaf blades break up the ground silhouette.
    s.put('triangle','cloth',tint,x+dx,h,z+dz,.035+rnd()*.046,h,.5,-.1-rnd()*.48,rnd()*tau,Math.PI+rnd()*.41);
  }
}

export function smallPlants(s,world,chapter,rnd,low,beds) {
  const size=world.size,desert=chapter===2,winter=chapter===4, urban=chapter===1;
  s.root(null);
  if(urban) {
    for(const b of beds) {
      for(const sign of [-1,1]) {
        s.box('stone',0xaaa99a,b.x+sign*(b.w/2+.04),.023,b.z,.08,.08,b.d+.14);
        s.box('stone',0xaaa99a,b.x,.023,b.z+sign*(b.d/2+.04),b.w,.08,.08);
      }
      for(let i=0;i<(low?18:30);i++) addGrass(s,b.x+(rnd()-.5)*(b.w-.3),b.z+(rnd()-.5)*(b.d-.3),rnd,false,false);
    }
    return;
  }
  const total=low?110:195, solids=world.props.filter(p=>p.solid||p.kind==='ice'||p.kind==='road'||p.walkable);
  for(let i=0;i<total;i++) {
    const cx=(rnd()*2-1)*size,cz=(rnd()*2-1)*size;
    if(solids.some(p=>Math.abs(cx-p.x)<p.w*.50+.4 && Math.abs(cz-p.z)<p.d*.50+.4)) continue;
    if(winter && rnd()>.37) continue;
    for(let k=0;k<(desert?3:4);k++) addGrass(s,cx+(rnd()-.5)*.74,cz+(rnd()-.5)*.70,rnd,winter,desert);
    if(i%4===0) s.put('outcrop/'+i%3,'granite',winter?0xc4c4ba:desert?0xccaa85:0xb1ad93,cx,.035,cz,.12+rnd()*.25,.10+rnd()*.11,.13+rnd()*.16,.03,rnd()*tau);
  }
}

export function treeLine(s,chapter,size,rnd,low) {
  const count=low?115:172;
  for(let i=0;i<count;i++) {
    const angle=i/count*tau+(rnd()-.5)*.12,dx=Math.cos(angle),dz=Math.sin(angle);
    const r=size/Math.max(Math.abs(dx),Math.abs(dz))+5+rnd()*(chapter===5?28:22);
    const winter=chapter===4,bare=chapter===5 && rnd()<.49;
    const cell=winter?2:bare?3:chapter===3&&rnd()>.64?1:0;
    const h=4.7+rnd()*(winter?6.8:7.4),w=h*(cell===0?.77:cell===3?.66:.48);
    s.root(dx*r,.03,dz*r);
    for(let k=0;k<2;k++) s.put('treecard/'+cell,'treeLine',winter?0xd3dedf:pick([0xced0b4,0xbdc5a9,0xd0ceae],rnd),0,0,0,w,h,1,0,angle+k*Math.PI/2+.16);
  }
}
