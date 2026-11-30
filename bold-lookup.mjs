import {fail} from './operations.mjs';
export async function fetchBoldNotifications(id,fetcher=fetch){
 if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(id))fail('ID de transacción inválido.');
 const key=process.env.BOLD_IDENTITY_KEY?.trim();if(!key)fail('Configura BOLD_IDENTITY_KEY con la llave de identidad de API Datáfono en Vercel Production y vuelve a desplegar.',503);
 let response;try{response=await fetcher('https://integrations.api.bold.co/payments/webhook/notifications/'+encodeURIComponent(id),{headers:{Authorization:'x-api-key '+key,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)})}catch{fail('No fue posible consultar Bold. Intenta nuevamente.',502)}
 if(response.status===401||response.status===403)fail('Bold rechazó la llave de consulta. Verifica la llave de identidad de API Datáfono.',502);
 if(!response.ok)fail('Bold no pudo completar la consulta (HTTP '+response.status+').',502);
 let body;try{body=await response.json()}catch{fail('Bold devolvió una respuesta inválida.',502)}
 if(!Array.isArray(body?.notifications))fail('Formato de respuesta Bold no reconocido.',502);
 return body.notifications.slice(0,10);
}
export async function lookupBoldPayment(id,fetcher=fetch){
 const events=await fetchBoldNotifications(id,fetcher);
 const notifications=events.map(event=>{const d=event?.data||{},merchant=d.merchant_id;return {type:typeof event?.type==='string'?event.type.slice(0,50):'',payment_id:typeof d.payment_id==='string'?d.payment_id.slice(0,150):'',merchant_matches:typeof merchant==='string'&&Boolean(process.env.BOLD_MERCHANT_ID)&&merchant===process.env.BOLD_MERCHANT_ID,amount:Number.isSafeInteger(d.amount?.total)?d.amount.total:null,currency:typeof d.amount?.currency==='string'?d.amount.currency.slice(0,3):'',created_at:typeof d.created_at==='string'?d.created_at.slice(0,50):''}});
 return {notifications,consulted_at:new Date().toISOString(),note:'Consulta de respaldo: no registra abonos ni importa pagos.'};
}
