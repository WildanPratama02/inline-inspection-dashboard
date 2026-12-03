const PATH = '/v1/integrations/inline-inspection';

export function createM100Client(baseUrl, key) {
  const base = new URL(baseUrl);
  if (!['https:', 'http:'].includes(base.protocol) || base.username || base.password) {
    throw new Error('M100_API_BASE_URL must be an HTTP(S) server URL.');
  }
  if (!/^[A-Za-z0-9_-]{43}$/.test(key)) {
    throw new Error('INLINE_DASHBOARD_API_KEY must be a 32-byte base64url key.');
  }

  async function get(path) {
    return fetch(new URL(path, base), {
      headers: { Authorization: `Bearer ${key}` },
      redirect: 'error',
      signal: AbortSignal.timeout(15_000),
    });
  }

  return {
    async submissions(level) {
      const items = new Map();
      let page = 1;
      while (true) {
        const query = new URLSearchParams({ level, page: String(page) });
        const response = await get(`${PATH}/submissions?${query}`);
        if (!response.ok) throw new Error(`M100 submissions returned HTTP ${response.status}.`);
        const result = await response.json();
        if (result.level !== level || result.page !== page || !Array.isArray(result.items) ||
            !Number.isInteger(result.total) || !Number.isInteger(result.pageSize) || result.pageSize < 1) {
          throw new Error('Invalid M100 submissions page.');
        }
        for (const item of result.items) items.set(item.id, item);
        if (!result.items.length || page * result.pageSize >= result.total) break;
        page++;
      }
      return [...items.values()];
    },
    async photo(source, id) {
      return get(`${PATH}/photos/${source}/${id}`);
    },
    async health() {
      const response = await get('/v1/health');
      return response.ok;
    },
  };
}
