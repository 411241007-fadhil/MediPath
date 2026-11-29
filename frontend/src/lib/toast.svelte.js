export const toastState = $state({ toasts: [], confirmDialog: null });

function pushToast(type, message, title, duration = 4200) {
  const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  toastState.toasts = [...toastState.toasts.slice(-3), { id, type, message, title, duration }];
}

export function dismissToast(id) {
  toastState.toasts = toastState.toasts.filter((t) => t.id !== id);
}

export const toast = {
  success: (message, title) => pushToast('success', message, title, 4000),
  error: (message, title) => pushToast('error', message, title, 5200),
  warning: (message, title) => pushToast('warning', message, title, 4800),
  info: (message, title) => pushToast('info', message, title, 4000),
};

export function confirm(options) {
  const config = typeof options === 'string' ? { message: options } : options;
  return new Promise((resolve) => {
    toastState.confirmDialog = { ...config, resolve };
  });
}

export function resolveConfirm(result) {
  const dlg = toastState.confirmDialog;
  if (dlg?.resolve) dlg.resolve(result);
  toastState.confirmDialog = null;
}
