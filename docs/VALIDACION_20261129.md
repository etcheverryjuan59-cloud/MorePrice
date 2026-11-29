# Validación de pendientes — 29 de noviembre de 2026

Autorización del titular para aprobar pendientes recibida en esta fecha.
Se reunieron PR #2 y PR #4, con sus dependencias, en codex/validacion-auditoria-20261129.

## Conciliación

Verificado local. psql con ON_ERROR_STOP y default_transaction_read_only=on.
PostgreSQL local 18.7, more_price_test en puerto 55439: cero inconsistencias.
Neon PostgreSQL 18.7, Preview: cero inconsistencias.
Se ejecutó database/verificacion_conciliacion.sql íntegro. Neon necesitó el conjunto
de certificados raíz públicos de Node para la verificación TLS de psql en Windows.

## Verificadores originales

Verificado local en Node 24.22.3 y PostgreSQL 18.7. Los cuatro terminaron con código cero,
sin modificar sus aserciones de versión ni su lógica.
- verify-cash-api.mjs, incluida la venta de 9 unidades sobre stock 8.
- run-auth-test.mjs.
- run-concurrent-sales.mjs, misma clave y claves distintas.
- verify-event-queries.mjs.

Los registros locales están en %LOCALAPPDATA%/more-price-qa/*-20261129.log.

## Política de stock

Se adopta stock no negativo para el inventario por evento. Es coherente con el
rechazo actual de ventas sin existencias. Toda corrección sigue requiriendo una
operación trazable. La autorización de pendientes permite materializar esta decisión.
La migración v0.5 agrega y valida CHECK(quantity >= 0) en una transacción, sin
corregir silenciosamente datos. Ante negativos existentes, falla y revierte.
Verificado local: respaldo antes-v05-20261129.dump, migración aplicada y escritura
negativa rechazada con check_violation dentro de una prueba revertida.
Neon se consultó solo en lectura; la migración remota queda pendiente de ejecución controlada.

## Timeouts

El cambio original del PR #4 falla con el pooler de Neon con error 08P01:
unsupported startup parameter in options: lock_timeout.
runtime.mjs ahora prefiere DATABASE_URL_UNPOOLED cuando está disponible y conserva
el máximo de cuatro conexiones por instancia. DATABASE_URL sigue siendo alternativa
para servidores que admiten los parámetros de inicio. El despliegue requiere la
variable directa de Neon. Esto aumenta conexiones directas según las instancias;
revisar capacidad antes de escalar.

Verificado local contra Neon directo: lock_timeout 5s, statement_timeout 10s,
idle_in_transaction_session_timeout 15s. Contención con bloqueo asesor transaccional
terminó con 55P03 a 5140 ms; ambas transacciones se revirtieron.

## Diseño del limitador global

Revisado estáticamente. Propuesta previa a implementación, conforme a la tarea de Claude.
Usar PostgreSQL existente para compartir contadores entre instancias. Nueva migración
independiente, posterior a v0.5. Tabla con tipo de clave, hash HMAC, inicio de ventana,
intentos y expiración. Secreto HMAC compartido en variables del entorno, sin almacenar
correos o IP en claro. Rotación planificada reinicia cuotas de ventana.

Una transacción breve reserva un intento para IP y correo normalizado, bloqueando
ambas filas siempre en el mismo orden. UPSERT y bloqueo de filas serializan solicitudes
simultáneas. Usar reloj PostgreSQL y ventana fija de quince minutos, conservando los
límites actuales de 30 por IP y 5 por correo. Confirmar antes de Argon2 para liberar
bloqueos. Mantener el límite local de dos verificaciones costosas simultáneas.
En éxito, descontar únicamente la reserva propia y solo si sigue en la misma ventana;
un éxito concurrente nunca debe borrar intentos de otros procesos.

La IP debe proceder exclusivamente de una cabecera garantizada por Vercel en el
punto de entrada alojado; el servidor local usa socket.remoteAddress. Confirmar ese
contrato antes de implementar. Si no existe identidad IP confiable, no aceptar una
cabecera arbitraria aportada por el cliente.

Devolver 429 genérico con Retry-After, sin revelar si el usuario existe. Ante fallo
del almacén, 503 y ausencia de nueva sesión. Limpieza acotada por expiración fuera del
camino crítico; permisos mínimos para la cuenta de aplicación. Límites globales y
limpieza necesitan pruebas con dos instancias, carreras en expiración, fallos de
base y ráfagas mixtas. La ventana fija permite ráfagas en el cambio de ventana;
documentar esta propiedad y evaluar ventana deslizante según mediciones.

## Dispositivos externos

Prueba física por datos móviles solicitada al titular. Aún pendiente de resultado.
La Preview conserva protección Vercel además de la sesión propia de MORE PRICE.

## Aceptación Preview con límites activos

Verificado local: Edge contra Vercel y Neon. Circuito completo exitoso, venta y
reposición recuperadas sin duplicación; stock 11,25, caja UYU 200.
Evidencia en docs/evidencia/preview-timeouts-20261129.json.
24 solicitudes de eventos medidas, máximo 610 ms.
Son tiempos HTTP de esta ejecución; no constituyen una prueba de carga ni de volumen
con múltiples eventos. Esa medición ampliada continúa pendiente.
