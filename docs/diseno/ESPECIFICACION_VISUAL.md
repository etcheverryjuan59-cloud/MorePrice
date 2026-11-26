# PoolXParty — Especificación de reproducción visual de alta fidelidad

**Destinatario:** agente de desarrollo (Codex u otro agente con acceso al repositorio).  
**Referencia normativa:** `assets/referencia/pantalla-original.png`, captura de 1672 × 941 px, proporcionada por el usuario.  
**Prioridad:** reproducir la interfaz original, no crear una interpretación inspirada en ella. Esta especificación sustituye los colores, recursos, ejemplos gráficos y tipografía aproximados de cualquier propuesta anterior cuando contradigan la captura.

## 1. Mandato y alcance

El objetivo es conseguir una correspondencia visual tan próxima a la captura como permita el material original, conservando el software operativo. Se exige la misma composición, la misma ambientación, los mismos tragos, logotipos, luces, proporciones, jerarquía y tratamiento cromático. No reemplazar los recursos extraídos por fotos de stock, iconos genéricos, ilustraciones SVG de vasos, fondos generados aleatoriamente, emojis o representaciones textuales de marcas. El prototipo de la respuesta anterior era una explicación, no la fuente de diseño.

No confundir fidelidad visual con una captura interactiva falsa. Los nombres, importes, existencias, fechas, gráficos, estado del evento, alertas, historial y pedidos son componentes dinámicos. El fondo y las imágenes decorativas son recursos gráficos. La única referencia definitiva es el PNG original de este paquete. Si una descripción contradice el PNG, comparar contra el PNG y documentar la diferencia.

**Limitación material:** la captura es una imagen rasterizada, no un archivo de diseño por capas. Los recortes proporcionados conservan píxeles originales, pero no existe una fuente vectorial, una fotografía limpia de tamaño superior, una capa independiente de todo el fondo ni metadatos que identifiquen la fuente tipográfica. Por tanto, es posible reproducir exactamente los recursos recortados en su región original, pero no garantizar identidad píxel a píxel en textos dinámicos, fondos parcialmente ocultos ni otros tamaños. No afirmar que se recuperaron capas originales. No recrear toda la pantalla como una imagen de fondo para ocultar estas limitaciones.

## 2. Archivos y uso

- `assets/referencia/pantalla-original.png`: original completo sin modificación. Usar para comparación visual y nunca como interfaz operativa.
- `assets/referencia/sidebar-completo.png`: panel izquierdo original con todos sus textos; únicamente patrón de comparación.
- `assets/referencia/banner-completo.png`: banner original completo con marca, fecha, ubicación y estado incrustados. Referencia, no componente de datos dinámicos.
- `assets/branding/banner-superior.png`: recorte original de la parte superior del banner, con la marca y gran parte del público; excluye los metadatos inferiores. Es la mejor base de composición disponible sin inventar arte.
- `assets/branding/sidebar-publico.png`: escena original del público de la barra lateral, recortada sin menú. Conservar sin alterar color, composición o escala relativa.
- `assets/branding/sidebar-logo.png` y `banner-logo.png`: logotipos con eslogan y su fondo original; usar solamente donde encajen, no duplicar el logotipo del banner superior.
- `assets/productos/*.png`: seis recortes originales de tragos con su iluminación, sin precios, títulos ni botones. Usar en el catálogo real.
- `assets/alertas/*.png`: tres miniaturas originales, con su encuadre específico.
- `assets/pagos/*.png`: cuatro botones de pago recortados con sus marcas, fondos y contornos exactos. Pueden ser imágenes internas de botones HTML accesibles, no sustituyen la lógica de pagos.
- `assets/referencia/tarjeta-*.png`: tarjetas de producto completas, con datos de ejemplo incrustados; solo referencia comparativa.
- `assets/manifest.json`: coordenadas y dimensiones exactas de extracción. Coordenadas desde esquina superior izquierda, intervalo derecho/inferior excluido.
- `tokens-referencia.css`: valores iniciales derivados de muestras y propuestas de composición; adaptar al sistema de estilos existente.

Los recortes son PNG nativos, no ilustraciones regeneradas. No ampliar por IA, no aplicar filtros de saturación ni reemplazarlos sin autorización. Las imágenes de los vasos tienen su fondo luminoso incorporado; no son transparencias de vasos aislados. Para la resolución objetivo mantener su tamaño próximo al original. No se distribuyen archivos de fuentes.

## 3. Retícula y geometría de referencia

Viewport objetivo: 1672 × 941 CSS px a zoom 100 %, DPR 1 para pruebas comparables. La captura no incluye barra del navegador. Coordenadas de elementos siguientes estimadas visualmente en píxeles originales (tolerancia inicial 2–5 px); las coordenadas de recortes sí son exactas y están en el manifiesto.

| Región | x inicial | y inicial | ancho | alto |
|---|---:|---:|---:|---:|
| Sidebar | 0 | 0 | 264 | 941 |
| Centro | 264 | 0 | 988 | 941 |
| POS | 1252 | 0 | 420 | 941 |
| Topbar central | 264 | 0 | 988 | 58 |
| Banner central | 264 | 58 | 988 | 157 |
| KPI Ventas | 289 | 219 | 241 | 133 |
| KPI Cobros | 544 | 219 | 423 | 133 |
| KPI Saldo de caja | 983 | 219 | 255 | 133 |
| Ventas del evento | 289 | 370 | 592 | 235 |
| Requiere atención | 896 | 370 | 342 | 235 |
| Ventas por producto | 289 | 623 | 491 | 263 |
| Últimos movimientos | 797 | 623 | 441 | 263 |
| POS encabezado | 1273 | 30 | 386 | 68 |
| Buscador / escáner | 1273 | 111 | 386 | 41 |
| Catálogo | 1273 | 165 | 387 | 414 |
| Pedido actual | 1273 | 589 | 387 | 293 |
| Cobrar en efectivo | 1287 | 740 | 359 | 48 |
| Pagos electrónicos | 1286 | 804 | 365 | 50 |

Distribución horizontal: 15,79 % / 59,09 % / 25,12 %. Evitar que el centro se divida en columnas simétricas donde la imagen no lo hace. KPI: 26 % / 45 % / 27 % aproximadamente, descontando huecos. Segunda fila: gráfica ~63 %, alertas ~36 %. Tercera fila: gráfica ~53 %, movimientos ~47 %. Los márgenes centrales son aproximadamente 25 px a izquierda, 14 px a derecha; separación entre módulos 14–16 px y filas 17–18 px. El POS tiene margen izquierdo de 21 px y derecho de 12 px. No añadir un encabezado global encima de los tres paneles. El fondo continúa hasta el borde inferior.

CSS Grid para la estructura global (264px minmax(0, 1fr) 420px a 1672px); grids independientes para cada fila. No usar `transform: scale()` sobre el producto final, ni coordenadas absolutas para todos los elementos. Coordenadas solo para calibración y comparación. Usar scroll por panel cuando haga falta, mantener el cobro visible, evitar scroll horizontal. El modo escritorio completo es el primer objetivo; en resoluciones pequeñas colapsar la navegación o el POS según la funcionalidad existente, sin comprimir toda la captura. Validar escritorio 1672×941, 1440×900 y 1366×768, más tablet/móvil; las vistas pequeñas no tienen referencia exacta y son decisiones adaptativas.

## 4. Colorimetría real: corregir el verde y el violeta

Se leyeron valores RGB directamente del PNG original (sin conversión a una paleta genérica). Las coordenadas son reproducibles con cualquier lector de píxeles. Los colores locales varían debido a degradados, iluminación y antialiasing. **No hay un único verde corporativo para todos los elementos.**

| Región | Coordenada x,y | RGB HEX exacto |
|---|---|---|
| Negro base central | 265,900 | `#000000` |
| Fondo centro inferior | 700,900 | `#010204` |
| Fondo POS | 1258,890 | `#020307` |
| Fondo tarjeta oscura | 400,372 | `#090E12` |
| Fondo tarjeta gráfica | 470,410 | `#05090D` |
| Fondo tarjeta movimientos | 1000,625 | `#151821` |
| Contorno superior de tarjeta | 500,370 | `#393B43` |
| Sidebar oscuro superior | 7,30 | `#12011B` |
| Sidebar mitad | 7,350 | `#15001F` |
| Sidebar inferior violeta | 8,915 | `#220132` |
| Cobrar: brillo superior | 1500,742 | `#1EF7A5` |
| Cobrar: verde menta | 1500,750 | `#0CF897` |
| Cobrar: verde medio | 1500,760 | `#00E680` |
| Cobrar: verde inferior | 1500,771 | `#00D366` |
| Botón circular + | 1433,274 | `#00FF9D` |
| Botón circular + inferior | 1433,281 | `#00ED81` |
| Área gráfica junto al pico | 550,474 | `#00C168` |
| Punto seleccionado, centro claro | 541,461 | `#FEFDFC` |
| Halo de punto | 535,460 | `#14CF7E` |
| Indicador de evento | 1139,181 | `#47EEB1` |
| Violeta activo izquierdo | 30,215 | `#9F15ED` |
| Violeta activo | 70,210 | `#8705C3` |
| Violeta medio | 150,208 | `#5C0189` |
| Violeta profundo derecho | 220,220 | `#36015C` |
| Visa azul | 1290,811 | `#182BA4` |
| Visa azul oscuro | 1345,811 | `#10227D` |
| Mastercard fondo vino oscuro | 1388,812 | `#2D162D` |
| Mercado Pago fondo | 1465,815 | `#023B5C` |
| Mercado Pago fondo | 1515,814 | `#043A55` |
| OCA violeta azulado | 1580,811 | `#450C9A` |
| OCA violeta azulado | 1638,810 | `#3F078F` |

El verde es luminoso, saturado, con un matiz menta en los brillos y un verde más amarillo en la parte inferior. El botón no es plano `#00F59B` ni turquesa uniforme: debe tener volumen vertical. Mantener el negro real en los vacíos, sin convertir toda la aplicación en un gris azulado. El violeta de navegación va de un púrpura eléctrico hacia un morado casi negro. El banner y los fondos originales sí presentan focos fucsias; preservarlos como están, sin convertir toda la interfaz a rosa. Los colores de las series complementarias son violeta/fucsia, cian y amarillo, con rellenos de baja opacidad. Los tonos de series en CSS son estimaciones iniciales y deben calibrarse comparando capturas.

## 5. Tipografía: reproducir la geometría, no imponer Inter

Observación: sans serif de formas redondeadas y abiertas, espaciado moderadamente compacto, trazos finos en el título de POS, peso regular en el cuerpo, cifras claras, a de dos pisos en numerosos rótulos. El logotipo es un tratamiento itálico de marca y no debe reescribirse con la fuente de la interfaz. El eslogan usa letras más espaciadas. La imagen raster puede presentar variación de glifos: no garantiza que todos los textos procedan de una única fuente real.

Se compararon máscaras de texto claro del PNG con versiones rasterizadas locales de varias fuentes. La prueba es orientativa (redimensionamiento, umbral de luminancia y solapamiento de forma), no identificación forense de familia. Noto Sans Regular y Lato Regular/Medium aproximaron bien el título de módulos; Inter Display Regular aproximó mejor el subtítulo POS entre las alternativas comparadas; DejaVu Sans obtuvo el mayor solapamiento para el título POS aislado, pero no fue la mejor opción global. El resultado no justifica declarar que la fuente sea Inter ni DejaVu Sans. Probar **Noto Sans Regular/Light** como primera aproximación coherente, **Lato Regular/Light** e **Inter Display** como candidatas. Elegir por comparación visual global en navegador y documentar la fuente finalmente usada. No mezclar familias por frase para forzar coincidencias artificiales.

Mediciones de cajas de tinta blanca visibles (no equivalen al tamaño CSS):

| Texto | Caja de píxeles claros x0,y0,x1,y1 | Dimensión |
|---|---|---|
| Punto de venta | 1276,38,1494,63 | 218 × 25 px |
| Venta en barra | 1276,77,1385,90 | 109 × 13 px |
| Ventas del evento | 365,385,531,401 | 166 × 16 px |

Escala inicial para ajustar: título POS 31–33 px, peso 300–400, line-height 1.15; subtítulo 16 px 400; títulos de módulo 20–21 px 400–500; navegación 17–18 px 400; KPI valor 30–32 px, prefijo UYU 21–22 px según tarjeta; producto 15–16 px, precio 16 px, stock 13 px; etiquetas de gráfica 12–14 px; leyendas 11–12 px; botón efectivo 19–20 px 600. Color de texto principal próximo al blanco (#F5F5F5, aproximación), secundarios #D4D4D4/#BFC2C6; en la muestra hay píxeles de texto casi blancos. Mantener UYU y separadores de miles como en la referencia. Usar números tabulares cuando no desvirtúe la apariencia. Evitar títulos enormes, peso 700 en toda la pantalla o tipografía genérica claramente diferente. Verificar los anchos de texto anteriores antes de aprobar.

## 6. Sidebar: exactamente la identidad de la captura

Barra de 264 px, divisor vertical tenue en x263. Logotipo superior centrado, isotipo de cinco barras luminosas, marca blanca inclinada con X verde, eslogan blanco espaciado. Usar `sidebar-logo.png` a tamaño cercano a 211×100 px, en x39,y17. El fondo del recurso es parte de la imagen: no añadir un recuadro detrás.

Navegación: Mis eventos, Resumen, Punto de venta, Inventario, Caja y cobros, Movimientos, Usuarios, Reportes y Proveedores. Separar Mis eventos de la navegación contextual. Iconos blancos de línea fina: calendario, casa, carrito, caja, tarjeta, flechas opuestas, usuarios, barras verticales, cubo. No utilizar símbolos de Spotify ni iconos rellenos de colores. Elementos alineados, iconos aproximadamente x40–64 y texto x95. Resumen activo ocupa x19–248 aproximadamente, y198–245; radio 12–14 px; degradado izquierda brillante, derecha oscura; pequeño borde violeta y brillo interno. El estado activo se mueve al navegar. Restantes filas con fondo transparente y altura aproximada 42 px.

Escena de público: conservar el recorte `sidebar-publico.png` en su posición de referencia (x0, y537, 263×250), anclado proporcionalmente al área inferior. La gente tiene manos levantadas en silueta negra; luz violeta al lado izquierdo, haz verde diagonal que asciende a la derecha y desvanecimiento inferior hacia negro. No repetir la imagen en mosaico. Integrar con degradados de fondo en las zonas del menú y la zona superior (colores medidos). Usar la captura completa como patrón de continuidad. La escena exacta recuperada no cubre las zonas detrás de los textos; las áreas ocultas deben aproximarse mediante gradientes CSS, no mediante la duplicación del menú incrustado. Configuración y Cerrar sesión cerca del pie, separados por líneas grises tenues; mantener foco visible y acceso de teclado.

## 7. Topbar y banner

Topbar central negra de 58 px, línea inferior discreta; breadcrumb Mis eventos > PoolXParty en x306; campana a la derecha con insignia verde pequeña y avatar circular con contorno gris. No replicar la campana ni la cifra como imagen fija.

Banner 988×157 px. El motivo original no es intercambiable: público en silueta, haces de luz verde esmeralda sobre el centro y luces violetas intensas en la derecha, zona negra a la izquierda que deja respirar el logotipo. Marca grande en x~300,y~90; eslogan x~305,y~146. Conservar `banner-superior.png` a ancho completo y altura nativa de 108 px en el viewport objetivo. No usar otra escena ni retocar la saturación. El recorte ya contiene la marca, por lo que no debe añadirse otra encima.

La parte inferior contiene fecha, ubicación y píldora de estado. Construir una franja de 49 px con fondo negro/verde-negro que se funda con la parte superior. Los metadatos deben ser HTML, alineados a la derecha, con iconos de calendario y pin, separadores verticales, borde y punto verde del estado. Comparar contra `banner-completo.png`. La captura completa conserva exactamente la escena inferior pero también sus datos incrustados. Si se dispone posteriormente del archivo original por capas, sustituir esta composición por el fondo limpio exacto. Hasta entonces la franja recompuesta es una limitación de fidelidad, no un banner distinto. El banner completo puede usarse en documentación visual, jamás como fuente de la fecha, ciudad o estado de producción.

## 8. Tarjetas económicas y visualización gráfica

Tarjetas: superficies negras con gradiente grafito muy sutil, bordes de 1 px y radios 16–18 px, sombras suaves. No crear un borde neón generalizado. La luminosidad ambiental aparece principalmente en los KPI destacados y las líneas de datos. El KPI Ventas tiene halo verde y línea decorativa ascendente hacia la derecha; el KPI Saldo de caja posee una onda violeta ascendente. Son elementos de énfasis, no necesariamente series estadísticas: no presentar una decoración como dato real. Cobros es más ancho y contiene un pequeño gráfico, importe arriba a la derecha y leyenda de porcentajes a la derecha del gráfico. Iconos de barras verde, tarjeta blanca y monedas blancas.

Todas las gráficas de la captura son temporales, no circulares. No sustituirlas por donuts, histogramas ni tarjetas de porcentajes sin gráfica. Mantener la misma geometría visual de la imagen: líneas suavizadas que pasan por los puntos, relleno inferior en degradado, puntos blancos pequeños con halo, cuadrícula horizontal punteada gris, fondo negro, textos y ejes finos. No usar una curva que invente máximos o valores negativos entre puntos. El punto seleccionado tiene círculo mayor con núcleo blanco, halo verde y tooltip en píldora oscura con contorno verde. La etiqueta se sitúa cerca del punto sin recortar. Animaciones cortas y discretas, con respeto a `prefers-reduced-motion`.

- Ventas del evento: gráfica dominante de una sola serie verde, x ~365–853, y~435–562, escala vertical a la izquierda, eje temporal inferior; selector Importe/Unidades arriba a la derecha, activo verde en píldora de ~94×28 y otro fondo grafito. En producción el máximo de eje se calcula a partir de los datos. El tooltip original UYU 2.100 no concuerda con el eje visible de 2.000: no replicar ese error.
- Cobros: tres líneas temporales, verde efectivo, violeta tarjetas y cian QR; leyenda 56/32/12 en el ejemplo, calculada dinámicamente. El importe cobrado no se debe obtener simplemente del total vendido.
- Ventas por producto: cinco series verdes, violetas, cian, amarillas y gris. Misma estética que Ventas del evento; leyenda inferior en una bandeja grafito de bajo relieve con punto luminoso, nombre y porcentaje debajo. Mantener orden inicial basado en ranking real y colores estables por producto durante la sesión. Mostrar cuatro productos principales y Otros si el volumen lo exige; aclarar si la participación se mide por importe o unidades. No apilar áreas si el significado es comparación individual. Las series deben poder ocultarse o consultarse con teclado/puntero.

Biblioteca: reutilizar la ya instalada si soporta áreas múltiples, interpolación monotónica, tooltips y ejes personalizados. No agregar Recharts/ECharts solo por preferencia si la existente cumple. Datos reales agregados por intervalo de tiempo y zona horaria del evento; etiquetas coherentes con el rango seleccionado. No repetir la forma de la gráfica de la captura si los datos reales no coinciden. El usuario quiere la misma estética, no cifras estáticas.

## 9. Alertas e historial

Requiere atención: tarjeta derecha, icono de triángulo verde y contador verde circular, tres filas oscuras compactas, imágenes originales `assets/alertas/`, texto a la derecha y chevron blanco. Cada miniatura de referencia ronda 79×51 px. Las imágenes de alerta se extraen específicamente de la captura, no son versiones genéricas del catálogo. Mantener la densidad vertical, radio ~10 px y borde casi imperceptible de cada fila. Incluir estados de gravedad accesibles sin modificar el diseño base innecesariamente.

Últimos movimientos: tarjeta inferior derecha, icono reloj verde; cada fila muestra icono circular, título, origen y hora, importe verde si aplica y chevron. Enlace Ver historial abajo a la derecha en verde con flecha lineal. Los registros deben consultar la auditoría real: ID, evento, usuario, ubicación, fecha, entidad afectada, estado previo, variación, estado posterior y referencia transaccional. No inventar registros para completar el espacio.

## 10. POS: mismos tragos y misma composición

Panel negro de ancho 420 px con divisor vertical. Encabezado Punto de venta y Venta en barra. Buscador de ~320 px con radio 12 px, fondo grafito y lupa blanca, botón escáner independiente de ~48 px. No añadir un encabezado gigante, menú de categorías invasivo ni bloques que empujen el pedido fuera de la pantalla de referencia.

Catálogo: dos columnas; primera x1273–1462, segunda x1472–1660. Filas aproximadamente y165, 312, 453. Anchos 188–189 px. Alturas observadas 140, 133 y 126 px; ajustar grid para que a la resolución objetivo coincidan las posiciones sin deformar las fotos. El PNG presenta ligeras variaciones de altura; no generalizar a tarjetas altas con grandes fotos. Distancia horizontal ~10 px. Fondo muy oscuro con contorno tenue y esquinas redondeadas de ~15 px.

| Producto | Asset obligatorio | Color del fondo exacto del recurso | Precio y stock ilustrativos |
|---|---|---|---|
| Agua mineral | `productos/agua-mineral.png` | negro-verde, haz cian | UYU 100 · 10 |
| Aperol spritz | `productos/aperol-spritz.png` | violeta-fucsia, copa naranja | UYU 320 · 4 |
| Cerveza rubia | `productos/cerveza-rubia.png` | negro-oliva, haz amarillo | UYU 190 · 24 |
| Fernet con cola | `productos/fernet-cola.png` | negro-violeta, haz fucsia | UYU 250 · 18 |
| Gin tonic | `productos/gin-tonic.png` | negro-verde, haz esmeralda | UYU 280 · 12 |
| Limonada | `productos/limonada.png` | negro-oliva, haz amarillo verdoso | UYU 150 · 16 |

Las seis imágenes son recortes originales exactos con el vaso, reflejos, hielo/fruta y luces originales. No dibujar vasos con SVG. Usar `object-fit: contain` o escala nativa en la zona gráfica; no estirar, recortar el borde del vaso ni cambiar su ambiente. El degradado inferior del recurso debe integrarse con el fondo de tarjeta. El contenido textual es HTML: nombre a la izquierda, precio debajo, stock en la última línea; botón circular + verde brillante con símbolo negro a la derecha, aproximadamente 28 px visuales, con área táctil ampliada si no altera apariencia. Si no hay stock, deshabilitar y anunciar estado; no confirmar ventas imposibles.

Pedido actual: panel en x1273,y589, encabezado carrito verde, contador de tipos de producto, chevron; fila Agua mineral con botón menos oscuro, cantidad 2 y botón más verde sobre oscuro; divisor; Total UYU 200 alineado a derecha; botón principal y cuatro pagos. En producción el contador debe especificar si cuenta líneas distintas o unidades; el ejemplo muestra 1 línea y 2 unidades. Mantener pedido y estado de cobro al navegar dentro del evento según la sesión. No cambiar cantidades del pedido por eventos de otros usuarios sin reconciliación.

## 11. Botones de pago: marcas originales y corrección de color

El botón principal tiene altura aproximada 48 px y radio 16 px. Texto negro Cobrar en efectivo, icono oscuro de tarjeta/terminal como en la captura (el nombre define la acción). Degradado vertical desde menta luminosa `#1EF7A5` hasta verde intenso `#00D366`, con reflejo claro superior y brillo verde discreto. No emplear el verde plano del prototipo anterior.

En orden izquierda a derecha, reproducir exactamente los recortes:

| Botón | Tamaño recortado | Apariencia real |
|---|---|---|
| VISA | 82×50 | Azul profundo, texto blanco inclinado, borde azul/cian |
| Mastercard | 78×50 | Fondo vino-negro, círculos rojo y naranja superpuestos, borde rosado |
| Mercado Pago | 113×50 | Fondo azul petróleo oscuro, óvalo azul con manos blancas estrechándose a la izquierda, wordmark blanco en dos líneas `mercado` / `pago`, borde cian |
| OCA | 79×50 | Fondo violeta azulado profundo (`#450C9A`, `#3F078F` en muestras), wordmark OCA blanco centrado, borde violeta |

**Mercado Pago no debe convertirse en texto genérico, icono de billetera o fondo cian plano. OCA no debe convertirse en una pastilla morada genérica ni una versión de marca inventada.** Mantener las imágenes adjuntas. Mercado Pago es más ancho que los otros botones para acomodar su marca: no igualar los anchos. Conservar los contornos ya presentes en los recursos, sin agregar un segundo contorno CSS. Esta decisión responde a la instrucción actual de reproducir exactamente la captura, aunque una iteración anterior pedía no agregar bordes. Si el usuario quiere eliminar incluso los contornos de la propia captura o utilizar la identidad oficial actual de cada marca, eso sería una modificación distinta; los recursos extraídos no constituyen un kit de marca oficial verificado. No declarar los colores de la captura como los colores corporativos oficiales.

Cada botón debe ser un `<button>` real con etiqueta accesible (p. ej. `aria-label="Cobrar con Mercado Pago"`), imagen interna con alt vacío si el botón ya está nombrado, estado focus-visible y estado deshabilitado. No incrustar todo el grupo como una sola imagen interactiva. Separar marca de tarjeta, medio (débito/crédito/QR/efectivo), proveedor y estado del pago. No afirmar integración real de un proveedor si el backend no la admite; en tal caso indicar el flujo disponible sin simular un pago aprobado. Mantener medidas de seguridad y reconciliación existentes.

## 12. Integridad de datos y permisos

Esta es una especificación de presentación, no una autorización para alterar contratos de API, esquemas, transacciones, permisos o arquitectura de seguridad. Inspeccionar lo ya desarrollado antes de tocar componentes. Reutilizar endpoints y servicios actuales. Una venta confirmada debe producir los movimientos de stock, venta, caja/cobro y auditoría correspondientes bajo las reglas de negocio existentes, evitando duplicación, sobreventa y diferencias entre usuarios. Distinguir venta de cobro y saldo físico de caja. Los gráficos y KPI deben actualizarse desde el estado confirmado; pendientes y errores no deben aparecer como cobros exitosos. Mantener segregación por evento, usuario, barra y rol; un usuario de consulta no debe adquirir permisos de edición por el rediseño.

Datos de ejemplo de la captura: ventas y cobros UYU 12.450; saldo UYU 4.320; variación +18,6%; una caja activa. No hardcodear. Se observan alertas de cerveza (3 ud.) y gin (5 ud.) mientras el POS indica 24 y 12; si corresponden a la misma ubicación, corregir la inconsistencia de origen. Si son ubicaciones distintas, indicarlo claramente. La fecha de la captura es 25 nov. 2026; ubicación Montevideo, Uruguay; estado En curso. Son ejemplos, no valores predeterminados.

## 13. Implementación y entrega incremental

1. Inspeccionar el repositorio y guardar una captura basal. Inventariar rutas, componentes, sistema de estilos, biblioteca gráfica, backend y pruebas actuales. Registrar decisiones y restricciones. No reconstruir el proyecto desde cero.
2. Incorporar assets a la ruta pública/de recursos del proyecto según el framework. Preservar original y manifiesto en documentación de diseño. No desplegar como UI los recursos de referencia con datos incrustados.
3. Centralizar tokens de color, radios, espaciado y tipografía. Calibrar las muestras en navegador. Probar las familias tipográficas candidatas con los tres textos medidos. No incluir archivos de fuente de origen desconocido.
4. Implementar shell, sidebar y banner. Comparar alineación, recortes y desvanecimientos con la referencia antes de avanzar.
5. Ajustar KPI, gráficas, alertas, historial y POS reutilizando sus componentes funcionales. Incorporar los assets sin reilustrarlos. Conectar los estados de UI a operaciones reales, sin romper pruebas existentes.
6. Verificar accesibilidad, navegación, permisos, errores, estados vacíos, inventario concurrente, idempotencia, validación de cobros y actualización de datos. Mantener transacciones y restricciones del backend.
7. Capturar la UI a 1672×941, zoom 100 %, DPR 1, sin chrome del navegador. Para comparación, usar un entorno de pruebas con fixtures equivalentes a la referencia (nunca datos simulados en producción). Comparar original e implementación por regiones, con superposición al 50 %, diferencia RGB y comparación lado a lado. Excluir de comparación estricta datos reales diferentes y zonas donde no hay capa fuente. Documentar desviaciones y causas. Repetir a resoluciones alternativas.
8. Guardar cambios, assets, documentación, resultados de pruebas y capturas en el repositorio o carpeta persistente accesible por otro agente; crear commits coherentes y publicar solo según permisos y flujo existente. No declarar despliegue ni publicación si no se ejecutaron. Registrar qué falta, archivos tocados y cómo continuar.

### Criterios de aceptación

- [ ] Tres paneles, proporciones y alturas alineados a la referencia en 1672×941.
- [ ] Negro predominante, verde multietapa muestreado y violeta activo original; sin reinterpretación cromática global.
- [ ] Banner y escena lateral conservan el arte exacto disponible; zonas reconstruidas identificadas; textos dinámicos no duplicados.
- [ ] Las seis fotografías/ilustraciones originales de tragos y tres miniaturas se utilizan; ninguna reemplazada por SVG o stock.
- [ ] Mercado Pago conserva manos y wordmark en dos líneas; OCA conserva su violeta azulado y marca; fila mantiene ancho desigual.
- [ ] Tipografía contrastada por medición visual, con familia y peso final documentados como aproximación si no hay fuente original.
- [ ] Gráficas temporales coherentes, sin donuts, con rellenos y tooltips comparables a la imagen, datos veraces y ejes correctos.
- [ ] Cada botón, búsqueda, carrito y navegación es funcional conforme a permisos y servicios reales.
- [ ] Ninguna regresión en ventas, cobros, inventario, auditoría, sesiones o permisos.
- [ ] Capturas comparativas y diferencias pendientes guardadas; continuidad de trabajo reproducible por otro agente.

**No dar por cumplida la fidelidad por utilizar colores parecidos. La comparación visual contra el PNG original y la conservación de sus recursos son criterios obligatorios.**
