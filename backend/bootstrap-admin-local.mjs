import { readFile } from 'node:fs/promises';
import { createLocalPool } from './local-pool.mjs';
import { bootstrapPlatformAdmin } from './bootstrap-admin.ts';

const pool = createLocalPool();
const password = process.env.MORE_PRICE_ADMIN_PASSWORD;
delete process.env.MORE_PRICE_ADMIN_PASSWORD;
delete process.env.MORE_PRICE_TEST_PASSWORD;

async function verifySchema(applyMigration) {
  const db = await pool.connect();
  let releaseError;
  try {
    const { rows: [base] } = await db.query(
      "SELECT current_database() AS name, to_regclass('more_price.platform_admins') AS admins");
    if (base.name !== 'more_price_test') throw new Error('La base esperada es more_price_test');
    if (base.admins) return;
    if (!applyMigration) throw new Error('Se requiere more_price_test con la migración v0.4');
    const migration = await readFile(new URL('../database/more_price_migration_v0.4_platform_admins.sql', import.meta.url), 'utf8');
    await db.query(migration);
    console.log('Migración v0.4 aplicada en more_price_test');
  } catch (error) {
    try { await db.query('ROLLBACK'); } catch (rollbackError) { releaseError = rollbackError; }
    throw error;
  } finally {
    db.release(releaseError);
  }
}

try {
  const [email, displayName, migrationFlag] = process.argv.slice(2);
  if (!email || !displayName || !password) throw new Error('Faltan datos. Usá el lanzador de alta local.');
  await verifySchema(migrationFlag === '--apply-v0.4');
  const result = await bootstrapPlatformAdmin(pool, { email, displayName, password });
  const { rows } = await pool.query(`
    SELECT a.user_id
    FROM more_price.platform_admins a
    JOIN more_price.users u ON u.id = a.user_id AND u.status = 'ACTIVE'
    JOIN more_price.user_credentials c ON c.user_id = a.user_id
    JOIN more_price.audit_log l ON l.actor_user_id = a.user_id AND l.entity_id = a.user_id
      AND l.action = 'BOOTSTRAP_PLATFORM_ADMIN'
    WHERE a.user_id = $1`, [result.userId]);
  if (rows.length !== 1) throw new Error('Alta confirmada, pero no se pudo verificar su registro de auditoría');
  console.log('Administrador inicial creado y verificado en more_price_test. ID: ' + result.userId);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
