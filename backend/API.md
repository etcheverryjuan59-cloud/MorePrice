# API de ventas en efectivo

`createSalesServer({ pool, authenticate })` crea un servidor HTTP de Node.js. El proceso que lo integra debe proporcionar un pool de PostgreSQL y un autenticador Bearer que valide las credenciales y devuelva el UUID del usuario autenticado, o `null` cuando las credenciales no sean válidas. La selección del proveedor o del mecanismo de autenticación de MORE PRICE sigue pendiente.

## POST /events/{eventId}/sales/cash

Cabeceras requeridas

- `Authorization: Bearer <credencial válida>`
- `Idempotency-Key: <clave única por evento>`
- `Content-Type: application/json`

El cuerpo contiene `accountId`, `currency`, `amount` y `items`. Cada ítem contiene `productId` y `quantity`. El importe y las cantidades son cadenas decimales. El evento viene de la ruta y el usuario viene del autenticador.

La venta confirmada y su reintento equivalente devuelven HTTP 200 y el mismo objeto, con `operationId`, `saleId`, `paymentId`, `total` y `currency`. Una credencial ausente o inválida devuelve 401. Un actor sin autorización vigente para vender en el evento recibe 403. Una solicitud incompatible con la clave existente recibe 409.

La ruta requiere el esquema v0.1 y la migración v0.2. El servicio controla la transacción y los permisos del evento.

## Rutas de lectura para la interfaz (propuestas, sin probar contra PostgreSQL 18)

Requieren sesión activa y cualquier rol del evento (ADMIN, OPERATOR o VIEWER). Código en `catalog-http.ts`.

- `GET /events/{eventId}/catalog`: evento, productos activos con precio y stock, y cajas en efectivo con saldo. Importes y cantidades como cadenas decimales.
- `GET /events/{eventId}/ledger?productId=&accountId=`: movimientos de inventario del producto y de la cuenta, con saldo anterior y posterior, operación, usuario y hora. Hasta 100, del más antiguo al más reciente.
- `GET /app`: sirve `demo/more-price-prototipo.html` con una política CSP restrictiva. Con `?evento=<uuid>` la interfaz usa estas rutas y la venta en efectivo reales.

Sin sesión devuelven 401, sin rol en el evento 403.
