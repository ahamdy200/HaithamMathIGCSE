import type { Express, Request, Response, NextFunction } from 'express';

const DEFAULT_ALLOWED_ORIGINS = [
  'https://mr-haithamhussein.com',
  'https://www.mr-haithamhussein.com',
  'https://haitham-math.pages.dev',
  'https://haitham-ig.netlify.app',
  'https://main--haitham-ig.netlify.app',
  'https://ahamdy200.github.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
];

function buildAllowedOriginSet(): Set<string> {
  const configuredOrigins = (process.env.ALLOWED_ORIGIN || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...configuredOrigins]);
}

export function isAllowedCorsOrigin(origin: string, allowedSet = buildAllowedOriginSet()): boolean {
  if (!origin) return false;
  return allowedSet.has('*') || allowedSet.has(origin);
}

/** Apply security headers (CSP, HSTS, XFO) and strict allowlist CORS to the Express app. */
export function registerSecurityAndCorsMiddleware(app: Express): void {
  const allowedOriginSet = buildAllowedOriginSet();

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    const isProdCsp =
      process.env.NODE_ENV === 'production' ||
      Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_SERVICE_ID || process.env.RENDER);

    if (isProdCsp || req.secure || req.header('x-forwarded-proto') === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    if (!req.path.startsWith('/api/')) {
      const scriptPolicy = isProdCsp ? "script-src 'self'" : "script-src 'self' 'unsafe-inline'";
      const connectPolicy = isProdCsp ? "connect-src 'self'" : "connect-src 'self' ws: wss:";
      res.setHeader(
        'Content-Security-Policy',
        `default-src 'self'; ${scriptPolicy}; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net; font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net data:; img-src 'self' data: blob: https:; frame-src https://www.youtube.com https://www.youtube-nocookie.com; ${connectPolicy}; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`
      );
    }
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = String(req.header('Origin') || '').replace(/\/+$/, '');
    if (origin && isAllowedCorsOrigin(origin, allowedOriginSet)) {
      res.header('Access-Control-Allow-Origin', origin);
      res.header('Vary', 'Origin');
    }
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.header(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Educator-Token, Idempotency-Key, X-File-Name, X-Is-Model-Answer'
    );
    res.header('Access-Control-Expose-Headers', 'X-Response-Time-Ms');
    if (req.method === 'OPTIONS') {
      if (origin && !isAllowedCorsOrigin(origin, allowedOriginSet)) {
        return res.sendStatus(403);
      }
      return res.sendStatus(204);
    }
    next();
  });
}
