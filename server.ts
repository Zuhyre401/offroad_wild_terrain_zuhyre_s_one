import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createApiRuntime } from './src/server/app.ts';

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const port = Number(process.env.PORT) || 3000;
  const host = '0.0.0.0';

  const runtime = createApiRuntime();
  const { app, shutdown } = runtime;

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const assetsDir = path.join(distDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use(
        '/assets',
        express.static(assetsDir, {
          maxAge: '365d',
          immutable: true,
        }),
      );
    }
    app.use(
      express.static(distDir, {
        maxAge: '1h',
      }),
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = app.listen(port, host, () => {
    console.log(`[offroad-server] listening on http://${host}:${port} (mode=${isProd ? 'production' : 'development'})`);
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;

  const handleSignal = () => {
    server.close(() => {
      shutdown();
      process.exit(0);
    });
  };
  process.on('SIGTERM', handleSignal);
  process.on('SIGINT', handleSignal);
}

void startServer().catch((err) => {
  console.error('[offroad-server] failed to start:', err);
  process.exit(1);
});
