const TOKEN_KEY = 'medipath_token';
const USER_KEY = 'medipath_user';

function clearStorageSafe() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  } catch {
    // Abaikan jika storage diblokir browser
  }
}

function isTokenExpired(token) {
  if (!token || typeof token !== 'string') return true;
  const parts = token.split('.');
  if (parts.length !== 3) return true;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    if (typeof payload?.exp === 'number' && payload.exp * 1000 <= Date.now()) {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

export function getToken() {
  if (typeof window === 'undefined') return null;
  try {
    return sessionStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

function readSavedUser() {
  if (typeof window === 'undefined') return null;
  try {
    const token = sessionStorage.getItem(TOKEN_KEY);
    const saved = sessionStorage.getItem(USER_KEY);
    if (!token || !saved || isTokenExpired(token)) {
      clearStorageSafe();
      return null;
    }
    const parsed = JSON.parse(saved);
    if (!parsed || typeof parsed !== 'object') {
      clearStorageSafe();
      return null;
    }
    return parsed;
  } catch {
    clearStorageSafe();
    return null;
  }
}

export const auth = $state({ user: readSavedUser() });

export function loginUser(token, userData) {
  try {
    sessionStorage.setItem(TOKEN_KEY, token);
    sessionStorage.setItem(USER_KEY, JSON.stringify(userData));
  } catch {
    // Abaikan jika storage diblokir browser
  }
  auth.user = userData;
}

export function updateUser(partialData) {
  if (!auth.user || !partialData || typeof partialData !== 'object') return;
  const hasChange = Object.keys(partialData).some((key) => auth.user[key] !== partialData[key]);
  if (!hasChange) return;

  const merged = { ...auth.user, ...partialData };
  try {
    sessionStorage.setItem(USER_KEY, JSON.stringify(merged));
  } catch {
    // Abaikan jika storage diblokir browser
  }
  auth.user = merged;
}

export function logoutUser() {
  clearStorageSafe();
  auth.user = null;
}

export const homeByRole = {
  pasien: '/pasien',
  admin_loket: '/admin',
  dokter: '/dokter',
  apoteker: '/apoteker',
};