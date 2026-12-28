# API de ventas en efectivo

El navegador inicia sesión en `POST /auth/login`. La aplicación identifica al usuario mediante la cookie de sesión y verifica su rol en cada evento. El adaptador independiente `createSalesServer({ pool, authenticate })` admite un autenticador Bearer para las pruebas del servicio.

## POST /events/{eventId}/sales/cash

Cabeceras requeridas

- Cookie de sesión vigente y cabecera `Origin` del origen exacto de la aplicación.
- `Idempotency-Key: <clave única por evento>`
- `Content-Type: application/json`

El cuerpo contiene `accountId`, `currency`, `amount` y `items`. Cada ítem contiene `productId` y `quantity`. El importe y las cantidades son cadenas decimales. El evento viene de la ruta y el usuario viene del autenticador.

La venta confirmada y su reintento equivalente devuelven HTTP 200 y el mismo objeto, con `operationId`, `saleId`, `paymentId`, `total` y `currency`. Una credencial ausente o inválida devuelve 401. Un actor sin autorización vigente para vender en el evento recibe 403. Una solicitud incompatible con la clave existente recibe 409.

La ruta requiere el esquema v0.1 y la migración v0.2. El servicio controla la transacción y los permisos del evento.

## Reposición de inventario

`POST /events/{eventId}/inventory/receipts` requiere administración del evento, sesión, origen y clave de idempotencia. El cuerpo incluye `productId`, `quantity` como cadena decimal positiva de hasta tres decimales y `reason`. La respuesta incluye `operationId`, `movementId`, `quantityBefore`, `quantityAdded` y `quantityAfter`. Un reintento equivalente recupera la operación original. El ingreso queda enlazado al historial de inventario y conserva el saldo de caja.

## Rutas de lectura de la aplicación

Las consultas requieren sesión activa y pertenencia al evento. En Tuki de producción, el rol OPERATOR accede a la lista de sus eventos y a su espacio de trabajo. Las rutas de informe `catalog` y `ledger` devuelven 403. ADMIN y VIEWER mantienen la lectura del evento. La prueba aislada de Preview conserva sus permisos de simulación.

### Lectura de un cajero de producción

`GET /events/{eventId}/workspace` responde con `cashier: true` y selecciona las ventas confirmadas del usuario de la sesión, sin tomar la identidad ni el rol de parámetros del navegador. Para vender se incluyen productos vigentes, precios, impuestos y disponibilidad. No contiene totales del evento, inventario histórico, costos, directorios, equipo ni auditoría de otros usuarios.

Las cuentas de efectivo indican si la caja está ocupada mediante `busy`. Solo se incluye `revision` si se puede abrir el turno o ya es propio. Si otra persona tiene la caja abierta, no se entrega su identidad, el detalle del turno ni el saldo. Únicamente en un turno propio abierto se incluyen el saldo y una versión relativa al inicio del turno. Al cerrar, el cajero puede descargar su PDF mientras el cierre siga siendo el último de esa caja. Las ventas se presentan por su importe bruto sin mostrar los reintegros registrados por terceros.

El cajero envía la revisión al abrir y cerrar por `POST /events/{eventId}/cash-shifts`. Para OPEN debe indicar el monto contado y el origen del fondo en `reason`. Para CLOSE debe indicar el `shiftId` propio y justificar las diferencias. La revisión reemplaza a `version` y `previousCloseId` en estas solicitudes. La respuesta se limita a `operationId`, `shiftId` y `after`, también al reintentar con la misma clave. La revisión no otorga permiso para operar. La sesión, el rol y el dueño del turno se comprueban en el servidor.

### Rutas

- `GET /events` lista los eventos a los que tiene acceso el usuario.
- `GET /events/{eventId}/workspace` reúne el catálogo, las cajas, los movimientos y la identidad para el panel. Selecciona los datos en una transacción de lectura consistente.
- `GET /events/{eventId}/catalog`: evento, productos activos con precio y stock, y cajas en efectivo con saldo. Importes y cantidades como cadenas decimales.
- `GET /events/{eventId}/ledger?productId=&accountId=`: movimientos de inventario del producto y de la cuenta, con saldo anterior y posterior, operación, usuario y hora. Hasta 100, del más antiguo al más reciente.

Sin sesión devuelven 401, sin rol en el evento 403.

La página de entrada `GET /app` sirve `public/index.html` y abre el formulario de acceso o la aplicación. La comprobación de disponibilidad local está en `GET /ready`.
