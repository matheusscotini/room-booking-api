import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { connect } from './connection';

async function main() {
  const db = connect();
  try {
    await migrate(db, { migrationsFolder: 'migrations' });
  } finally {
    await db.$client.end();
  }
}

main().catch((error: unknown) => {
  console.error('Falha na migration', error instanceof Error ? error.message : 'erro inesperado');
  process.exitCode = 1;
});
