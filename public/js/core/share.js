// A train and station as a URL hash. Everything read back is validated.
const FIELDS = [
  ['train', 'trainId', /^[0-9A-Za-z-]{1,12}$/],
  ['line', 'line', /^(RED|GOLD|BLUE|GREEN)$/],
  ['at', 'stationId', /^[a-z0-9-]{1,40}$/],
];

export function encodeShare(share = {}) {
  const parts = FIELDS
    .filter(([, name, valid]) => share[name] != null && valid.test(share[name]))
    .map(([param, name]) => `${param}=${share[name]}`);
  return parts.length ? `#${parts.join('&')}` : '';
}

export function decodeShare(hash) {
  const params = new URLSearchParams(String(hash ?? '').replace(/^#/, ''));
  return Object.fromEntries(FIELDS.map(([param, name, valid]) => {
    const value = params.get(param);
    return [name, value != null && valid.test(value) ? value : null];
  }));
}
