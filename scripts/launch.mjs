import { spawn } from 'node:child_process';
import { startServer, VERSION } from '../runtime/host.mjs';
const preferredPort = 4173;
let game;
let url;
try {
  game = await startServer({host:'0.0.0.0',port:preferredPort});
} catch (error) {
  if (error.code !== 'EADDRINUSE') throw error;
  const existing = await fetch(`http://127.0.0.1:${preferredPort}/api/info`,{signal:AbortSignal.timeout(1200)}).then(r=>r.json()).catch(()=>null);
  if(existing?.server==='射击同玩'&&existing.version===VERSION&&existing.status==='online'&&existing.lanUrls?.length) url=`http://127.0.0.1:${preferredPort}/`;
  else game=await startServer({host:'0.0.0.0',port:0});
}
if(game){
  const info=game.info();url=info.localUrl;
  console.log('并肩行动已启动。\n本机入口  '+url);
  for(const address of info.lanUrls)console.log('同一 Wi-Fi 的手机入口  '+address);
  console.log('\n保留此窗口即可联机。按 Ctrl+C 关闭服务。');
  process.once('SIGINT',()=>game.close());
  process.once('SIGTERM',()=>game.close());
}
if(process.platform==='win32') {
  const browser=spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{detached:true,stdio:'ignore',windowsHide:true});
  browser.unref();
} else console.log('浏览器打开  '+url);
