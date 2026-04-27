export function urlToSlug(url) {
  const u = new URL(url);
  return u.hostname.replace(/^www\./, '').toLowerCase();
}

export function pathToSlug(pathname) {
  let p = pathname.split('?')[0].split('#')[0];
  p = p.replace(/^\/+|\/+$/g, '').replace(/\//g, '-');
  if (!p) return 'root';
  return p.slice(0, 60);
}
