// Serves only generated sample-data HTML. No API, business database or external requests.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
const pages={ '/':'guest-en.html','/guest-en':'guest-en.html','/guest-ur':'guest-ur.html','/setup':'setup.html' };
const server=http.createServer(async(req,res)=>{
 const file=pages[new URL(req.url,'http://127.0.0.1').pathname];
 if(!file){res.writeHead(404);res.end('Not found');return;}
 try{const html=await readFile(fileURLToPath(new URL(`../.render-check/${file}`,import.meta.url)));res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(html);}
 catch{res.writeHead(503);res.end('Run npm run check:render -- --snapshots after building.');}
});
server.listen(5185,'127.0.0.1',()=>console.log('Static layout review: http://127.0.0.1:5185 (Ctrl+C to stop)'));
