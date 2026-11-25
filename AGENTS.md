# Instrucciones para Codex — MORE PRICE

Leer primero `docs/MEMORIA MAESTRA.md` (v0.5), después `database/more_price_schema_v0.1.sql` y `README.md`.

## Reglas obligatorias
- Distinguir **aprobado como diseño**, **propuesto**, **pendiente** e **implementado y probado**. No presentar SQL aprobado como ya ejecutado.
- Respetar decisiones: PostgreSQL 18, UUID, `accounts` como modelo financiero común, `operations` como nexo, estado actual separado de movimientos históricos.
- Garantizar trazabilidad de causa, usuario, fecha, operación, estado anterior/posterior, idempotencia y atomicidad.
- No modificar ni borrar registros históricos para corregir: emplear nuevas operaciones/reversos.
- No inventar tecnologías para backend/frontend, credenciales, configuraciones, pruebas o funcionalidades ya realizadas.
- Antes de ejecutar SQL o cambiar datos, inspeccionar entorno y solicitar aprobación explícita para cambios potencialmente destructivos. No almacenar contraseñas en archivos del proyecto.
- No modificar los archivos fuente de `docs/` ni el SQL aprobado sin registrar propuesta, motivo y autorización. Crear migraciones nuevas versionadas para cambios aprobados.
- Mantener un registro de decisiones, pruebas realizadas y resultados verificables.

## Primer encargo
1. Inspeccionar estructura y documentación.
2. Verificar si PostgreSQL 18 está instalado y accesible, sin asumirlo. Ruta informada del directorio de datos: `C:\Program Files\PostgreSQL\18\data` (no contiene contraseña ni garantiza instalación funcional).
3. Revisar estáticamente el SQL e informar riesgos y discrepancias antes de ejecutarlo.
4. Proponer un plan para validar esquema en una base de datos de pruebas aislada y escenario completo: evento, usuario, producto, stock, venta, cobro, saldo, trazabilidad.
5. Pedir autorización antes de crear base, aplicar esquema o cambiar configuración.
