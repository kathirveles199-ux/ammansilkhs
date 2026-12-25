import { loadConfig } from './config.js';
import { makePool } from './db.js';
import { migrate } from './migrate.js';
import { buildApp } from './app.js';
import { runCleanup } from './cleanup.js';

const cfg = loadConfig();
const pool = makePool(cfg.databaseUrl);
await migrate(pool);

const cleanup = async () => {
  try {
    await runCleanup({ pool, cfg, log: (message) => console.log('[cleanup]', message) });
  } catch (error) {
    console.error('[cleanup] Failed:', error.message);
  }
};

await cleanup();
const app = await buildApp({ pool, cfg, logger: { level: 'info' } });
await app.listen({ host: cfg.host, port: cfg.port });

const cleanupTimer = setInterval(cleanup, 60 * 60 * 1000);
cleanupTimer.unref();

const stop = async () => {
  clearInterval(cleanupTimer);
  await app.close();
  await pool.end();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
