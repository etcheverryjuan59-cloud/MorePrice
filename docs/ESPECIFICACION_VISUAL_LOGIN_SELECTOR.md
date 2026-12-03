# Especificación visual aprobada — inicio de sesión y selector de eventos

Estado: **Aprobada en diseño. No implementada.** Responsable de implementación: Codex (archivos de `public/`). Responsable de revisión visual: Claude y el titular.

Referencia: `docs/REVISION_DIRECTIVA_20261202.md` y `docs/TASK_BOARD.md` (fase 6).

## 1. Alcance

- Pantalla de inicio de sesión (`public/index.html`, `public/ui.css`).
- Selector de eventos (vista de eventos existente en `public/views.js`).
- Sin cambios en la lógica de autenticación, sesiones, permisos ni endpoints.

Fuera de alcance: PoolXParty (diseño congelado), los datos reales de Noche en la Rambla y PoolXParty, y cualquier endpoint nuevo.

## 2. Supuestos aprobados

1. **Color:** violeta como acento principal, según la directiva. Verde solo como estado "en curso" y en PoolXParty.
2. **Objeto tridimensional:** un conjunto de módulos conectados que representa eventos, datos y transacciones. El prototipo de cubo es provisorio.
3. **Imagen de evento ausente:** fondo neutro con ícono, sin imagen de relleno.

## 3. Inicio de sesión

### Composición

- Contenedor de dos columnas en escritorio (objeto a la izquierda, formulario a la derecha). En móvil, el formulario ocupa todo el ancho y el objeto queda arriba, con altura reducida.
- Fondo blanco o blanco cálido. Sin gradientes, sin sombras decorativas, sin desenfoques.
- Bordes de 0,5 px. Radio de 12 px en tarjetas y 8 px en controles.

### Objeto tridimensional

- Tecnología preferida: CSS 3D. Si los módulos conectados no son viables en CSS, usar SVG animado.
- Rotación continua de 360° en 24 s, lineal, con una inclinación fija de -18° en X.
- Carga independiente: el formulario debe ser usable antes de que el objeto termine de cargar. Si falla, la pantalla muestra solo el formulario.
- Con `prefers-reduced-motion: reduce`: el objeto queda fijo, con rotación de 30° en Y.
- Pausar la animación cuando la pestaña no está visible.

### Formulario

- Campos: correo electrónico y contraseña. Botón principal "Iniciar sesión". Enlace secundario "Olvidé mi contraseña" solo si la recuperación está disponible.
- Mostrar u ocultar contraseña con botón con `aria-label`.
- Validación en el cliente antes de enviar, y validación definitiva en el servidor.
- Errores debajo del campo, con texto en color de peligro. Mensajes en oración y en voseo rioplatense ("Revisá el correo").
- Estado de carga: el botón muestra indicador y queda deshabilitado solo mientras se procesa.
- Transiciones de 150 ms al enfocar campos. Sin animación en el envío.

### Accesibilidad

- Un `<h1>` con el nombre de la marca y un texto de ayuda con `aria-describedby` en cada campo.
- Contraste de texto de al menos 4,5:1.
- Foco visible en todos los controles.
- El objeto decorativo tiene `aria-hidden="true"`.

## 4. Selector de eventos

### Tarjetas

- Cada tarjeta muestra: imagen o fondo neutro, nombre, fecha, lugar y estado.
- Si la fecha no está definida, mostrar "Fecha por definir". **Nunca** mostrar una fecha por defecto ni la fecha de carga del registro.
- Estados: **En curso** (verde, `--bg-success`), **Programado** (violeta, `--bg-accent`), **Finalizado** (gris, `--bg-neutral`).
- El evento seleccionado tiene borde de 2 px en `--border-accent`.
- Grilla con `repeat(auto-fit, minmax(200px, 1fr))`, separación de 12 px.

### Interacción

- Toda la tarjeta es un botón con `aria-pressed` y foco visible.
- Al seleccionar, transición de 200 ms hacia el panel del evento. El panel se carga con los datos reales del evento, sin cambiar sus valores.
- Hover: elevación visual solo con borde (sin sombra).

### Encabezado

- Título "Mis eventos" y una ayuda breve: "Seleccioná un evento para ingresar".

## 5. Movimiento

| Elemento | Duración | Curva |
|---|---|---|
| Microinteracciones (hover, foco) | 100–200 ms | ease-out |
| Transición entre pantallas | 200–300 ms | ease-out |
| Objeto tridimensional | 24 s por vuelta | lineal, continua |

- Solo se animan `transform` y `opacity`.
- Con `prefers-reduced-motion: reduce`, desactivar todas las animaciones decorativas. Las transiciones funcionales quedan en 0 ms.

## 6. Móvil

- Ancho mínimo de 320 px.
- Objeto con altura máxima de 160 px.
- Tarjetas de eventos en una columna en pantallas menores a 480 px.
- Objetivos táctiles de al menos 44 px.

## 7. Criterios de aceptación

- El inicio de sesión funciona igual que antes en el flujo de autenticación (mismo endpoint, mismos errores, misma sesión).
- El formulario es usable sin JavaScript de la animación y sin que el objeto cargue.
- Con movimiento reducido, no hay ninguna animación decorativa.
- Ninguna tarjeta muestra una fecha que no fue definida por el organizador.
- PoolXParty y los datos reales de Noche en la Rambla no cambian.
- Pruebas de navegador en escritorio, tableta y móvil, con capturas guardadas en `docs/evidencia/`.
- Verificación de rendimiento: tiempo de ingreso antes y después del cambio.

## 8. Entregables para Codex

1. Implementación en `public/index.html` y `public/ui.css`, sin tocar la lógica de autenticación.
2. Ajuste de las tarjetas de eventos en `public/views.js`, con el estado y la regla de fecha de la sección 4.
3. Pruebas de navegador (escritorio, tableta y móvil) con evidencia en `docs/evidencia/`.
4. Actualización de `docs/HANDOFF.md` con el resultado, marcando cada punto como verificado o pendiente.

## 9. Pendiente

- Versión final del objeto tridimensional con módulos conectados: Claude propone, el titular aprueba.
- Confirmar si la recuperación de contraseña está disponible en el sistema actual.
