import { getToken, logoutUser } from './auth.svelte.js';
import { navigate } from './router.svelte.js';

const RAW_BASE_URL = import.meta.env.VITE_API_URL || '/api';
const NORMALIZED_BASE_URL = RAW_BASE_URL.replace(/\/+$/, '');
const DEFAULT_TIMEOUT_MS = 15000;
const ABSOLUTE_URL_RE = /^https?:\/\//i;

let redirecting401 = false;

function buildUrl(url, params) {
  const fullPath = ABSOLUTE_URL_RE.test(url)
    ? url
    : `${NORMALIZED_BASE_URL}/${String(url).replace(/^\/+/, '')}`;

  if (!params || typeof params !== 'object') return fullPath;

  const search = new URLSearchParams();
  for (const [key, val] of Object.entries(params)) {
    if (val !== undefined && val !== null && val !== '') {
      search.append(key, String(val));
    }
  }
  const qs = search.toString();
  if (!qs) return fullPath;
  return `${fullPath}${fullPath.includes('?') ? '&' : '?'}${qs}`;
}

async function parseBody(response) {
  if (response.status === 204 || response.status === 205) return null;
  const text = await response.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function handleUnauthorized() {
  if (typeof window === 'undefined') return;
  logoutUser();

  const path = window.location.pathname;
  if (path.startsWith('/login') || path.startsWith('/register') || redirecting401) {
    return;
  }

  redirecting401 = true;
  navigate('/login', { replace: true });
  setTimeout(() => {
    redirecting401 = false;
  }, 1000);
}

async function request(method, url, data = undefined, config = {}) {
  const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(config.headers || {}),
  };

  if (!headers.Authorization && !headers.authorization) {
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const timeoutMs = config.timeout === undefined ? DEFAULT_TIMEOUT_MS : Number(config.timeout);
  const externalSignal = config.signal;
  const controller = new AbortController();
  let timedOut = false;
  let timeoutId = null;

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  if (timeoutMs > 0) {
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
  }

  const fetchOptions = {
    method,
    headers,
    signal: controller.signal,
  };

  if (data !== undefined && method !== 'GET' && method !== 'HEAD') {
    fetchOptions.body = isFormData || typeof data === 'string' ? data : JSON.stringify(data);
  }

  let response;
  try {
    response = await fetch(buildUrl(url, config.params), fetchOptions);
  } catch (err) {
    if (timedOut) {
      const timeoutErr = new Error('Koneksi ke server habis waktu. Periksa jaringan Anda dan coba lagi.');
      timeoutErr.code = 'ECONNABORTED';
      throw timeoutErr;
    }
    if (err?.name === 'AbortError') {
      err.code = 'ERR_CANCELED';
    }
    throw err;
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  const parsedData = await parseBody(response);

  if (!response.ok) {
    if (response.status === 401) {
      handleUnauthorized();
    }

    const error = new Error(
      (parsedData && typeof parsedData === 'object' && parsedData.message) ||
        `Permintaan gagal dengan status ${response.status}`
    );
    error.status = response.status;
    error.response = {
      status: response.status,
      statusText: response.statusText,
      data: parsedData,
      headers: response.headers,
    };
    throw error;
  }

  return {
    data: parsedData,
    status: response.status,
    statusText: response.statusText,
    headers: response.headers,
  };
}

const api = {
  defaults: {
    baseURL: RAW_BASE_URL,
  },
  request(config) {
    return request((config.method || 'GET').toUpperCase(), config.url, config.data, config);
  },
  get(url, config) {
    return request('GET', url, undefined, config);
  },
  delete(url, config) {
    return request('DELETE', url, config?.data, config);
  },
  head(url, config) {
    return request('HEAD', url, undefined, config);
  },
  post(url, data, config) {
    return request('POST', url, data, config);
  },
  put(url, data, config) {
    return request('PUT', url, data, config);
  },
  patch(url, data, config) {
    return request('PATCH', url, data, config);
  },
};

export default api;