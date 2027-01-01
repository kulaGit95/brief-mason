import { HttpError } from './http.js';

const encoder = new TextEncoder();
const KEYS_TTL = 60 * 60 * 1000;
let accessKeys = { at: 0, team: '', keys: [] };

const fromBase64Url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const parsePart = (text) => JSON.parse(new TextDecoder().decode(fromBase64Url(text)));

async function findKey(team, kid) {
  const cached = accessKeys.team === team && Date.now() - accessKeys.at < KEYS_TTL && accessKeys.keys.find((k) => k.kid === kid);
  if (cached) return cached;
  const response = await fetch(`https://${team}/cdn-cgi/access/certs`);
  if (!response.ok) throw new Error(`Access certs returned ${response.status}`);
  accessKeys = { at: Date.now(), team, keys: (await response.json()).keys };
  return accessKeys.keys.find((k) => k.kid === kid);
}

// Checks the token Cloudflare Access adds to each request, so the API stays
// closed even if the Access application is removed or misconfigured. Returns the
// admin's email for `actor_email`. It is read from the signed token: Access sends
// the same address in Cf-Access-Authenticated-User-Email, but unsigned.
export async function requireAccess(request, env) {
  // Set only in .dev.vars. The header lets you act as different admins locally.
  if (env.LOCAL_DEV === 'true') return (request.headers.get('cf-access-authenticated-user-email') ?? 'local@example.com').toLowerCase();
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) throw new HttpError(503, 'ACCESS_TEAM_DOMAIN and ACCESS_AUD are not set in wrangler.jsonc.');

  const denied = new HttpError(401, 'Sign in through Cloudflare Access.');
  const token = request.headers.get('cf-access-jwt-assertion');
  if (!token) throw denied;
  let header, claims, signature;
  const [head, body, sig] = token.split('.');
  try {
    header = parsePart(head);
    claims = parsePart(body);
    signature = fromBase64Url(sig);
  } catch {
    throw denied;
  }
  const now = Date.now() / 1000;
  const team = env.ACCESS_TEAM_DOMAIN;
  if (header.alg !== 'RS256' || claims.iss !== `https://${team}` || ![claims.aud].flat().includes(env.ACCESS_AUD)) throw denied;
  if (!(claims.exp > now) || claims.nbf > now + 60) throw denied;

  const jwk = await findKey(team, header.kid);
  if (!jwk) throw denied;
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e }, algorithm, false, ['verify']);
  if (!(await crypto.subtle.verify(algorithm, key, signature, encoder.encode(`${head}.${body}`)))) throw denied;
  if (!claims.email) throw denied; // Service tokens have no email to record.
  return claims.email.toLowerCase();
}

const digest = async (text) => new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(text)));

export async function hasApiKey(request, env) {
  const sent = /^Bearer (.+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!sent || !env.OUTREACH_API_KEY) return false;
  // Comparing digests keeps the timing from revealing the key.
  const [a, b] = await Promise.all([digest(sent), digest(env.OUTREACH_API_KEY)]);
  return a.every((byte, i) => byte === b[i]);
}
