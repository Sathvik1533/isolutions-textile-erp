#!/usr/bin/env node
// DG1-only loopback gateway (127.0.0.1:18000).
//
// infra/compose/nginx.conf only forwards GET/HEAD /healthz and /readyz (by design).
// During DG1, this script routes the mobile app's API paths over USB `adb reverse`
// strictly on 127.0.0.1 (never 0.0.0.0, never LAN, never tunnels):
//   /auth/v1/* and /auth/healthz -> http://127.0.0.1:${AUTH_PORT} (default 18001)
//   /api/v1/*  and /core/healthz -> http://127.0.0.1:${CORE_PORT} (default 18000 -> use 18002)
// All other paths return 404 application/problem+json.

import http from 'node:http';

const LISTEN_HOST = '127.0.0.1';
const LISTEN_PORT = Number(process.env.DG1_GATEWAY_PORT || '18000');
const AUTH_PORT = Number(process.env.DG1_AUTH_PORT || '18001');
const CORE_PORT = Number(process.env.DG1_CORE_PORT || '18002');

function pickUpstreamPort(urlPath) {
  if (urlPath.startsWith('/api/v1/auth/') || urlPath.startsWith('/auth/v1/') || urlPath === '/auth/healthz') {
    return AUTH_PORT;
  }
  if (urlPath.startsWith('/api/v1/') || urlPath === '/core/healthz') {
    return CORE_PORT;
  }
  if (urlPath === '/healthz' || urlPath === '/readyz') {
    return CORE_PORT;
  }
  return null;
}

const server = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  const upstreamPort = pickUpstreamPort(urlPath);
  if (!upstreamPort) {
    res.writeHead(404, { 'content-type': 'application/problem+json', 'cache-control': 'no-store' });
    res.end(JSON.stringify({ status: 404, code: 'NOT_FOUND', detail: 'Route not allowed on DG1 gateway.' }));
    return;
  }

  const targetPath =
    urlPath === '/auth/healthz'
      ? '/healthz'
      : urlPath === '/core/healthz'
        ? '/healthz'
        : req.url || '/';

  const proxyReq = http.request(
    {
      hostname: '127.0.0.1',
      port: upstreamPort,
      path: targetPath,
      method: req.method,
      headers: { ...req.headers, host: `127.0.0.1:${upstreamPort}` },
    },
    (proxyRes) => {
      res.writeHead(proxyRes.statusCode || 502, proxyRes.headers);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(503, { 'content-type': 'application/problem+json', 'cache-control': 'no-store' });
      res.end(
        JSON.stringify({
          status: 503,
          code: 'PROVIDER_UNAVAILABLE',
          detail: 'Temporarily unavailable. Try again shortly.',
          retryable: true,
        }),
      );
    }
  });

  req.pipe(proxyReq);
});

server.listen(LISTEN_PORT, LISTEN_HOST, () => {
  console.log(
    `DG1 loopback gateway listening on http://${LISTEN_HOST}:${LISTEN_PORT} ` +
      `(auth -> ${AUTH_PORT}, core -> ${CORE_PORT})`,
  );
});
