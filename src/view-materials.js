import * as THREE from 'three';
import asphalt from '../assets/materials/asphalt.webp';
import concrete from '../assets/materials/concrete.webp';
import sand from '../assets/materials/sand.webp';
import snow from '../assets/materials/snow.webp';
import grass from '../assets/materials/grass.webp';
import uniform from '../assets/materials/uniform.webp';
import windows from '../assets/environment/windows.webp';
import leaves from '../assets/environment/branches.webp';
import trees from '../assets/environment/tree-line.webp';
import brick from '../assets/environment/brick.webp';
import plaster from '../assets/environment/plaster.webp';
import rock from '../assets/environment/rock.webp';
import metalSheet from '../assets/environment/sheet-metal.webp';
import frontage from '../assets/environment/frontage.webp';

const images = { asphalt, concrete, sand, snow, grass, uniform, windows, leaves, trees, brick, plaster, rock, metalSheet, frontage };
export function surfaceLibrary() {
  const loader = new THREE.TextureLoader(), loaded = new Map();
  function get(name) {
    if (!loaded.has(name)) {
      const texture = loader.load(images[name]);
      texture.colorSpace = THREE.SRGBColorSpace;
      if (!['windows','leaves','trees','frontage'].includes(name)) texture.wrapS = texture.wrapT = name === 'brick' || name === 'metalSheet' ? THREE.RepeatWrapping : THREE.MirroredRepeatWrapping;
      texture.anisotropy = 4;
      loaded.set(name, texture);
    }
    return loaded.get(name);
  }
  return { get, dispose() { for (const texture of loaded.values()) texture.dispose(); } };
}

// Project in world metres so a long avenue and a short curb show grit at the same scale.
export function projectTexture(shader, metres, key) {
  shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
    vec3 surfacePos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
    mat3 surfTransform = mat3(modelMatrix * instanceMatrix);
    vec3 surfaceNormal = abs(normalize(surfTransform * (normal / vec3(dot(surfTransform[0],surfTransform[0]), dot(surfTransform[1],surfTransform[1]), dot(surfTransform[2],surfTransform[2])))));
    vec2 surfaceUV = surfaceNormal.y > max(surfaceNormal.x,surfaceNormal.z) ? surfacePos.xz
        : surfaceNormal.x > surfaceNormal.z ? surfacePos.zy : surfacePos.xy;
    vMapUv = surfaceUV / ${metres.toFixed(2)};
    ${key === 'pavement' || key === 'pavers' || key === 'granite' || key === 'snowRock' ? 'vMapUv += 0.077*vec2(sin(surfaceUV.y*0.47+surfaceUV.x*.11),cos(surfaceUV.x*.39-surfaceUV.y*.14));' : ''}
    ${key === 'snowRock' ? 'snowSlope = surfaceNormal.y * sign((surfTransform * normal).y);' : ''}`);
  if(key==='snowRock') {
    shader.vertexShader='varying float snowSlope;\n'+shader.vertexShader;
    shader.fragmentShader='varying float snowSlope;\n'+shader.fragmentShader;
  }
  const treatments={
    pavement: `vec3 secondGrain=texture2D(map,mat2(.68,.73,-.73,.68)*vMapUv*1.82+3.51).rgb;
      diffuseColor.rgb=mix(diffuseColor.rgb,secondGrain*diffuse, .32);
      diffuseColor.rgb*=.93+.11*sin(vMapUv.x*.43-vMapUv.y*.21)*cos(vMapUv.y*.66);`,
    pavers:`vec2 paver=vMapUv*vec2(2.83,4.38); paver.x+=.5*mod(floor(paver.y),2.);
      vec2 grout=min(fract(paver),1.-fract(paver))/max(fwidth(paver),vec2(.0001));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.30,.58,.12))),.4);
      diffuseColor.rgb*=mix(.60,1.04,smoothstep(.28,1.1,min(grout.x,grout.y)));`,
    marking:`float chips=texture2D(map,vMapUv*4.7).g; diffuseColor.rgb=mix(diffuse*vec3(.73),diffuse*vec3(1.10),smoothstep(.24,.72,chips));`,
    snowRock:`vec3 frost=vec3(.71,.8,.83)*(.88+.24*texture2D(map,vMapUv*2.3).g);diffuseColor.rgb=mix(diffuseColor.rgb,frost,smoothstep(.18,.66,snowSlope+texture2D(map,vMapUv).g*.28));`
  };
  if(treatments[key]) shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>','#include <map_fragment>\n'+treatments[key]);
}
