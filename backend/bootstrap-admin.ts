import type { DatabasePool } from './cash-sale.ts';
import { hashUserPassword } from './auth-http.ts';

export async function bootstrapPlatformAdmin(pool: DatabasePool, input: {
  email: string; displayName: string; password: string;
}) {
  const email = input.email.trim().toLowerCase();
  const displayName = input.displayName.trim();
  if (!/^[^\s@]+@[^\s@]+$/.test(email) || [...email].length > 255 ||
      !displayName || [...displayName].length > 150 || email.includes('\0') || displayName.includes('\0')) {
    throw new Error('Correo o nombre inválido');
  }
  const { salt, hash } = await hashUserPassword(input.password);
  const db = await pool.connect();
  let releaseError: Error | undefined;
  try {
    await db.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    await db.query('LOCK TABLE more_price.platform_admins IN EXCLUSIVE MODE');
    const existing = await db.query('SELECT 1 FROM more_price.platform_admins LIMIT 1');
    if (existing.rows.length) throw new Error('El administrador inicial ya fue registrado');

    const { rows: [user] } = await db.query(`
      INSERT INTO more_price.users (email, display_name) VALUES ($1, $2)
      ON CONFLICT (lower(email)) DO NOTHING RETURNING id`, [email, displayName]);
    if (!user) throw new Error('El correo ya pertenece a un usuario');
    await db.query('INSERT INTO more_price.user_credentials (user_id,password_salt,password_hash) VALUES ($1,$2,$3)',
      [user.id, salt, hash]);
    await db.query('INSERT INTO more_price.platform_admins (user_id) VALUES ($1)', [user.id]);
    await db.query(`
      INSERT INTO more_price.audit_log (actor_user_id, action, entity_type, entity_id)
      VALUES ($1, 'BOOTSTRAP_PLATFORM_ADMIN', 'USER', $1)`, [user.id]);

    await db.query('COMMIT');
    return { userId: String(user.id), email };
  } catch (error) {
    try { await db.query('ROLLBACK'); }
    catch { releaseError = new Error('No se pudo revertir el alta inicial'); }
    throw error;
  } finally {
    db.release(releaseError);
  }
}
