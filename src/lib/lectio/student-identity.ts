const lectioOrigins = new Set(['https://www.lectio.dk', 'https://lectio.dk']);
const schoolPath = /^\/lectio\/\d+\//i;

/** For authorization decisions, navigation links are not evidence of the current identity. */
export function verifiedStudent(doc: Document): string | null {
  const markers = doc.querySelectorAll('meta[name="msapplication-starturl"]');
  const content = markers[0]?.getAttribute('content')?.trim();
  if (markers.length !== 1 || !content) return null;
  try {
    const source = new URL(doc.URL);
    const school = source.pathname.match(schoolPath)?.[0];
    const marker = new URL(content, source.href);
    if (!school || !lectioOrigins.has(source.origin) || source.username || source.password ||
        marker.origin !== source.origin || marker.username || marker.password ||
        !marker.pathname.toLowerCase().startsWith(school.toLowerCase())) return null;
    const ids = marker.searchParams.getAll('elevid');
    const roles = marker.searchParams.getAll('type');
    if (ids.length !== 1 || !/^\d+$/.test(ids[0]) ||
        roles.length > 1 || (roles.length === 1 && roles[0].toLowerCase() !== 'elev')) return null;
    return ids[0];
  } catch {
    return null;
  }
}
