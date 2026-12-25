import fs from 'node:fs';
import path from 'node:path';

function readEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const values = {};
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf('=');
    if (i < 1) continue;
    let value = line.slice(i + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    values[line.slice(0, i).trim()] = value;
  }
  return values;
}

export function loadConfig(env = process.env) {
  const file = env.VIDEO_PORTAL_CONFIG ?? path.resolve('server/.env');
  const fromFile = readEnvFile(file);
  const get = (key, fallback = '') => env[key] ?? fromFile[key] ?? fallback;
  const startedAt = get('APP_STARTED_AT');
  const expiresAt = get('APP_EXPIRES_AT');
  const cfg = {
    host: get('HOST', '127.0.0.1'),
    port: Number(get('PORT', 3000)),
    databaseUrl: get('DATABASE_URL'),
    appOrigin: get('APP_ORIGIN', 'http://localhost:5173').replace(/\/$/, ''),
    appStartedAt: startedAt ? new Date(startedAt) : null,
    appExpiresAt: expiresAt ? new Date(expiresAt) : null,
    cleanupGraceDays: Number(get('CLEANUP_GRACE_DAYS', 7)),
    sessionHours: Number(get('SESSION_HOURS', 12)),
    secureCookies: get('SECURE_COOKIES', 'true') !== 'false',
    cfAccountId: get('CF_ACCOUNT_ID'),
    cfApiToken: get('CF_API_TOKEN'),
    cfCustomerCode: get('CF_CUSTOMER_CODE'),
    adminEmail: get('ADMIN_EMAIL'),
    adminName: get('ADMIN_NAME', 'Portal administrator'),
    adminPassword: get('ADMIN_PASSWORD'),
    maxUploadDurationSeconds: Number(get('MAX_UPLOAD_DURATION_SECONDS', 7200)),
    maxUploadBytes: Number(get('MAX_UPLOAD_BYTES', 209715200)),
    appDir: path.resolve('dist'),
  };
  if (!cfg.databaseUrl) throw new Error('DATABASE_URL is required.');
  if (!startedAt || !expiresAt) throw new Error('APP_STARTED_AT and APP_EXPIRES_AT are required for this temporary portal.');
  if (Number.isNaN(cfg.appStartedAt.getTime()) || Number.isNaN(cfg.appExpiresAt.getTime())) throw new Error('APP_STARTED_AT and APP_EXPIRES_AT must be valid ISO-8601 dates.');
  if (cfg.appExpiresAt <= cfg.appStartedAt || cfg.appExpiresAt.getTime() - cfg.appStartedAt.getTime() > 93 * 86400_000) throw new Error('APP_EXPIRES_AT must be after APP_STARTED_AT and no more than 93 days later.');
  if (cfg.cleanupGraceDays < 0 || cfg.cleanupGraceDays > 30) throw new Error('CLEANUP_GRACE_DAYS must be between 0 and 30.');
  return cfg;
}
