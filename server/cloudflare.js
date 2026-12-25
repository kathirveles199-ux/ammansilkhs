const API = 'https://api.cloudflare.com/client/v4';

function required(cfg) {
  if (!cfg.cfAccountId || !cfg.cfApiToken || !cfg.cfCustomerCode) {
    throw new Error('Cloudflare Stream is not configured. Set CF_ACCOUNT_ID, CF_API_TOKEN and CF_CUSTOMER_CODE.');
  }
}

async function request(cfg, path, options = {}) {
  required(cfg);
  const response = await fetch(API + path, {
    ...options,
    headers: {
      Authorization: 'Bearer ' + cfg.cfApiToken,
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    const detail = data.errors?.map((item) => item.message).filter(Boolean).join('; ');
    throw new Error(detail || 'Cloudflare Stream request failed (' + response.status + ').');
  }
  return data.result;
}

export async function createDirectUpload(cfg, title = 'Private video') {
  return request(cfg, '/accounts/' + cfg.cfAccountId + '/stream/direct_upload', {
    method: 'POST',
    body: JSON.stringify({
      maxDurationSeconds: cfg.maxUploadDurationSeconds,
      requireSignedURLs: true,
      allowedOrigins: [new URL(cfg.appOrigin).hostname],
      meta: { name: title },
    }),
  });
}

export async function makeVideoPrivate(cfg, uid) {
  return request(cfg, '/accounts/' + cfg.cfAccountId + '/stream/' + encodeURIComponent(uid), {
    method: 'POST',
    body: JSON.stringify({
      uid,
      requireSignedURLs: true,
      allowedOrigins: [new URL(cfg.appOrigin).hostname],
    }),
  });
}

export async function getVideo(cfg, uid) {
  return request(cfg, '/accounts/' + cfg.cfAccountId + '/stream/' + encodeURIComponent(uid));
}

export async function createPlaybackToken(cfg, uid) {
  // Portal videos are limited to two hours; a four-hour token covers a complete session,
  // including pauses, while remaining well inside Stream's 24-hour maximum.
  const exp = Math.floor(Date.now() / 1000) + 4 * 60 * 60;
  const result = await request(cfg, '/accounts/' + cfg.cfAccountId + '/stream/' + encodeURIComponent(uid) + '/token', {
    method: 'POST',
    body: JSON.stringify({ exp }),
  });
  return result.token;
}

export async function deleteStreamVideo(cfg, uid) {
  return request(cfg, '/accounts/' + cfg.cfAccountId + '/stream/' + encodeURIComponent(uid), { method: 'DELETE' });
}

export function playerUrl(cfg, token) {
  return 'https://customer-' + cfg.cfCustomerCode + '.cloudflarestream.com/' + encodeURIComponent(token) + '/iframe';
}
