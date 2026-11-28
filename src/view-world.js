import * as THREE from 'three';
import { Batches, randomSource, regionStyles } from './view-shapes.js';

const pi = Math.PI;
const pick = (values, r) => values[Math.floor(r() * values.length)];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function shade(s, w, d, x = 0, z = 0, y = .025) {
  s.put('disk', 'shadow', 0x263838, x + w * .06, y, z + d * .06, w * 1.18, 1, d * 1.18);
}

function scatterGround(s, style, chapter, size, rnd) {
  for (let i = 0; i < size * 11; i++) {
    const x = (rnd() * 2 - 1) * (size + 8), z = (rnd() * 2 - 1) * (size + 8), k = rnd();
    if (chapter === 4 || chapter === 2) {
      if (k > .7) {
        s.put('disk', 'soil', chapter === 4 ? 0xc4d7de : 0xcbab78, x, .009, z, .5 + rnd() * 1.4, 1, .08 + rnd() * .15, 0, rnd() * .45 - .23);
      } else if (k < .25) {
        s.put('jag', 'soil', chapter === 4 ? 0xb4c7c7 : 0xb29d79, x, .018, z, .10 + rnd() * .16, .055, .07 + rnd() * .10, 0, rnd() * pi);
      }
    } else if (k > .35) {
      s.put('disk', 'soil', k > .71 ? style.verge : style.brush, x, .008, z, .09 + rnd() * .21, 1, .05 + rnd() * .08, 0, rnd() * pi);
    } else if (chapter === 3 || chapter === 5) {
      for (let j = -1; j < 2; j++) s.put('cone', 'cloth', style.brush, x + j * .065, .075, z, .06, .15 + rnd() * .13, .045, .18, rnd(), j * -.22);
    }
  }
}

function road(s, p, style, chapter, others, rnd) {
  const { x, z } = p;
  const horizontal = p.w > p.d;
  const length = horizontal ? p.w : p.d, width = horizontal ? p.d : p.w;
  s.root(x, p.y || 0, z, (p.angle || 0) + (horizontal ? pi / 2 : 0));
  const paved = chapter === 1 || chapter === 5;
  s.box(paved ? 'pavement' : chapter===2 ? 'sandstone' : 'soil', paved ? 0xd4dce1 : chapter===2 ? 0xe3c59c : style.road, 0, .018, 0, width, .03, length);
  const cross = others.filter(o => o !== p && (o.w > o.d) !== horizontal);
  const intersects = (along, margin = 0) => cross.some(o => horizontal
    ? Math.abs(x + along - o.x) < o.w / 2 + margin && Math.abs(z - o.z) < o.d / 2
    : Math.abs(z + along - o.z) < o.d / 2 + margin && Math.abs(x - o.x) < o.w / 2);
  const urban = chapter === 1 || chapter === 5;
  if (width < 2.5) return;
  for (let a = -length / 2 + 1.4; a < length / 2 - .3; a += 2.8) {
    if (intersects(a, .8)) continue;
    if (urban) {
      s.box('soil', chapter === 1 ? 0xe4d1a0 : 0xcac399, 0, .045, a, .085, .018, 1.3);
      for (const j of [-1, 1]) {
        s.box('stone', style.verge, j * (width / 2 + .14), .11, a, .27, .20, 2.72);
        s.box('soil', 0xd2cebc, j * (width / 2 - .23), .042, a, .060, .012, 2.7);
      }
      if (Math.floor((a + length/2) / 2.8) % 5 === 1) {
        const sx = width * .28;
        s.put('cyl','metal',0x535956,sx,.044,a,.59,.022,.59);
        for (let k=-2;k<=2;k++) s.box('metal',0x353d3b,sx,.059,a+k*.079,.39-Math.abs(k)*.043,.011,.023);
        s.box('metal',0x353e40,-width*.43,.043,a+.5,.23,.012,.58);
        for(let k=0;k<4;k++)s.box('metal',0x798481,-width*.43,.055,a+.29+k*.12,.22,.01,.025);
      }
    } else {
      for (const j of [-1, 1]) s.box('soil', chapter === 4 ? 0x9bb4c0 : (chapter === 2 ? 0xb18c60 : 0x747b66), j * width * .21, .041, a, .13 + rnd() * .11, .012, 2.62, (rnd() - .5) * .045);
    }
  }
  if (!urban || !horizontal) return;
  for (const c of cross) {
    const a = c.x - x;
    if (Math.abs(a) >= length / 2 || Math.abs(z - c.z) >= c.d / 2) continue;
    for (const edge of [-1, 1]) {
      const along = a + edge * (c.w / 2 + .7);
      for (let v = -width / 2 + .55; v < width / 2 - .18; v += .73) s.box('soil', 0xdbd8c3, v, .046, along, .32, .014, .91);
    }
  }
}

function urbanBlock(s, p, style, chapter, rnd) {
  const w = p.w, d = p.d, h = p.h, face = d / 2;
  const paint = pick(style.wall, rnd), trim = chapter === 4 ? 0xe3e8df : 0xd2cdba;
  shade(s, w * 1.12, d * 1.12);
  s.box('stone', 0x717c77, 0, .16, 0, w + .28, .32, d + .25);
  s.box('masonry', paint, 0, h / 2, 0, w, h, d);
  s.box('stone', trim, 0, h - .07, 0, w + .24, .24, d + .24);
  s.box('masonry', 0xb7c0b8, 0, h + .09, 0, w - .08, .13, d - .08);
  for (const j of [-1, 1]) {
    s.box('stone', trim, 0, h + .23, j * (d / 2 - .075), w, .30, .15);
    s.box('stone', trim, j * (w / 2 - .075), h + .23, 0, .15, .30, d);
  }
  const floors = clamp(Math.round(h / 2.45), 1, 4), cols = clamp(Math.floor((w - .7) / 1.65), 1, 7), sideCols = clamp(Math.floor((d - .5) / 1.8), 1, 7);
  const doorX = -(w / 2) + Math.min(w * .24, 1.12);
  for (let floor = 0; floor < floors; floor++) {
    const wy = (floor + .57) * (h / floors);
    const wh = Math.min(h / floors * .52, 1.26);
    if (floor) s.box('stone', trim, 0, floor * h / floors, 0, w + .08, .085, d + .08);
    for (let col = 0; col < cols; col++) {
      const wx = ((col + .5) / cols - .5) * (w - .75);
      if (!floor && Math.abs(wx - doorX) < .7) continue;
      const ww = Math.min(.97, w / cols * .63);
      s.box('metal', 0x63736e, wx, wy, face + .016, ww + .15, wh + .15, .059);
      s.box('glass', pick([0x4c6d70, 0x55777b, 0x638587, 0x3e6064], rnd), wx, wy, face + .061, ww, wh, .045);
      s.box('metal', 0x8da39c, wx, wy + wh * .14, face + .087, ww - .05, .05, .025);
      s.box('stone', trim, wx, wy - wh / 2 - .065, face + .10, ww + .23, .09, .21);
    }
    for (let col = 0; col < sideCols; col++) {
      const wz = ((col + .5) / sideCols - .5) * (d - .65);
      for (const side of [-1, 1]) {
        s.box('glass', 0x527477, side * (w / 2 + .027), wy, wz, .055, wh, Math.min(.90, d / sideCols * .6));
        s.box('stone', trim, side * (w / 2 + .08), wy - wh / 2 - .04, wz, .17, .075, Math.min(1.02, d / sideCols * .66));
      }
    }
  }
  const dh = Math.min(h * .80, 1.9);
  s.box('metal', 0x455b58, doorX, dh / 2 + .08, face + .055, Math.min(.98, w * .4), dh, .12);
  s.box('glass', 0x708d87, doorX, dh * .65, face + .125, Math.min(.68, w * .30), dh * .42, .024);
  s.box('metal', style.accent, doorX, dh + .19, face + .26, Math.min(w, 1.62), .12, .67, 0, -.08);
  if (w >= 3.2 && h >= 2.3) {
    const names = chapter === 4 ? ['arctic', 'relay'] : chapter === 5 ? ['rescue', 'clinic', 'evac'] : ['metro', 'market', 'works', 'police'];
    s.sign(pick(names, rnd), Math.min(w * .18, 1), Math.min(dh + .46, h - .26), face + .11, Math.min(1.78, w * .41), .49);
  }
  if (w > 2.2 && d > 2.3) {
    const mx = w * .20, mz = -d * .16, mw = Math.min(1.25, w * .3);
    s.box('metal', 0x96a09a, mx, h + .36, mz, mw, .45, .76);
    for (let j = -2; j <= 2; j++) s.box('metal', 0x52645e, mx + j * mw / 6, h + .59, mz, .052, .024, .53);
    s.box('metal', 0x7a857c, -w * .28, h + .38, -d * .28, .22, .48, .22);
    s.put('cyl', 'metal', trim, -w * .28, h + .65, -d * .28, .34, .065, .34);
    s.rod('metal',0x788280,-w*.28,h+.19,-d*.28,-w*.28,h+.19,d*.35,.07);
    s.rod('metal',0x85918d,-w*.28,h+.19,d*.35,-w*.46,h+.19,d*.35,.07);
    s.rod('metal',0x747d7a,-w*.46,h+.16,d*.35,-w*.46,.23,d*.35,.09);
    if (w>6) {
      const ax=w*.15, az=d*.26, length=w*.25;
      s.box('metal',0x56696a,ax,h+.21,az,length,.13,.75,0,.10);
      for(let j=0;j<4;j++) s.box('glass',0x315462,ax-length*.39+j*length*.26,h+.29,az,length*.23,.042,.68,0,.10);
      s.rod('metal',0x697a78,-w*.17,h+.12,-d*.25,-w*.17,h+1.42,-d*.25,.035);
      for(let j=0;j<3;j++) s.rod('metal',0x89958c,-w*.17-.25,h+.91+j*.17,-d*.25,-w*.17+.25,h+.91+j*.17,-d*.25,.022);
    }
  }
  if (chapter === 4) {
    s.box('stone', 0xe1ebeb, 0, h + .18, 0, w - .22, .085, d - .22);
    for (let i = 0; i < Math.min(w * 1.25, 10); i++) s.put('cone', 'glass', 0xbbd6db, (rnd() - .5) * w, h - .08, face + .07, .085, .20 + rnd() * .31, .09, pi);
  }
  if (chapter === 5) {
    for (let i = 0; i < Math.min(w, 6); i++) {
      const vx = w * (.37 + (rnd() - .5) * .17), vy = h * (.24 + rnd() * .7);
      s.put('jag', 'cloth', pick([0x6b8060, 0x7c8f68, 0x909b6c], rnd), vx, vy, face + .09, .33 + rnd() * .31, .35 + rnd() * .3, .20, 0, rnd() * pi);
    }
  }
}

function tentsAndHuts(s, p, style, rnd) {
  const w = p.w, d = p.d, h = p.h, e = h * .73;
  shade(s, w, d);
  s.box('stone', 0x767f69, 0, .16, 0, w + .16, .30, d + .17);
  s.box('metal', pick(style.wall, rnd), 0, e / 2, 0, w, e, d);
  const pitch = Math.atan2(h - e, w / 2);
  for (const j of [-1, 1]) {
    s.box('metal', style.roof, j * w / 4, (h + e) / 2, 0, Math.hypot(w / 2, h - e) + .18, .13, d + .38, 0, 0, -j * pitch);
    for (let z = -d / 2 + .28; z < d / 2; z += 1.1) s.box('metal', 0x69796a, j * (w / 2 + .035), e * .5, z, .07, e - .05, .07);
  }
  s.box('metal', 0x53665d, 0, e * .44, d / 2 + .045, w * .50, e * .87, .08);
  for (let y = .27; y < e * .85; y += .31) s.box('metal', 0x77877a, 0, y, d / 2 + .10, w * .48, .045, .04);
  s.sign('field', w * .32, e * .75, d / 2 + .08, Math.min(1.36, w * .31), .43);
  s.box('metal', 0xd5c68b, 0, e * .92, d / 2 + .09, .38, .10, .09);
}

function adobe(s, p, style, rnd) {
  const { w, d, h } = p, color = pick(style.wall, rnd);
  shade(s, w, d);
  s.box('stone', color, 0, h * .5, 0, w, h, d);
  s.box('stone', 0xb98b61, 0, .22, 0, w + .16, .40, d + .17);
  s.box('wood', 0x99775b, 0, h - .12, 0, w + .17, .18, d + .17);
  s.box('stone', 0xd5ad7d, 0, h + .06, 0, w + .17, .23, d + .17);
  for (const side of [-1, 1]) {
    s.box('stone', color, side * (w / 2 - .09), h + .25, 0, .20, .35, d);
    s.box('stone', color, 0, h + .25, side * (d / 2 - .09), w, .35, .20);
  }
  const dx = -w * .16, dh = Math.min(1.75, h * .74);
  s.box('wood', 0x6d5849, dx, dh / 2, d / 2 + .04, .94, dh, .09);
  for (const x of [-w * .34, w * .30]) {
    if (Math.abs(x - dx) > .65) s.box('wood', 0x6c6252, x, h * .58, d / 2 + .05, .50, .68, .1);
  }
  for (let x = -.37 * w; x < w * .48; x += .69) s.put('cyl', 'wood', 0x8b6b50, x, h - .18, d / 2 + .12, .13, .49, .13, pi / 2);
  if (w > 3 && d > 3) {
    s.box('cloth', 0x69938a, dx, dh + .19, d / 2 + .48, 1.68, .07, 1, 0, .11);
    s.rod('wood', 0x8b7458, dx - .76, 0, d / 2 + .85, dx - .76, dh + .14, d / 2 + .85, .09);
  }
}

function stoneWall(s, p, style, chapter, rnd, tower = false) {
  const w = p.w, d = p.d, h = p.h;
  const c = chapter === 2 ? pick(style.wall, rnd) : pick([0x9da297, 0xa6aaa0, 0xb0afa0], rnd);
  shade(s, w + .18, d + .18);
  s.box(chapter===2?'sandstone':'masonry', c, 0, h / 2, 0, w, h, d);
  s.box('stone', chapter === 2 ? 0xb78b61 : 0x828d83, 0, .17, 0, w + .15, .32, d + .14);
  s.box('stone', chapter === 2 ? 0xe0b888 : style.verge, 0, h - .13, 0, w + .19, .24, d + .16);
  for (let y = .74, row = 0; y < h - .25; y += .66, row++) {
    for (let x = -w / 2 + .45 + (row % 2) * .6; x < w / 2 - .12; x += 1.47) {
      s.box('stone', chapter === 2 ? 0xc2976e : 0x91998f, x, y, d / 2 + .01, .025, .40, .027);
    }
    if (h > 2.1) s.box('stone', chapter === 2 ? 0xc2956b : 0x929b90, 0, y - .23, d / 2 + .009, w - .05, .027, .024);
  }
  if (chapter === 2) {
    const cap = (x, z) => s.box('stone', c, x, h + .23, z, .62, .52, .57);
    if (w >= d || tower) for (let i = -w / 2 + .31; i < w / 2; i += 1.08) { cap(i, d / 2 - .25); if (tower) cap(i, -d / 2 + .25); }
    if (d > w || tower) for (let i = -d / 2 + .34; i < d / 2; i += 1.08) { cap(w / 2 - .25, i); if (tower) cap(-w / 2 + .25, i); }
  }
  if (tower) {
    s.box('wood', 0x6c6559, 0, h * .65, d / 2 + .035, .24, .72, .07);
    s.rod('wood', 0x745e49, 0, h, 0, 0, h + 1.46, 0, .085);
    s.box('cloth', p.side === 'enemy' || p.variant === 'enemy' ? 0xab6f52 : style.accent, .34, h + 1.11, 0, .66, .43, .055, -.12, 0, -.06);
  }
}

function ramp(s, p, style, chapter) {
  const w = p.w, d = p.d, h = p.h;
  // The simulation stores axis-aligned bounds. In the local ramp, +z is uphill.
  const horizontal = Math.abs(Math.sin(p.angle || 0)) > .7;
  const width = horizontal ? d : w, run = horizontal ? w : d;
  s.put('ramp', 'stone', chapter === 2 ? 0xcba473 : style.verge, 0, h / 2, 0, width, h, run);
  const pitch = Math.atan2(h, run), tread = Math.max(.65, run / 12);
  for (let a = -run / 2 + tread * .45; a < run / 2; a += tread) {
    const y = h * (a / run + .5);
    s.box('stone', chapter === 2 ? 0xe4bd8c : style.wall[0], 0, y + .026, a, width - .12, .045, .095, 0, -pitch);
  }
  for (const side of [-1, 1]) s.rod('wood', chapter === 2 ? 0xa7835c : 0x758277, side * (width / 2 - .09), .22, -run / 2, side * (width / 2 - .09), h + .22, run / 2, .11);
}

function platform(s, p, style, chapter) {
  s.box('stone', chapter === 2 ? 0xc79b70 : style.wall[1], 0, p.h / 2, 0, p.w, p.h, p.d);
  s.box('stone', chapter === 2 ? 0xe0ba87 : style.verge, 0, p.h - .025, 0, p.w + .04, .075, p.d + .04);
  for (let z = -p.d / 2 + 1.1; z < p.d / 2; z += 1.14) s.box('soil', chapter === 2 ? 0xcfa77d : style.road, 0, p.h + .022, z, p.w - .1, .012, .024);
}

function ruins(s, p, style, chapter, rnd) {
  const w = p.w, d = p.d, h = p.h;
  shade(s, w, d);
  s.box('stone', style.wall[2], 0, .19, 0, w, .36, d);
  const n = clamp(Math.ceil(w / 1.1), 2, 7);
  for (let i = 0; i < n; i++) {
    const wh = h * (.38 + rnd() * .61), x = ((i + .5) / n - .5) * w;
    s.box('stone', pick(style.wall, rnd), x, wh / 2, -d * .35, w / n + .015, wh, Math.min(.57, d * .45));
    s.box('stone', style.verge, x, wh + .055, -d * .35, w / n + .045, .11, Math.min(.62, d * .49));
  }
  s.box('stone', style.wall[1], -w * .39, h * .25, 0, Math.min(.56, w * .4), h * .5, d * .76);
  for (let i = 0; i < 5; i++) s.put('jag', 'stone', pick(style.wall, rnd), (rnd() - .5) * w * .75, .23, (rnd() - .3) * d * .65, .32 + rnd() * .57, .38 + rnd() * .27, .33 + rnd() * .60, rnd() * .5, rnd() * pi);
  if (chapter === 5) {
    s.rod('metal', 0x68786d, w * .35, .2, d * .29, w * .30, 2.1, d * .24, .08);
    s.sign('evac', w * .31, 1.72, d * .26, .9, .4, -.13);
  }
}

function crate(s, w, d, h, seed = 0) {
  const military = seed % 2 === 0;
  const panel = military ? 0x8c9677 : 0xb39368, strut = military ? 0x60715f : 0x877458;
  shade(s, w, d);
  s.box(military ? 'metal' : 'wood', panel, 0, h / 2, 0, w, h, d);
  for (const j of [-1, 1]) {
    s.box('metal', strut, j * w * .35, h * .51, 0, Math.min(.13, w * .12), h + .035, d + .045);
    s.box('metal', strut, 0, h * (.5 + j * .38), d * .505, w, .075, .055);
  }
  if (w > .7) {
    s.box('metal', 0xd3c59b, 0, h * .58, d / 2 + .04, w * .29, h * .17, .026);
    s.box('metal', strut, 0, h + .035, 0, w * .22, .055, Math.min(.11, d * .2));
  }
}

function container(s, p, style, rnd) {
  let w = p.w, d = p.d;
  const h = p.h, paint = pick([0x7b8e81, 0x638683, 0xa28d6f, 0x8c9980], rnd);
  shade(s, w, d);
  s.box('metal', paint, 0, h / 2, 0, w, h, d);
  for (const side of [-1, 1]) {
    s.box('metal', 0x596c62, 0, h * .51, side * d / 2, w + .08, h + .04, .10);
    s.box('metal', paint, 0, h * .50, side * (d / 2 + .067), w - .20, h - .18, .07);
    for (let a = -d / 2 + .27; a < d / 2 - .10; a += .36) s.box('metal', paint, side * (w / 2 + .035), h / 2, a, .068, h - .16, .095);
    s.box('metal', 0xb4b5a0, side * w * .22, h * .5, d / 2 + .13, .05, h * .84, .05);
  }
  for (let a = -d / 2 + .24; a < d / 2 - .12; a += .39) s.box('metal', paint, 0, h + .043, a, w - .13, .07, .095);
  if (w > 1) s.sign('cargo', -w * .24, h * .69, d / 2 + .14, Math.min(1.02, w * .36), .33);
}

function barrier(s, p, style, chapter, rnd) {
  const w = p.w, d = p.d, h = p.h;
  shade(s, w, d);
  if (chapter === 3 || p.variant === 'sandbag') {
    const alongX = w >= d, length = Math.max(w, d), width = Math.min(w, d);
    const cols = Math.max(1, Math.ceil(length / .85));
    const rows = clamp(Math.round(h / .31), 1, 5);
    for (let row = 0; row < rows; row++) for (let i = 0; i < cols; i++) {
      const a = ((i + .5) / cols - .5) * length + ((row % 2) * .11);
      s.put('stone', 'cloth', pick([0xa8a184, 0xa29a78, 0x939578], rnd), alongX ? a : 0, (row + .52) * h / rows, alongX ? 0 : a, alongX ? length / cols + .14 : width, h / rows * 1.20, alongX ? width : length / cols + .14, 0, rnd() * .14);
    }
  } else {
    s.box('stone', chapter === 4 ? 0xaabfc3 : 0xaab0a2, 0, h * .35, 0, w, h * .69, d);
    s.box('stone', style.verge, 0, h * .78, 0, Math.max(.2, w - .09), h * .44, Math.max(.2, d - .09));
    const faceW = Math.max(w, d), horizontal = w >= d;
    for (let a = -faceW / 2 + .28; a < faceW / 2 - .1; a += .78) s.box('metal', chapter === 4 ? 0xdc9767 : 0xcfa258, horizontal ? a : w / 2 + .018, h * .71, horizontal ? d / 2 + .018 : a, horizontal ? .28 : .04, h * .34, horizontal ? .04 : .28);
  }
}

function tree(s, p, chapter, rnd) {
  const h = Math.max(p.h || 3.6, 1.4), diameter = Math.max(1.3, Math.min(3.75, Math.max(p.w, p.d) * 1.45, h * .85));
  shade(s, diameter * .88, diameter * .72);
  if (p.kind === 'palm') {
    s.rod('wood', 0x957958, 0, .02, 0, .18, h * .80, -.08, .27);
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * pi * 2 + .21, sn = Math.sin(a), cs = Math.cos(a), l = diameter * .51;
      const c = j % 2 ? 0x6c8e65 : 0x849d6c;
      s.put('jag', 'cloth', c, .18 + sn * l * .55, h * .80 + .17, -.08 + cs * l * .55, .42, .20, l * 1.35, .12, a);
      s.put('jag', 'cloth', c, .18 + sn * l * 1.08, h * .80 - .07, -.08 + cs * l * 1.08, .34, .14, l * .86, .51, a);
    }
    return;
  }
  if (p.kind === 'cactus') {
    const c = 0x78936b;
    s.put('cyl', 'cloth', c, 0, h * .39, 0, .39, h * .78, .39);
    s.put('ball', 'cloth', c, 0, h * .79, 0, .40, .40, .40);
    for (const j of [-1, 1]) {
      const y = h * (j === 1 ? .53 : .34);
      s.rod('cloth', c, 0, y, 0, j * .40, y + .12, .05, .21);
      s.rod('cloth', c, j * .40, y + .12, .05, j * .40, y + h * .23, .05, .23);
      s.put('ball', 'cloth', c, j * .40, y + h * .23, .05, .24, .24, .24);
    }
    return;
  }
  s.put('taper', 'wood', chapter === 4 ? 0x777c6d : 0x87785d, 0, h * .25, 0, .35, h * .51, .35);
  if (p.kind === 'conifer' || chapter === 4) {
    for (let j = 0; j < 3; j++) {
      const rad = diameter * (1 - .24 * j), y = h * (.41 + .20 * j);
      s.put('cone', 'cloth', j % 2 ? 0x52786c : 0x476d63, 0, y, 0, rad, h * .45, rad, 0, j * .47);
      if (chapter === 4) s.put('cone', 'stone', j % 2 ? 0xc0d5d5 : 0xd1e1e0, 0, y + h * .063, 0, rad * .78, h * .34, rad * .78, 0, j * .47);
    }
    return;
  }
  for (const j of [-1, 1]) s.rod('wood', 0x84775e, 0, h * .31, 0, j * diameter * .23, h * .64, j * .12, .16);
  for (let j = 0; j < 5; j++) {
    const a = j * 2.42, off = j === 4 ? 0 : diameter * .21;
    s.put('stone', 'cloth', pick([0x799269, 0x879c72, 0x6f8a68, 0x91a278], rnd), Math.sin(a) * off, h * (j === 4 ? .84 : .65 + rnd() * .09), Math.cos(a) * off, diameter * .81, h * .40, diameter * .76, rnd() * .3, a);
  }
}

function veh(s, p) {
  const isTruck = p.kind === 'truck', police = p.kind.toLowerCase().includes('police');
  const w = Math.max(.85, Math.min(p.w, p.d)), d = Math.max(p.w, p.d), h = Math.max(1.02, p.h);
  const body = police ? 0xe4e9df : isTruck ? 0x71816c : 0x9bada4, trim = 0x43595a, glass = 0x688f94;
  shade(s, w + .12, d + .05);
  s.box('metal', 0x43504c, 0, h * .23, 0, w * .90, h * .24, d * .91);
  s.box('metal', body, 0, h * .44, 0, w, h * .32, d * .94);
  for (const side of [-1, 1]) for (const axle of [-1, 1]) {
    s.put('cyl', 'equip', 0x394540, side * w * .47, h * .23, axle * d * .31, h * .42, w * .19, h * .42, 0, 0, pi / 2);
    s.put('cyl', 'metal', 0x8d9a90, side * w * .56, h * .23, axle * d * .31, h * .21, w * .027, h * .21, 0, 0, pi / 2);
  }
  if (isTruck) {
    s.box('metal', body, 0, h * .67, d * .27, w * .94, h * .56, d * .31);
    s.box('glass', glass, 0, h * .77, d * .43, w * .78, h * .23, .055);
    s.put('taper', 'cloth', 0x849077, 0, h * .75, -d * .16, w * .98, h * .54, d * .58);
    s.box('cloth', 0x849077, 0, h * .72, -d * .16, w * .95, h * .53, d * .60);
    for (const j of [-1, 0, 1]) s.box('cloth', 0x66755d, 0, h * .72, -d * .16 + j * d * .205, w * .99, h * .58, .064);
  } else {
    s.box('glass', trim, 0, h * .68, -d * .028, w * .85, h * .48, d * .49);
    s.box('glass', glass, 0, h * .70, d * .171, w * .77, h * .30, d * .22, 0, -.22);
    s.box('glass', 0x688489, 0, h * .69, -d * .23, w * .77, h * .28, d * .13, 0, .24);
    for (const side of [-1, 1]) {
      s.box('glass', glass, side * w * .431, h * .71, -d * .01, .028, h * .24, d * .28);
      s.box('metal', body, side * w * .449, h * .70, 0, .033, h * .32, .07);
      if (police) s.box('metal', 0x355b6d, side * w * .504, h * .48, 0, .035, h * .14, d * .77);
    }
    s.box('metal', body, 0, h * .91, -d * .03, w * .85, h * .11, d * .38);
    if (police) {
      s.box('metal', trim, 0, h * 1.015, -.02, w * .60, .12, .24);
      s.box('glass', 0xe18b82, -w * .18, h * 1.07, -.02, w * .24, .11, .21);
      s.box('glass', 0x79bfdd, w * .18, h * 1.07, -.02, w * .24, .11, .21);
      s.sign('police', .0, h * .61, .44 * d, w * .57, h * .15, 0, -1.29);
    }
  }
  for (const side of [-1, 1]) {
    s.box('metal', 0xefdfb5, side * w * .33, h * .45, d * .47, w * .22, h * .13, .045);
    s.box('metal', 0xc17b67, side * w * .33, h * .46, -d * .47, w * .22, h * .12, .045);
  }
}

function towerEquipment(s, p, style) {
  const h = Math.max(2, p.h), base = Math.min(p.w, p.d, 1.75) * .55;
  shade(s, base * 2.4, base * 2.4);
  for (const side of [-1, 1]) {
    for (const front of [-1, 1]) s.rod('metal', 0x78867c, side * base, 0, front * base, side * .10, h, front * .10, .105);
    for (let y = .25; y < h - .65; y += .95) {
      const a = base * (1 - y / h), b = base * (1 - (y + .85) / h);
      s.rod('metal', 0x8b978e, -a, y, side * a, b, y + .85, side * b, .055);
      s.rod('metal', 0x8b978e, a, y, side * a, -b, y + .85, side * b, .055);
    }
  }
  s.put('ball', 'metal', 0xbdc3a8, .20, h * .74, .13, .83, .83, .22, -.32, .42);
  s.box('metal', style.accent, 0, h * .91, 0, .61, .11, .48);
  s.put('ball', 'glass', 0xe6aa81, 0, h + .08, 0, .21, .21, .21);
}

function groundBase(scene, library, chapter, size) {
  const groundType = ['','concrete','sand','grass','snow','grass'][chapter];
  const texture = library.surfaces.get(groundType);
  const span = 2 * size + 92;
  texture.repeat.set(span / 6.9, span / 6.9);
  texture.needsUpdate = true;
  const material = new THREE.MeshStandardMaterial({ map: texture, color: chapter===5?0xbfc8ad:0xf0eee6, roughness: .96, metalness: 0 });
  const geo = new THREE.PlaneGeometry(span, span);
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = -pi / 2;
  mesh.position.y = -.018;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return () => { scene.remove(mesh); material.dispose(); geo.dispose(); };
}

function horizon(s, style, chapter, size, rnd) {
  for (let i = 0; i < 52; i++) {
    const theta = (i / 52) * 2 * pi, reach = size + 12 + rnd() * 13;
    const x = Math.cos(theta) * reach / Math.max(Math.abs(Math.cos(theta)), Math.abs(Math.sin(theta)));
    const z = Math.sin(theta) * reach / Math.max(Math.abs(Math.cos(theta)), Math.abs(Math.sin(theta)));
    s.root(x, 0, z, rnd() * .23);
    if (chapter === 1 || chapter === 5 && i % 3) {
      const h = 3.7 + rnd() * 9, w = 3.5 + rnd() * 4, d = 3.4 + rnd() * 4;
      s.box('stone', pick(style.wall, rnd), 0, h / 2, 0, w, h, d);
      s.box('metal', style.roof, 0, h + .09, 0, w + .15, .19, d + .16);
      for (let y = 1.6; y < h - .4; y += 2) for (let tx = -w / 2 + .75; tx < w / 2 - .1; tx += 1.35) s.box('glass', 0x789091, tx, y, d / 2 + .02, .68, .73, .07);
    } else if (chapter === 2 || chapter === 4 && i % 3 === 0) {
      const h = 2.5 + rnd() * 7, w = 6 + rnd() * 10;
      s.put('jag', 'stone', chapter === 4 ? 0xb0c7cb : pick([0xbc986e, 0xcda77a, 0xb79269], rnd), 0, h * .07, 0, w, h, w * .71, .20, rnd() * pi);
    } else {
      tree(s, { w: 2.8, d: 2.8, h: 4 + rnd() * 3, kind: chapter === 4 || i % 3 === 0 ? 'conifer' : 'tree' }, chapter, rnd);
    }
  }
  for (let side = 0; side < 4; side++) {
    for (let a = -size + 1; a <= size - 1; a += 4.75) {
      const x = side < 2 ? a : (side === 2 ? -size : size), z = side >= 2 ? a : (side ? -size : size);
      s.root(x, 0, z);
      s.put('cyl', 'metal', 0x657970, 0, .27, 0, .15, .54, .15);
      s.put('cyl', 'metal', chapter === 4 ? 0xda9870 : 0xcbba85, 0, .46, 0, .17, .09, .17);
    }
  }
}

function baseCamp(s, world, style, chapter) {
  const shop = world.shop;
  if (shop && Number.isFinite(shop.x)) {
    s.root(shop.x, shop.y || 0, shop.z);
    s.put('disk', 'soil', chapter === 4 ? 0xb8cfce : style.verge, 0, .061, 0, 3.05, 1, 2.7);
    s.put('thinring', 'marker', 0x79a88b, 0, .072, 0, 2.7, 1, 2.46);
    s.box('wood', 0x738477, -1.02, .30, -.54, .70, .58, .64);
    s.box('metal', 0xb3baa0, -1.02, .62, -.54, .73, .08, .67);
    s.box('cloth', 0x748a76, .86, .27, -.70, .59, .54, .52);
    s.rod('metal', 0x627a6d, .98, .12, -.79, .98, 2.04, -.79, .085);
    s.sign('supply', .98, 1.93, -.76, 1.10, .58);
  }
  const safe = world.safe;
  if (safe && Number.isFinite(safe.x)) {
    const radius = Math.max(1.5, Math.min(4.5, safe.radius || safe.r || 2.4));
    s.root(safe.x, safe.y || 0, safe.z);
    s.put('thinring', 'marker', 0x67a58f, 0, .08, 0, radius * 2, 1, radius * 2);
    for (const side of [-1, 1]) for (const front of [-1, 1]) {
      s.put('cyl', 'metal', 0x526f66, side * radius * .72, .26, front * radius * .72, .12, .50, .12);
      s.put('cyl', 'plain', 0x9ee4bc, side * radius * .72, .51, front * radius * .72, .15, .09, .15);
    }
  }
}

export function buildWorld(scene, library, state) {
  const world = state.world || {}, chapter = Number(state.config?.chapter) || 1, style = regionStyles[chapter] || regionStyles[1];
  const size = world.size || 32, rnd = randomSource(world.seed ?? state.config?.seed ?? chapter);
  const s = new Batches(scene, library);
  const clearGround = groundBase(scene, library, chapter, size);
  const props = world.props || [], roads = props.filter(p => p.kind === 'road');
  scatterGround(s, style, chapter, size, rnd);
  for (const p of roads) road(s, p, style, chapter, roads, rnd);
  for (const prop of props) {
    if (!Number.isFinite(prop.x) || !Number.isFinite(prop.z) || prop.kind === 'road') continue;
    const p = { w: 1, d: 1, h: 1, ...prop };
    const vehicle = ['truck', 'car', 'policeCar', 'policecar', 'police-car'].includes(p.kind);
    s.root(p.x, p.base ?? p.y ?? 0, p.z, p.angle ?? (vehicle && p.w > p.d ? pi / 2 : 0));
    if (vehicle) { veh(s, p); continue; }
    switch (p.kind) {
      case 'building': case 'house':
        if (chapter === 2) adobe(s, p, style, rnd);
        else if (chapter === 3) tentsAndHuts(s, p, style, rnd);
        else urbanBlock(s, p, style, chapter, rnd);
        break;
      case 'ruin': ruins(s, p, style, chapter, rnd); break;
      case 'wall': case 'tower': stoneWall(s, p, style, chapter, rnd, p.kind === 'tower'); break;
      case 'platform': platform(s, p, style, chapter); break;
      case 'ramp': ramp(s, p, style, chapter); break;
      case 'container': container(s, p, style, rnd); break;
      case 'crate': crate(s, p.w, p.d, p.h, Math.floor(rnd() * 6)); break;
      case 'barrier': case 'sandbag': barrier(s, p, style, chapter, rnd); break;
      case 'tree': case 'conifer': case 'palm': case 'cactus': tree(s, p, chapter, rnd); break;
      case 'rock':
        shade(s, p.w, p.d);
        s.put('stone', 'stone', chapter === 4 ? 0x95a8a9 : chapter === 2 ? pick([0xb89269, 0xc3a17b, 0xbca17b], rnd) : 0x949a84, 0, p.h * .33, 0, p.w * 1.1, p.h * 1.25, p.d * 1.05, .19, rnd() * pi, .19);
        if (chapter === 4) s.put('stone', 'stone', 0xdde8e6, 0, p.h * .64, 0, p.w * .92, p.h * .70, p.d * .95, .16, .54);
        break;
      case 'ice': s.put('disk', 'glass', 0x9bc5d0, 0, .049, 0, p.w, 1, p.d); break;
      case 'lamp':
        s.put('cyl', 'metal', 0x7f8a81, 0, .12, 0, .34, .24, .34);
        s.rod('metal', 0x77867e, 0, .15, 0, 0, p.h, 0, .12);
        s.rod('metal', 0x77867e, 0, p.h - .25, 0, .64, p.h + .03, 0, .10);
        s.box('metal', 0x697b73, .64, p.h, 0, .50, .14, .26);
        s.box('plain', 0xf4e3b1, .64, p.h - .08, 0, .41, .04, .22);
        break;
      case 'antenna': case 'mast': towerEquipment(s, p, style); break;
      case 'beacon':
        s.put('cyl', 'metal', 0x74877b, 0, .14, 0, .55, .28, .55);
        s.rod('metal', 0x7d8779, 0, .20, 0, 0, Math.max(.9, p.h), 0, .12);
        s.box('cloth', p.side === 'enemy' ? 0xc48664 : style.accent, .37, Math.max(.9, p.h) * .81, 0, .70, .41, .05, .08, 0, -.07);
        break;
      default: if (p.solid) crate(s, p.w, p.d, p.h); break;
    }
  }
  horizon(s, style, chapter, size, rnd);
  baseCamp(s, world, style, chapter);
  s.finish();
  scene.background = new THREE.Color(style.sky);
  scene.fog = new THREE.FogExp2(style.sky, chapter === 4 ? .009 : .0065);
  return { dispose() { s.dispose(); clearGround(); } };
}
