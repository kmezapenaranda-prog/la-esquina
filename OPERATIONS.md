# Gestión de La Esquina

Disponible para administradores en **Gestión** (en celular: **Más → Gestión**). Los consumidores conservan únicamente sus cuentas y movimientos; no reciben costos de compra, caja, auditoría ni respaldos.

## 1. Ganancias con costo histórico

Cada consumo nuevo copia el costo unitario actual a sus líneas. Cambiar el costo o precio del producto después no modifica esa venta. Análisis muestra la ganancia bruta de las unidades con costo conocido, cuántas unidades no tienen costo histórico y el costo conocido de pérdidas. La comparación estimada del 30% sobre ventas se conserva y se identifica como estimación. No es utilidad neta después de gastos e impuestos ni dinero recibido.

Las ventas anteriores a esta actualización conservan costo desconocido; no se rellena usando el costo actual. Registra el costo del inventario inicial antes de vender para lograr cobertura completa. Los costos se expresan en COP enteros.

## 2. Abonos y pagos

Abre una cuenta y selecciona **Registrar abono**. Registra monto, medio (efectivo, transferencia o tarjeta) y nota. Se conserva cada pago y reembolso, se actualiza el saldo y se marca pagada únicamente al saldar. El servidor rechaza sobrepagos, operaciones concurrentes que excedan el saldo y reintentos duplicados con el mismo identificador.

Las cuentas que ya estaban pagadas se migran con un saldo anterior identificado. Como no se conoce la fecha real del cobro, esos saldos no entran en el flujo de caja diario. Los informes mensuales reflejan abonos netos y saldo actual de las cuentas emitidas en ese mes; no el flujo recibido ese mes.

## 3. Caja diaria

En **Gestión → Caja diaria**, consulta un día con hora de Colombia. Separa cobros, reembolsos, gastos y pagos a proveedores por medio de pago. Los cobros pueden corresponder a cuentas de otros días. Se muestran también ventas netas emitidas en el día y saldo actual de esas cuentas.

Registra gastos con concepto y medio. Para cerrar, introduce la base inicial de efectivo y el efectivo contado. Esperado = base + cobros de efectivo − reembolsos de efectivo − gastos de efectivo − pagos a proveedores de efectivo. Se conserva la diferencia y el informe de cierre. Cerrar hoy bloquea nuevos movimientos de dinero de hoy; se puede reabrir con motivo obligatorio. La auditoría conserva los cierres anteriores y sus reaperturas. No se permiten fechas futuras ni movimientos de dinero retroactivos.

## 4. Compras y proveedores

Crea un proveedor y registra la compra recibida, con referencia y hasta 100 productos. Se actualizan existencias y se conserva el precio de compra de cada línea. Puede pagarse completa, parcialmente o quedar a crédito; los pagos posteriores se registran desde la compra.

El costo del inventario se actualiza mediante promedio ponderado móvil, redondeado al peso: (stock anterior × costo anterior + unidades recibidas × nuevo costo) / stock resultante. Si había stock con costo desconocido, se mantiene desconocido hasta que el administrador defina su costo. Una compra sin stock previo establece el costo de esas unidades. La importación Excel continúa reemplazando cantidades y costos de los productos incluidos; se registra como ajuste, no como compra ni gasto.

## 5. Reposición sugerida

Análisis calcula unidades netas vendidas por día en el período elegido, días estimados que cubriría el stock y cantidad sugerida para cubrir 14 días. Cantidad = máximo entre cero y redondear hacia arriba(demanda diaria × 14) − stock actual. Incluye líderes y baja venta. Sin ventas observadas no inventa demanda. Considera productos nuevos, días agotados, estacionalidad y plazos del proveedor; un rango menor de 7 días se señala como insuficiente para decidir compras.

## 6. Devoluciones y pérdidas

Desde una cuenta, **Devolución** permite devolver unidades pendientes de devolución, con motivo y destino vendible/no vendible. Reduce el total de la cuenta sin borrar el consumo original y conserva la cantidad devuelta. Si lo pagado supera el nuevo total, registra el reembolso que el administrador confirma haber entregado. Si el artículo vuelve vendible, aumenta stock y mezcla su costo histórico con el costo actual. Si no vuelve vendible, registra su costo como pérdida sin descontar stock otra vez.

Las devoluciones reducen las ventas y ganancia del período de la cuenta original. El reembolso pertenece al día en que se entrega. Análisis y Excel muestran ventas netas; la caja distingue devoluciones registradas en el día.

En **Gestión → Pérdidas** se registran daños, vencimientos o pérdidas de stock, con motivo obligatorio, descontando existencias sin generar una cuenta. Se conserva el costo al registrar el incidente. Esto registra vencimientos ocurridos; no administra lotes ni alertas anticipadas por fecha de vencimiento.

## 7. Respaldo y auditoría

**Gestión → Respaldo y auditoría → Descargar respaldo** genera JSON cifrado con AES-256-GCM, clave derivada con scrypt y sal/IV aleatorios. Se requieren 12–200 caracteres y repetir la clave. No se guarda la clave; sin ella no se recupera la copia. Guarda el archivo y su clave fuera de la tienda. Incluye datos comerciales y una copia del historial de auditoría; no contraseñas de acceso, sesiones ni invitaciones.

La restauración sirve para esta misma instalación con sus usuarios originales. Requiere cargar el archivo, introducir la clave, revisar cantidades por tabla y escribir **RESTAURAR**. La revisión vence en 15 minutos y se rechaza si los datos comerciales cambiaron. Reemplaza datos comerciales en una única transacción, conserva los accesos actuales y la auditoría existente, y agrega un evento de restauración. No ejecuta SQL procedente del archivo. Un fallo revierte el conjunto completo. Descarga un respaldo del estado actual antes de restaurar.

Límite de copia: 2 MB de datos sin cifrar, archivo cifrado menor de 3 MB, compatible con los límites de peticiones de Vercel. Si se supera, usa el respaldo de PostgreSQL del proveedor. Estas copias son manuales, no programadas. Para recuperación completa ante pérdida de la instalación, conserva también respaldos de base de datos del proveedor: la copia comercial no reemplaza los accesos ni se usa para migrar otra tienda.

La auditoría registra responsable, fecha, acción, registro y valores anteriores/nuevos en productos, ajustes, importaciones, consumos, pagos, compras, devoluciones, pérdidas, cierres, reaperturas, usuarios y respaldos. No registra contraseñas. La interfaz muestra los 200 eventos recientes; los respaldos incluyen todos. No reconstruye eventos anteriores a la actualización.

## Validación

Pruebas con SQLite y PostgreSQL aislado: migración repetible de cuentas antiguas, costos históricos, costo desconocido, promedio ponderado, compras a crédito, abonos simultáneos y repetidos, sobrepago, devoluciones parciales/completas, reembolsos, pérdidas, caja y reapertura, permisos, Excel y restauración cifrada con revisión obsoleta y archivo dañado. Revisión de Gestión, caja y análisis en Chrome con ancho móvil.

## Pedidos de entrega (1.7)

Al confirmar los productos, el consumidor elige **Pedir entrega** o **Ya retiré los productos**. La entrega exige una ubicación de hasta 200 caracteres. Ambas opciones descuentan existencias y crean la cuenta una sola vez al confirmar. Los reintentos con la misma clave no repiten la salida ni la cuenta.

Los administradores ven los pedidos pendientes directamente en **Resumen → Pedidos por entregar**, con nombre, productos, cantidades y ubicación. También disponen de la sección Pedidos, que conserva las entregas completadas. Todos los administradores con la aplicación abierta reciben un aviso en pantalla al detectar un pedido nuevo; la comprobación se hace cada dos segundos mientras la pestaña está visible. El aviso también se muestra si hay un formulario abierto, sin reemplazarlo. No hay notificaciones push con el navegador cerrado, correo ni WhatsApp.

Solo los administradores pueden cambiar **Pendiente → En preparación → Entregado**. Estas acciones no descuentan inventario, no generan cuentas ni registran pagos. El consumidor solo consulta sus propias entregas y su avance. Los estados y ubicaciones forman parte de los respaldos; las cuentas antiguas se tratan como productos retirados, sin pedidos pendientes inventados.

## Vaciar la tienda conservando usuarios

En PostgreSQL, Gestión → Respaldo y auditoría → Vaciar tienda y conservar usuarios muestra los conteos actuales y exige escribir VACIAR TIENDA. Solo un administrador puede hacerlo. La revisión caduca si cambian los datos. La eliminación se ejecuta en una transacción exclusiva y no ocurre al desplegar ni al iniciar el servidor.

Borra inventario, categorías internas, movimientos, cuentas, pedidos, abonos, compras, proveedores, devoluciones, gastos, pérdidas, cierres, importaciones y los pagos y eventos Bold guardados. Conserva usuarios, contraseñas, sesiones, invitaciones, configuración y comprobantes técnicos de idempotencia para impedir que reintentos antiguos reconstruyan cuentas. Deja un único registro de auditoría de la limpieza, con conteos sin contenido comercial. Las secuencias PostgreSQL no se reinician para evitar que una solicitud antigua afecte un registro nuevo.

Los pagos Bold anteriores al instante de la limpieza se ignoran al recibirlos y no se pueden recuperar desde el respaldo de Bold. El dinero y el historial que mantiene Bold no se modifican. Para recuperar información borrada se necesita un respaldo externo compatible. Los archivos exportados o copias guardadas fuera del sistema no se borran.

## Fotos de productos (1.8)

En Inventario, el administrador tiene un botón Foto por producto. Puede cargar, reemplazar o retirar una imagen. El navegador reduce JPG, PNG o WebP a 800 píxeles como máximo y hasta 200 KB. El servidor comprueba tamaño, formato y permisos; conserva la foto en la base de datos, sin depender del disco temporal de Vercel ni de un servicio adicional. Los consumidores ven las fotos en el catálogo. Los respaldos incluyen las fotos y mantienen su límite de 2 MB; para una recuperación completa cuando el volumen supere ese límite usa el respaldo de PostgreSQL del proveedor.

## Talento Humano y registro por cédula (1.8)

Talento Humano permite importar el padrón desde Excel, revisar coincidencias con usuarios existentes y vincular cada cédula a una sola cuenta. Lee Tipo Documento, Documento, Nombre y Empresa, incluidos los bloques lado a lado y encabezados repetidos del archivo de noviembre. Ignora Valor y las filas de totales: importar el padrón no crea deudas ni cuentas de acceso. Repetir una importación actualiza la persona por su cédula, sin duplicarla. La revisión vence a los 15 minutos o si cambia el padrón. Las coincidencias de nombres se sugieren y el administrador confirma el usuario correspondiente; no se fusionan cuentas solo por un nombre.

Al registrarse mediante QR/invitación, la persona primero escribe su cédula. Si ya está vinculada a una cuenta, se le ofrece iniciar sesión sin revelar el correo o los datos de ese usuario. Si no tiene cuenta, completa nombre, correo y contraseña; el servidor aplica una restricción única de cédula y correo, incluso con registros simultáneos. Si estaba en el padrón sin vincular, su nueva cuenta queda asociada a esa fila. Esto comprueba registros internos; no valida la identidad ante una autoridad. Revisa los vínculos y la autorización de descuentos con Talento Humano antes de usar un cierre para nómina.

Para cuentas antiguas sin cédula, importa primero el padrón y revisa/vincula usuarios antes de repartir el QR. También puedes Agregar colaborador y corregir su Empresa. Revisa etiquetas como OPS o PRACTICANTE antes de tratarlas como empleadores.

El cobro mensual toma el saldo actual de las cuentas emitidas en el mes elegido en Bogotá, descontando los abonos y devoluciones existentes. No arrastra deudas de otros meses. Las personas sin padrón vinculado aparecen como excluidas y requieren revisión explícita. Guardar el cierre conserva una instantánea; no puede crearse un cierre superpuesto para la misma empresa y mes, ni cambiar silenciosamente uno guardado. El Excel usa los campos Tipo Documento, Documento, Nombre, Valor y Empresa, con un bloque y total por empresa. Descargarlo no registra abonos, no comunica datos a terceros ni ejecuta descuentos de nómina.

Los cierres y el padrón son privados para administradores y se incluyen en el respaldo. El vaciado de datos comerciales también los elimina; las cuentas de usuario y sus cédulas de acceso se conservan.

La ventana de fotos incluye **Tomar foto** (captura nativa con preferencia por cámara trasera) y **Elegir de la galería**. La apertura de cámara depende del navegador y el dispositivo; en computadores puede abrir el selector de archivos. La cámara se solicita únicamente al pulsar el botón. Las fotos se guardan después de pulsar Guardar foto.

El registro comprueba primero cédula y luego nombre antes de pedir correo y contraseña. Las cuentas antiguas sin cédula se comparan por al menos dos palabras, sin tildes, admitiendo apellidos adicionales, distinto orden y un error pequeño. Una posible coincidencia detiene la creación hasta revisión del administrador. En Talento Humano, Revisar coincidencias muestra las sugerencias; el administrador verifica la cédula antes de vincular. Nunca se fusionan cuentas automáticamente por nombre.

Las fotos usan decodificación alternativa para navegadores sin createImageBitmap, compresión WebP/JPEG y reducción progresiva hasta 200 KB. La selección muestra una vista previa; HEIC solo funciona si el navegador puede decodificarlo.

La mejora automática de fotos está activada al seleccionar una imagen. Ajusta exposición y color suavemente, conserva proporciones y adapta las dimensiones a la proporción original sin recortar el contenido. La vista previa muestra el archivo exacto que se guardará; desactivar la opción reprocesa el original seleccionado. Mejorar foto actual carga la imagen autenticada del producto y permite revisarla antes de reemplazarla. No cambia precios, inventario ni otras fotos. El ajuste funciona en el navegador, sin IA generativa, eliminación del fondo original ni servicios de pago. Selecciones sucesivas y cierre del diálogo descartan resultados anteriores en proceso.

En el registro, una cédula que no figura en el padrón debe elegir DKD o COOTRASMAR. El servidor admite únicamente esas dos opciones y crea la cuenta y su fila de Talento Humano en una misma transacción, con empresa DKD INGENIERÍAS SAS o COOTRASMAR CTA. Si el documento ya estaba en el padrón, conserva su empresa y vincula la cuenta sin preguntar ni sobrescribirla. La verificación previa devuelve solo si existe en el padrón, sin divulgar nombre ni empresa. La empresa también se revisa al guardar para cubrir cambios de padrón mientras se completa el formulario.

Las fotos se muestran centradas con object-fit contain dentro de marcos que siguen sus proporciones. En inventario se limitan a 96 × 64 px (80 × 56 px en celular) sin forzar un cuadrado. Las nuevas cargas conservan todo el contenido al reducirlo, retirando solo bordes blancos uniformes. El ajuste visual no puede recuperar extremos que ya fueron recortados y guardados anteriormente; en ese caso se necesita cargar el original.
