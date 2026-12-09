export async function getJson(url, signal) {
  const response = await fetch(url, { signal });
  const result = await response.json();
  if (!response.ok) {
    const error = new Error(result.error || 'Không đọc được dữ liệu session.');
    error.source = result.source;
    throw error;
  }
  return result;
}
