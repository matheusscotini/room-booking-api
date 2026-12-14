import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configure } from './http/configure';
import { logger } from './logger';

async function bootstrap() {
  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT inválida');
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  configure(app);
  app.enableShutdownHooks();
  await app.listen(port, '0.0.0.0');
}

bootstrap().catch((error: unknown) => {
  logger.fatal({ event: 'startup_failed', name: error instanceof Error ? error.name : 'unknown' });
  process.exit(1);
});
