import * as THREE from 'three';

const tau = Math.PI * 2;
const clamp = x => Math.max(0, Math.min(1,x));
const blend = (a,b,x) => a+(b-a)*x;
const ease = x => x*x*(3-2*x);
const smooth = (edge0,edge1,x) => ease(clamp((x-edge0)/(edge1-edge0)));

function noiseField(seed) {
  function random(x,y) {
    let h=Math.imul(x ^ 76543,374761393)+Math.imul(y,668265263)+seed | 0;
    h=Math.imul(h^(h>>>13),1274126177);
    return ((h^(h>>>16))>>>0)/4294967295;
  }
  return (x,y) => {
    const i=Math.floor(x),j=Math.floor(y),a=ease(x-i),b=ease(y-j);
    return blend(blend(random(i,j),random(i+1,j),a),blend(random(i,j+1),random(i+1,j+1),a),b);
  };
}

// Vacant blocks become planted beds or paved forecourts. The full walking
// surface stays level; all sizeable props still correspond to the simulation.
export function vacantGardens(world) {
  const beds=[];
  for(const x of [-24,-8,8,24]) for(const z of [-24,-8,8,24]) {
    if(world.props.some(p=>p.kind==='building' && Math.abs(p.x-x)<4 && Math.abs(p.z-z)<4)) continue;
    const park=(Math.abs(x+z)%32===0 || (x<0 && z>0));
    const halfW=Math.abs(x)===8?2.55:3.25,halfD=Math.abs(z)===8?2.55:3.3;
    if(park) beds.push({x,z,w:halfW*2,d:halfD*2});
  }
  return beds;
}

function groundMap(chapter,world,span,seed,beds) {
  const res=256, data=new Uint8Array(res*res*4), noise=noiseField(seed);
  const pools=world.props.filter(p=>p.kind==='ice');
  const solids=world.props.filter(p=>p.solid);
  const foot = (x,z,p) => Math.hypot(Math.max(0,Math.abs(x-p.x)-p.w*.46),Math.max(0,Math.abs(z-p.z)-p.d*.46));
  for(let iz=0;iz<res;iz++) for(let ix=0;ix<res;ix++) {
    const x=((ix+.5)/res-.5)*span,z=((iz+.5)/res-.5)*span;
    const broad=noise(x*.055,z*.055), mid=noise(x*.22+15,z*.22-9), small=noise(x*.66,z*.66+8);
    let worn=0,ice=0,ao=1;
    if(chapter===1) {
      for(const bed of beds) {
        const edge=Math.max(Math.abs(x-bed.x)-bed.w/2,Math.abs(z-bed.z)-bed.d/2);
        worn=Math.max(worn,1-smooth(-.14,.14,edge));
      }
    } else if(chapter===2) {
      const route=1-smooth(1.35,3.5,Math.abs(x+Math.sin(z*.23)*.23));
      worn=clamp(.23+(broad-.4)*.83+(mid-.5)*.32+route*.53);
    } else if(chapter===3) {
      const trail=1-smooth(.52,2.85,Math.abs(x-1.9*Math.sin(z*.095)-1.5*Math.sin(z*.22)));
      worn=clamp((.53-broad)*1.12+(mid-.45)*.55+trail*.73);
    } else if(chapter===4) {
      worn=clamp((.51-broad)*.53+(.45-mid)*.32);
      for(const p of pools) {
        const dx=(x-p.x)/(p.w*.5),dz=(z-p.z)/(p.d*.5);
        const rim=Math.hypot(dx,dz)+Math.sin(dx*8.3+dz*3.2)*.045+(mid-.5)*.22;
        ice=Math.max(ice,1-smooth(.81,1.04,rim));
      }
    } else {
      worn=clamp(.48+(.5-broad)*.75+(mid-.5)*.68);
      if(Math.abs(x)<5||Math.abs(z)<4) worn *= .72;
    }
    // Local wear and ambient occlusion use actual object footprints. This
    // also grounds the scenery on devices where dynamic shadows are disabled.
    if(Math.max(Math.abs(x),Math.abs(z))<world.size+3) for(const p of solids) {
      if(Math.abs(x-p.x)>p.w*.6+2.2 || Math.abs(z-p.z)>p.d*.6+2.2) continue;
      const vegetation=['tree','conifer','palm','cactus'].includes(p.kind);
      const d=vegetation?Math.hypot(x-p.x,z-p.z)-.14:foot(x,z,p);
      ao=Math.min(ao,.65+.35*smooth(-.18,1.1,d));
      if(chapter===4) worn=clamp(worn+(1-smooth(.24,1.6,d))*.24);
      if(chapter===3 || chapter===5) worn=Math.max(worn,(1-smooth(.2,1.6,d))*.63);
    }
    const k=(iz*res+ix)*4;
    data[k]=Math.round(ao*255); data[k+1]=Math.round(worn*255);
    data[k+2]=Math.round(clamp(.15+broad*.45+mid*.27+small*.16)*255); data[k+3]=Math.round(ice*255);
  }
  const t=new THREE.DataTexture(data,res,res,THREE.RGBAFormat);
  t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;t.generateMipmaps=true;t.needsUpdate=true;return t;
}

function ground(scene,library,world,chapter,beds) {
  const span=world.size*2+190, field=groundMap(chapter,world,span,world.seed||1,beds);
  const base=['','concrete','sand','grass','snow','grass'][chapter];
  const secondary=['','grass','rock','sand','rock','concrete'][chapter];
  const meters=[0,3.0,2.45,2.55,3.5,2.75][chapter], mapped=library.surfaces.get(base);
  const material=new THREE.MeshStandardMaterial({map:mapped,roughness:.96});
  material.onBeforeCompile = shader => {
    shader.uniforms.groundMask={value:field};shader.uniforms.otherSoil={value:library.surfaces.get(secondary)};
    shader.vertexShader='varying vec2 groundPoint;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n groundPoint=(modelMatrix*vec4(position,1.0)).xz;');
    shader.fragmentShader='varying vec2 groundPoint; uniform sampler2D groundMask; uniform sampler2D otherSoil;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 land=texture2D(groundMask, groundPoint/${span.toFixed(1)}+.5);
      vec2 g=groundPoint/${meters.toFixed(2)}; g+=.11*vec2(sin(g.y*.67+g.x*.23),sin(g.x*.55-g.y*.17));
      vec2 twist=mat2(.78,.626,-.626,.78)*g;
      vec3 base=texture2D(map,g).rgb, grain=texture2D(map,twist*1.71+3.76).rgb;
      vec3 soil=mix(base,grain,.28+land.b*.17), secondary=texture2D(otherSoil,twist*1.12+.87).rgb;
      ${chapter===1 ? `vec2 p=groundPoint/vec2(.96,.68);p.x+=.5*mod(floor(p.y),2.);
        vec2 joint=min(fract(p),1.-fract(p))/max(fwidth(p),vec2(.001));
        vec3 slab=mix(soil,vec3(dot(soil,vec3(.3,.59,.11))),.48)*vec3(1.14,1.16,1.17);
        slab*=mix(.64,1.03,smoothstep(.27,1.08,min(joint.x,joint.y)));
        soil=mix(slab,secondary*vec3(.79,.87,.75),land.g);`:''}
      ${chapter===2 ? `float sandGrain=dot(secondary,vec3(.30,.59,.11));
        soil=mix(soil*vec3(1.18,1.07,.92),vec3(.42,.31,.195)*(.73+sandGrain*.70),land.g*.71);
        float tracks=abs(abs(groundPoint.x+sin(groundPoint.y*.16)*.16)-.91);
        soil*=1.-.095*(1.-smoothstep(.07,.22,tracks))*(.4+land.b);`:''}
      ${chapter===3 ? 'soil=mix(soil*vec3(.84,.96,.85),secondary*vec3(.51,.53,.49),land.g);':''}
      ${chapter===4 ? `float stone=dot(secondary,vec3(.3,.59,.11));
        soil=mix(soil*vec3(.98,1.03,1.09),vec3(.32,.38,.40)*(.7+stone*.62),land.g);
        vec2 iq=groundPoint*.7+texture2D(map,g*.34).rg*.68;float fissure=abs(sin(dot(iq,vec2(1.82,.98))+sin(iq.y*1.38)*1.35));
        vec3 ice=mix(vec3(.16,.31,.37),vec3(.39,.57,.61),land.b*.8+grain.r*.29);
        ice+=.095*(1.-smoothstep(.016,.065,fissure))*(.2+land.b);
        soil=mix(soil,ice,land.a*.94);`:''}
      ${chapter===5 ? 'soil=mix(soil*vec3(.84,.89,.71),secondary*vec3(.76,.77,.69),land.g);':''}
      diffuseColor.rgb*=soil*land.r*(.78+.43*land.b);
    `);
  };
  material.customProgramCacheKey=()=> 'landscape-ground-'+chapter;
  const geometry=new THREE.PlaneGeometry(span,span), mesh=new THREE.Mesh(geometry,material);
  mesh.rotation.x=-Math.PI/2;mesh.position.y=-.012;mesh.receiveShadow=true;scene.add(mesh);
  return ()=>{scene.remove(mesh);geometry.dispose();material.dispose();field.dispose();};
}

// Continuous ridges outside the playable rectangle give the actual camera
// parallax and an unbroken skyline from every heading and from the aircraft.
function ridges(scene,library,world,chapter) {
  if(chapter===1 || chapter===5) return ()=>{};
  const noise=noiseField(world.seed||1), bands=8, slices=208;
  const positions=[],colors=[],uv=[],indices=[];
  const snowy=chapter===4,desert=chapter===2;
  const lowColor=new THREE.Color(desert?0xc4a078:snowy?0x9aa9ab:0x788268);
  const rockColor=new THREE.Color(desert?0x9c7359:snowy?0x617988:0x777968);
  const crestColor=new THREE.Color(desert?0xcfab80:snowy?0xe7edf0:0xa1a396), c=new THREE.Color();
  const depths=[4,10,24,41,59,80,101,122];
  for(let band=0;band<bands;band++) for(let i=0;i<=slices;i++) {
    const a=(i%slices)/slices*tau, dx=Math.cos(a),dz=Math.sin(a),edge=world.size/Math.max(Math.abs(dx),Math.abs(dz));
    const rough=noise(dx*6.9+11,dz*6.9+band*.61), broken=noise(dx*22.2+band*.3,dz*22.2+55);
    const silhouette=noise(dx*3.1+27,dz*3.1+13)*.56+rough*.31+broken*.13;
    const r=edge+depths[band]+(band>0?rough*4:0);
    const heights=desert?[-1.4,.05,1.4,6,13,8,19,17]:[-1.6,.13,2,9,29,16,39,35];
    const gain=desert?[0,.24,2,10,14,8,15,13]:[0,.56,4,14,22,14,31,22];
    const h=heights[band]+gain[band]*(silhouette-.32)*1.75;
    const x=dx*r,z=dz*r;positions.push(x,h,z);
    c.copy(lowColor).lerp(rockColor,clamp((h-1)/18)*(.55+rough*.45)).lerp(crestColor,smooth(snowy?15:12,snowy?35:32,h+broken*8)*(.62+broken*.38));
    c.multiplyScalar(.84+rough*.23+broken*.12);colors.push(c.r,c.g,c.b);
    uv.push((i/slices)*(tau*(world.size+42))*.18,h*.20+depths[band]*.064);
    if(band<bands-1 && i<slices) {const k=band*(slices+1)+i;indices.push(k,k+(slices+1)+1,k+(slices+1),k,k+1,k+(slices+1)+1);}
  }
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
  const material=new THREE.MeshStandardMaterial({map:library.surfaces.get(desert?'sand':'rock'),vertexColors:true,side:THREE.DoubleSide,roughness:1});
  material.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`vec3 rock=texture2D(map,vMapUv).rgb; diffuseColor.rgb*=.66+.62*rock;`);};
  const mesh=new THREE.Mesh(geometry,material);mesh.receiveShadow=true;scene.add(mesh);
  return ()=>{scene.remove(mesh);geometry.dispose();material.dispose();};
}

export function buildTerrain(scene,library,world,chapter,beds) {
  const clearGround=ground(scene,library,world,chapter,beds),clearRidges=ridges(scene,library,world,chapter);
  return ()=>{clearGround();clearRidges();};
}
