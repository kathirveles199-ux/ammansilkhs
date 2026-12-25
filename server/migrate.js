import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));

export async function migrate(pool) {
  const sql = fs.readFileSync(path.join(root, 'migrations/001_video_portal.sql'), 'utf8');
  await pool.query(sql);
}
