# Pagos Bold

La versión 1.6 recibe notificaciones firmadas en `https://la-esquina.vercel.app/api/bold/webhook`. Está deshabilitada hasta configurar la llave. No inicia cobros ni devuelve dinero a través de Bold.

## Activación

1. En Bold, habilita las integraciones y localiza la llave secreta que firma tus notificaciones. Según su documentación: la integración API usa la llave API Datáfono; el botón usa la del botón; otros pagos usan la del botón si está habilitado, o la de API Datáfono. Confirma con Bold que tu Sono QR emita estos eventos para tu comercio.
La llave de identidad es para consultar el servicio de respaldo; no sirve como secreto HMAC.

2. En Vercel → proyecto la-esquina → Settings → Environment Variables, agrega `BOLD_WEBHOOK_SECRET` para Production y vuelve a desplegar. No pongas esta llave en el navegador, repositorio ni chat. `BOLD_WEBHOOK_SECRET_SECONDARY` permite validar una segunda llave durante una rotación.
3. Registra en Bold la URL anterior. Envía una prueba desde su panel o realiza tú un pago real pequeño. No todos los productos envían eventos en modo de prueba. La entrega puede demorarse hasta diez minutos según el canal.
4. En Gestión → Pagos Bold comprueba el identificador del comercio de la primera notificación verificada. Verifícalo con tu cuenta Bold y configura `BOLD_MERCHANT_ID` en Vercel; vuelve a desplegar. Hasta entonces no se registran abonos. Usa Reintentar si un pago quedó pendiente de configuración.
5. Comprueba monto, cuenta y abono con un pago real. Solo entonces considera conectada la integración.

## Conciliación

Los pagos sin referencia aparecen para asignación manual. Nunca se identifica al consumidor solo por el monto o su nombre; el `user_id` de Bold corresponde al comercio. Confirma que el pago no se haya registrado antes por otro medio.

En una cuenta pendiente puedes generar una referencia única. Esto no crea un enlace de pago ni un QR: debes suministrar esa referencia a una integración Bold que admita referencias. Una notificación aprobada con la referencia y el monto exactos abona automáticamente. Un Sono QR estático puede no proporcionar esa referencia; en ese caso la recepción es automática y la asignación es manual.

Solo se abonan pagos aprobados en COP, sin propina, que no excedan el saldo y cuyo día contable esté abierto. Se usa la fecha del pago en Bogotá. Discrepancias, referencias desconocidas y cajas cerradas requieren revisión. Reintentar no ejecuta un nuevo cobro.

Las anulaciones confirmadas revierten el abono contable una sola vez; no ordenan un reembolso bancario. Si existen reembolsos previos o inconsistencias se solicita revisión para evitar duplicarlos.

## Verificación técnica

Se valida HMAC-SHA256 del Base64 de los bytes originales contra `x-bold-signature`, y después el comercio configurado. La ruta conserva el cuerpo original en Vercel. El evento se guarda antes de responder 200; el procesamiento contable continúa con `waitUntil` y también al abrir Gestión → Pagos Bold. La bandeja es persistente y soporta reintentos y entregas repetidas mediante identificadores únicos y bloqueos transaccionales. Conserva solo los campos necesarios, sin datos de tarjetas ni datos del pagador.

Los recibos externos sobreviven a una restauración comercial. Por eso una copia se rechaza si el estado de Bold cambió desde que se generó: se necesita una copia actual o una conciliación asistida para no retroceder pagos confirmados.

Las pruebas usan eventos sintéticos firmados y bases desechables SQLite y PostgreSQL. No sustituyen la comprobación final con tu comercio, tu llave y tu Sono QR.

Documentación oficial: https://developers.bold.co/webhook

Bold limita sus reintentos a cinco entregas adicionales. Un webhook sin configurar no conserva el evento en la aplicación: si se agotan los reintentos hay que conciliar con el historial de Bold o su servicio de consulta.

## Consultar una transacción que no aparece

Configura `BOLD_IDENTITY_KEY` en Vercel Production como Sensitive con la **llave de identidad de API Datáfono** y despliega nuevamente. Es una credencial distinta a `BOLD_WEBHOOK_SECRET`; no reemplaces la llave secreta de firma.

En Gestión → Pagos Bold → Consultar transacción, ingresa el ID de Bold. La consulta usa el servicio oficial de respaldo con autenticación desde el servidor. Solo un administrador puede usarla. No devuelve datos del pagador, tarjetas ni llaves al navegador; tampoco importa pagos ni registra abonos. Una lista vacía significa que el servicio no devolvió notificaciones, no que la venta haya fallado. La confirmación del pago y la conciliación deben verificarse por separado.

## Recuperar un pago confirmado desde el respaldo

Después de consultar una transacción, si todas las notificaciones corresponden al ID solicitado y al comercio configurado, aparece **Recuperar pago en la tienda**. El servidor vuelve a consultar a Bold con su llave de identidad; no acepta eventos enviados por el navegador. Solo el administrador puede recuperar. El conjunto completo se valida y se guarda atómicamente, con auditoría e idempotencia. Los eventos del respaldo tienen identificadores propios y comparten la misma transacción de pago con las entregas webhook, evitando abonos duplicados.

La recuperación procesa también los rechazos y las anulaciones existentes. Un pago QR sin referencia queda por asignar; uno con referencia reconocida sigue las reglas de conciliación automática existentes. Recuperar no ejecuta cobros o reembolsos bancarios. Verifica que el pago no se haya registrado manualmente antes de asignarlo. Esta acción recupera un pago por ID; no convierte la consulta en sincronización automática ni demuestra que el webhook funcione.
