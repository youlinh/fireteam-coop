import { build } from 'esbuild';
import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=fileURLToPath(new URL('..',import.meta.url));
const dist=path.join(root,'dist');
await mkdir(dist,{recursive:true});
const regular=path.join(root,'node_modules/@phosphor-icons/web/src/regular');
const css=await readFile(path.join(regular,'style.css'),'utf8');
const iconCss=css.replace(/src:\s*[\s\S]+?;\s*font-weight:/,'src:url("./Phosphor.woff2") format("woff2");font-weight:');
const fontRoot=path.join(root,'node_modules/@fontsource');
await Promise.all([
  copyFile(path.join(regular,'Phosphor.woff2'),path.join(dist,'Phosphor.woff2')),
  writeFile(path.join(dist,'icons.css'),iconCss),
  copyFile(path.join(fontRoot,'barlow-condensed/files/barlow-condensed-latin-700-normal.woff2'),path.join(dist,'barlow.woff2')),
  copyFile(path.join(fontRoot,'ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2'),path.join(dist,'mono.woff2'))
]);
const packages=['three','ws','@phosphor-icons/web','@fontsource/barlow-condensed','@fontsource/ibm-plex-mono'];
const notices=[];
for(const name of packages) {
  const license=await readFile(path.join(root,'node_modules',name,'LICENSE'),'utf8');
  notices.push(name+'\n\n'+license);
}
for(const dir of ['humans','sky'])notices.push(await readFile(path.join(root,'assets',dir,'CREDITS.txt'),'utf8'));
await writeFile(path.join(dist,'licenses.txt'),notices.join('\n\n————————————————————\n\n'));
await build({absWorkingDir:root,entryPoints:['src/main.js'],bundle:true,format:'iife',target:['es2020'],loader:{'.webp':'dataurl','.glb':'binary','.hdr':'binary'},minify:true,outfile:'dist/game.js',legalComments:'eof',logLevel:'info'});
await build({
  absWorkingDir:root,entryPoints:['server.mjs'],bundle:true,platform:'node',target:'node20',format:'esm',
  outfile:'runtime/host.mjs',minify:true,logLevel:'info',legalComments:'eof',
  define:{'import.meta.url':'GAME_SERVER_SOURCE'},
  banner:{js:"import { createRequire as gameCreateRequire } from 'node:module'; const require = gameCreateRequire(import.meta.url); const GAME_SERVER_SOURCE = new URL('../server.mjs', import.meta.url).href;"}
});
