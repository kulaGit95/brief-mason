import { HttpError, json } from './http.js';

const SCOPE = 'https://www.googleapis.com/auth/analytics.readonly';
const CACHE_SECONDS = 600;
const RANGES = [7, 28, 90];
const DIMENSIONS = ['sessionSourceMedium', 'sessionCampaignName', 'sessionManualAdContent'];
const METRICS = ['activeUsers', 'screenPageViews', 'averageSessionDuration'];

const base64Url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const encode = (value) => base64Url(new TextEncoder().encode(JSON.stringify(value)));

async function signJwt(account) {
  const der = Uint8Array.from(atob(account.private_key.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
  const algorithm = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' };
  const key = await crypto.subtle.importKey('pkcs8', der, algorithm, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000);
  const unsigned = [
    encode({ alg: 'RS256', typ: 'JWT', kid: account.private_key_id }),
    encode({ iss: account.client_email, scope: SCOPE, aud: account.token_uri, iat, exp: iat + 3600 }),
  ].join('.');
  const signature = await crypto.subtle.sign(algorithm, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64Url(new Uint8Array(signature))}`;
}

async function callGoogle(what, url, init) {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000) });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const reason = body.error_description ?? body.error?.message ?? `HTTP ${response.status}`;
    console.error(`${what} failed`, response.status, reason);
    throw new HttpError(502, `${what} failed: ${reason}`);
  }
  return body;
}

async function accessToken(env) {
  let account;
  let assertion;
  try {
    account = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT_JSON);
    assertion = await signJwt(account);
  } catch {
    throw new HttpError(503, 'GOOGLE_SERVICE_ACCOUNT_JSON is not a usable service account key.');
  }
  const body = await callGoogle('Google sign-in', account.token_uri, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
  });
  return body.access_token;
}

const readMetrics = (values = []) => Object.fromEntries(METRICS.map((name, i) => [name, Number(values[i]?.value ?? 0)]));

// GET /api/ga4/utm?days=7|28|90&exclude_country=IN
export async function utmReport(url, env, ctx) {
  const days = Number(url.searchParams.get('days') ?? 28);
  if (!RANGES.includes(days)) throw new HttpError(400, `days must be one of ${RANGES.join(', ')}.`);
  const country = (url.searchParams.get('exclude_country') ?? '').toUpperCase();
  if (country && !/^[A-Z]{2}$/.test(country)) throw new HttpError(400, 'exclude_country must be a two-letter code, like IN.');
  if (!env.GA4_PROPERTY_ID || !env.GOOGLE_SERVICE_ACCOUNT_JSON) throw new HttpError(503, 'GA4_PROPERTY_ID or GOOGLE_SERVICE_ACCOUNT_JSON is not set.');

  const property = env.GA4_PROPERTY_ID.trim().replace(/^properties\//, '');
  const cacheKey = `https://ga4-cache.internal/${property}/${days}/${country || 'all'}`;
  const hit = await caches.default.match(cacheKey);
  if (hit) return json({ ...(await hit.json()), cached: true });

  const token = await accessToken(env);
  const data = await callGoogle('The GA4 report', `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`, {
    method: 'POST',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      dateRanges: [{ startDate: `${days - 1}daysAgo`, endDate: 'today' }],
      dimensions: DIMENSIONS.map((name) => ({ name })),
      metrics: METRICS.map((name) => ({ name })),
      // One person can appear in several rows, so GA4 has to work out the totals.
      metricAggregations: ['TOTAL'],
      orderBys: [{ metric: { metricName: 'activeUsers' }, desc: true }],
      limit: 1000,
      ...(country && { dimensionFilter: { notExpression: { filter: { fieldName: 'countryId', stringFilter: { value: country } } } } }),
    }),
  });

  const report = {
    days,
    excludedCountry: country || null,
    fetchedAt: new Date().toISOString(),
    rowCount: data.rowCount ?? 0,
    totals: readMetrics(data.totals?.[0]?.metricValues),
    rows: (data.rows ?? []).map((row) => ({
      ...Object.fromEntries(DIMENSIONS.map((name, i) => [name, row.dimensionValues[i].value])),
      ...readMetrics(row.metricValues),
    })),
  };
  ctx.waitUntil(caches.default.put(cacheKey, Response.json(report, { headers: { 'cache-control': `max-age=${CACHE_SECONDS}` } })));
  return json({ ...report, cached: false });
}
