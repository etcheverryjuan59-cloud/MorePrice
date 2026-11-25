# Backend de MORE PRICE

Stack aprobado: Node.js con TypeScript y PostgreSQL 18.

`confirmCashSale(pool, actorId, request)` en `backend/cash-sale.ts` recibe un pool compatible con node-postgres y el ID del actor obtenido por el llamador autenticado. Requiere el esquema v0.1 y la migración v0.2. El servicio comprueba el rol del actor en el evento. Exige cantidades e importes como cadenas decimales y utiliza aritmética entera para aplicar la precisión del esquema. Su alcance es un cobro en efectivo con stock suficiente y estados de inventario y caja existentes.

El primer llamado confirma la venta y el cobro y devuelve sus identificadores. Un reintento equivalente devuelve el mismo resultado, y otro pedido con la misma clave genera SaleError con status 409. Las operaciones anteriores a la migración sin huella generan conflicto si se reutiliza su clave. La huella incluye un identificador de versión para distinguir futuras representaciones. La autorización se comprueba también al reintentar.

El servicio no expone una API HTTP. Queda pendiente conectarlo al punto de entrada autenticado de la aplicación, así como ejecutar pruebas de integración usando una conexión PostgreSQL autenticada.

## Demo conectada

`catalog-http.ts`, `serve.mjs` y `seed-demo.mjs` permiten abrir la interfaz contra `more_price_test`. El flujo HTTP de inicio de sesión, catálogo, venta y trazabilidad se verificó contra PostgreSQL con una transacción de prueba revertida. Antes hace falta aplicar las migraciones v0.2, v0.3 y v0.4.

En Windows, ejecutá `start-demo-local.ps1` desde la carpeta del backend. Pedirá la contraseña nueva del operador ficticio y la de PostgreSQL. Imprime el correo y abre el punto de venta con un evento de prueba. Mantené la consola abierta para conservar el servidor. Cada arranque con este lanzador registra un evento ficticio nuevo.

1. `seed-demo.mjs` escribe datos ficticios en `more_price_test` (evento, usuario, productos, stock inicial y caja). Requiere `MORE_PRICE_TEST_PASSWORD` y `MORE_PRICE_DEMO_PASSWORD` (15 caracteres o más) y autorización explícita para ejecutarlo. Imprime el correo y el enlace; no imprime la contraseña.
2. `serve.mjs` arranca el servidor con `MORE_PRICE_ORIGIN` (origen HTTPS exacto), `MORE_PRICE_TEST_PASSWORD` y, opcionalmente, `PORT` (8787 por defecto).
3. La sesión usa una cookie `Secure`. El despliegue general exige el origen HTTPS exacto y terminación TLS. El lanzador local activa una excepción para `http://127.0.0.1:8787`, limitada a `more_price_test` y al servicio que escucha en loopback.
