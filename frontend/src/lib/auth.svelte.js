const TOKEN_KEY = 'medipath_token';
const USER_KEY = 'medipath_user';

function readSavedUser() {
  try {
    const saved = sessionStorage.getItem(USER_KEY);
    if (!saved) return null;
    const parsed = JSON.parse(saved);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    try {
      sessionStorage.removeItem(USER_KEY);
      sessionStorage.removeItem(TOKEN_KEY);
    } catch {
      // Abaikan jika storage diblokir browser
    }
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
  if (!auth.user) return;
  const merged = { ...auth.user, ...partialData };
  try {
    sessionStorage.setItem(USER_KEY, JSON.stringify(merged));
  } catch {
    // Abaikan jika storage diblokir browser
  }
  auth.user = merged;
}

export function logoutUser() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(USER_KEY);
  } catch {
    // Abaikan jika storage diblokir browser
  }
  auth.user = null;
}

export const homeByRole = {
  pasien: '/pasien',
  admin_loket: '/admin',
  dokter: '/dokter',
  apoteker: '/apoteker',
};
