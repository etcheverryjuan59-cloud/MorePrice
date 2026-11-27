# MORE PRICE — DIRECTRIZ MAESTRA DE CONTINUIDAD Y EVOLUCIÓN

## 1. Contexto y objetivo general

Continuar el desarrollo de More Price tomando como punto de partida la versión más avanzada que actualmente se encuentra en el ordenador.

Tras realizar una revisión manual de la plataforma, considero que el resultado estético alcanzado es excelente. Por lo tanto, esta nueva etapa estará orientada exclusivamente a consolidar la infraestructura, facilitar la accesibilidad, profundizar las funcionalidades existentes y garantizar la continuidad del desarrollo mediante GitHub.

No estamos iniciando un proyecto nuevo. Estamos evolucionando el producto existente.

## 2. Preservación obligatoria de los avances

Antes de ejecutar cualquier modificación:

- Identificar la versión local más reciente y funcional.
- Revisar los archivos, respaldos, bases de datos, configuraciones y documentación existente.
- Identificar las funcionalidades implementadas y aquellas pendientes de desarrollo.
- Generar un respaldo completo de la versión actual.
- Registrar capturas de pantalla de la interfaz existente como referencia visual.
- Verificar las dependencias y servicios utilizados.

**La estética actual queda formalmente aprobada y congelada.**

No modificar:

- Banner principal.
- Fondo y ambientación.
- Logotipos.
- Tipografía.
- Paleta cromática.
- Imágenes de productos.
- Diseño de gráficas.
- Iconografía.
- Distribución de los tres paneles.
- Estilo de tarjetas y botones.
- Identidad visual de PoolXParty.

Las nuevas funcionalidades deberán adaptarse al sistema de diseño existente, no al contrario.

## 3. PRIORIDAD CRÍTICA — Consolidación en GitHub

Repositorio oficial del proyecto:

https://github.com/etcheverryjuan59-cloud/MorePrice

Una consulta realizada desde ChatGPT confirmó que el repositorio existe, pero al momento de la consulta no contenía commits.

Verificar nuevamente su estado antes de intervenir.

El objetivo es convertir este repositorio en la fuente oficial y centralizada del código de More Price.

### Acciones requeridas

1. Localizar la totalidad del código fuente correspondiente a la versión más avanzada.
2. Verificar la integridad de los archivos.
3. Identificar y excluir credenciales, contraseñas, claves privadas, información personal, archivos temporales y datos sensibles.
4. Configurar correctamente el archivo `.gitignore`.
5. Crear un archivo `.env.example` sin credenciales reales.
6. Vincular el proyecto local con el repositorio existente.
7. Publicar la versión funcional actual como punto de referencia estable.
8. Crear una etiqueta de versión para facilitar futuras restauraciones.
9. Documentar el procedimiento de instalación, ejecución y despliegue.
10. Verificar que el repositorio permita reconstruir la aplicación desde cero.

El repositorio actualmente figura como público. Revisar los riesgos asociados y recomendar su conversión a privado si corresponde, sin publicar información sensible bajo ninguna circunstancia.

No utilizar operaciones destructivas, sobrescrituras forzadas ni eliminar avances existentes.

## 4. Organización del código fuente

Deseo poder trabajar con diferentes agentes de inteligencia artificial sin depender exclusivamente de una conversación o de un ordenador determinado.

Para ello, organizar el proyecto de manera que cualquier agente autorizado pueda identificar fácilmente qué archivos debe modificar para implementar una mejora.

Evaluar la siguiente estructura como referencia, adaptándola a la tecnología existente:

```text
MorePrice/
├── frontend/
├── backend/
├── database/
│   ├── migrations/
│   └── schema/
├── public/
│   ├── assets/
│   ├── branding/
│   ├── products/
│   └── backgrounds/
├── tests/
├── docs/
├── README.md
├── AGENTS.md
├── CHANGELOG.md
├── PROJECT_STATE.md
├── ROADMAP.md
├── .env.example
└── .gitignore
```

Identificar claramente el archivo de entrada de la aplicación, ya sea `index.html`, `index.tsx`, `main.tsx` u otro equivalente.

No concentrar artificialmente toda la aplicación en un único archivo HTML si ello compromete la arquitectura, seguridad o mantenimiento.

Lo importante es que las modificaciones visuales, funcionales y estructurales puedan realizarse de manera localizada, comprensible y segura.

Documentar qué archivos controlan cada sección de la plataforma.

## 5. Acceso desde múltiples dispositivos

Actualmente, al intentar acceder a la plataforma desde un teléfono ajeno al ordenador donde se ejecuta el proyecto, no fue posible ingresar.

Resolver esta limitación.

La aplicación deberá poder utilizarse desde:

- Ordenadores.
- Teléfonos Android.
- Dispositivos iOS.
- Tablets.
- Diferentes redes de Internet.
- Dispositivos que nunca hayan instalado componentes del proyecto.

El acceso debe realizarse mediante un enlace HTTPS estable.

No debe depender de que el ordenador de desarrollo permanezca encendido.

### Infraestructura objetivo

Evaluar la infraestructura existente y reutilizar los servicios ya configurados siempre que sean adecuados.

Como arquitectura de referencia:

- GitHub: almacenamiento y versionado del código.
- Vercel u otro servicio compatible: publicación del frontend.
- Backend alojado en infraestructura accesible mediante Internet.
- Base de datos centralizada y persistente.
- Sistema de autenticación y autorización.
- Comunicación segura mediante HTTPS.
- Despliegues automatizados desde GitHub.
- Entornos de pruebas y producción diferenciados.

Si existe una base de datos PostgreSQL local, evaluar su migración segura a una infraestructura accesible por el backend desplegado, conservando los datos y las relaciones existentes.

No exponer directamente PostgreSQL a Internet ni utilizar el ordenador personal como dependencia permanente del entorno de producción.

### Criterio de aceptación

La publicación se considerará exitosa cuando un dispositivo externo, conectado mediante datos móviles y sin archivos locales del proyecto, pueda:

1. Abrir el enlace.
2. Visualizar la aplicación.
3. Iniciar sesión.
4. Consultar los datos autorizados.
5. Ejecutar operaciones según sus permisos.
6. Visualizar los cambios registrados desde otros dispositivos.

## 6. Resumen del evento

Estado actual: aprobado.

No realizar modificaciones estructurales ni estéticas en la sección Resumen.

Conservar:

- Ventas.
- Cobros.
- Saldo de caja.
- Ventas del evento.
- Productos que requieren atención.
- Ventas por producto.
- Últimos movimientos.
- Punto de venta lateral.

No duplicar indicadores financieros innecesariamente.

### Nueva funcionalidad: acceso mediante QR

Evaluar la incorporación de un pequeño código QR en el espacio disponible próximo al encabezado del punto de venta.

El código QR deberá dirigir a la URL oficial de la aplicación o al evento correspondiente.

Requisitos:

- Generación dinámica a partir de la URL desplegada.
- Compatibilidad con cámaras convencionales de teléfonos.
- Posibilidad de ampliar el QR para facilitar su lectura.
- Opción de copiar el enlace.
- Integración discreta con la estética actual.
- Autenticación obligatoria para acceder al contenido protegido.
- No incluir credenciales ni tokens de sesión en el QR.

El objetivo es que cualquier operador autorizado pueda escanear el código desde una computadora e ingresar rápidamente desde su teléfono.

## 7. Punto de venta

### Situación detectada

Actualmente, el cobro en efectivo funciona según la revisión realizada.

Los botones de Visa, Mastercard, Mercado Pago y OCA están visualmente presentes, pero no responden correctamente al seleccionarlos.

### Mejoras requeridas

Conservar íntegramente el diseño actual de los botones.

Implementar progresivamente:

- Cobros en efectivo.
- Tarjetas de débito.
- Tarjetas de crédito.
- Mercado Pago.
- Pagos mediante QR.
- Registro de referencias de transacciones.
- Pagos combinados.
- Cancelaciones y devoluciones controladas.

Diferenciar claramente entre registrar un pago realizado mediante una terminal externa y procesar electrónicamente un pago desde More Price.

No simular cobros exitosos ni confirmar transacciones electrónicas sin una confirmación válida del proveedor correspondiente.

Cuando todavía no exista integración con un proveedor, implementar el registro manual identificado como tal, siempre que la lógica de negocio lo permita.

Evitar duplicación de ventas, cobros e ingresos de caja.

Mantener coherencia entre ventas, existencias, movimientos y reportes.

Esta etapa no deberá interferir con la publicación inicial de la plataforma.

## 8. Inventario — Ampliación funcional prioritaria

La sección de inventario debe evolucionar hacia un módulo completo de administración de productos y existencias.

### 8.1. Gestión de productos

Permitir:

- Crear productos.
- Modificar productos existentes.
- Asignar códigos internos y códigos SKU.
- Registrar códigos de barras.
- Modificar nombres y descripciones.
- Asignar categorías.
- Registrar costos de adquisición.
- Definir precios de venta.
- Asociar proveedores.
- Incorporar fotografías.
- Sustituir fotografías.
- Activar o desactivar productos.
- Consultar el historial de modificaciones.

### 8.2. Gestión de existencias

Permitir:

- Consultar el stock actual.
- Registrar ingresos de mercadería.
- Registrar egresos.
- Realizar reposiciones.
- Registrar pérdidas y roturas.
- Ejecutar ajustes de inventario.
- Consultar stock por evento.
- Consultar stock por barra o depósito.
- Configurar alertas de stock mínimo.
- Consultar movimientos históricos.

Toda modificación de stock deberá generar un movimiento trazable.

Ejemplo:

```text
Producto: Cerveza rubia
Stock anterior: 24 unidades
Ajuste: -3 unidades
Stock resultante: 21 unidades
Motivo: Rotura
Responsable: Usuario autorizado
Fecha y hora: Registro automático
```

No permitir que una corrección elimine el historial anterior.

### 8.3. Búsqueda y filtros

Incorporar búsquedas mediante:

- Nombre.
- SKU.
- Código de barras.
- Categoría.
- Proveedor.

Incorporar filtros por:

- Stock disponible.
- Stock bajo.
- Productos agotados.
- Precio.
- Costo.
- Categoría.
- Proveedor.
- Estado del producto.
- Ubicación de inventario.

Permitir combinar filtros y ordenar resultados.

### 8.4. Importación de inventario

Implementar importación desde CSV y Excel.

Incluir:

- Plantilla descargable.
- Vista previa de los datos.
- Identificación de columnas.
- Validación de campos.
- Detección de duplicados.
- Identificación de productos existentes.
- Creación de productos nuevos.
- Actualización controlada de productos existentes.
- Informe de errores.
- Confirmación previa a la importación definitiva.
- Registro de auditoría.

La importación no debe sobrescribir existencias indiscriminadamente.

### 8.5. Exportación de inventario

Permitir exportar información mediante:

- Excel.
- CSV.
- PDF.

La exportación deberá poder contemplar los filtros aplicados y respetar los permisos del usuario.

### 8.6. Fotografías

Implementar un sistema persistente de almacenamiento de imágenes que permita visualizarlas desde cualquier dispositivo.

Evitar almacenar las fotografías exclusivamente en rutas locales del ordenador.

Conservar todas las imágenes actuales de los productos y su tratamiento visual.

Las nuevas fotografías deberán integrarse con el diseño existente.

## 9. Caja y cobros

Profundizar progresivamente en la administración financiera del evento.

Incorporar o verificar:

- Apertura de caja.
- Saldo inicial.
- Ingresos en efectivo.
- Ingresos electrónicos.
- Retiros.
- Egresos.
- Arqueos.
- Diferencias de caja.
- Cierre de caja.
- Historial de operaciones.
- Reportes por operador.
- Reportes por medio de pago.

Diferenciar el efectivo físicamente disponible de los ingresos electrónicos y de los importes pendientes de acreditación.

No contabilizar todos los medios de pago como dinero físicamente disponible en caja.

## 10. Movimientos y trazabilidad

La sección actual permite consultar detalles de movimientos.

Ampliar su capacidad de consulta, documentación y exportación.

Cada movimiento deberá contener:

- Identificador único.
- Evento relacionado.
- Tipo de operación.
- Fecha y hora.
- Usuario responsable.
- Productos involucrados.
- Cantidades.
- Importes.
- Medio de pago.
- Estado anterior.
- Estado resultante.
- Referencia a la operación de origen.

Implementar filtros por fecha, usuario, producto, evento y tipo de movimiento.

Permitir exportar movimientos individuales o conjuntos de movimientos.

## 11. Generación de tickets y documentos PDF

Incorporar la posibilidad de generar un comprobante PDF asociado a cada venta.

El documento deberá conservar la identidad visual de la empresa organizadora.

### Información del comprobante

- Logotipo.
- Nombre comercial.
- Razón social, cuando corresponda.
- Dirección.
- Número de contacto.
- Identificador del comprobante.
- Nombre del evento.
- Fecha y hora.
- Productos vendidos.
- Cantidades.
- Precios unitarios.
- Importe total.
- Medio de pago.
- Operador responsable.
- Código QR de acceso al comprobante.

Durante las pruebas, los datos empresariales ficticios deberán estar identificados como datos de demostración.

No presentar estos documentos como comprobantes fiscales oficiales mientras no exista una integración fiscal válida.

### Funcionalidades

- Visualizar PDF.
- Descargar PDF.
- Imprimir ticket.
- Compartir enlace.
- Consultar comprobantes anteriores.
- Generar documentos en formatos adecuados para impresión convencional y térmica.

El QR deberá dirigir a una página segura de consulta del comprobante.

Proteger la información privada y utilizar identificadores que no permitan acceder arbitrariamente a comprobantes ajenos.

El documento generado deberá reflejar los datos históricos de la venta, incluso si posteriormente se modifica el precio o nombre de un producto.

## 12. Usuarios y permisos

La interfaz actual contiene opciones para autorizar usuarios mediante correo electrónico, evento y rol.

Verificar que estas funcionalidades estén correctamente implementadas.

Realizar pruebas con distintos perfiles:

- Administrador general.
- Organizador del evento.
- Supervisor.
- Operador de caja.
- Operador de inventario.
- Usuario de solo lectura.

Garantizar que los permisos se validen desde el backend y no únicamente ocultando opciones en la interfaz.

Un usuario de solo lectura no deberá poder modificar información mediante solicitudes directas a la API.

Verificar que ningún usuario pueda acceder a eventos para los que no esté autorizado.

## 13. Reportes y proveedores

Mantener estas secciones contempladas dentro de la arquitectura general.

Desarrollarlas progresivamente después de consolidar las prioridades anteriores.

Los reportes deberán permitir analizar ingresos, costos, rentabilidad, rendimiento de productos, medios de pago y movimientos de inventario.

El módulo de proveedores deberá permitir registrar información comercial, productos asociados, compras, costos, obligaciones y movimientos relacionados.

## 14. Sincronización multiusuario

Todos los dispositivos autorizados deberán trabajar sobre una fuente centralizada de información.

Ejemplo:

Un operador realiza una venta desde un teléfono.

El sistema deberá:

1. Validar la operación.
2. Registrar la venta.
3. Registrar el cobro según su modalidad.
4. Actualizar las existencias.
5. Generar los movimientos correspondientes.
6. Actualizar los indicadores económicos.
7. Reflejar los cambios en los demás dispositivos autorizados.

Contemplar operaciones simultáneas, conexiones interrumpidas, reintentos, duplicaciones y conflictos de stock.

No utilizar el almacenamiento local del navegador como fuente definitiva de información comercial.

## 15. Continuidad entre agentes de inteligencia artificial

El proyecto debe poder ser retomado por diferentes agentes sin reconstruir el contexto desde cero.

Crear y mantener los siguientes documentos:

### AGENTS.md

Directrices permanentes para cualquier agente que intervenga en el proyecto.

Debe incluir restricciones estéticas, principios de seguridad, arquitectura, convenciones y metodología de trabajo.

### PROJECT_STATE.md

Estado actual del proyecto:

- Última versión estable.
- Funcionalidades terminadas.
- Funcionalidades parciales.
- Errores conocidos.
- Servicios utilizados.
- Estructura de archivos.
- Estado del despliegue.
- Pruebas realizadas.
- Próxima tarea recomendada.

### CHANGELOG.md

Historial cronológico de modificaciones.

### ROADMAP.md

Hoja de ruta de funcionalidades pendientes, clasificadas por prioridad.

### README.md

Instrucciones para instalar, ejecutar, configurar, probar y desplegar More Price.

Mantener estos documentos actualizados junto con el código fuente.

Ningún avance relevante debe quedar exclusivamente almacenado en una conversación.

## 16. Metodología de trabajo con GitHub

Para cada conjunto de modificaciones:

1. Revisar la versión estable.
2. Crear una rama de trabajo.
3. Implementar cambios localizados.
4. Realizar pruebas.
5. Revisar posibles regresiones.
6. Registrar un commit descriptivo.
7. Publicar los avances en GitHub.
8. Actualizar la documentación.
9. Validar el despliegue de prueba.
10. Integrar los cambios en producción cuando cumplan los criterios de aceptación.

Cada agente deberá poder conocer qué se modificó, por qué se modificó y cómo restaurar una versión anterior.

No publicar código sin revisar su impacto sobre las funcionalidades existentes.

## 17. Orden estratégico de ejecución

### Fase 0 — Recuperación y preservación

- Identificar la versión más avanzada.
- Crear respaldos.
- Verificar funcionalidades.
- Congelar la referencia estética.

### Fase 1 — GitHub y accesibilidad

- Publicar el código fuente.
- Consolidar la documentación.
- Configurar el despliegue.
- Resolver el acceso desde dispositivos externos.
- Verificar autenticación y persistencia.
- Incorporar el acceso mediante QR.

### Fase 2 — Inventario

- Creación y modificación de productos.
- Fotografías.
- Búsquedas y filtros.
- Correcciones de stock.
- Importación y exportación.

### Fase 3 — Movimientos y documentación

- Trazabilidad ampliada.
- Exportaciones.
- Tickets PDF.
- Consulta mediante QR.

### Fase 4 — Medios de pago y caja

- Registro de pagos electrónicos.
- Integraciones reales cuando existan credenciales y servicios disponibles.
- Conciliación.
- Arqueos y cierres.

### Fase 5 — Consolidación

- Usuarios y permisos.
- Reportes.
- Proveedores.
- Pruebas multiusuario.
- Rendimiento.
- Seguridad.
- Estabilidad.

No avanzar sobre una fase comprometiendo la estabilidad de la anterior.

## 18. Restricciones generales

- No comenzar el proyecto nuevamente.
- No descartar funcionalidades existentes.
- No modificar la estética aprobada.
- No sustituir recursos gráficos originales.
- No eliminar datos históricos.
- No exponer credenciales.
- No introducir información simulada en producción.
- No realizar modificaciones destructivas sin autorización.
- No declarar funcional una característica que no haya sido verificada.
- No introducir dependencias innecesarias.
- No dejar avances sin documentar ni respaldar.

Si una funcionalidad requiere credenciales externas, continuar con las tareas independientes que puedan completarse y documentar claramente el bloqueo.

## 19. Informe de ejecución requerido

Al finalizar cada etapa, proporcionar un informe que contenga:

- Estado inicial encontrado.
- Modificaciones realizadas.
- Archivos creados y modificados.
- Funcionalidades verificadas.
- Pruebas ejecutadas.
- Errores corregidos.
- Limitaciones pendientes.
- Commits publicados.
- Enlace al repositorio.
- Enlace a la aplicación desplegada, cuando exista.
- Próximos pasos.

Diferenciar claramente entre funcionalidades implementadas, verificadas y pendientes.

## 20. Instrucción final

Utiliza tu capacidad de análisis técnico para recuperar el contexto de los últimos avances locales de More Price.

Tienes autorización para realizar las modificaciones necesarias dentro de esta directriz, preservando el diseño aprobado, la integridad de los datos y la arquitectura funcional existente.

Prioriza la consolidación del proyecto antes de incrementar su complejidad.

El objetivo inmediato no es incorporar la mayor cantidad posible de funcionalidades, sino establecer una infraestructura sólida que permita desarrollar cada una de ellas de manera organizada, segura y continua.

More Price debe dejar de depender de un ordenador, de una conversación o de un agente específico.

Debe convertirse en un producto accesible, persistente, versionado, colaborativo y preparado para evolucionar.
