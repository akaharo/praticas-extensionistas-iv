import { supabaseUrl, supabaseKey } from './config.js';

const endpoint = supabaseUrl.replace(/\/+$/, '');
export const configured = Boolean(endpoint && supabaseKey);
const sessionKey = 'conserta-bairro-session:' + endpoint;

export class ApiError extends Error {
  constructor(status, body) {
    const messages = {
      400: 'Confira os dados informados e tente novamente.',
      401: 'Entre novamente para continuar.',
      403: 'Sua conta não tem acesso a esta ação.',
      404: 'O recurso não está disponível.',
      422: 'Confira os dados do cadastro.',
      429: 'Aguarde um pouco e tente novamente.',
    };
    const known = ['PT409', '42501', 'P0002', '22023'];
    super(known.includes(body.code) ? body.message : messages[status] ?? 'A API está indisponível.');
    this.status = status;
    this.code = body.error_code ?? body.code;
  }
}

let session;
try {
  session = JSON.parse(sessionStorage.getItem(sessionKey) ?? 'null');
} catch {
  session = null;
}

function saveSession(value) {
  session = value?.access_token && value?.user?.id ? value : null;
  try {
    if (session) sessionStorage.setItem(sessionKey, JSON.stringify(session));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // A sessão continua em memória quando o navegador restringe o armazenamento.
  }
}

export function currentUser() {
  return session?.user ?? null;
}

async function request(path, { method = 'GET', body, token } = {}) {
  if (!configured) throw new Error('A conexão com o Supabase ainda não foi configurada.');
  const headers = { apikey: supabaseKey, Accept: 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(endpoint + path, {
    method, headers, cache: 'no-store', signal: AbortSignal.timeout(12_000),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    let error = {};
    try { error = await response.json(); } catch { /* Uma falha de rede pode retornar HTML. */ }
    throw new ApiError(response.status, error ?? {});
  }
  if (response.status === 204) return null;
  const content = await response.text();
  return content ? JSON.parse(content) : null;
}

export async function authenticate(mode, email, password) {
  const path = mode === 'signup'
    ? '/auth/v1/signup?redirect_to=' + encodeURIComponent(new URL('./', location.href).href)
    : '/auth/v1/token?grant_type=password';
  const value = await request(path, { method: 'POST', body: { email, password } });
  saveSession(value);
  return currentUser();
}

let refresh;
async function accessToken() {
  if (!session) throw new ApiError(401, {});
  if (session.expires_at * 1000 > Date.now() + 30_000) return session.access_token;
  if (refresh) return refresh;

  const oldSession = session;
  refresh = (async () => {
    try {
      const value = await request('/auth/v1/token?grant_type=refresh_token', {
        method: 'POST', body: { refresh_token: oldSession.refresh_token },
      });
      if (session === oldSession) saveSession(value);
      if (!session) throw new ApiError(401, {});
      return session.access_token;
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 429) {
        if (session === oldSession) saveSession(null);
        throw new ApiError(401, {});
      }
      throw error;
    } finally {
      refresh = null;
    }
  })();
  return refresh;
}

export async function signOut() {
  try {
    if (session && navigator.onLine) {
      const token = await accessToken();
      await request('/auth/v1/logout?scope=local', { method: 'POST', token });
    }
  } finally {
    saveSession(null);
  }
}

export async function rpc(name, body, signedIn = true) {
  const token = signedIn ? await accessToken() : undefined;
  try {
    return await request('/rest/v1/rpc/' + name, { method: body === undefined ? 'GET' : 'POST', body, token });
  } catch (error) {
    if (error.status === 401 && token && session?.access_token === token) saveSession(null);
    throw error;
  }
}
