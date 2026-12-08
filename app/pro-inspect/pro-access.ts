const DEV_PRO_STORAGE_KEY = 'human-atlas.dev-pro-preview';

export function isDevEnvironment(): boolean {
  try {
    return Boolean((import.meta as {env?: {DEV?: boolean}}).env?.DEV);
  } catch {
    return false;
  }
}

export function isStudioUrlEnabled(): boolean {
  if (!isDevEnvironment() || typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('studio') === '1';
  } catch {
    return false;
  }
}

export function readDevProPreview(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const param = new URLSearchParams(window.location.search).get('pro');
    if (param === '1' || param === 'true') return true;
    if (param === '0' || param === 'false') return false;
    return window.localStorage.getItem(DEV_PRO_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeDevProPreview(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DEV_PRO_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors in restricted environments.
  }
}
