# Revisión de la directiva del 2 de diciembre de 2026

Responsable de la revisión: Claude. Estado: **Revisado estáticamente**. Sin ejecución visual: Claude no puede abrir la interfaz del titular.

## 1. Estado del documento recibido

El documento recibido se corta en la sección 8, en medio de la frase sobre la fecha del 25 de noviembre. Las secciones 1 a 7 se revisaron completas. La sección 8 y las siguientes no pueden evaluarse hasta recibir el texto completo.

## 2. Fechas: hallazgo y causa probable

**Síntoma reportado:** la plataforma muestra fechas vinculadas al 25 de noviembre.

**Causa probable (revisión estática):**
- `backend/seed-demo.mjs` y `backend/seed-acceptance.mjs` crean el evento "Noche en la Rambla" con `starts_at = now()`.
- Por eso la fecha del evento es el momento de la carga de datos, no una fecha elegida por el organizador.
- La interfaz (`public/views.js`, `public/pool.js`) formatea esa fecha con la zona `America/Montevideo`, así que muestra el día de la carga.

**Qué no se verificó:** la base de datos del titular. No puedo confirmar desde aquí que el evento real tenga esa fecha.

**Propuesta:**
1. No cambiar los datos reales de "Noche en la Rambla" ni de PoolXParty sin aprobación explícita del titular.
2. Separar la fecha de carga (`created_at`) de la fecha del evento. La fecha del evento debe ser un dato que el organizador define, no un valor por defecto.
3. Agregar la fecha del evento como campo editable, mediante una migración nueva. Requiere aprobación.
4. Mientras no exista esa fecha, la interfaz debe mostrar "Fecha no definida" en lugar de un día.
5. Pruebas: formato de fecha en la zona de Montevideo, y evento sin fecha definida.

## 3. Bloque A: diseño y experiencia

Este bloque corresponde a Claude según la distribución de responsabilidades, pero requiere verificación visual que no puedo hacer desde aquí. Propongo:

- Implementar primero las animaciones con CSS (transformaciones y opacidad), que son las de menor costo.
- Respetar `prefers-reduced-motion` en todas las animaciones, desde la primera entrega.
- Mantener el diseño aprobado de PoolXParty: banner, paleta, tipografía, iconografía y distribución de los paneles.
- No reemplazar datos reales por motivos estéticos.
- Entregar cada animación con una medición de rendimiento antes y después.
- Empezar por la pantalla de inicio de sesión. Su escena tridimensional debe cargarse en forma independiente y nunca bloquear el ingreso.

## 4. Estado de los PR relacionados

Cadena pendiente de integración: #7 (Codex), #9, #10, #11, #12 y #13. Ninguno fue verificado todavía con PostgreSQL 18 del titular.

## 5. Próximos pasos propuestos

1. Recibir la sección 8 completa de la directiva.
2. Confirmar la hipótesis de la fecha con el titular: qué ve en el evento y de dónde sale.
3. Aprobar o rechazar la migración de fecha de evento.
4. Preparar la especificación visual del inicio de sesión y del selector de eventos para revisión del titular, antes de implementar.
