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

Requieren sesión activa y cualquier rol del evento (ADMIN, OPERATOR o VIEWER). Código en `catalog-http.ts`.

- `GET /events` lista los eventos a los que tiene acceso el usuario.
- `GET /events/{eventId}/workspace` reúne el catálogo, las cajas, los movimientos y la identidad para el panel. Selecciona los datos en una transacción de lectura consistente.
- `GET /events/{eventId}/catalog`: evento, productos activos con precio y stock, y cajas en efectivo con saldo. Importes y cantidades como cadenas decimales.
- `GET /events/{eventId}/ledger?productId=&accountId=`: movimientos de inventario del producto y de la cuenta, con saldo anterior y posterior, operación, usuario y hora. Hasta 100, del más antiguo al más reciente.

Sin sesión devuelven 401, sin rol en el evento 403.

La página de entrada `GET /app` sirve `public/index.html` y abre el formulario de acceso o la aplicación. La comprobación de disponibilidad local está en `GET /ready`.
