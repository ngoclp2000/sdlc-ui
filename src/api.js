export async function getJson(url, signal) {
  const response = await fetch(url, { signal });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'Không đọc được dữ liệu session.');
    error.source = result.source;
    error.localWeb = result.localWeb;
    throw error;
  }
  return result;
}

export async function localRequest(endpoint, input, signal) {
  const response = await fetch('/api/' + endpoint, {
    method: 'POST', mode: 'same-origin', signal,
    headers: { 'Content-Type': 'application/json', 'X-Orbit-Local': '1' },
    body: JSON.stringify(input),
  });
  if (response.ok && response.headers.get('Content-Type') === 'application/zip') return response.blob();
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Không đọc được dữ liệu cục bộ.');
  return result;
}
