import { closeDatabase } from './config/database';
import { env } from './config/env';
import { buildApp } from './app';

async function start() {
  const app = await buildApp();

  const shutdown = async (signal: string) => {
    app.log.info(`Received ${signal}, shutting down gracefully...`);
    await app.close();
    await closeDatabase();
    process.exit(0);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  try {
    await app.listen({ port: env.PORT, host: env.HOST });
    console.log(`Clinic Management API listening on http://${env.HOST}:${env.PORT}`);
  } catch (err) {
    app.log.error(err);
    await closeDatabase();
    process.exit(1);
  }
}

start();
