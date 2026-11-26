# PoolXParty · implementación visual de MORE PRICE

## Fuente normativa

Se usó PoolXParty_referencia_visual.zip. Los 26 PNG se verificaron por SHA-256 contra las entradas extraídas. La especificación incluida coincide con el Markdown separado (SHA-256 98936929637f6f1756fd6f05e3308f1af2851db90e8b8a8c2904293b371ae157). El original y las tarjetas de comparación están en referencia/. La marca, el público, los productos, las miniaturas y los medios de pago de la aplicación están en public/pool. Se conservaron el manifiesto original y los tokens suministrados. tests/pool-assets.py comprueba para cada recorte que su matriz RGB coincide con el rectángulo del manifiesto.

## Comparación en Edge

Capturas en 1672 × 941, viewport CSS, escala de dispositivo 1. [Estado anterior](basal.png), [primera revisión](revision-01.png), [segunda revisión](revision-02.png), [lado a lado](comparacion-02-par.png), [superposición al 50 %](comparacion-02-50.png), [diferencia RGB absoluta](comparacion-02-rgb.png).

| Zona | Referencia | Segunda revisión |
| --- | --- | --- |
| Sidebar, centro, POS | 264 / 988 / 420 px | 264 / 988 / 420 px |
| Banner | x264 y58, 988 × 157 | x264 y58, 988 × 157 |
| Ventas y alertas | y370, 235 px de alto | y370, 235 px de alto |
| Productos e historial | y623, 263 px de alto | y623, 264 px de alto |
| Catálogo | x1273 y165, 387 × 414 | x1273 y164, 387 × 415 |
| Pedido | x1273 y589, 387 × 293 | x1273 y588, 387 × 293 |

La primera revisión dejaba el pedido a y586 y con 315 px de alto. La segunda corrigió el espaciado interior, el tamaño de las fotos y el logotipo lateral. Los 988 × 108 píxeles de arte superior del banner tienen diferencia RGB cero en ambas capturas. Los archivos geometria y comparacion registran posiciones y error absoluto medio por canal. El estado de los datos difiere entre las revisiones. No interpretar el error global como porcentaje de fidelidad.

## Decisiones y diferencias visibles

- El POS del resumen reutiliza el mismo carrito, solicitud idempotente, confirmación y recuperación que el módulo de venta. La lectura conserva sus permisos. El borrador de una pestaña se conserva por usuario y evento al navegar. La solicitud enviada se recupera por su clave persistida.
- El umbral de stock proviene de Remote Config. Las tarjetas, los gráficos, los saldos y el historial muestran el evento autenticado. En la segunda revisión se vendieron dos aguas y se abrió un nuevo pedido. Los datos de la captura original difieren de este evento. Los importes de tarjetas y QR aparecerán cuando existan cobros confirmados de esos medios.
- Los cuatro botones electrónicos conservan sus PNG y están deshabilitados. El escáner tampoco tiene servicio conectado. El acceso a Reportes, Proveedores y Configuración queda pendiente de módulos funcionales. El pie muestra el usuario y rol reales. El banner utiliza la fecha y el estado reales; la ubicación requiere una fuente de datos.
- La franja inferior del banner y las áreas de la barra lateral ocultas en el original se resolvieron con CSS. La fuente seleccionada es una aproximación: Noto Sans variable, subconjunto latino distribuido por Google Fonts, con licencia SIL OFL en public/pool/font. No se identificó la tipografía del original. Las curvas interpolan los intervalos reales sin exceder sus extremos.
- En tablet y móvil el POS se abre desde la acción de la cabecera. Las capturas adaptacion-* cubren 1440 × 900, 1366 × 768, 834 × 1112 y 390 × 844. El verificador comprueba desborde horizontal.
- El cambio visual no modifica el esquema ni el contrato de confirmación. [Evidencia E2E](circuito/interfaz.json) registra la asignación de permisos, la venta táctil, la respuesta perdida tras confirmar, el reintento después de recargar, la consulta de caja y los permisos del lector.

## Repetir

1. Preparar una base PostgreSQL 18 de prueba y un evento con backend/seed-acceptance.mjs según el README. Conservar su JSON fuera del repositorio.
2. Iniciar backend/start.mjs con MORE_PRICE_ORIGIN igual al origen de loopback. Usar Node 24 y las dependencias del lockfile.
3. Para el circuito de aceptación configurar MORE_PRICE_QA_FIXTURE, MORE_PRICE_QA_DIR, MORE_PRICE_CHROMIUM y las tres contraseñas de prueba en el entorno. Ejecutar node tests/verify-interface.mjs sobre un evento nuevo.
4. Para una captura utilizar el JSON del evento, el correo de administrador incluido, MORE_PRICE_ADMIN_PASSWORD y MORE_PRICE_REVISION con un identificador nuevo. Ejecutar node tests/pool-visual.mjs desde la raíz. El modo base recupera los archivos estáticos del commit 50955a4.
5. Ejecutar python tests/pool-assets.py con Pillow. Escribe comparación lateral, superposición, diferencia absoluta RGB y medias por región en docs/diseno.

## Publicación

Vercel tiene un proyecto dedicado more-price y una página de preparación en Production. La verificación transaccional de este rediseño se ejecutó en PostgreSQL local. La API de la preview necesita DATABASE_URL dedicada; Vercel solicitó aceptación de los términos de Neon Free. La verificación protegida con Vercel CLI creó una credencial de automatización administrada por Vercel. Firebase tiene el proyecto more-price-etcheverry59 y el parámetro publicado stock_alert_threshold con valor 5. El repositorio de trabajo es Git local, pendiente de autorización para publicar en GitHub privado.

