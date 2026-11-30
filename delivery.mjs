import {audit,fail,integer,text} from './operations.mjs';
export async function ensureDeliverySchema(db){
 if((await db.prepare('SELECT value FROM settings WHERE key=?').get('delivery_schema_version'))?.value==='1')return;
 const fields={fulfillment_mode:"TEXT NOT NULL DEFAULT 'pickup'",delivery_status:"TEXT NOT NULL DEFAULT ''",delivery_location:"TEXT NOT NULL DEFAULT ''",delivery_updated_at:'TEXT',delivered_at:'TEXT'};
 for(const [name,definition] of Object.entries(fields)){const exists=db.dialect==='postgres'?await db.prepare('SELECT column_name FROM information_schema.columns WHERE table_schema=current_schema() AND table_name=? AND column_name=?').get('invoices',name):(await db.prepare('PRAGMA table_info(invoices)').all()).some(c=>c.name===name);if(!exists)await db.exec(`ALTER TABLE invoices ADD COLUMN ${name} ${definition}`)}
 await db.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run('delivery_schema_version','1');
}
export function deliveryChoice(body){const mode=body.fulfillment_mode??'pickup';if(!['pickup','delivery'].includes(mode))fail('Selecciona pedir entrega o registrar productos retirados.');return {mode,status:mode==='delivery'?'pending':'',location:mode==='delivery'?text(body.delivery_location,200):''}}
export async function updateDelivery(db,actor,body){
 const id=integer(body.invoice_id,1),status=body.delivery_status;if(!['preparing','delivered'].includes(status))fail('Estado de entrega inválido.');
 const i=await db.prepare('SELECT * FROM invoices WHERE id=?'+(db.dialect==='postgres'?' FOR UPDATE':'')).get(id);if(!i||i.fulfillment_mode!=='delivery')fail('Pedido de entrega no encontrado.',404);
 if(i.delivery_status===status)return {id,status};
 if((i.delivery_status==='pending'&&status!=='preparing')||(i.delivery_status==='preparing'&&status!=='delivered')||i.delivery_status==='delivered')fail('El pedido cambió. Actualiza y sigue el orden: Pendiente, En preparación, Entregado.',409);
 const stamp=new Date().toISOString();await db.prepare('UPDATE invoices SET delivery_status=?,delivery_updated_at=?,delivered_at=? WHERE id=?').run(status,stamp,status==='delivered'?stamp:null,id);
 await audit(db,actor,'Estado de entrega actualizado',id,{status:i.delivery_status},{status});return {id,status};
}
