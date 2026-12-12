export interface RememberedAccount {
  email: string;
  image: string;
  firstName: string;
  surname: string;
}

const STORAGE_KEY = 'bluesea_remembered_account_v1';

export function saveRememberedAccount(account: RememberedAccount): void {
  if (!account.email) return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      email: account.email,
      image: account.image || '',
      firstName: account.firstName || '',
      surname: account.surname || '',
    }));
  } catch {
    // Remember-me presentation is optional when storage is unavailable.
  }
}

export function getRememberedAccount(): RememberedAccount | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    const account = parsed as Partial<RememberedAccount>;
    if (typeof account.email !== 'string' || !account.email.includes('@')) return null;
    return {
      email: account.email,
      image: typeof account.image === 'string' ? account.image : '',
      firstName: typeof account.firstName === 'string' ? account.firstName : '',
      surname: typeof account.surname === 'string' ? account.surname : '',
    };
  } catch {
    return null;
  }
}

export function maskRememberedEmail(email: string): string {
  const separator = email.lastIndexOf('@');
  if (separator < 1) return email;
  const local = email.slice(0, separator);
  const domain = email.slice(separator + 1);
  const first = local.slice(0, Math.min(4, local.length));
  const last = local.length > 8 ? local.slice(-4) : (local.length > 1 ? local.slice(-1) : '');
  return `${first}${'*'.repeat(Math.max(4, local.length - first.length - last.length))}${last}@${domain}`;
}
