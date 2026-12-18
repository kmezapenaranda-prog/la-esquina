import {audit,fail} from './operations.mjs';
const tables=['payroll_reports','payroll_imports','payroll_people','product_photos','inventory_imports','bold_references','bold_events','bold_payments','returns','payments','movements','invoice_lines','invoices','purchase_payments','purchase_lines','purchases','losses','expenses','day_closures','suppliers','products','categories','audit_log'];
export async function resetPreview(db){const counts={};for(const table of tables)counts[table]=(await db.prepare(`SELECT COUNT(*) count FROM ${table}`).get()).count;return {counts,revision:(await db.prepare("SELECT value FROM settings WHERE key='data_revision'").get()).value,users:(await db.prepare('SELECT COUNT(*) count FROM users').get()).count}}
export async function resetBusiness(db,actor,body){
 if(body.confirmation!=='VACIAR TIENDA')fail('Escribe VACIAR TIENDA para confirmar.');
 // PostgreSQL sequences remain above deleted IDs, protecting against stale requests.
 if(db.dialect!=='postgres')fail('Esta limpieza está disponible para la base PostgreSQL de producción.',409);
 const before=await resetPreview(db);if(body.revision!==before.revision)fail('Los datos cambiaron desde la revisión. Revisa los conteos de nuevo.',409);
 const cutoff=new Date().toISOString();
 for(const table of tables)await db.exec(`DELETE FROM ${table}`);
 await db.prepare("DELETE FROM settings WHERE key LIKE 'restore:%'").run();
 await db.prepare("INSERT INTO settings(key,value) VALUES('business_reset_at',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(cutoff);
 // Keep access, store configuration, sequences and idempotency receipts intact.
 await audit(db,actor,'Datos comerciales vaciados','tienda',before.counts,{users_preserved:before.users,cutoff});
 return {ok:true,users_preserved:before.users,cleared:before.counts};
}
