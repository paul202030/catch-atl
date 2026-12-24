// Cloudflare Workers entrypoint: routes /api/* to proxy.js and serves ./public via Static Assets.
import net from '../public/data/network.json' with { type: 'json' };
import cq400Seed from '../public/data/cq400.json' with { type: 'json' };
import { createProxyHandler } from './proxy.js';

const handleApi = createProxyHandler({ net, cq400Seed });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      return handleApi(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
