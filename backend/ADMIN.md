# Gestión de usuarios

Las rutas requieren una sesión activa del administrador de plataforma y la cabecera Origin del origen público configurado.

- POST /admin/users recibe JSON con email, displayName y password. Devuelve 201 con userId, email y displayName. La contraseña inicial requiere al menos 15 caracteres y se guarda como hash Argon2id. Un correo duplicado devuelve 409.
- PUT /admin/events/{eventId}/users/{userId} recibe JSON con role. Acepta ADMIN, OPERATOR y VIEWER. Crea o actualiza la afiliación. Repetir el mismo rol conserva la asignación y evita una entrada duplicada en auditoría.

- PUT /admin/events/{eventId}/access recibe el correo del usuario y el rol. La pantalla **Usuarios** utiliza esta ruta para asignar el acceso. Las dos rutas de asignación exigen también administración del evento.

Cada escritura se confirma junto con su registro en audit_log. La asignación guarda el rol anterior y el nuevo. El rol de plataforma habilita estas rutas y el rol de evento controla la operación de venta. La invitación y el cambio de contraseña por parte del usuario siguen pendientes.
