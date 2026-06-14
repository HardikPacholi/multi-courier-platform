import { createApp } from './app';
import { config } from './config';
import { registerCouriers } from './couriers';
import { connectDatabase, disconnectDatabase } from './db/prisma';
import { logger } from './utils/logger';

async function bootstrap() {
  registerCouriers();

  await connectDatabase();
  logger.info('Database connected');

  const app = createApp();

  const server = app.listen(config.port, () => {
    logger.info(`Multi-Courier Platform running on port ${config.port}`, {
      env: config.nodeEnv,
      supportedCouriers: config.mockCourierEnabled
        ? ['urbanebolt', 'mockcourier']
        : ['urbanebolt'],
    });
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal} received, shutting down gracefully`);
    server.close(async () => {
      await disconnectDatabase();
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

bootstrap().catch((error) => {
  logger.error('Failed to start application', {
    errorType: 'STARTUP_ERROR',
    message: error instanceof Error ? error.message : 'Unknown',
    stack: error instanceof Error ? error.stack : undefined,
  });
  process.exit(1);
});
