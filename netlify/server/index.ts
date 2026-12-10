import { onShutdown, onStart, type Config } from '@netlify/server';

process.env.NETLIFY_SERVER_ENTRY = '1';
if (!process.env.NETLIFY) {
  process.env.NETLIFY = 'true';
}

const { app, initPortalRuntime } = await import('../../server');
const { flushPostgresWrites } = await import('../../server/db/postgresStore');

export const config: Config = {
  path: '/api/*',
};

onStart(async () => {
  await initPortalRuntime();
});

onShutdown(async ({ drained }) => {
  await drained;
  await flushPostgresWrites();
});

const port = Number(process.env.PORT) || 3000;
app.listen(port);
