import { setTimeout as delay } from 'node:timers/promises';
import { Pool } from 'pg';
import { PostgresReservations } from '../src/reservations/postgres';
import { database, period } from './support';

let env: Awaited<ReturnType<typeof database>>;
let pool: Pool;
let roomId: string;
const insert = `INSERT INTO reservations(room_id,responsible_name,start_at,end_at)
                VALUES ($1,'Ana',$2,$3) RETURNING id`;

beforeAll(async () => {
  env = await database();
  pool = env.db.$client;
});

beforeEach(async () => {
  await pool.query('TRUNCATE reservations, rooms');
  const result = await pool.query("INSERT INTO rooms(name) VALUES ('A') RETURNING id");
  roomId = result.rows[0].id;
});

afterAll(async () => {
  await env?.stop();
});

test('constraints rejeitam escritas inválidas mesmo sem API', async () => {
  await expect(pool.query(insert, [roomId, period.endAt, period.startAt])).rejects.toMatchObject({
    code: '23514',
    constraint: 'ck_time_range',
  });
  await expect(
    pool.query(insert, [crypto.randomUUID(), period.startAt, period.endAt]),
  ).rejects.toMatchObject({ code: '23503' });
  await expect(pool.query("INSERT INTO rooms(name) VALUES ('a')")).rejects.toMatchObject({
    code: '23505',
  });
  await pool.query(insert, [roomId, period.startAt, period.endAt]);
  await expect(pool.query("UPDATE reservations SET status='CANCELLED'")).rejects.toMatchObject({
    code: '23514',
  });
  // ON DELETE RESTRICT impede remover a sala enquanto houver reservas vinculadas.
  await expect(pool.query('DELETE FROM rooms WHERE id = $1', [roomId])).rejects.toMatchObject({
    code: '23001',
  });
  const remaining = await pool.query('SELECT id FROM rooms WHERE id = $1', [roomId]);
  expect(remaining.rows).toEqual([{ id: roomId }]);
});

test.each([
  ['09:00', '10:00', false],
  ['09:00', '10:00:00.001', true],
  ['09:00', '13:00', true],
  ['10:00', '12:00', true],
  ['10:30', '11:00', true],
  ['11:59:59.999', '13:00', true],
  ['12:00', '13:00', false],
])('intervalo %s até %s', async (start, end, conflict) => {
  await pool.query(insert, [roomId, period.startAt, period.endAt]);
  const repo = new PostgresReservations(env.db);
  const result = repo.create({
    roomId,
    responsibleName: 'Pedro',
    startAt: new Date('2024-02-29T' + start + 'Z'),
    endAt: new Date('2024-02-29T' + end + 'Z'),
  });
  if (conflict) await expect(result).rejects.toMatchObject({ code: 'RESERVATION_TIME_CONFLICT' });
  else await expect(result).resolves.toMatchObject({ status: 'ACTIVE' });
});

async function waitForBlock(blocked: number, blocker: number) {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const result = await pool.query('SELECT $1 = ANY(pg_blocking_pids($2)) AS waiting', [
      blocker,
      blocked,
    ]);
    if (result.rows[0].waiting) return;
    await delay(20);
  }
  throw new Error('Não foi observada a espera entre conexões');
}

test.each(['COMMIT', 'ROLLBACK'])('concorrência com %s da primeira gravação', async (action) => {
  const first = await pool.connect();
  const second = await pool.connect();
  const values = [roomId, period.startAt, period.endAt];
  try {
    const pid = 'SELECT pg_backend_pid() AS id';
    const a = (await first.query(pid)).rows[0].id;
    const b = (await second.query(pid)).rows[0].id;
    await first.query('BEGIN');
    const winner = await first.query(insert, values);
    const pending = second.query(insert, values).then(
      (result) => ({ id: result.rows[0].id }),
      (error: unknown) => ({ error }),
    );
    await waitForBlock(b, a);
    await first.query(action);
    const outcome = await pending;
    const rows = (await pool.query('SELECT id FROM reservations')).rows;
    if (action === 'COMMIT') {
      expect(outcome).toMatchObject({ error: { code: '23P01' } });
      expect(rows).toEqual(winner.rows);
    } else {
      expect(outcome).toHaveProperty('id');
      expect(rows).toEqual([outcome]);
    }
  } finally {
    // Descartar ambas as conexões também desfaz uma transação deixada aberta por falha no teste.
    first.release(true);
    second.release(true);
  }
});
