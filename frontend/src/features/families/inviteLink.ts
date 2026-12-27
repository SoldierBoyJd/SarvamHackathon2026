// Keep the secret out of HTTP request paths, referrers and sign-in redirects.
const storageKey = 'apnaa:joining';
let memory = '';

export function parseInvite(value: string, origin: string) {
  const compact = value.replace(/[\s-]/g, '');
  if (/^\d{6}$/.test(compact)) return compact;
  try {
    const url = new URL(value.trim());
    if (url.origin !== origin) return '';
    const token = url.pathname === '/join' ? url.hash.slice(1) :
      url.pathname.match(/^\/join\/([\w-]{43})$/)?.[1] ?? '';
    return /^[\w-]{43}$/.test(token) ? token : '';
  } catch { return ''; }
}

export function rememberInvite(token: string) {
  memory = token;
  try {
    if (token) sessionStorage.setItem(storageKey, token);
    else sessionStorage.removeItem(storageKey);
  } catch { /* Memory fallback when storage is disabled. */ }
}

export function pendingInvite() {
  try { return sessionStorage.getItem(storageKey) || memory; }
  catch { return memory; }
}

export async function scanInvite(file: File) {
  const { default: jsQR } = await import('jsqr');
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  const ratio = Math.min(1, 1600 / Math.max(image.width, image.height));
  canvas.width = image.width * ratio;
  canvas.height = image.height * ratio;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  const result = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  if (!result?.data.startsWith(location.origin + '/join')) return '';
  return parseInvite(result.data, location.origin);
}
