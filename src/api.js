export async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: 'same-origin',
    headers: {
      ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers || {}),
    },
  });
  const type = response.headers.get('content-type') || '';
  const data = type.includes('application/json') ? await response.json() : await response.text();
  if (!response.ok) {
    const error = new Error(data?.message || data?.code || 'The request could not be completed.');
    error.status = response.status;
    throw error;
  }
  return data;
}

export function uploadDirect(uploadUrl, file, onProgress, maxBytes) {
  if (file.size > maxBytes) {
    return Promise.reject(new Error('This first version supports videos up to 200 MB. Larger uploads need resumable TUS upload support.'));
  }
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append('file', file);
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);
    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    xhr.addEventListener('load', () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error('Video upload failed (' + xhr.status + '). Please retry.'));
    });
    xhr.addEventListener('error', () => reject(new Error('Network error while uploading the video.')));
    xhr.addEventListener('abort', () => reject(new Error('Video upload was cancelled.')));
    xhr.send(form);
  });
}
