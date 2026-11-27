# Autenticación del MVP

`createApplicationServer({ pool, origin })` conecta el inicio y cierre de sesión con la API de venta. El origen público configurado debe ser HTTPS. El servidor HTTP de Node se integra detrás de una terminación TLS. Las solicitudes POST requieren la cabecera Origin con el mismo origen exacto.

- `POST /auth/login` recibe JSON con `email` y `password`. Devuelve el identificador del usuario y una cookie `__Host-more_price_session` con `HttpOnly`, `Secure` y `SameSite=Strict`.
- `POST /auth/logout` revoca la sesión en PostgreSQL y retira la cookie.
- `POST /events/{eventId}/sales/cash` usa la cookie y sigue comprobando el permiso vigente del usuario en el evento. Conserva `Idempotency-Key` y el cuerpo de venta.
- La sesión vence a las ocho horas o después de treinta minutos de inactividad. Los intentos de login se limitan por correo y dirección de conexión por instancia del servidor. Detrás de un proxy, la dirección observada corresponde al proxy y el límite funciona como límite compartido.
- `setUserPassword(pool, userId, password)` permite a un proceso administrativo confiable registrar o cambiar la contraseña de un usuario existente. Al cambiarla revoca sus sesiones activas. El alta inicial de administración se implementa en `bootstrap-admin.ts` y el panel de usuarios utiliza las rutas de [gestión de usuarios](ADMIN.md).

El servidor local habilita HTTP en loopback mediante `allowLoopbackHttp`. La cookie conserva los atributos indicados arriba. El recorrido se verificó en Edge sobre `http://127.0.0.1:8795`.

Requiere las migraciones v0.2 y v0.3 además del esquema v0.1. Node.js 24 local proporciona Argon2id mediante node:crypto. Para importar TypeScript en este entorno se utiliza node --experimental-transform-types.
