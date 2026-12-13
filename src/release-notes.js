export const kinds = ['Mới', 'Cải tiến', 'Sửa lỗi'];
const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd');

// CHANGELOG.md is also the input for the desktop release workflow.
export function parseNotes(markdown) {
  const sections = markdown.replaceAll('\r\n', '\n').split(/^## /m).slice(1);
  if (!sections.length) throw new Error('Empty release history');
  return sections.map((section) => {
    const [heading, ...lines] = section.trim().split('\n');
    const match = heading.match(/^\[v(\d+\.\d+\.\d+)\]\((https:\/\/github\.com\/ngoclp2000\/sdlc-ui\/(?:releases\/tag\/v\1|tree\/v\1|commit\/[a-f0-9]{40}))\) · (\d{4}-\d\d-\d\d) · (.+)$/);
    if (!match) throw new Error('Invalid release heading ' + heading);
    const [, version, url, date, title] = match;
    const changes = lines.filter((line) => line.trim()).map((line) => {
      const row = line.match(/^- \*\*([^*]+)\*\* (.+)$/);
      if (!row || !kinds.includes(row[1])) throw new Error('Invalid release note ' + line);
      return { kind: row[1], text: row[2] };
    });
    if (!changes.length) throw new Error('Missing changes in ' + version);
    const source = url.includes('/commit/') ? 'Commit' : url.includes('/tree/') ? 'Tag' : 'GitHub Release';
    return { version, url, date, title, changes, source };
  });
}

export function selectNotes(notes, { query = '', kind = '', since = '' }) {
  const tokens = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const boundary = notes.findIndex((row) => row.version === since);
  return notes.slice(0, boundary < 0 ? notes.length : boundary).flatMap((row) => {
    const changes = row.changes.filter((entry) => !kind || entry.kind === kind);
    if (!changes.length) return [];
    const content = normalize(['v' + row.version, row.title, ...changes.map((entry) => entry.text)].join(' '));
    return tokens.every((token) => content.includes(token)) ? [{ ...row, changes }] : [];
  });
}
