import pg from 'pg';

// Development and test processes only connect to the local machine.
export function createLocalPool(options = {}) {
  const port = Number(process.env.MORE_PRICE_PGPORT ?? '5432');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Puerto de PostgreSQL inválido');
  }
  return new pg.Pool({
    host: '127.0.0.1',
    port,
    user: process.env.MORE_PRICE_PGUSER ?? 'postgres',
    database: 'more_price_test',
    password: process.env.MORE_PRICE_TEST_PASSWORD,
    connectionTimeoutMillis: 5000,
    ...options,
  });
}
