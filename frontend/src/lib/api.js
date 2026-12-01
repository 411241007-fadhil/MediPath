const BASE_URL = import.meta.env.VITE_API_URL || '/api';

function buildUrl(url, params) {
  const fullPath = /^https?:\/\//i.test(url)
    ? url
    : `${BASE_URL.replace(/\/+$/, '')}/${String(url).replace(/^\/+/, '')}`;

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
  if (response.status === 204) return null;
  const contentType = response.headers.get('content-type') || '';
  const text = await response.text();
  if (!text) return null;
  if (contentType.includes('application/json')) {
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function request(method, url, data = undefined, config = {}) {
  const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(config.headers || {}),
  };

  if (typeof window !== 'undefined' && !headers.Authorization && !headers.authorization) {
    const token = window.sessionStorage.getItem('medipath_token');
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const fetchOptions = {
    method,
    headers,
    signal: config.signal,
  };

  if (data !== undefined && method !== 'GET' && method !== 'HEAD') {
    fetchOptions.body = isFormData || typeof data === 'string' ? data : JSON.stringify(data);
  }

  let response;
  try {
    response = await fetch(buildUrl(url, config.params), fetchOptions);
  } catch (err) {
    if (err?.name === 'AbortError') {
      err.code = 'ERR_CANCELED';
    }
    throw err;
  }

  const parsedData = await parseBody(response);

  if (!response.ok) {
    if (
      response.status === 401 &&
      typeof window !== 'undefined' &&
      !window.location.pathname.startsWith('/login') &&
      !window.location.pathname.startsWith('/register')
    ) {
      window.sessionStorage.removeItem('medipath_token');
      window.sessionStorage.removeItem('medipath_user');
      window.location.href = '/login';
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
    baseURL: BASE_URL,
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