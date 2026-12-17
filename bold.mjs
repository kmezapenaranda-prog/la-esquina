import {createHmac,createHash,timingSafeEqual,randomBytes} from 'node:crypto';
import {audit,fail,integer,invoiceBalance} from './operations.mjs';
const now=()=>new Date().toISOString(),lock=db=>db.dialect==='postgres'?' FOR UPDATE':'';
const day=value=>new Date(Date.parse(value)-5*3600000).toISOString().slice(0,10);
const identifier=(value,name,max=150)=>{if(typeof value!=='string'||!value.trim()||value.length>max||/[\u0000-\u001f]/.test(value))fail('Campo Bold inválido: '+name);return value};
export function boldConfig(){return {secretConfigured:Boolean(process.env.BOLD_WEBHOOK_SECRET?.trim()),merchantConfigured:Boolean(process.env.BOLD_MERCHANT_ID?.trim()),merchant:process.env.BOLD_MERCHANT_ID||'',endpoint:'/api/bold/webhook'}}
export async function ensureBoldSchema(db){if((await db.prepare('SELECT value FROM settings WHERE key=?').get('bold_schema_version'))?.value==='2')return;
 const previous=await db.prepare('SELECT value FROM settings WHERE key=?').get('bold_schema_version');
 // External receipts survive business restores. Links are checked when processing, never blindly replayed.
 await db.exec(`CREATE TABLE IF NOT EXISTS bold_payments(id TEXT PRIMARY KEY,merchant_id TEXT NOT NULL,payment_id TEXT NOT NULL,amount INTEGER NOT NULL,currency TEXT NOT NULL,provider_method TEXT NOT NULL DEFAULT 'QR',method TEXT NOT NULL DEFAULT 'transfer',tip INTEGER NOT NULL,reference TEXT NOT NULL,paid_at TEXT NOT NULL,received_at TEXT NOT NULL,approved INTEGER NOT NULL DEFAULT 0,voided INTEGER NOT NULL DEFAULT 0,rejected INTEGER NOT NULL DEFAULT 0,status TEXT NOT NULL DEFAULT 'pending',note TEXT NOT NULL DEFAULT '',invoice_id INTEGER,ledger_id INTEGER,reversal_id INTEGER,actor_id INTEGER,needs_processing INTEGER NOT NULL DEFAULT 1,void_at TEXT);
 CREATE TABLE IF NOT EXISTS bold_events(id TEXT PRIMARY KEY,transaction_id TEXT NOT NULL,type TEXT NOT NULL,payload_hash TEXT NOT NULL,received_at TEXT NOT NULL,payload TEXT NOT NULL,processed INTEGER NOT NULL DEFAULT 0);
 CREATE TABLE IF NOT EXISTS bold_references(id TEXT PRIMARY KEY,invoice_id INTEGER NOT NULL,actor_id INTEGER NOT NULL,amount INTEGER NOT NULL,created TEXT NOT NULL,used_by TEXT);
 CREATE INDEX IF NOT EXISTS bold_pending ON bold_payments(needs_processing,received_at);`);
 if(previous?.value==='1')await db.exec("ALTER TABLE bold_payments ADD COLUMN provider_method TEXT NOT NULL DEFAULT 'QR'; ALTER TABLE bold_payments ADD COLUMN method TEXT NOT NULL DEFAULT 'transfer';");
 await db.prepare('DELETE FROM settings WHERE key=?').run('bold_schema_version');
 await db.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run('bold_schema_version','2');
}
export function verifyBold(raw,signature){const keys=[process.env.BOLD_WEBHOOK_SECRET,process.env.BOLD_WEBHOOK_SECRET_SECONDARY].filter(Boolean);if(!keys.length)fail('La integración Bold no está configurada.',503);if(!Buffer.isBuffer(raw)||!raw.length||raw.length>128000)fail('Cuerpo original de notificación inválido.',400);if(typeof signature!=='string'||!/^\s*[a-fA-F0-9]{64}\s*$/.test(signature))fail('Firma Bold inválida.',401);const received=Buffer.from(signature.trim(),'hex');let valid=false;for(const key of keys){const expected=createHmac('sha256',key).update(raw.toString('base64')).digest();valid=timingSafeEqual(expected,received)||valid}if(!valid)fail('Firma Bold inválida.',401)}
function parseEvent(raw){let e;try{e=JSON.parse(raw.toString('utf8'))}catch{fail('JSON Bold inválido.')};if(!e||typeof e!=='object'||Array.isArray(e))fail('Evento Bold inválido.');const id=identifier(e.id,'id');if(!['SALE_APPROVED','SALE_REJECTED','VOID_APPROVED','VOID_REJECTED'].includes(e.type))return {id,ignored:true};const d=e.data;if(!d||typeof d!=='object')fail('Faltan los datos del pago.');const payment=identifier(d.payment_id,'payment_id'),merchant=identifier(d.merchant_id,'merchant_id');if(e.subject&&e.subject!==payment)fail('Identificadores Bold inconsistentes.');if(process.env.BOLD_MERCHANT_ID&&merchant!==process.env.BOLD_MERCHANT_ID)fail('El pago pertenece a otro comercio.',403);
 const amount=integer(d.amount?.total,1),currency=identifier(d.amount?.currency||'COP','currency',3),tip=integer(d.amount?.tip||0);if(tip>amount)fail('Propina superior al pago.');const reference=d.metadata?.reference==null?'':identifier(d.metadata.reference,'reference',200);
 const timestamp=Date.parse(d.created_at);if(!Number.isFinite(timestamp))fail('Fecha de pago Bold inválida.');const emitted=Number(e.time)/1e6;const voidAt=Number.isFinite(emitted)&&emitted>946684800000&&emitted<=Date.now()+300000?new Date(emitted).toISOString():now();
 return {id,type:e.type,merchant,payment,key:createHash('sha256').update(merchant+'\0'+payment).digest('hex'),amount,currency,tip,reference,providerMethod:identifier(d.payment_method||'QR','payment_method',40),method:['CARD','CARD_WEB','BOLD_TAP','SOFT_POS'].includes(d.payment_method)?'card':'transfer',paidAt:new Date(timestamp).toISOString(),voidAt};
}
export async function receiveBold(db,raw,signature){verifyBold(raw,signature);const e=parseEvent(raw);const cutoff=await db.prepare("SELECT value FROM settings WHERE key='business_reset_at'").get();if(cutoff&&!e.ignored&&e.paidAt<=cutoff.value)return {received:true,ignored:true,reason:'before-reset'};if(e.ignored)return {received:true,ignored:true};const hash=createHash('sha256').update(raw).digest('hex');
 const r=await db.prepare('INSERT INTO bold_events(id,transaction_id,type,payload_hash,received_at,payload) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').run(e.id,e.key,e.type,hash,now(),JSON.stringify(e));
 if(!r.changes){const duplicate=await db.prepare('SELECT payload_hash FROM bold_events WHERE id=?').get(e.id);if(duplicate.payload_hash!==hash)fail('El evento repetido contiene datos diferentes.',409)}
 return {received:true,duplicate:!r.changes};
}
async function processEvent(db){return db.transaction(async()=>{
 const row=await db.prepare('SELECT * FROM bold_events WHERE processed=0 ORDER BY received_at,id LIMIT 1'+(db.dialect==='postgres'?' FOR UPDATE SKIP LOCKED':'')).get();if(!row)return false;
 const e=JSON.parse(row.payload);const cutoff=await db.prepare("SELECT value FROM settings WHERE key='business_reset_at'").get();if(cutoff&&e.paidAt<=cutoff.value){await db.prepare('DELETE FROM bold_events WHERE id=?').run(row.id);return true}if(db.dialect==='postgres')await db.prepare('SELECT pg_advisory_xact_lock(21472436,hashtext(?))').get(e.key);
 let p=await db.prepare('SELECT * FROM bold_payments WHERE id=?'+lock(db)).get(e.key);
 if(p&&(p.amount!==e.amount||p.currency!==e.currency||p.tip!==e.tip||(e.reference&&p.reference&&e.reference!==p.reference))){await db.prepare("UPDATE bold_payments SET status='review',note='Notificaciones del mismo pago con datos diferentes: contactar a Bold',needs_processing=0 WHERE id=?").run(e.key);await db.prepare('UPDATE bold_events SET processed=1 WHERE id=?').run(e.id);return true}
 if(!p){await db.prepare('INSERT INTO bold_payments(id,merchant_id,payment_id,amount,currency,tip,reference,paid_at,received_at,provider_method,method) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(e.key,e.merchant,e.payment,e.amount,e.currency,e.tip,e.reference,e.paidAt,row.received_at,e.providerMethod||'QR',e.method||'transfer');}
 if(e.type==='SALE_APPROVED')await db.prepare('UPDATE bold_payments SET approved=1,needs_processing=1 WHERE id=?').run(e.key);
 else if(e.type==='VOID_APPROVED')await db.prepare('UPDATE bold_payments SET voided=1,void_at=?,needs_processing=1 WHERE id=?').run(e.voidAt,e.key);
 else if(e.type==='SALE_REJECTED')await db.prepare('UPDATE bold_payments SET rejected=1,needs_processing=1 WHERE id=?').run(e.key);
 await db.prepare('UPDATE bold_events SET processed=1 WHERE id=?').run(e.id);await audit(db,null,'Notificación Bold recibida',e.payment,null,{type:e.type,amount:e.amount,merchant:e.merchant});return true;
})}

async function openPaymentDay(db,timestamp){if(db.dialect==='postgres')await db.exec('SELECT pg_advisory_xact_lock_shared(21472435)');if((await db.prepare('SELECT status FROM day_closures WHERE day=?').get(day(timestamp)))?.status==='Cerrado')fail('La caja de la fecha del pago está cerrada. Reábrela antes de asignar.',409)}
async function apply(db,p,invoiceId,actor){
 if(!process.env.BOLD_MERCHANT_ID||p.merchant_id!==process.env.BOLD_MERCHANT_ID)fail('Configura BOLD_MERCHANT_ID para verificar el comercio antes de abonar.');
 if(!p.approved||p.voided||p.ledger_id)fail('Este pago no está disponible para asignación.',409);
 if(p.currency!=='COP'||p.tip!==0)fail('Pago con otra moneda o propina: requiere conciliación manual.');
 if(Date.parse(p.paid_at)>Date.now()+300000)fail('El pago tiene una fecha futura. Revisa la notificación.');
 await openPaymentDay(db,p.paid_at);const i=await invoiceBalance(db,invoiceId);if(p.amount>i.balance)fail('El pago supera el saldo pendiente. No se aplicó ningún abono.');
 const r=await db.prepare('INSERT INTO payments(invoice_id,actor_id,amount,method,note,created) VALUES(?,?,?,?,?,?)').run(i.id,actor,p.amount,p.method,'Bold · '+p.payment_id,p.paid_at);
 await db.prepare("UPDATE invoices SET status=CASE WHEN total<=(SELECT COALESCE(SUM(amount),0) FROM payments WHERE invoice_id=?) THEN 'Pagada' ELSE 'Pendiente' END WHERE id=?").run(i.id,i.id);
 await db.prepare("UPDATE bold_payments SET invoice_id=?,ledger_id=?,actor_id=?,status='applied',note='Abono registrado',needs_processing=0 WHERE id=?").run(i.id,Number(r.lastInsertRowid),actor,p.id);
 await audit(db,actor,'Pago Bold asignado',p.payment_id,{balance:i.balance},{invoice_id:i.id,amount:p.amount,remaining:i.balance-p.amount});return {invoice_id:i.id,balance:i.balance-p.amount};
}
export async function createBoldReference(db,actor,invoiceId,amount){const i=await invoiceBalance(db,invoiceId);amount=integer(amount===undefined?i.balance:amount,1);if(amount>i.balance)fail('La referencia supera el saldo pendiente.');const id='ESQ-'+randomBytes(16).toString('hex');await db.prepare('INSERT INTO bold_references(id,invoice_id,actor_id,amount,created) VALUES(?,?,?,?,?)').run(id,i.id,actor,amount,now());await audit(db,actor,'Referencia Bold creada',id,null,{invoice_id:i.id,amount});return {reference:id,amount,invoice_id:i.id}}
export async function assignBold(db,actor,id,invoiceId){const p=await db.prepare('SELECT * FROM bold_payments WHERE id=?'+lock(db)).get(id);if(!p)fail('Pago Bold no encontrado.',404);if(p.reference)await db.prepare('SELECT id FROM bold_references WHERE id=?'+lock(db)).get(p.reference);const result=await apply(db,p,integer(invoiceId,1),actor);if(p.reference)await db.prepare('UPDATE bold_references SET used_by=? WHERE id=? AND used_by IS NULL').run(p.id,p.reference);return result}
async function reconcileOne(db,p){
 if(p.voided){
  if(p.ledger_id&&!p.reversal_id){const i=await invoiceBalance(db,p.invoice_id);if((await db.prepare('SELECT COUNT(*) count FROM payments WHERE invoice_id=? AND amount<0').get(i.id)).count||i.paid<p.amount)fail('La cuenta ya tiene reembolsos o saldo incompatible. Revisa la anulación antes de conciliar.');await openPaymentDay(db,p.void_at||now());
   const r=await db.prepare('INSERT INTO payments(invoice_id,actor_id,amount,method,note,created) VALUES(?,?,?,?,?,?)').run(i.id,p.actor_id,-p.amount,p.method,'Anulación Bold · '+p.payment_id,p.void_at||now());await db.prepare("UPDATE invoices SET status='Pendiente' WHERE id=?").run(i.id);await db.prepare('UPDATE bold_payments SET reversal_id=? WHERE id=?').run(Number(r.lastInsertRowid),p.id);await audit(db,p.actor_id,'Pago Bold anulado',p.payment_id,null,{invoice_id:i.id,amount:p.amount});
  }await db.prepare("UPDATE bold_payments SET status='voided',note='Anulación confirmada por Bold',needs_processing=0 WHERE id=?").run(p.id);return;
 }
 if(p.ledger_id){await db.prepare('UPDATE bold_payments SET needs_processing=0 WHERE id=?').run(p.id);return}
 if(!p.approved){await db.prepare("UPDATE bold_payments SET status='rejected',note='Pago no aprobado',needs_processing=0 WHERE id=?").run(p.id);return}
 if(!p.reference){await db.prepare("UPDATE bold_payments SET status='unassigned',note='Sin referencia: selecciona la cuenta',needs_processing=0 WHERE id=?").run(p.id);return}
 const ref=await db.prepare('SELECT * FROM bold_references WHERE id=?'+lock(db)).get(p.reference);
 if(!ref)fail('Referencia no reconocida. Selecciona la cuenta manualmente.');if(ref.used_by&&ref.used_by!==p.id)fail('Esta referencia ya se utilizó en otro pago.');if(ref.amount!==p.amount)fail('El monto no coincide con la referencia.');
 await apply(db,p,ref.invoice_id,ref.actor_id);await db.prepare('UPDATE bold_references SET used_by=? WHERE id=?').run(p.id,ref.id);
}
export async function processBoldInbox(db,limit=10){if(!await db.prepare('SELECT id FROM bold_events WHERE processed=0 LIMIT 1').get()&&!await db.prepare('SELECT id FROM bold_payments WHERE needs_processing=1 LIMIT 1').get())return {processed:0};let processed=0;for(let n=0;n<limit;n++){
 const event=await processEvent(db);
 const found=await db.transaction(async()=>{const p=await db.prepare('SELECT * FROM bold_payments WHERE needs_processing=1 ORDER BY received_at,id LIMIT 1'+(db.dialect==='postgres'?' FOR UPDATE SKIP LOCKED':'')).get();if(!p)return false;
 // A savepoint keeps a validation failure from retaining partial ledger writes.
 await db.exec('SAVEPOINT bold_process');try{await reconcileOne(db,p);await db.exec('RELEASE SAVEPOINT bold_process')}catch(e){await db.exec('ROLLBACK TO SAVEPOINT bold_process');await db.exec('RELEASE SAVEPOINT bold_process');if(!e.status)throw e;await db.prepare("UPDATE bold_payments SET status='review',note=?,needs_processing=0 WHERE id=?").run(e.message,p.id)}return true});if(!found&&!event)break;processed++;
 }return {processed}}
export async function retryBold(db,id){const p=await db.prepare('SELECT id FROM bold_payments WHERE id=?').get(id);if(!p)fail('Pago no encontrado.',404);await db.prepare('UPDATE bold_payments SET needs_processing=1 WHERE id=?').run(id);return {ok:true}}
export async function boldState(db){return {config:boldConfig(),payments:await db.prepare('SELECT b.*,u.name consumer FROM bold_payments b LEFT JOIN invoices i ON i.id=b.invoice_id LEFT JOIN users u ON u.id=i.user_id ORDER BY b.received_at DESC,b.id DESC LIMIT 200').all(),references:await db.prepare('SELECT * FROM bold_references ORDER BY created DESC LIMIT 30').all()}}
export async function boldCheckpoint(db){const events=await db.prepare('SELECT id,payload_hash FROM bold_events ORDER BY id').all();const payments=await db.prepare('SELECT * FROM bold_payments ORDER BY id').all();const references=await db.prepare('SELECT * FROM bold_references ORDER BY id').all();return events.length||references.length?createHash('sha256').update(JSON.stringify({events,payments,references})).digest('hex'):null}

// Accept only server-fetched notifications from Bold's authenticated fallback API.
export async function recoverBoldEvents(db,actor,paymentId,events){
 if(!process.env.BOLD_MERCHANT_ID)fail('Configura BOLD_MERCHANT_ID antes de recuperar pagos.',409);
 if(!Array.isArray(events)||!events.length)fail('Bold no devolvió notificaciones para esta transacción.',404);
 const normalized=events.map(event=>{if(event?.data?.payment_id!==paymentId)fail('Bold devolvió una transacción distinta. No se importó nada.',409);if(event?.data?.merchant_id!==process.env.BOLD_MERCHANT_ID)fail('El pago pertenece a otro comercio. No se importó nada.',403);const parsed=parseEvent(Buffer.from(JSON.stringify(event)));if(parsed.ignored)fail('Evento Bold no compatible. No se importó nada.',409);const emitted=Number(event.time)/1e6;parsed.voidAt=Number.isFinite(emitted)&&emitted>946684800000&&emitted<=Date.now()+300000?new Date(emitted).toISOString():parsed.paidAt;return parsed});
 const cutoff=await db.prepare("SELECT value FROM settings WHERE key='business_reset_at'").get();if(cutoff&&normalized.some(e=>e.paidAt<=cutoff.value))fail('Este pago es anterior al vaciado de la tienda. No se puede recuperar.',409);
 let imported=0;for(const e of normalized){const id='fallback:'+createHash('sha256').update(e.id).digest('hex');const payload=JSON.stringify({...e,id});const hash=createHash('sha256').update(payload).digest('hex');const result=await db.prepare('INSERT INTO bold_events(id,transaction_id,type,payload_hash,received_at,payload) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING').run(id,e.key,e.type,hash,now(),payload);if(!result.changes){const previous=await db.prepare('SELECT payload_hash FROM bold_events WHERE id=?').get(id);if(previous.payload_hash!==hash)fail('La notificación recuperada cambió. Requiere revisión.',409)}imported+=result.changes}
 await audit(db,actor,'Pago Bold recuperado por consulta',paymentId,null,{events:normalized.length,imported});return {payment_id:paymentId,imported};
}
