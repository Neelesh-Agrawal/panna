import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { existsSync } from 'node:fs';

/** Runs the Vercel functions in /api during `npm run dev`, so one command starts everything. */
function api(): Plugin {
  return {
    name: 'panna-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const name = /^\/api\/([a-z]+)(\?|$)/.exec(req.url ?? '')?.[1];
        if (!name || !existsSync(`api/${name}.ts`)) return next();
        try {
          const mod = await server.ssrLoadModule(`/api/${name}.ts`);
          const fn = mod[req.method ?? 'GET'];
          if (!fn) { res.statusCode = 405; return res.end(); }
          // Read it all first: a request given up half way is then simply over, not an error.
          const parts: Buffer[] = [];
          try { for await (const c of req) parts.push(c); } catch { return; }
          const body = req.method === 'GET' ? undefined : Buffer.concat(parts);
          const out: Response = await fn(new Request(`http://${req.headers.host}${req.url}`, {
            method: req.method, headers: req.headers as Record<string, string>, body,
          }));
          res.statusCode = out.status;
          out.headers.forEach((v, k) => res.setHeader(k, v));
          res.end(Buffer.from(await out.arrayBuffer()));
        } catch (e) {
          next(e);
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const k of ['SARVAM_API_KEY', 'MOCK_SARVAM']) if (env[k] && !process.env[k]) process.env[k] = env[k];
  return {
    plugins: [react(), api()],
    build: { target: 'es2022', chunkSizeWarningLimit: 700 },
    test: { include: ['tests/**/*.test.ts'] },
  };
});
