export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

const MAX_BYTES = 1_000_000;

// Requiring JSON also stops other websites posting here with your Access
// cookie: browsers only send this content type cross-site after a CORS check,
// which this API never grants.
export async function readJson(request) {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) throw new HttpError(415, 'Send application/json.');
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) throw new HttpError(413, 'The request is too large.');
  let body;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    throw new HttpError(400, 'The body is not valid JSON.');
  }
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Send a JSON object.');
  return body;
}
