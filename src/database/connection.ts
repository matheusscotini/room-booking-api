import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import { logger } from '../logger';

export const DATABASE = Symbol('database');

export function connect(url = process.env.DATABASE_URL) {
  if (!url || !['postgres:', 'postgresql:'].includes(new URL(url).protocol)) {
    throw new Error('Configure DATABASE_URL com a conexão PostgreSQL.');
  }
  const pool = new Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: 5000,
    statement_timeout: 15000,
    lock_timeout: 10000,
  });
  pool.on('error', (error) => logger.error({ event: 'idle_connection_error', name: error.name }));
  return drizzle(pool);
}

export type Database = ReturnType<typeof connect>;
