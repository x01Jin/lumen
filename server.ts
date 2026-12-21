import express, { type Request, type Response } from 'express';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_DESKTOP_UA,
  DEFAULT_TIMEOUT_MS,
  MAX_IMAGE_BYTES,
  MAX_PROXY_BYTES,
  MAX_TIMEOUT_MS,
  isBinaryContentType,
  isBlockedNetworkErrorMessage,
  readBodyCapped,
  safeFetchWithRedirects,
  sanitizeHeaders,
} from './src/lib/http-safety.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
// Container previews require binding to 0.0.0.0 so the host proxy can reach port 3000;
// set BIND_HOST=127.0.0.1 for strictly local desktop-only execution.
const BIND_HOST = process.env.BIND_HOST || '0.0.0.0';

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'lumen-proxy' });
  });

  app.post('/api/proxy', async (req: Request, res: Response) => {
    try {
      const { url, method = 'GET', headers = {}, body, timeout } = (req.body ?? {}) as {
        url?: string;
        method?: string;
        headers?: Record<string, string>;
        body?: string;
        timeout?: number;
      };

      if (!url || typeof url !== 'string') {
        res.status(400).json({ error: 'Missing url parameter' });
        return;
      }

      const timeoutMs = Math.min(
        Math.max(Number(timeout) || DEFAULT_TIMEOUT_MS, 1000),
        MAX_TIMEOUT_MS
      );
      const cleanHeaders = sanitizeHeaders(headers);
      if (!cleanHeaders['User-Agent'] && !cleanHeaders['user-agent']) {
        cleanHeaders['User-Agent'] = DEFAULT_DESKTOP_UA;
      }

      const fetched = await safeFetchWithRedirects(url, {
        method,
        headers: cleanHeaders,
        body: typeof body === 'string' ? body : undefined,
        timeoutMs,
      });

      try {
        const { response, finalUrl, signal } = fetched;
        const buf = await readBodyCapped(response, MAX_PROXY_BYTES, signal);
        const responseHeaders: Record<string, string> = {};
        response.headers.forEach((value, key) => {
          responseHeaders[key.toLowerCase()] = value;
        });

        const contentType = responseHeaders['content-type'] || '';
        const isBinary = isBinaryContentType(contentType);

        res.json({
          status: response.status,
          ok: response.ok,
          url: finalUrl,
          headers: responseHeaders,
          body: isBinary ? buf.toString('base64') : buf.toString('utf8'),
          isBase64: isBinary,
        });
      } finally {
        fetched.dispose();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Proxy request failed';
      res.status(isBlockedNetworkErrorMessage(message) ? 403 : 502).json({ error: message });
    }
  });

  app.get('/api/image', async (req: Request, res: Response) => {
    try {
      const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
      if (!rawUrl) {
        res.status(400).send('Missing url');
        return;
      }

      let customHeaders: Record<string, string> = {};
      if (typeof req.query.h === 'string' && req.query.h.length > 0) {
        try {
          const decoded = Buffer.from(req.query.h, 'base64').toString('utf8');
          const parsed = JSON.parse(decoded) as Record<string, string>;
          customHeaders = sanitizeHeaders(parsed);
        } catch {
          // Ignore malformed optional header param
        }
      }

      if (!customHeaders['User-Agent'] && !customHeaders['user-agent']) {
        customHeaders['User-Agent'] = DEFAULT_DESKTOP_UA;
      }

      const fetched = await safeFetchWithRedirects(rawUrl, {
        method: 'GET',
        headers: customHeaders,
        timeoutMs: DEFAULT_TIMEOUT_MS,
      });

      try {
        const { response, signal } = fetched;
        if (!response.ok) {
          await response.body?.cancel().catch(() => {});
          res.status(response.status).send(`Upstream image error (${response.status})`);
          return;
        }

        const buf = await readBodyCapped(response, MAX_IMAGE_BYTES, signal);
        const contentType = response.headers.get('content-type') || 'image/jpeg';
        res.setHeader('Content-Type', contentType);
        res.setHeader('Cache-Control', 'public, max-age=86400');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.send(buf);
      } finally {
        fetched.dispose();
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Image proxy failed';
      res.status(isBlockedNetworkErrorMessage(message) ? 403 : 502).send(message);
    }
  });

  const http = await import('node:http');
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';
  const disableHmr =
    process.env.DISABLE_HMR === 'true' || Boolean(process.env.K_SERVICE);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        watch: disableHmr ? null : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtml = await readFile(path.join(distDir, 'index.html'), 'utf8');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req: Request, res: Response) => {
      res.type('html').send(indexHtml);
    });
  }

  httpServer.listen(PORT, BIND_HOST, () => {
    console.log(`Lumen server running on http://${BIND_HOST}:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Lumen server:', err);
  process.exit(1);
});
