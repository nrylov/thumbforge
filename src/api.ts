let token = '';
export async function connect() {
  const r = await fetch('/api/bootstrap');
  if (!r.ok) throw new Error('Could not connect to the local server.');
  token = (await r.json()).token;
}
export async function api<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api/${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'X-Thumbforge-Token': token,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
