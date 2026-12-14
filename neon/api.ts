// Neon Functions API entrypoint
import type { AddressInfo } from 'net';

process.env.NEON_FUNCTION_ENTRY = '1';

let readyPromise: Promise<number> | null = null;

async function ensureExpressPort(): Promise<number> {
  if (!readyPromise) {
    readyPromise = (async () => {
      const { app, initPortalRuntime } = await import('../server');
      await initPortalRuntime();
      return await new Promise<number>((resolve, reject) => {
        const srv = app.listen(0, '127.0.0.1', () => {
          const addr = srv.address() as AddressInfo | null;
          if (!addr || typeof addr.port !== 'number') {
            reject(new Error('Failed to bind internal loopback port for Neon Function'));
            return;
          }
          resolve(addr.port);
        });
        srv.on('error', reject);
      });
    })();
  }
  return readyPromise;
}

export default {
  async fetch(request: Request): Promise<Response> {
    const port = await ensureExpressPort();
    const incomingUrl = new URL(request.url);
    const targetUrl = `http://127.0.0.1:${port}${incomingUrl.pathname}${incomingUrl.search}`;

    const headers = new Headers(request.headers);
    headers.delete('host');
    headers.delete('content-length');
    headers.set('x-forwarded-proto', incomingUrl.protocol.replace(':', ''));
    headers.set('x-forwarded-host', incomingUrl.host);

    const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
    const body = hasBody ? await request.arrayBuffer() : undefined;

    const upstream = await fetch(targetUrl, {
      method: request.method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: 'manual',
    });

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: upstream.headers,
    });
  },
};
