import { createServer } from 'node:http';
import { createPublicKey, verify, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const types = {html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',png:'image/png',svg:'image/svg+xml',woff2:'font/woff2'};
const files = new Map(['index.html','board.css','app.js','score.js','logo.svg','rally.png',
  'inter.woff2','space-grotesk.woff2',...Array.from({length:6},(_,i)=>'helmet'+i+'.png')]
  .map(file=>['/'+file, [types[file.split('.').pop()],readFileSync(new URL(file,import.meta.url))]]));
const headers = {
  'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',
  'X-Frame-Options':'DENY','Cross-Origin-Resource-Policy':'same-origin','X-Robots-Tag':'noindex, nofollow',
  'Permissions-Policy':'camera=(),microphone=(),geolocation=()',
  'Content-Security-Policy':"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; object-src 'none'; worker-src 'none'"
};

// One board in RAM. The only update credential on the server is a public verification key.
export function server(pub) {
  const key = createPublicKey({format:'jwk', key:{kty:'OKP',crv:'Ed25519',x:pub}});
  const channels=new Map([['/api/board',{last:0}],['/api/lifetime',{last:0}]]);
  return createServer({requestTimeout:15000,headersTimeout:12000},async (req,res)=>{
    const send=(status,body='',type='application/json')=>{
      res.writeHead(status,{...headers,'Content-Type':type});
      res.end(body);
    };
    const route=req.url;
    if (req.method==='GET' || req.method==='HEAD') {
      if (route==='/healthz') return send(200,'{"ok":true}');
      const page=files.get(route==='/'?'/index.html':route);
      return page ? send(200,page[1],page[0]) : send(404);
    }
    const channel=channels.get(route);
    if(!channel)return send(404);
    if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site']!=='same-origin') return send(403);
    if (req.method==='POST') {
      const id=req.headers['x-rally-view'];
      if (typeof id!=='string'||!/^[0-9a-f]{64}$/.test(id)||req.headers['transfer-encoding']||
          Number(req.headers['content-length']||0)!==0) return send(401);
      if(Date.now()-channel.last>10*60*1000) channel.packet=null;
      if (!channel.packet || !timingSafeEqual(Buffer.from(id),Buffer.from(channel.packet.id))) return send(404);
      return send(200,JSON.stringify({box:channel.packet.box,time:channel.last}));
    }
    if(req.method!=='PUT') return send(405);
    const signature=req.headers['x-rally-signature'];
    if(typeof signature!=='string'||!/^[\w-]{86}$/.test(signature)||
        req.headers['content-length']!=='799') return send(401);
    try {
      let data='';
      for await(const chunk of req) data+=chunk.toString('latin1');
      if(!/^(\d{13})\.([0-9a-f]{64})\.([\w-]{720})$/.test(data)) return send(400);
      const signed=route==='/api/lifetime'?'lifetime-v1:'+data:data;
      if(!verify(null,Buffer.from(signed),key,Buffer.from(signature,'base64url'))) return send(403);
      const [stamp,id,box]=data.split('.');
      if(+stamp<=channel.last||Math.abs(Date.now()-Number(stamp))>90000) return send(409);
      channel.last=Number(stamp);
      channel.packet=/^0{64}$/.test(id)?null:{id,box};
      return send(204);
    }catch{return send(400)}
  });
}
if (import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT||10000);
  server(process.env.BOARD_PUBLIC_KEY).listen(port,'0.0.0.0',()=>console.log('Token Rally listening on port',port));
}
