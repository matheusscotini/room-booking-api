import { Test } from '@nestjs/testing';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { AppModule } from '../src/app.module';
import { connect, DATABASE } from '../src/database/connection';
import { configure } from '../src/http/configure';

export async function database() {
  const container = await new PostgreSqlContainer('postgres:18-bookworm').start();
  const url = container.getConnectionUri();
  const db = connect(url);
  async function stop() {
    await db.$client.end();
    await container.stop();
  }
  try {
    await migrate(db, { migrationsFolder: 'migrations' });
    return { db, url, stop };
  } catch (error) {
    await stop();
    throw error;
  }
}

export async function application(url: string) {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATABASE)
    .useFactory({ factory: () => connect(url) })
    .compile();
  const app = module.createNestApplication({ bodyParser: false });
  configure(app);
  await app.listen(0, '127.0.0.1');
  return app;
}

export const period = {
  responsibleName: 'Ana',
  startAt: '2024-02-29T10:00:00Z',
  endAt: '2024-02-29T12:00:00Z',
};
