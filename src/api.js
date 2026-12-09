export async function getJson(url, signal) {
  const response = await fetch(url, { signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Không đọc được dữ liệu session.');
  return result;
}
