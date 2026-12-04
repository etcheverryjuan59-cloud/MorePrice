# Auditoría de componentes · More Price

## 1. Diagnóstico

La tarea más costosa para el operador es averiguar qué ocurrió con el archivo o con un cobro. En el caso original de productos, ocho filas tenían valores y 991 estaban vacías. La previsualización rechazó 999 y expuso códigos internos. En la caja, un cobro con respuesta perdida comparte espacio con el botón habitual de venta. En el selector, una fecha de carga puede parecer una fecha del evento. Estos hallazgos proceden del tablero P0 y de la interfaz de la rama de trabajo.

## 2. Especificación por componente

| Componente | Intervención | Comprobación |
|---|---|---|
| Acción principal | Nombrar la operación: reponer unidades, cobrar un importe en efectivo o consultar el cobro pendiente. | El texto indica el efecto antes de pulsar. La recuperación reutiliza la clave de la operación. |
| Tarjeta de evento | Nombre, estado, fecha de organizador y lugar. Reservar un fondo neutro con icono si falta imagen. | Acceso por teclado; una fecha sin procedencia aparece como «Fecha por definir». |
| Tabla de importación | Conteos y causas agrupadas primero. Detalle de fila, SKU y cantidad leída al desplegar. | Revisar columnas conserva las selecciones; un cambio invalida la vista previa anterior. Las filas vacías siguen participando en el resultado del servidor. |
| Formulario | Mostrar hasta tres valores por columna elegida; advertir si el precio parece una columna Sí/No. | El operador puede corregir la selección antes de enviar. El servidor conserva la validación definitiva. |
| Navegación y filtros | Desde Venta rápida, abrir el historial en Movimientos con filtro ventas. Desde el detalle de operación consultar cobro, movimientos de caja y stock disponibles. | Volver desde el detalle conserva el listado. Un período sin operaciones ofrece ampliar al evento completo. |

## 3. Estados críticos

- **Vacío:** «Todavía no hay ventas en este evento». Con filtro de hoy, «No hay ventas para este período». Con cero ingresos válidos, «No hay ingresos listos para confirmar» y «Revisar columnas».
- **Carga:** en la primera apertura, un marcador visual estático con movimiento reducido. En reposición, «Leyendo [archivo]…» y «Validando filas…». En caja, «Confirmando cobro…» mientras la solicitud está en curso.
- **Validación:** debajo de la columna de precio, mostrar la muestra y «Elegí la columna que contiene el importe». Al exceder el límite XLSX, indicar dimensiones de la hoja y cómo reintentar. En login, conservar el correo y presentar el error junto al formulario.
- **Recuperación y éxito:** ante falta de confirmación, «Consultar cobro» conserva el pedido. Tras el éxito, «Venta confirmada» y «Nueva venta». La reposición expone cantidades anterior y posterior cuando las devuelve el servidor.

## 4. Tres mejoras de mayor impacto por esfuerzo

1. **«Reponer stock desde archivo»** aclara que la operación suma unidades a artículos del evento.
2. **Muestras debajo de cada columna** permiten descubrir un precio mal asignado antes de generar cientos de rechazos.
3. **Cobro con importe y estado** distingue el primer intento de la consulta de una operación pendiente.

Para evaluar impacto en uso real: observar cuántas vistas previas necesitan remapeo y cuántos cobros pendientes se recuperan hasta obtener un único movimiento. No se midió conversión comercial. La publicación del historial paginado completo, tickets descargables y filtros avanzados sigue en las fases POS del tablero.
