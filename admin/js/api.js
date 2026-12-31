// Every call goes through Cloudflare Access on this origin. The browser never says
// who is acting: the Worker reads that from the Access token it has verified.
export async function api(path, method = 'GET', body) {
  let response;
  try {
    response = await fetch(path, { method, headers: body && { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  } catch {
    // An expired Access session redirects to a sign-in page that fetch cannot follow.
    throw new Error('Could not reach the server. Reload the page to sign in again.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) {
    throw Object.assign(new Error(data?.message ?? `The server answered with an error (${response.status}).`), { status: response.status });
  }
  return data;
}
