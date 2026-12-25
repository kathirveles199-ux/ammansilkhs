import { loadConfig } from '../config.js';
import { makePool } from '../db.js';
import { migrate } from '../migrate.js';
import { hashPassword } from '../auth.js';

const cfg = loadConfig();
const email = String(cfg.adminEmail || '').trim().toLowerCase();
const name = String(cfg.adminName || 'Portal administrator').trim();
const password = String(cfg.adminPassword || '');
if (!email || !password || password.length < 12) {
  throw new Error('Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD (at least 12 characters) in the environment before running npm run admin:create.');
}

const pool = makePool(cfg.databaseUrl);
try {
  await migrate(pool);
  const existing = await pool.query("select id from vp_users where lower(email)=$1 and role='admin'", [email]);
  if (existing.rowCount) {
    console.log('An admin account already exists for this email. No changes made.');
  } else {
    const passwordHash = await hashPassword(password);
    await pool.query(
      "insert into vp_users(name,email,password_hash,role) values($1,$2,$3,'admin')",
      [name, email, passwordHash],
    );
    console.log('Admin account created. Remove ADMIN_PASSWORD from the deployment environment after this one-time command.');
  }
} finally {
  await pool.end();
}
