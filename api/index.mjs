import {waitUntil} from '@vercel/functions';
export const config={api:{bodyParser:false}};
let application;
export default async function vercelHandler(req,res) {
  try {
    const url=new URL(req.url,'https://localhost');
    const route=url.searchParams.get('__path');
    if(route!==null){url.searchParams.delete('__path');req.url='/api/'+route+(url.search?'?'+url.searchParams.toString():'');}
    if(!application)application=import('../server.mjs').catch(error=>{application=null;throw error;});
    const module=await application;await module.default(req,res);if(req.boldReceived)waitUntil(module.processPendingBold().catch(error=>console.error('Bold background:',error.code||error.name)));return;
  } catch(error) {
    console.error('No fue posible iniciar La Esquina:',error.code||error.name);
    if(!res.headersSent)res.writeHead(503,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});
    res.end(JSON.stringify({error:'La tienda necesita terminar la configuración de la base de datos y del administrador.'}));
  }
}
