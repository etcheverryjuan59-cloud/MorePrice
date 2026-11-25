# MORE PRICE — MEMORIA MAESTRA

**Versión:** 0.3  
**Fecha de actualización:** 17 de noviembre de 2026  
**Estado:** definición de visión, requisitos y modelo lógico aprobados; implementación técnica no confirmada  
**Propósito del documento:** conservar las decisiones, requisitos, avances y aprendizajes confirmados del proyecto sin alterar la información de origen.

> **Regla central:** MORE PRICE debe permitir conocer el estado actual de cualquier recurso y reconstruir cómo se llegó a él mediante movimientos históricos trazables. Cada operación debe tener una causa, un responsable, una fecha y una relación verificable con sus efectos.

## 1. Identidad y visión

MORE PRICE es una plataforma integral para administrar eventos que impliquen inversión, recursos, operaciones y resultados esperados: bailes, bodas, fiestas, festivales, eventos privados o empresariales y otros formatos.

El sistema busca reunir en un entorno unificado ventas, cobros, inventario, proveedores, costos, inversiones, movimientos de mercadería, usuarios, permisos, resultados y consultas en tiempo real. Su diseño debe ser intuitivo, visualmente profesional, confiable y cómodo tanto en PC como en dispositivos táctiles.

La transparencia y la trazabilidad son características fundamentales, no complementos posteriores.

## 2. Objetivos confirmados

- Gestionar uno o más eventos con información separada por evento.
- Crear y consultar productos, existencias, proveedores, precios y costos.
- Registrar compras, ingresos, egresos, ajustes y movimientos de mercadería.
- Vender productos, especialmente tragos o bebidas, mediante una interfaz rápida y táctil.
- Registrar cobros en efectivo, débito, crédito y QR, diferenciando la venta del cobro y de su eventual liquidación.
- Registrar inversiones, gastos, movimientos de efectivo y resultados.
- Ofrecer información actualizada a usuarios simultáneos según sus permisos.
- Comenzar con un administrador principal que cree usuarios; permitir roles de operador y solo lectura.
- Importar información desde archivos, validarla y exportar reportes y movimientos.
- Mantener persistencia real, autenticación, controles de seguridad e historial de acciones.
- Relacionar cada operación con sus consecuencias: por ejemplo, una venta confirmada registra la venta, su movimiento de stock y el cobro correspondiente.

## 3. Principio arquitectónico esencial: estado actual + historial trazable

**Decisión de diseño prioritaria:** el sistema debe manejar por separado:

1. **Historial de movimientos:** registro cronológico, duradero y auditable de lo sucedido (fuente de trazabilidad).
2. **Estado actual:** existencias, saldos y acumulados calculados a partir de movimientos válidos, o proyecciones/materializaciones sincronizadas con esos movimientos para consultar rápidamente.

El estado actual no debe ser un número aislado que se sobreescribe sin explicación. Cada variación debe poder explicarse con movimientos concretos.

### 3.1. Qué registrar en cada movimiento

Según el tipo de operación, conservar como mínimo:

- Identificador único del movimiento.
- Evento y recurso afectados (producto, caja, cuenta, proveedor, etc.).
- Tipo de movimiento (ingreso, venta, ajuste, devolución, transferencia, cobro, gasto, anulación, etc.).
- Cantidad o importe, unidad y moneda según corresponda.
- Fecha y hora de registro; fecha efectiva si es distinta.
- Usuario responsable y origen de la operación (interfaz, importación, integración, etc.).
- Referencia a la operación que lo generó (venta, compra, ajuste, importación, etc.).
- **Estado anterior y estado posterior**, cuando sean aplicables y verificables.
- Referencia o secuencia que permita identificar el movimiento anterior relevante del mismo recurso y reconstruir su orden histórico.
- Motivo, observaciones y referencia documental cuando corresponda.
- Estado de la operación y, si se revierte, referencia a la reversión.

**Aclaración técnica:** relacionar movimientos mediante identificadores, secuencias o referencias no exige usar una blockchain. El mecanismo específico deberá definirse durante el diseño técnico.

### 3.2. Ejemplo verificable de inventario

| Registro | Operación | Variación | Stock anterior | Stock posterior |
|---|---|---:|---:|---:|
| M-001 | Carga inicial | +100 | 0 | 100 |
| M-002 | Venta V-001 | -3 | 100 | 97 |
| M-003 | Reposición C-001 | +20 | 97 | 117 |
| M-004 | Ajuste justificado | -2 | 117 | 115 |

**Stock actual: 115 unidades.** Ese valor debe poder reconciliarse con el historial (100 - 3 + 20 - 2 = 115). Desde el estado actual debe poder abrirse el detalle de las operaciones que lo explican; desde cada operación debe poder identificarse qué cambió y cuál era el estado previo.

### 3.3. Reglas de integridad

- No borrar silenciosamente movimientos históricos: usar anulaciones, reversos o movimientos compensatorios con motivo y responsable.
- No permitir que una venta confirmada descuente stock sin registrar el movimiento correspondiente, ni viceversa.
- Aplicar transacciones atómicas para cambios que deban ejecutarse juntos.
- Prevenir ventas o cobros duplicados mediante identificadores únicos e idempotencia.
- Resolver operaciones simultáneas sin generar saldos inconsistentes.
- Registrar quién hizo qué y cuándo; restringir modificaciones según permisos.
- Poder reconstruir un saldo o existencia a una fecha determinada y comparar el resultado con el estado actual.
- Prever diferencias entre hora del evento, hora de registro y operaciones registradas tardíamente.
- Mantener mecanismos de respaldo, recuperación y conciliación.

### 3.4. Aplicación del principio a otros módulos

- **Inventario:** movimientos de entrada, salida, ajuste, transferencia, consumo o devolución.
- **Efectivo:** aperturas, cobros, gastos, retiros, ingresos, cierres y diferencias de caja.
- **Débito/crédito/QR:** venta, intento de cobro, confirmación, devolución, comisión y liquidación, cuando aplique.
- **Costos e inversión:** desembolsos y cambios valorados con sus documentos de origen.
- **Usuarios:** auditoría de acciones administrativas y modificaciones de permisos.

**Importante:** no confundir movimientos de dinero con ingresos devengados, ventas cobradas o rentabilidad. Deben ser conceptos vinculados pero distinguibles.

## 4. Modelo operativo por evento

Cada evento constituye una unidad de gestión con identidad, fechas, usuarios autorizados, recursos, movimientos, costos, ventas, cobros y reportes propios. Las reglas para inventario compartido entre eventos, transferencias y consolidación global quedan pendientes de definición.

### 4.1. Circuito inicial que debe funcionar

1. Crear un evento.
2. Registrar productos, proveedores, costos, precios y stock inicial.
3. Registrar inversión inicial y movimientos de abastecimiento.
4. Ingresar con un usuario autorizado y realizar una venta desde una interfaz táctil.
5. Seleccionar o registrar el medio de cobro.
6. Confirmar la operación de manera consistente: venta + efectos sobre stock + movimientos relacionados.
7. Actualizar los acumulados visibles para los usuarios autorizados.
8. Consultar el estado actual y navegar hacia cada movimiento que lo originó.
9. Exportar ventas, inventario, movimientos y resultados del evento.

### 4.2. Productos compuestos

Una bebida preparada puede consumir varios ingredientes. Se debe estudiar cómo definir recetas, cantidades y unidades para descontar los componentes correctos. Es un requerimiento identificado, aún no una funcionalidad implementada.

## 5. Ventas y experiencia de uso

La interfaz de ventas debe priorizar velocidad, claridad y uso táctil: productos reconocibles, cantidades fáciles de ajustar, importe visible, medio de pago, confirmación clara y respuesta inmediata. Toda operación debe tener un identificador rastreable.

Para la primera demostración, se busca vender dos bebidas y mostrar cómo se actualizan stock, cobros y paneles sin perder el historial de movimientos.

## 6. Proveedores, compras y valoración

Se deben registrar proveedores y asociarlos a productos, compras y costos. Un mismo producto puede tener distintos costos según proveedor. El usuario necesita consultar esos valores y, cuando corresponda, disponer de una valoración unificada. El método concreto (último costo, promedio ponderado, FIFO u otro) **no está decidido** y no debe suponerse.

## 7. Finanzas y resultados

Contemplar efectivo, débito, crédito y QR; registrar importes, estados, usuario, evento y referencias. Separar venta, autorización de pago, cobro, ingreso a caja/banco, gastos, comisiones y devoluciones según corresponda. Los tableros deben mostrar acumulados e indicadores útiles sin presentar automáticamente las ventas como ganancias.

## 8. Usuarios y seguridad

**Confirmado:** primera etapa con administrador principal que crea usuarios; posibilidad de perfiles de consulta sin capacidad de modificar.

**Modelo preliminar de roles:**

| Rol | Permiso orientativo |
|---|---|
| Administrador | Configurar el evento, usuarios y permisos |
| Operador | Registrar operaciones autorizadas |
| Consulta | Ver información permitida, sin modificarla |

Los controles deben aplicarse en el servidor y no depender exclusivamente de la interfaz. Incorporar autenticación segura, protección de secretos, validaciones, registros de auditoría, copias de seguridad y restauración comprobable.

## 9. Actualización en tiempo real y concurrencia

Distintos usuarios deben poder consultar ventas, stock, saldos y acumulados vigentes. Las actualizaciones en tiempo real no sustituyen las garantías de integridad de la base de datos. Se deben evitar condiciones de carrera, sobreventa y duplicaciones en operaciones simultáneas. El modo de funcionamiento ante pérdida de conectividad queda pendiente.

## 10. Importación, exportación y auditoría

- **Importar:** productos, proveedores, precios, costos, existencias y otras entidades compatibles; validar formato, campos obligatorios, duplicados y errores antes de aplicar cambios.
- **Exportar:** ventas, cobros, movimientos, inventario, inversiones, gastos, resultados y auditoría autorizada, con filtros por evento y período.
- Una importación que cambie existencias o valores debe generar movimientos trazables en lugar de sobrescribirlos silenciosamente.
- Mantener registros del archivo importado, responsable, fecha, validaciones y resultado de ejecución.

Los formatos concretos (CSV, XLSX, PDF, etc.) quedan pendientes de elección.

## 11. Primer objetivo: prototipo demostrable (MVP)

**Meta inmediata:** demostrar una plataforma atractiva y operativa con login, administrador, usuarios básicos, evento, productos, proveedores, stock, ventas táctiles, cobros, persistencia, historial trazable, panel y exportación. La importación básica también forma parte del alcance deseado.

**Criterios de aceptación propuestos:**

1. Iniciar sesión con credenciales válidas y rechazar accesos no autorizados.
2. Crear un evento, productos y carga inicial de existencias.
3. Vender un producto y ver el descuento correcto en inventario.
4. Abrir el movimiento de esa venta y consultar cantidad, usuario, momento, causa, estado anterior y posterior.
5. Realizar una reposición y reconstruir la evolución completa de existencias.
6. Mostrar el nuevo estado a otro usuario autorizado.
7. Impedir que un perfil de solo lectura altere información.
8. Exportar datos consistentes con los movimientos.
9. Validar una importación antes de incorporarla y conservar su trazabilidad.
10. Confirmar que la información persiste después de cerrar sesión y volver a ingresar.

La implementación y las pruebas de estos criterios **todavía no están confirmadas**.

## 12. Arquitectura: modelo lógico aprobado y decisiones tecnológicas pendientes

### 12.1. Modelo lógico aprobado v0.1

**Decisión confirmada:** MORE PRICE utilizará una entidad conceptual `OPERACION` como nexo común de las acciones relevantes del sistema. Una operación permite relacionar una acción de negocio con todos sus efectos trazables sin confundirlos entre sí.

Entidades lógicas iniciales aprobadas:

- `OPERACION`: origen común de una acción; relaciona evento, tipo, estado, usuario, origen, fechas, motivo, reversión cuando corresponda e identificador de idempotencia.
- `EVENTO`: unidad de gestión a la que pertenecen operaciones, usuarios autorizados, ventas, movimientos y resultados.
- `USUARIO` y `USUARIO_EVENTO`: identidad y permisos del usuario dentro de cada evento.
- `PRODUCTO` y `PRODUCTO_EVENTO`: identidad del producto y condiciones particulares del producto dentro de un evento, como precio de venta y estado.
- `PROVEEDOR`: entidad asociable a productos, compras y costos; su modelo detallado continúa pendiente.
- `VENTA` y `VENTA_ITEM`: cabecera de la venta y productos/cantidades/precios que la componen.
- `COBRO`: registro separado de la venta; una venta puede tener uno o varios cobros y cada cobro mantiene método, importe, moneda, estado y referencias correspondientes.
- `MOVIMIENTO_INVENTARIO`: registra cada variación de existencias con estado anterior, estado posterior, causa, usuario, fechas, operación de origen y vínculo u orden respecto del movimiento anterior relevante.
- `ESTADO_INVENTARIO`: proyección/materialización para consultar rápidamente la existencia vigente; debe apuntar al último movimiento relevante y ser reconciliable con el historial.
- `CAJA` / cuenta operativa: recurso financiero sobre el que se registran entradas, salidas y saldos; el modelo detallado de cuentas continúa pendiente.
- `MOVIMIENTO_FINANCIERO`: registra variaciones monetarias con saldo anterior, saldo posterior, moneda, causa, usuario, fechas y operación de origen.

Relación conceptual aprobada para una venta:

```text
OPERACION
   │
   ├── VENTA
   │    └── VENTA_ITEM
   │
   ├── MOVIMIENTO_INVENTARIO
   │    └── ESTADO_INVENTARIO
   │
   ├── COBRO
   │
   └── MOVIMIENTO_FINANCIERO
        └── ESTADO FINANCIERO / SALDO CONSULTABLE
```

Reglas confirmadas del modelo:

1. `OPERACION` funciona como nexo común y permite navegar desde la acción hacia sus efectos y desde un movimiento hacia la acción que lo originó.
2. Venta y cobro son conceptos separados. Una venta puede admitir uno o varios cobros.
3. El estado actual se mantiene separado del historial; los estados materializados sirven para consulta rápida, pero deben ser verificables y reconciliables con los movimientos históricos.
4. Las operaciones cuyos efectos deban ocurrir juntos se implementarán de forma atómica: no debe quedar una venta confirmada con efectos parciales o inconsistentes.
5. Las correcciones no modificarán silenciosamente movimientos históricos confirmados. Se realizarán mediante una nueva operación vinculada, reverso o movimiento compensatorio, según corresponda.
6. Los registros deberán conservar usuario, evento, causa, fechas y relaciones suficientes para reconstruir el orden y los efectos de la operación.
7. La definición aprobada es **lógica**, no una selección de tecnología ni un esquema físico definitivo de base de datos.

### 12.2. Decisiones tecnológicas pendientes

No se han confirmado lenguaje, frontend, backend, base de datos, alojamiento, autenticación o plataforma de pagos. La elección deberá favorecer integridad transaccional, seguridad, facilidad de mantenimiento, costos razonables, actualización multiusuario y crecimiento gradual. No trasladar decisiones técnicas de otros proyectos a MORE PRICE sin validación.

## 13. Estado actual

**Confirmado:** nombre MORE PRICE, visión de gestión integral de eventos, módulos requeridos, prioridad de un primer resultado funcional, principio de combinar estado actual con historial de movimientos verificable y **modelo lógico v0.1 aprobado**, con `OPERACION` como nexo común entre ventas, cobros y sus movimientos de inventario y financieros.

**No confirmado:** código existente, tecnología seleccionada, esquema físico de base de datos, interfaz construida, despliegue, módulos implementados, integraciones, pruebas y datos reales disponibles.

## 14. Pendientes de definición

- Reglas para varios eventos simultáneos y recursos compartidos.
- Esquema físico de base de datos, tipos, restricciones, índices y estrategia concreta de transacciones/concurrencia.
- Implementación concreta de secuencias, bloqueos o referencias para ordenar movimientos concurrentes por recurso.
- Modelo detallado de proveedores, compras y cuentas financieras.
- Valuación de stock por proveedor.
- Recetas y consumo de ingredientes.
- Reglas detalladas para devoluciones, anulaciones, reversos y correcciones.
- Conciliaciones de pagos y cierre de caja.
- Control de stock negativo o reservas.
- Política de trabajo sin conexión.
- Reportes de rentabilidad e inversión.
- Venta de entradas, emisión/validación de QR y mapas de eventos como posibles ampliaciones, no alcance confirmado del MVP.

## 15. Historial de decisiones

| Versión | Fecha | Decisión / cambio | Estado |
|---|---|---|---|
| 0.1 | 2026-11-17 | Definición inicial de MORE PRICE y sus necesidades | Documentada |
| 0.2 | 2026-11-17 | Separar estado actual e historial de movimientos; reconstrucción de saldos y trazabilidad entre operaciones | Principio aprobado para orientar el diseño |
| 0.3 | 2026-11-17 | Aprobación del modelo lógico v0.1: `OPERACION` como nexo común; separación de venta/cobro; movimientos y estados de inventario/finanzas; atomicidad; múltiples cobros; correcciones mediante operaciones vinculadas | Diseño lógico aprobado; implementación pendiente |

## 16. Aprendizajes

Aún no se han documentado pruebas o soluciones técnicas verificadas. Registrar aquí, progresivamente, problemas resueltos y métodos reutilizables, con evidencia cuando exista.

## 17. Protocolo para el agente y mantenimiento de este documento

1. Al comenzar una sesión, consultar esta memoria cuando sea accesible y contrastarla con fuentes originales y decisiones recientes.
2. Diferenciar siempre **confirmado**, **propuesto**, **pendiente** e **implementado y probado**.
3. No inventar avances ni afirmar haber leído archivos que no estén disponibles.
4. Mantener el texto original de los datos críticos (códigos, importes, fórmulas, rutas, nombres, configuraciones).
5. Proponer actualizaciones después de decisiones, cambios técnicos o hitos relevantes; explicar qué se agregará o corregirá.
6. No modificar este archivo ni otros recursos sin autorización explícita y herramientas apropiadas; nunca afirmar una actualización no realizada.
7. Mantener historial de versiones y señalar contradicciones en vez de sobrescribirlas sin aviso.
8. Cuando se implemente un módulo, comprobar que sus efectos puedan rastrearse desde el estado actual hasta la operación original y viceversa.
9. Evitar incorporar conversaciones enteras: condensar fielmente las decisiones y conservar referencias de origen.
10. Priorizar una demostración integrada, segura y verificable por encima de sumar funciones aisladas.

---

**Lema operativo:** *Cada operación deja una huella; cada saldo tiene una explicación; cada decisión se apoya en información verificable.*
