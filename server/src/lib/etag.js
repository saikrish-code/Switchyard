const stripWeak = (tag) => tag.trim().replace(/^W\//, '');

/**
 * Does an If-None-Match header match this ETag? Uses weak comparison (RFC 9110), because proxies may
 * turn a strong ETag into a weak one on the way back. `*` matches anything.
 * @param {string | undefined} header
 * @param {string} etag
 */
export function etagMatches(header, etag) {
  if (!header) return false;
  return header.split(',').some((candidate) => {
    const tag = stripWeak(candidate);
    return tag === '*' || tag === stripWeak(etag);
  });
}
