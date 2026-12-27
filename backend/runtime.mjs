import pg from 'pg';
import { createLocalPool } from './local-pool.mjs';

export function applicationPool() {
  const production = process.env.VERCEL && process.env.VERCEL_ENV === 'production';
  const url = production ? process.env.TUKI_RUNTIME_DATABASE_URL :
    process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  if (!url) {
    if (process.env.VERCEL) throw new Error('Configurá DATABASE_URL para MORE PRICE');
    return createLocalPool();
  }
  return new pg.Pool({
    // Neon transaction pooling rejects startup timeout options. Its direct URL
    // preserves these session limits; our application pool remains bounded.
    connectionString: url,
    max: 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000,
    application_name: 'more-price',
    // Límites del servidor por sesión: una transacción bloqueada no espera indefinidamente.
    options: '-c lock_timeout=5000 -c statement_timeout=10000 -c idle_in_transaction_session_timeout=15000'
  });
}

