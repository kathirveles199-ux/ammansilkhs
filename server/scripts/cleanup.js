import { loadConfig } from '../config.js';
import { makePool } from '../db.js';
import { migrate } from '../migrate.js';
import { runCleanup } from '../cleanup.js';

const cfg = loadConfig();
const pool = makePool(cfg.databaseUrl);
try {
  await migrate(pool);
  const result = await runCleanup({ pool, cfg, log: console.log });
  console.log(JSON.stringify(result, null, 2));
} finally {
  await pool.end();
}
