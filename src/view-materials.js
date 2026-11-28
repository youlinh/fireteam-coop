import * as THREE from 'three';
import asphalt from '../assets/materials/asphalt.webp';
import concrete from '../assets/materials/concrete.webp';
import sand from '../assets/materials/sand.webp';
import snow from '../assets/materials/snow.webp';
import grass from '../assets/materials/grass.webp';
import uniform from '../assets/materials/uniform.webp';

const images = { asphalt, concrete, sand, snow, grass, uniform };
export function surfaceLibrary() {
  const loader = new THREE.TextureLoader(), loaded = new Map();
  function get(name) {
    if (!loaded.has(name)) {
      const texture = loader.load(images[name]);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
      texture.anisotropy = 4;
      loaded.set(name, texture);
    }
    return loaded.get(name);
  }
  return { get, dispose() { for (const texture of loaded.values()) texture.dispose(); } };
}

// Project in world metres so a long avenue and a short curb show grit at the same scale.
export function projectTexture(shader, metres) {
  shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
    vec3 surfacePos = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;
    vec3 surfaceNormal = abs(normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal));
    vec2 surfaceUV = surfaceNormal.y > max(surfaceNormal.x,surfaceNormal.z) ? surfacePos.xz
        : surfaceNormal.x > surfaceNormal.z ? surfacePos.zy : surfacePos.xy;
    vMapUv = surfaceUV / ${metres.toFixed(2)};`);
}
