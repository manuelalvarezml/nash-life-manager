// Cookies stay HttpOnly. One refresh attempt, and durable operation IDs prevent duplicate writes.
const nativeFetch = window.fetch.bind(window);
let refresh: Promise<Response> | undefined;
let account: string | null = null;
export function bindAccount(id: string | null) {
  account = id;
  refresh = undefined;
}

export function installCloudFetch() {
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (!url.startsWith('/api/') && !url.startsWith('/media/')) return nativeFetch(input, init);
    const scoped = !url.startsWith('/api/auth/');
    const expected = account;
    const checkAccount = () => {
      if (scoped && (!expected || expected !== account)) throw new DOMException('Cambió la sesión.', 'AbortError');
    };
    checkAccount();
    const method = (init?.method || (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const headers = new Headers(init?.headers);
    if (scoped && expected) headers.set('X-Nash-Account', expected);
    if (!['GET', 'HEAD'].includes(method) && !headers.has('X-Nash-Operation')) headers.set('X-Nash-Operation', crypto.randomUUID());
    const options = { ...init, headers, credentials: 'same-origin' as RequestCredentials };
    let res = await nativeFetch(input, options);
    checkAccount();
    if (res.status === 401 && scoped && expected) {
      refresh ??= nativeFetch('/api/auth/refresh', { method: 'POST', headers: { 'X-Nash-Account': expected } })
        .finally(() => { if (account === expected) refresh = undefined; });
      const renewed = await refresh;
      checkAccount();
      if (renewed.ok) res = await nativeFetch(input, options);
      checkAccount();
    }
    if (scoped && (res.status === 401 || (res.status === 409 && (await res.clone().json().catch(() => null))?.account_changed))) {
      window.dispatchEvent(new Event('nash-signed-out'));
      throw new DOMException('Vuelve a iniciar sesión.', 'AbortError');
    }
    if (res.status !== 202) return res;
    const { job_id } = await res.json();
    const deadline = Date.now() + 150000;
    while (Date.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 1200));
      checkAccount();
      if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
      const check = await window.fetch(`/api/jobs/${job_id}`, { signal: options.signal });
      if (!check.ok) return check;
      const job = await check.json();
      if (job.status === 'done') {
        const raw = job.response;
        const body = raw.isBase64Encoded ? Uint8Array.from(atob(raw.body), c => c.charCodeAt(0)) : raw.body;
        return new Response(body, { status: raw.statusCode, headers: raw.headers });
      }
      if (job.status === 'failed') return new Response(JSON.stringify({ detail: job.error }), { status: 503, headers: { 'content-type': 'application/json' } });
    }
    throw new Error('El resultado sigue pendiente. Conservamos el identificador; revisa el historial antes de repetir.');
  };
}

export async function jsonRequest<T>(url: string, body?: unknown, method = 'POST'): Promise<T> {
  const res = await fetch(url, body === undefined ? undefined : { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'No se pudo completar la operación.');
  return data;
}
