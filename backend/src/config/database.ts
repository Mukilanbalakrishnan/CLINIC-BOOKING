import { Pool, PoolClient, QueryResult, QueryResultRow } from 'pg';
import { env } from './env';

const useSsl =
  env.NODE_ENV === 'production' || /neon\.tech|sslmode=require/i.test(env.DATABASE_URL);

export const pool = new Pool({
  connectionString: env.DATABASE_URL,
  options: '-c TimeZone=Asia/Kolkata',
  max: 25,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 15000,
  ssl: useSsl ? { rejectUnauthorized: false } : undefined,
});

pool.on('error', (err) => {
  console.error('Unexpected PostgreSQL pool error:', err);
});

export type DbExecutor = Pool | PoolClient;

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
  executor: DbExecutor = pool
): Promise<QueryResult<T>> {
  return executor.query<T>(text, params);
}

export async function withTransaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (rollbackErr) {
      console.error('Rollback failed:', rollbackErr);
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function closeDatabase(): Promise<void> {
  await pool.end();
}
