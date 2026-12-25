import pg from 'pg';

export function makePool(databaseUrl) {
  pg.types.setTypeParser(1082, (value) => value);
  return new pg.Pool({ connectionString: databaseUrl, max: 8, idleTimeoutMillis: 30000 });
}

export async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await work(client);
    await client.query('commit');
    return result;
  } catch (error) {
    await client.query('rollback').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
