# Inventario de recuperación

| Fuente | Evidencia encontrada | Uso en esta entrega |
| --- | --- | --- |
| Descargas/MORE-PRICE-CODEX | Memoria v0.5, modelo SQL v0.1 y migraciones v0.2–0.4. Las funciones de venta y autenticación ya existen en TypeScript. | Esquema y memoria originales, sin modificar. |
| ZIP del 18 de noviembre | Copia temprana del proyecto, contrato y pruebas SQL. | El contrato y las cuatro pruebas se conservan en docs y tests. |
| ZIP del 20 de noviembre | Servidor HTTP y prototipo más recientes que Descargas. Faltan el módulo independiente de reposición, el recurso gráfico y las consultas/pruebas posteriores. | Contrastado por ruta y contenido con la copia expandida. |
| actualizacion-more-price-20261118-234704 | Backend ampliado con catálogo, historial, reposición, sesiones, pruebas HTTP y de contención real; prototipo con búsqueda táctil, recuperación de cobros y fotografías. | Base de código recuperada. El prototipo histórico queda como referencia separada de la aplicación publicada. |
| Armhel, commit 3aea81ba4cd43d1ad9458d085798cf0b4d2a3003 | Funciones por ruta en api, búsqueda en products, actividad filtrable en activities, inicialización Firebase centralizada y cabeceras no-store. | Adaptación de patrones de navegación y publicación. Cada lectura operativa exige sesión y evento autorizado. El historial usa UUID de operación y efectos en PostgreSQL. |

La memoria documenta diseño aprobado. Las verificaciones ejecutadas para esta versión se registran por separado. Faltaba integrar identidad, selección de evento, autorización del operador, panel conciliable y preview en un solo recorrido. Los ZIP y las bases locales están fuera del repositorio.

