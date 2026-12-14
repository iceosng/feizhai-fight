import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import { extname, relative, resolve, sep } from 'node:path';
import { createBrotliDecompress } from 'node:zlib';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { createAccountsApi } from './accounts-server.mjs';
import { createVersusApi } from './versus-server.mjs';

const PROTOCOL = 'http:';
const PORT = 5173;
const ENTRY = '/src/games/fat-fighter/index.html';
const ORIGIN = `${PROTOCOL}//localhost:${PORT}`;
const privateV4=address=>/^10\.|^192\.168\.|^172\.(1[6-9]|2[0-9]|3[01])\./.test(address);
const lanFlag=process.argv.indexOf('--lan');
const lanValue=process.argv[lanFlag+1];
const requested=lanFlag>=0&&lanValue&&!lanValue.startsWith('--')?lanValue:undefined;
function lanAddress() {
  if(lanFlag<0)return undefined;
  if(requested){
    const parts=requested.split('.');
    return privateV4(requested)&&parts.length===4&&parts.every(p=>/^\d{1,3}$/.test(p)&&Number(p)<=255)?requested:undefined;
  }
  try{
    const interfaces=Object.entries(networkInterfaces()).flatMap(([name,list])=>(list??[])
      .filter(info=>info.family==='IPv4'&&!info.internal&&privateV4(info.address))
      .map(info=>({name,address:info.address})));
    const virtual=name=>Number(/virtual|vmware|vbox|hyper-v|wsl|tap|tun/i.test(name));
    return interfaces.sort((a,b)=>virtual(a.name)-virtual(b.name))[0]?.address;
  }catch{return undefined;}
}
const lan=lanAddress();
const URL_TO_OPEN = (lan?`http://${lan}:${PORT}`:ORIGIN)+ENTRY;
const duel=createVersusApi();
const ROOT = fileURLToPath(new URL(process.argv.includes('--dist')?'../dist/':'./game/', import.meta.url));
const MIME = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.mp3':'audio/mpeg', '.wasm':'application/wasm', '.task':'application/octet-stream',
  '.glb':'model/gltf-binary', '.png':'image/png', '.jpg':'image/jpeg',
  '.webp':'image/webp', '.svg':'image/svg+xml', '.json':'application/json',
  '.ico':'image/x-icon', '.woff2':'font/woff2'
};
const acceptedHosts = new Set(['localhost:5173', '127.0.0.1:5173', '[::1]:5173']);
const publicFlag=process.argv.indexOf('--public-host');
const publicHost=publicFlag>=0?process.argv[publicFlag+1]?.toLowerCase():undefined;
if(publicFlag>=0){
  if(!publicHost||!/^([a-z0-9-]+\.)+[a-z0-9-]+(?::[0-9]{1,5})?$/.test(publicHost)){
    console.error('Use --public-host followed by the exact HTTPS reverse-proxy hostname.');process.exit(2);
  }
  acceptedHosts.add(publicHost);
}
if(lan)acceptedHosts.add(lan+':'+PORT);
const accounts=createAccountsApi({ httpsOrigin: publicHost ? 'https://'+publicHost : undefined });

async function serve(req, res) {
  try {
    if (!acceptedHosts.has(req.headers.host?.toLowerCase())) return res.writeHead(403).end();
    if (req.url?.split('?',1)[0]==='/api/fighter-account')return accounts.handle(req,res,()=>res.writeHead(404).end());
    if (req.url?.split('?',1)[0]==='/api/versus')return duel.handle(req,res,()=>res.writeHead(404).end());
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405, { Allow:'GET, HEAD' }).end();
    if (!req.url?.startsWith('/') || req.url.startsWith('//')) return res.writeHead(400).end();
    const url = new URL(req.url, ORIGIN);
    const pathname = decodeURIComponent(url.pathname);
    if (pathname.includes('\\') || pathname.includes('\0')) return res.writeHead(400).end();
    const path = resolve(ROOT, '.' + (pathname === '/' || pathname === '/index.html' ? ENTRY : pathname));
    const key = relative(ROOT, path);
    if (!key || key === '..' || key.startsWith('..' + sep)) return res.writeHead(404).end();
    const mime = MIME[extname(path)];
    if (!mime) return res.writeHead(404).end();

    const info = await stat(path).catch(error => {
      if (error.code !== 'ENOENT' || extname(path) !== '.wasm') throw error;
      return undefined;
    });
    const headers = { 'Content-Type':mime, 'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff' };
    if (!info) {
      // Portable zip stores the large MediaPipe WASM files pre-compressed.
      // Serve decoded bytes even on HTTP/local clients without Brotli support.
      const compressed = path+'.br';
      if (!(await stat(compressed)).isFile()) return res.writeHead(404).end();
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      pipeline(createReadStream(compressed),createBrotliDecompress(),res,error=>{ if(error)res.destroy(); });
      return;
    }
    if (!info.isFile()) return res.writeHead(404).end();
    res.writeHead(200, { ...headers, 'Content-Length':info.size });
    if (req.method === 'HEAD') return res.end();
    createReadStream(path).on('error', () => res.destroy()).pipe(res);
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end();
  }
}

const servers = [];
function listen(host) {
  return new Promise((resolveListen, rejectListen) => {
    const server = createServer(serve);
    server.once('error', rejectListen);
    server.listen(PORT, host, () => {
      servers.push(server);
      resolveListen();
    });
  });
}

try {
  if (!(await stat(resolve(ROOT, '.' + ENTRY))).isFile()) throw new Error('game files missing');
} catch {
  console.error('Game files missing. Extract the entire ZIP, then open Windows-start.cmd in the extracted folder.');
  process.exitCode = 1;
}

if(lanFlag>=0&&!lan){console.error('No private IPv4 address found. Connect to Wi-Fi / Ethernet, or run node start.mjs --lan YOUR_PRIVATE_IP.');process.exitCode=1;}

if (!process.exitCode) {
  try {
    await listen('127.0.0.1');
    // Support IPv6 localhost; the private LAN listener is opt-in.
    await listen('::1').catch(error => {
      if (!['EAFNOSUPPORT','EADDRNOTAVAIL','EINVAL'].includes(error.code)) throw error;
    });
    if(lan)await listen(lan);
    console.log(URL_TO_OPEN);
    if(lan)console.log('On the same Wi-Fi: open this address, create a room, and share its invite link.');
    console.log('Keep this window open while playing. Close it to stop the local game.');
    if (process.platform === 'win32' && process.argv.includes('--open')) {
      const browser = spawn('rundll32.exe', ['url.dll,FileProtocolHandler', URL_TO_OPEN], {
        detached:true, stdio:'ignore', windowsHide:true
      });
      browser.on('error', () => console.error('Could not open your browser. Copy the localhost address above.'));
      browser.unref();
    }
  } catch (error) {
    for (const server of servers) server.close();
    if (error.code === 'EADDRINUSE') {
      console.error('Port already in use: localhost:5173. Close the old game/server window, then start again.');
      console.error('Do not change ports: your saved progress is tied to the original localhost address.');
    } else {
      console.error('Could not start the local game: ' + (error.code ?? error.message));
      console.error('Use the keyboard or camera after the local page opens in your browser.');
    }
    process.exitCode = 1;
  }
}
