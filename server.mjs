import {registrationIdentityStatus} from './name-matching.mjs';
import {ensurePayrollSchema,normalizeDocument,payrollState,previewPayrollRoster,commitPayrollRoster,editPayrollPerson,addPayrollPerson,payrollPreview,savePayrollReport} from './payroll.mjs';
import {payrollWorkbook} from './excel.mjs';
import {ensurePhotoSchema,savePhoto} from './product-photos.mjs';
import {resetBusiness,resetPreview} from './reset-business.mjs';
import {ensureDeliverySchema,deliveryChoice,updateDelivery} from './delivery.mjs';
import {lookupBoldPayment,fetchBoldNotifications} from './bold-lookup.mjs';
import * as bold from './bold.mjs';
import * as ops from './operations.mjs';
import {createBackup,previewRestore,restoreBackup} from './backup.mjs';
import http from 'node:http';
import {readState} from './state.mjs';
import {passwordHash,passwordCheck} from './passwords.mjs';
import {ensureInventoryImportSchema,previewInventoryImport,commitInventoryImport} from './inventory-import.mjs';
import QRCode from 'qrcode';
import { salesWorkbook, monthlyWorkbook, inventoryTemplate } from './excel.mjs';
import { salesReport, monthlyAccounts } from './analytics.mjs';
import { openDatabase } from './database.mjs';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
const db=await openDatabase({directory:process.env.DATA_DIR||path.join(root,'data')});
const schema="CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,name TEXT NOT NULL,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','consumer'))); CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,user_id INTEGER REFERENCES users(id),expires INTEGER); CREATE TABLE IF NOT EXISTS categories(id INTEGER PRIMARY KEY,name TEXT UNIQUE NOT NULL,type TEXT NOT NULL CHECK(type IN ('Comida','Bebida'))); CREATE TABLE IF NOT EXISTS products(id INTEGER PRIMARY KEY,name TEXT NOT NULL,category_id INTEGER REFERENCES categories(id),price INTEGER NOT NULL CHECK(price>=0),stock INTEGER NOT NULL CHECK(stock>=0),minimum INTEGER NOT NULL DEFAULT 5,icon TEXT NOT NULL DEFAULT '🛍️',active INTEGER NOT NULL DEFAULT 1); CREATE TABLE IF NOT EXISTS invoices(id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL REFERENCES users(id),created TEXT NOT NULL,total INTEGER NOT NULL,status TEXT NOT NULL DEFAULT 'Pendiente' CHECK(status IN ('Pendiente','Pagada'))); CREATE TABLE IF NOT EXISTS invoice_lines(id INTEGER PRIMARY KEY,invoice_id INTEGER REFERENCES invoices(id),product_id INTEGER REFERENCES products(id),name TEXT NOT NULL,quantity INTEGER NOT NULL,price INTEGER NOT NULL); CREATE TABLE IF NOT EXISTS movements(id INTEGER PRIMARY KEY,product_id INTEGER REFERENCES products(id),actor_id INTEGER REFERENCES users(id),user_id INTEGER REFERENCES users(id),kind TEXT NOT NULL,quantity INTEGER NOT NULL,note TEXT NOT NULL,created TEXT NOT NULL,invoice_id INTEGER REFERENCES invoices(id));";
await db.transaction(async()=>{
 if(db.dialect==='postgres')await db.exec('SELECT pg_advisory_xact_lock(21472431)');
 await db.exec(db.dialect==='postgres'?schema.replaceAll('INTEGER PRIMARY KEY','SERIAL PRIMARY KEY').replace('expires INTEGER','expires BIGINT'):schema);
await ensureInventoryImportSchema(db);
await ops.ensureOperationsSchema(db);
await bold.ensureBoldSchema(db);
await ensureDeliverySchema(db);
await ensurePhotoSchema(db);
await ensurePayrollSchema(db);
if(!await db.prepare('SELECT value FROM settings WHERE key=?').get('data_revision'))await db.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run('data_revision','1');
if(!(await db.prepare('SELECT value FROM settings WHERE key=?').get('registration_invitation'))){await db.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run('registration_invitation',randomBytes(32).toString('hex'));}
if(!(await db.prepare('SELECT id FROM users LIMIT 1').get())){
 if(process.env.VERCEL){
  const email=process.env.ADMIN_EMAIL?.trim().toLowerCase(),password=process.env.ADMIN_PASSWORD;
  if(!email||!/^\S+@\S+\.\S+$/.test(email)||!password||password.length<12)throw new Error('Configura ADMIN_EMAIL y ADMIN_PASSWORD (mínimo 12 caracteres) para crear el primer administrador.');
  (await db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run('Administrador',email,await passwordHash(password),'admin'));
  return;
 }
 (await db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run('Administrador','admin@laesquina.demo',await passwordHash('Esquina2026!'),'admin'));
 (await db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run('María Rodríguez','maria@laesquina.demo',await passwordHash('Consumo2026!'),'consumer'));
 const cats=[['Papas y snacks','Comida'],['Dulces','Comida'],['Galletas','Comida'],['Gaseosas','Bebida'],['Jugos','Bebida'],['Agua','Bebida']];
 for(const c of cats)(await db.prepare('INSERT INTO categories(name,type) VALUES(?,?)').run(...c));
 const products=[['Papas Margarita',1,2500,24,8,'🥔'],['Chocolatina Jet',2,1800,36,10,'🍫'],['Coca-Cola · 400 ml',4,3500,18,6,'🥤'],['Galletas Oreo',3,2200,4,8,'🍪'],['Agua Cristal · 600 ml',6,2000,30,8,'💧'],['Choclitos',1,2000,16,6,'🌽'],['Jugo Hit · 500 ml',5,3000,5,8,'🧃'],['Gomitas Trululu',2,1500,22,6,'🍬']];
 for(const p of products){const r=(await db.prepare('INSERT INTO products(name,category_id,price,stock,minimum,icon) VALUES(?,?,?,?,?,?)').run(...p));(await db.prepare('INSERT INTO movements(product_id,actor_id,kind,quantity,note,created) VALUES(?,1,?,?,?,?)').run(r.lastInsertRowid,'Entrada',p[3],'Inventario inicial',new Date().toISOString()))}
}
},{exclusive:true});
db.enableRevisions();
const json=(res,status,value,headers={})=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',...headers});res.end(JSON.stringify(value))};
const fail=(message,status=400)=>{const e=new Error(message);e.status=status;throw e};
const int=(n,min=0)=>{if(!Number.isSafeInteger(n)||n<min||n>1000000000)fail('Ingresa un número entero válido.');return n};
const str=(s,max=100)=>{if(typeof s!=='string'||!s.trim()||s.trim().length>max)fail('Completa todos los campos correctamente.');return s.trim()};
const userView=u=>({id:u.id,name:u.name,email:u.email,role:u.role});
const transaction=fn=>db.transaction(fn);
const attempts=new Map(),pendingLogins=new Map();let lastAttemptCleanup=0;
function cleanupAttempts(){const now=Date.now();if(now-lastAttemptCleanup>60000||attempts.size>10000){for(const [key,value] of attempts)if(value.until<now)attempts.delete(key);while(attempts.size>10000)attempts.delete(attempts.keys().next().value);lastAttemptCleanup=now}}
async function handler(req,res){
 try{
 const url=new URL(req.url,'http://localhost');const route=url.pathname;
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');
 res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data: blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'");
 if(route==='/api/bold/webhook'){
  res.once('finish',()=>console.info('Bold webhook delivery',JSON.stringify({status:res.statusCode,signaturePresent:typeof req.headers['x-bold-signature']==='string',accepted:Boolean(req.boldReceived)})));
  if(req.method!=='POST')return json(res,405,{error:'Usa POST para notificaciones Bold.'},{Allow:'POST'});
  if(!bold.boldConfig().secretConfigured)return json(res,503,{error:'Configura la integración Bold antes de activar el webhook.'});
  let raw;if(Buffer.isBuffer(req.rawBody))raw=req.rawBody;else if(Buffer.isBuffer(req.body))raw=req.body;else if(typeof req.body==='string')raw=Buffer.from(req.body);else{const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>128000)fail('Notificación demasiado grande.',413);chunks.push(chunk)}raw=Buffer.concat(chunks)}
  const result=await bold.receiveBold(db,raw,req.headers['x-bold-signature']);req.boldReceived=true;json(res,200,result);
  if(!process.env.VERCEL)processPendingBold().catch(error=>console.error('Bold processing:',error.code||error.name));return;
 }
 if(route==='/api/config'&&req.method==='GET')return json(res,200,{demo:!process.env.VERCEL});
 if(route==='/api/health'&&req.method==='GET')return json(res,200,{app:'la-esquina',ok:true});
 if(!route.startsWith('/api/')){const name=route==='/payroll-ui.js'?'payroll-ui.js':route==='/product-photos-ui.js'?'product-photos-ui.js':route==='/delivery-ui.js'?'delivery-ui.js':route==='/bold-ui.js'?'bold-ui.js':route==='/live-sync.js'?'live-sync.js':route==='/operations-ui.js'?'operations-ui.js':route==='/app.js'?'app.js':route==='/style.css'?'style.css':route==='/coral.css'?'coral.css':/^\/fonts\/(?:fonts\.css|coral-\d+\.ttf)$/.test(route)?route.slice(1):route==='/images/market.jpg'?'images/market.jpg':route==='/analytics-ui.js'?'analytics-ui.js':route==='/registration-ui.js'?'registration-ui.js':route==='/inventory-import-ui.js'?'inventory-import-ui.js':route==='/'?'index.html':null;if(!name)return json(res,404,{error:'No encontrado'});res.writeHead(200,{'Content-Type':name.endsWith('.js')?'text/javascript; charset=utf-8':name.endsWith('.css')?'text/css; charset=utf-8':name.endsWith('.ttf')?'font/ttf':name.endsWith('.jpg')?'image/jpeg':'text/html; charset=utf-8','Cache-Control':'no-cache'});return res.end(readFileSync(path.join(root,'public',name)))}
 let body={};if(!['GET','HEAD'].includes(req.method)){if(req.headers.origin&&req.headers.origin!==`${req.headers['x-forwarded-proto']||'http'}://${req.headers.host}`)fail('Origen no permitido.',403);if(req.body&&typeof req.body==='object')body=req.body;else{let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>(/^\/api\/products\/\d+\/photo$/.test(route)?300000:route.startsWith('/api/payroll/roster')?3000000:route.startsWith('/api/restore')?4000000:route==='/api/inventory-import/preview'?3000000:100000))fail('Solicitud demasiado grande.',413);chunks.push(c)}try{body=JSON.parse(Buffer.concat(chunks).toString()||'{}')}catch{fail('Solicitud inválida.')}}}
 if(!body||typeof body!=='object'||Array.isArray(body))fail('Solicitud inválida.');
 const token=Object.fromEntries((req.headers.cookie||'').split(';').filter(x=>x.includes('=')).map(x=>x.trim().split('='))).session;
 let user=token?(await db.prepare("SELECT u.*,(SELECT value FROM settings WHERE key='data_revision') revision FROM users u JOIN sessions s ON u.id=s.user_id WHERE s.token=? AND s.expires>?").get(token,Date.now())):null;
 const secure=Boolean(process.env.VERCEL)||process.env.COOKIE_SECURE==='1'||req.headers['x-forwarded-proto']==='https';
 const cookie=t=>`session=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${t?86400:0}${secure?'; Secure':''}`;
 if(route==='/api/login'&&req.method==='POST'){
 cleanupAttempts();const email=str(body.email).toLowerCase();const ip=req.socket.remoteAddress;const key=ip+email;const prev=attempts.get(key);if(prev&&prev.count>=10&&prev.until>Date.now())fail('Demasiados intentos. Espera 15 minutos.',429);
 if((pendingLogins.get(key)||0)>=10)fail('Demasiados accesos simultáneos a esta cuenta. Espera unos segundos.',429);pendingLogins.set(key,(pendingLogins.get(key)||0)+1);try{
 const u=(await db.prepare('SELECT * FROM users WHERE email=?').get(email));if(typeof body.password!=='string'||body.password.length>200||!(await passwordCheck(body.password,u?.password))){const latest=attempts.get(key);if(latest&&latest.until>Date.now()&&latest.count>=10)fail('Demasiados intentos. Espera 15 minutos.',429);const a=latest&&latest.until>Date.now()?latest:{count:0,until:Date.now()+900000};a.count++;attempts.set(key,a);fail('Correo o contraseña incorrectos.',401)}
 attempts.delete(key);(await db.prepare('DELETE FROM sessions WHERE expires<?').run(Date.now()));const t=randomBytes(32).toString('hex');(await db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(t,u.id,Date.now()+86400000));return json(res,200,{user:userView(u)},{'Set-Cookie':cookie(t)})}finally{const count=(pendingLogins.get(key)||1)-1;if(count)pendingLogins.set(key,count);else pendingLogins.delete(key)}}
 if(['/api/register','/api/register-check'].includes(route)&&req.method==='POST'){
 cleanupAttempts();const ip=process.env.VERCEL?String(req.headers['x-forwarded-for']||req.socket.remoteAddress).split(',')[0].trim():req.socket.remoteAddress;
 const key='registration:'+ip, previous=attempts.get(key);
 if(previous&&previous.count>=20&&previous.until>Date.now())fail('Demasiados intentos fallidos. Espera 15 minutos y vuelve a intentar.',429);
 const reject=message=>{const latest=attempts.get(key);if(latest&&latest.until>Date.now()&&latest.count>=20)fail('Demasiados intentos fallidos. Espera 15 minutos.',429);const attempt=latest&&latest.until>Date.now()?latest:{count:0,until:Date.now()+900000};attempt.count++;attempts.set(key,attempt);fail(message)};
 const invitation=await db.prepare('SELECT value FROM settings WHERE key=?').get('registration_invitation');
 const supplied=typeof body.invitation==='string'?body.invitation:'';
 if(!invitation||!/^[a-f0-9]{64}$/.test(supplied)||supplied.length!==invitation.value.length||!timingSafeEqual(Buffer.from(supplied),Buffer.from(invitation.value)))reject('La invitación no es válida. Pide a la tienda su QR o enlace de registro.');
 const document=normalizeDocument(body.document);
 const identity=await registrationIdentityStatus(db,document,body.name);const registered=identity.registered;
 if(route==='/api/register-check'){const checkKey='document-check:'+ip;const previousCheck=attempts.get(checkKey);if(previousCheck&&previousCheck.until>Date.now()&&previousCheck.count>=500)fail('Demasiadas consultas. Espera unos minutos.',429);attempts.set(checkKey,{count:previousCheck&&previousCheck.until>Date.now()?previousCheck.count+1:1,until:Date.now()+900000});const roster=await db.prepare('SELECT id FROM payroll_people WHERE document=?').get(document);return json(res,200,{...identity,roster_found:!!roster})}
 if(registered)fail('Esta cédula ya tiene una cuenta. Inicia sesión con tu correo.',409);
 if(identity.needs_review)fail('Encontramos una posible cuenta existente con ese nombre. Inicia sesión o pide al administrador vincular tu cédula; no crees otra cuenta.',409);
 const name=str(body.name),email=str(body.email).toLowerCase();
 if(name.length<2)fail('Escribe tu nombre completo.');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('Escribe un correo electrónico válido.');
 if(typeof body.password!=='string'||body.password.length<10||body.password.length>200)fail('La contraseña debe tener entre 10 y 200 caracteres.');
 if(body.password!==body.confirmPassword)fail('Las contraseñas no coinciden.');
 const hash=await passwordHash(body.password);
 const session=randomBytes(32).toString('hex');
 const created=await transaction(async()=>{
   const person=await db.prepare('SELECT id,user_id FROM payroll_people WHERE document=?'+(db.dialect==='postgres'?' FOR UPDATE':'')).get(document);
   if(person?.user_id)fail('Esta cédula ya tiene una cuenta. Inicia sesión con tu correo.',409);
   const companies={DKD:'DKD INGENIERÍAS SAS',COOTRASMAR:'COOTRASMAR CTA'};
   const company=typeof body.company==='string'&&Object.hasOwn(companies,body.company)?companies[body.company]:null;
   if(!person&&!company)fail('Como no apareces en la lista de Talento Humano, selecciona si trabajas en DKD o COOTRASMAR.');
   const result=await db.prepare('INSERT INTO users(name,email,password,role,document) VALUES(?,?,?,?,?)').run(name,email,hash,'consumer',document);
   const id=Number(result.lastInsertRowid);
   if(person)await db.prepare('UPDATE payroll_people SET user_id=? WHERE id=? AND user_id IS NULL').run(id,person.id);
   else await db.prepare('INSERT INTO payroll_people(document_type,document,name,company,user_id) VALUES(?,?,?,?,?)').run('CC',document,name,company,id);
   await db.prepare('INSERT INTO sessions(token,user_id,expires) VALUES(?,?,?)').run(session,id,Date.now()+86400000);
   await ops.audit(db,id,'Autorregistro de consumidor',id,null,{name,email,role:'consumer'});return {id,name,email,role:'consumer'};
 });
 attempts.delete(key);return json(res,201,{user:created},{'Set-Cookie':cookie(session)});
 }
 if(!user)fail('Inicia sesión para continuar.',401);
 if(/^\/api\/product-photos\/\d+$/.test(route)&&req.method==='GET'){const photo=await db.prepare('SELECT mime,base64,version FROM product_photos WHERE product_id=?').get(+route.split('/').pop());if(!photo)return json(res,404,{error:'Foto no disponible'});const bytes=Buffer.from(photo.base64,'base64');res.writeHead(200,{'Content-Type':photo.mime,'Content-Length':bytes.length,'Cache-Control':'private, max-age=0, must-revalidate','Content-Security-Policy':"default-src 'none'; sandbox"});return res.end(bytes)}
 if(route==='/api/logout'&&req.method==='POST'){(await db.prepare('DELETE FROM sessions WHERE token=?').run(token));return json(res,200,{ok:true},{'Set-Cookie':cookie('')})}
 if(route==='/api/state'&&req.method==='GET'){
 const revision='"state-v4-'+user.id+'-'+user.revision+'"';
 if(req.headers['if-none-match']===revision){res.writeHead(304,{'ETag':revision,'Cache-Control':'private, no-cache'});return res.end()}
 const data=await readState(db,user);
 return json(res,200,{user:userView(user),...data,revision},{ETag:revision})}
 if(route==='/api/checkout'&&req.method==='POST'){
 if(!Array.isArray(body.items)||!body.items.length||body.items.length>100)fail('Agrega productos a la cuenta.');
 const delivery=deliveryChoice(body);
 const uid=user.role==='admin'?int(body.user_id,1):user.id;if(!(await db.prepare('SELECT id FROM users WHERE id=?').get(uid)))fail('Selecciona un consumidor.');
 const checkoutTransaction=fn=>body.request_key?ops.mutate(db,user.id,body.request_key,'checkout',body,fn):transaction(fn);
 const result=await checkoutTransaction(async()=>{const ids=new Set();const lines=await Promise.all([...body.items].sort((a,b)=>a.id-b.id).map(async i=>{const id=int(i.id,1),q=int(i.quantity,1);if(ids.has(id))fail('Producto duplicado.');ids.add(id);const p=(await db.prepare('SELECT * FROM products WHERE id=? AND active=1'+(db.dialect==='postgres'?' FOR UPDATE':'')).get(id));if(!p)fail('Producto no disponible.');if(p.stock<q)fail(`No hay suficientes unidades de ${p.name}.`);return {...p,quantity:q}}));const total=lines.reduce((s,p)=>s+p.price*p.quantity,0);int(total);const date=new Date().toISOString();const id=Number((await db.prepare('INSERT INTO invoices(user_id,created,total,original_total,fulfillment_mode,delivery_status,delivery_location,delivery_updated_at) VALUES(?,?,?,?,?,?,?,?)').run(uid,date,total,total,delivery.mode,delivery.status,delivery.location,delivery.mode==='delivery'?date:null)).lastInsertRowid);for(const p of lines){(await db.prepare('UPDATE products SET stock=stock-? WHERE id=?').run(p.quantity,p.id));(await db.prepare('INSERT INTO invoice_lines(invoice_id,product_id,name,quantity,price,unit_cost) VALUES(?,?,?,?,?,?)').run(id,p.id,p.name,p.quantity,p.price,p.unit_cost));(await db.prepare('INSERT INTO movements(product_id,actor_id,user_id,kind,quantity,note,created,invoice_id) VALUES(?,?,?,?,?,?,?,?)').run(p.id,user.id,uid,'Salida',p.quantity,delivery.mode==='delivery'?'Pedido de entrega: existencias reservadas':'Consumo registrado',date,id))}await ops.audit(db,user.id,'Consumo registrado',id,null,{user_id:uid,total,fulfillment_mode:delivery.mode,items:lines.map(p=>({id:p.id,quantity:p.quantity,price:p.price,unit_cost:p.unit_cost}))});return {id,total,fulfillment_mode:delivery.mode}});return json(res,201,result)}
 if(route==='/api/password'&&req.method==='POST'){if(!(await passwordCheck(str(String(body.current||''),200),user.password)))fail('La contraseña actual no es correcta.');const p=str(body.password,200);if(p.length<10)fail('Usa al menos 10 caracteres.');const hash=await passwordHash(p);await transaction(async()=>{await db.prepare('UPDATE users SET password=? WHERE id=?').run(hash,user.id);await db.prepare('DELETE FROM sessions WHERE user_id=? AND token<>?').run(user.id,token);await ops.audit(db,user.id,'Contraseña cambiada',user.id,null,{otherSessionsClosed:true})});return json(res,200,{ok:true})}
 if(user.role!=='admin')fail('Solo el administrador puede realizar esta acción.',403);
 if(/^\/api\/products\/\d+\/photo$/.test(route)&&req.method==='POST')return json(res,200,await transaction(()=>savePhoto(db,user.id,+route.split('/')[3],body)));
 if(/^\/api\/audit\/\d+$/.test(route)&&req.method==='GET'){const event=await db.prepare('SELECT * FROM audit_log WHERE id=?').get(+route.split('/').pop());if(!event)fail('Evento no encontrado.',404);return json(res,200,event)}
 if(route==='/api/bold/recover'&&req.method==='POST'){const id=str(body.payment_id,100);const events=await fetchBoldNotifications(id);const result=await ops.mutate(db,user.id,body.request_key,route,{payment_id:id},()=>bold.recoverBoldEvents(db,user.id,id,events));await processPendingBold();return json(res,201,result)}
 if(route==='/api/bold/lookup'&&req.method==='GET')return json(res,200,await lookupBoldPayment(url.searchParams.get('payment_id')));
 if(route==='/api/bold'&&req.method==='GET'){await processPendingBold();return json(res,200,await bold.boldState(db))}
 if(route==='/api/operations'&&req.method==='GET')return json(res,200,await ops.operationsState(db));
 if(route==='/api/day-report'&&req.method==='GET')return json(res,200,await ops.dayReport(db,url.searchParams.get('day')));
 if(route==='/api/payroll'&&req.method==='GET')return json(res,200,await payrollState(db));
 if(route==='/api/payroll/roster/preview'&&req.method==='POST')return json(res,200,await transaction(()=>previewPayrollRoster(db,user.id,body)));
 if(route==='/api/payroll/preview'&&req.method==='GET')return json(res,200,await db.transaction(()=>payrollPreview(db,url.searchParams.get('month'),url.searchParams.get('company')||''),{exclusive:true}));
 if(/^\/api\/payroll\/reports\/\d+\.xlsx$/.test(route)&&req.method==='GET'){const r=await db.prepare('SELECT data FROM payroll_reports WHERE id=?').get(+route.split('/').pop().replace('.xlsx',''));if(!r)return json(res,404,{error:'Informe no encontrado'});const bytes=await payrollWorkbook(JSON.parse(r.data));res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename=cuenta-talento-humano.xlsx','Cache-Control':'no-store'});return res.end(bytes)}
 if(route==='/api/reset/preview'&&req.method==='GET')return json(res,200,await db.transaction(()=>resetPreview(db),{exclusive:true}));
 if(route==='/api/backup'&&req.method==='POST')return json(res,200,await createBackup(db,user.id,body.password));
 if(route==='/api/restore/preview'&&req.method==='POST')return json(res,200,await previewRestore(db,body.backup,body.password));
 const actions={
  '/api/payroll/roster/commit':()=>commitPayrollRoster(db,user.id,body),
  '/api/payroll/person-create':()=>addPayrollPerson(db,user.id,body),
  '/api/payroll/person':()=>editPayrollPerson(db,user.id,body),
  '/api/payroll/reports':()=>savePayrollReport(db,user.id,body),
  '/api/reset/commit':()=>resetBusiness(db,user.id,body),
  '/api/delivery/status':()=>updateDelivery(db,user.id,body),
  '/api/bold/reference':()=>bold.createBoldReference(db,user.id,int(body.invoice_id,1),body.amount),
  '/api/bold/assign':()=>bold.assignBold(db,user.id,str(body.payment_id,100),body.invoice_id),
  '/api/bold/retry':()=>bold.retryBold(db,str(body.payment_id,100)),
  '/api/suppliers':()=>ops.supplier(db,user.id,body),
  '/api/purchases':()=>ops.purchase(db,user.id,body),
  '/api/payments':()=>ops.payInvoice(db,user.id,ops.integer(body.invoice_id,1),body),
  '/api/purchase-payments':()=>ops.payPurchase(db,user.id,ops.integer(body.purchase_id,1),body),
  '/api/returns':()=>ops.returnSale(db,user.id,body),
  '/api/losses':()=>ops.loss(db,user.id,body),
  '/api/close-day':()=>ops.closeDay(db,user.id,body),
  '/api/reopen-day':async()=>{if(db.dialect==='postgres')await db.exec('SELECT pg_advisory_xact_lock(21472435)');const day=ops.text(body.day,10),note=ops.text(body.note);const old=await db.prepare('SELECT * FROM day_closures WHERE day=?').get(day);if(!old||old.status!=='Cerrado')fail('El día no está cerrado.');await db.prepare("UPDATE day_closures SET status='Reabierto' WHERE day=?").run(day);await ops.audit(db,user.id,'Caja reabierta',day,old,{note});return {ok:true}},
  '/api/expenses':async()=>{await ops.assertDayOpen(db);if(!['cash','transfer','card'].includes(body.method))fail('Selecciona el medio de pago.');const amount=ops.integer(body.amount,1),note=ops.text(body.note);const r=await db.prepare('INSERT INTO expenses(actor_id,amount,method,note,created) VALUES(?,?,?,?,?)').run(user.id,amount,body.method,note,new Date().toISOString());await ops.audit(db,user.id,'Gasto registrado',r.lastInsertRowid,null,{amount,method:body.method,note});return {id:Number(r.lastInsertRowid)}},
  '/api/restore/commit':()=>restoreBackup(db,user.id,body)
 };
 if(actions[route]&&req.method==='POST')return json(res,201,await ops.mutate(db,user.id,body.request_key,route,body,actions[route]));
 if(route==='/api/registration'&&req.method==='GET'){
   const invitation=await db.prepare('SELECT value FROM settings WHERE key=?').get('registration_invitation');
   const configured=process.env.PUBLIC_APP_URL||(process.env.VERCEL_PROJECT_PRODUCTION_URL?'https://'+process.env.VERCEL_PROJECT_PRODUCTION_URL:'');
   const origin=new URL(configured||`${req.headers['x-forwarded-proto']||'http'}://${req.headers.host}`).origin;
   const registrationUrl=origin+'/#registro?invitacion='+encodeURIComponent(invitation.value);
   const qr=await QRCode.toDataURL(registrationUrl,{width:720,margin:4,errorCorrectionLevel:'M'});
   return json(res,200,{url:registrationUrl,qr});
 }
 if(route==='/api/monthly-accounts'&&req.method==='GET')return json(res,200,await monthlyAccounts(db,url.searchParams.get('month'),url.searchParams.get('person')||''));
 if(['/api/analytics.xlsx','/api/monthly-accounts.xlsx'].includes(route)&&req.method==='GET'){
   const monthly=route==='/api/monthly-accounts.xlsx';
   const report=monthly?await monthlyAccounts(db,url.searchParams.get('month'),url.searchParams.get('person')||''):await salesReport(db,url.searchParams.get('from'),url.searchParams.get('to'));
   const content=monthly?await monthlyWorkbook(report):await salesWorkbook(report);
   const suffix=monthly?report.month:(report.range.from+'-'+report.range.to);
   res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':`attachment; filename="la-esquina-${monthly?'cuentas':'ventas'}-${suffix}.xlsx"`,'Cache-Control':'no-store','Content-Length':content.length});return res.end(content);
 }
 if(route==='/api/analytics'&&req.method==='GET')return json(res,200,await salesReport(db,url.searchParams.get('from'),url.searchParams.get('to')));
 if(route==='/api/inventory-template.xlsx'&&req.method==='GET'){
   const content=await inventoryTemplate();res.writeHead(200,{'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','Content-Disposition':'attachment; filename="plantilla-inventario.xlsx"','Cache-Control':'no-store'});return res.end(content);
 }
 if(route==='/api/inventory-import/preview'&&req.method==='POST')return json(res,200,await previewInventoryImport(db,body,user.id));
 if(route==='/api/inventory-import/commit'&&req.method==='POST')return json(res,200,await commitInventoryImport(db,body.token,user.id));
 if(route==='/api/products'&&req.method==='POST'){
  const name=str(body.name),price=int(body.price,1),stock=int(body.stock),minimum=int(body.minimum),cost=body.unit_cost==null||body.unit_cost===''?null:int(body.unit_cost);
  const id=await transaction(async()=>{
   if(db.dialect==='postgres')await db.exec('SELECT pg_advisory_xact_lock(21472432)');
   const id=Number((await db.prepare('INSERT INTO products(name,price,stock,minimum,icon,unit_cost) VALUES(?,?,?,?,?,?)').run(name,price,stock,minimum,str(body.icon||'🛍️',10),cost)).lastInsertRowid);
   await db.prepare('INSERT INTO movements(product_id,actor_id,kind,quantity,note,created) VALUES(?,?,?,?,?,?)').run(id,user.id,'Entrada',stock,'Inventario inicial',new Date().toISOString());await ops.audit(db,user.id,'Producto creado',id,null,{name,price,stock,minimum,unit_cost:cost});return id;
  });return json(res,201,{id});
 }
 if(/^\/api\/products\/\d+$/.test(route)&&req.method==='PATCH'){
  return json(res,200,await transaction(async()=>{const id=+route.split('/').pop(),existing=await db.prepare('SELECT * FROM products WHERE id=? AND active=1'+(db.dialect==='postgres'?' FOR UPDATE':'')).get(id);
  if(!existing)fail('Producto no encontrado.',404);
  const cost=body.unit_cost===undefined?existing.unit_cost:body.unit_cost==null||body.unit_cost===''?null:int(body.unit_cost);
  await db.prepare('UPDATE products SET name=?,price=?,minimum=?,icon=?,unit_cost=? WHERE id=?').run(str(body.name),int(body.price,1),int(body.minimum),str(body.icon||'🛍️',10),cost,id);await ops.audit(db,user.id,'Producto editado',id,existing,await db.prepare('SELECT * FROM products WHERE id=?').get(id));return {ok:true};}));
 }
 if(route==='/api/movements'&&req.method==='POST'){const id=int(body.product_id,1),q=int(body.quantity,1),kind=body.kind;if(!['Entrada','Salida'].includes(kind))fail('Tipo inválido.');const note=str(body.note,200);await transaction(async()=>{const p=(await db.prepare('SELECT * FROM products WHERE id=? AND active=1'+(db.dialect==='postgres'?' FOR UPDATE':'')).get(id));if(!p)fail('Producto no encontrado.');if(kind==='Salida'&&p.stock<q)fail('Existencias insuficientes.');int(p.stock+(kind==='Entrada'?q:-q));(await db.prepare('UPDATE products SET stock=stock+? WHERE id=?').run(kind==='Entrada'?q:-q,id));(await db.prepare('INSERT INTO movements(product_id,actor_id,kind,quantity,note,created) VALUES(?,?,?,?,?,?)').run(id,user.id,kind,q,note,new Date().toISOString()));await ops.audit(db,user.id,'Ajuste de inventario',id,{stock:p.stock},{kind,quantity:q,note})});return json(res,201,{ok:true})}
 if(/^\/api\/invoices\/\d+\/pay$/.test(route)&&req.method==='POST')return json(res,200,await transaction(()=>ops.payInvoice(db,user.id,+route.split('/')[3],body,true)));
 if(route==='/api/users'&&req.method==='POST'){const name=str(body.name),email=str(body.email).toLowerCase(),p=str(body.password,200);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail('Correo inválido.');if(p.length<10)fail('La contraseña debe tener al menos 10 caracteres.');if(!['admin','consumer'].includes(body.role))fail('Rol inválido.');const hash=await passwordHash(p);await transaction(async()=>{const r=await db.prepare('INSERT INTO users(name,email,password,role) VALUES(?,?,?,?)').run(name,email,hash,body.role);await ops.audit(db,user.id,'Usuario creado',r.lastInsertRowid,null,{name,email,role:body.role})});return json(res,201,{ok:true})}
 fail('Ruta no encontrada.',404);
 }catch(e){if(['53300','53400','57P01','57P02','57P03','57014','ECONNREFUSED','ECONNRESET','ETIMEDOUT'].includes(e.code)||/timeout exceeded when trying to connect/i.test(e.message||'')){e.status=503;e.message='La tienda está ocupada. Vuelve a intentar en unos segundos.'}if(e.status===503)res.setHeader('Retry-After','2');if(e.code==='23505'||(e.code?.startsWith('ERR_SQLITE')&&e.message.includes('UNIQUE')))return json(res,409,{error:'Ya existe un registro con ese nombre o correo.'});if(!e.status)console.error(e);json(res,e.status||500,{error:e.status?e.message:'Ocurrió un error. Inténtalo de nuevo.',...(Array.isArray(e.errors)?{errors:e.errors}:{})})}
}
const portIndex=process.argv.indexOf('--port');
const port=Number(process.env.PORT||(portIndex>=0?process.argv[portIndex+1]:3000));
let boldWorker,boldRequested=false;
export function processPendingBold(){boldRequested=true;if(!boldWorker)boldWorker=(async()=>{for(let batch=0;batch<5&&boldRequested;batch++){boldRequested=false;const result=await bold.processBoldInbox(db,20);if(result.processed===20)boldRequested=true}})().finally(()=>{boldWorker=null});return boldWorker}
export default handler;
if(!process.env.VERCEL){const server=http.createServer(handler);server.listen(port,process.env.HOST||'0.0.0.0',()=>console.log(`La Esquina: http://localhost:${port}`));}
