import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    const databaseUrl = process.env['DATABASE_URL']?.trim();
    const maxClients = process.env['VERCEL'] ? 3 : 10;
    const rejectUnauthorized = process.env['PG_SSL_REJECT_UNAUTHORIZED'] !== 'false';
    if (databaseUrl) {
      global._postgresPool = new Pool({
        connectionString: databaseUrl,
        ssl: { rejectUnauthorized },
        max: maxClients,
        idleTimeoutMillis: 15000,
        connectionTimeoutMillis: 15000,
        keepAlive: true,
        statement_timeout: 15000,
      });
    } else {
      global._postgresPool = new Pool({
        host: process.env['SQL_HOST'],
        user: process.env['SQL_USER'],
        password: process.env['SQL_PASSWORD'],
        database: process.env['SQL_DB_NAME'],
        max: maxClients,
        idleTimeoutMillis: 15000,
        connectionTimeoutMillis: 15000,
        keepAlive: true,
        statement_timeout: 15000,
      });
    }

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
export { pool };
