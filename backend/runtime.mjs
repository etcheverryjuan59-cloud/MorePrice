import pg from 'pg';
import { createLocalPool } from './local-pool.mjs';

export function applicationPool() {
  if (!process.env.DATABASE_URL) {
    if (process.env.VERCEL) throw new Error('Configurá DATABASE_URL para MORE PRICE');
    return createLocalPool();
  }
  return new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 5000,
    application_name: 'more-price'
  });
}

