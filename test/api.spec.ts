import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { application, database, period } from './support';

let env: Awaited<ReturnType<typeof database>>;
let first: INestApplication;
let second: INestApplication;
const rooms = '/api/v1/rooms';
const reservations = '/api/v1/reservations';
const api = (app = first) => request(app.getHttpServer());

beforeAll(async () => {
  env = await database();
  first = await application(env.url);
  second = await application(env.url);
});
beforeEach(async () => {
  await env.db.$client.query('TRUNCATE reservations, rooms');
});
afterAll(async () => {
  await Promise.all([first?.close(), second?.close()]);
  await env?.stop();
});

async function room(name = 'Azul'): Promise<string> {
  const response = await api().post(rooms).send({ name }).expect(201);
  return response.body.id;
}

function book(roomId: string, app = first) {
  return api(app)
    .post(reservations)
    .send({ ...period, roomId });
}

function cancel(id: string) {
  return api()
    .patch(reservations + '/' + id)
    .type('application/merge-patch+json')
    .send(JSON.stringify({ status: 'CANCELLED' }));
}

test('salas, unicidade, paginação e localização', async () => {
  expect((await api().get(rooms).expect(200)).body.data).toEqual([]);
  const id = await room('  Sala    Azul ');
  expect(
    (
      await api()
        .get(rooms + '/' + id)
        .expect(200)
    ).body.name,
  ).toBe('Sala Azul');
  await api().post(rooms).send({ name: 'sala azul' }).expect(409);
  await room('Branca');
  const page = await api()
    .get(rooms + '?limit=1')
    .expect(200);
  expect(page.body.data[0].name).toBe('Branca');
  expect(page.body.pagination.hasNext).toBe(true);
  await api()
    .get(rooms + '?limit=101')
    .expect(400);
  await api()
    .get(rooms + '/' + crypto.randomUUID())
    .expect(404);
  await api().get('/health/ready').expect(200);
  await api().get('/docs-json').expect(200);
});

test('erros de entrada e regras temporais', async () => {
  const input = { ...period, roomId: await room() };
  for (const invalid of [
    { responsibleName: ' ' },
    { status: 'ACTIVE' },
    { roomId: 'abc' },
    { startAt: '2024-02-29T10:00:00' },
    { endAt: '2024-02-30T12:00:00Z' },
    { startAt: '2024-02-29T10:00:00.0001Z' },
  ]) {
    await api()
      .post(reservations)
      .send({ ...input, ...invalid })
      .expect(400);
  }
  await api()
    .post(reservations)
    .send({ ...input, startAt: input.endAt })
    .expect(422);
  await book(crypto.randomUUID()).expect(404);
  await cancel(crypto.randomUUID()).expect(404);
  await api().post(rooms).type('text').send('teste').expect(415);
  await api().post(rooms).type('json').send('{').expect(400);
});

test('conflito entre fusos, consulta por interseção, cancelamento e reutilização', async () => {
  const roomId = await room();
  const created = await book(roomId).expect(201);
  const id = created.body.id;
  expect(created.headers.location).toBe(reservations + '/' + id);
  const error = await api()
    .post(reservations)
    .send({
      ...period,
      roomId,
      startAt: '2024-02-29T07:00:00-03:00',
    })
    .expect(409)
    .expect('Content-Type', /problem\+json/);
  expect(error.body.code).toBe('RESERVATION_TIME_CONFLICT');
  expect(error.body.requestId).toBe(error.headers['x-request-id']);
  const filter = { roomId, from: '2024-02-29T11:00:00Z', to: period.endAt };
  const page = await api().get(reservations).query(filter).expect(200);
  expect(page.body.data).toEqual([created.body]);
  await api()
    .patch(reservations + '/' + id)
    .send({ status: 'ACTIVE' })
    .expect(422);
  await cancel(id).expect(204);
  const history = await api()
    .get(reservations + '/' + id)
    .expect(200);
  expect(history.body.cancelledAt).toBeTruthy();
  await cancel(id).expect(204);
  await book(roomId).expect(201);
  const result = await api()
    .get(reservations)
    .query({ ...filter, status: 'CANCELLED' });
  expect(result.body.data).toEqual([history.body]);
});

test('concorrência entre duas instâncias preserva uma reserva', async () => {
  const roomId = await room();
  const requests = Array.from({ length: 50 }, (_, i) => book(roomId, i % 2 ? first : second));
  const responses = await Promise.all(requests);
  expect(responses.filter((r) => r.status === 201)).toHaveLength(1);
  expect(responses.filter((r) => r.status === 409)).toHaveLength(49);
  const result = await env.db.$client.query('SELECT status FROM reservations');
  expect(result.rows).toEqual([{ status: 'ACTIVE' }]);
});

test('concorrência entre intervalos consecutivos e salas independentes', async () => {
  const roomId = await room();
  const other = await room('Verde');
  const requests = Array.from({ length: 50 }, (_, i) => {
    const time = (minute: number) => new Date(Date.UTC(2024, 1, 29, 10, minute)).toISOString();
    return api()
      .post(reservations)
      .send({
        roomId,
        responsibleName: 'Ana',
        startAt: time(i),
        endAt: time(i + 1),
      })
      .expect(201);
  });
  await Promise.all([...requests, book(other).expect(201)]);
});

test('concorrência de cancelamentos preserva a primeira alteração', async () => {
  const { body } = await book(await room());
  // Mede alterações reais sem depender da precisão dos timestamps.
  await env.db.$client.query(`
    CREATE TABLE cancellation_audit (id uuid);
    CREATE FUNCTION log_change() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      INSERT INTO cancellation_audit VALUES (NEW.id);
      RETURN NEW;
    END;
    $$;
    CREATE TRIGGER audit_change AFTER UPDATE ON reservations
      FOR EACH ROW EXECUTE FUNCTION log_change();
  `);
  try {
    await Promise.all(Array.from({ length: 50 }, () => cancel(body.id).expect(204)));
    const audit = await env.db.$client.query('SELECT id FROM cancellation_audit');
    expect(audit.rows).toEqual([{ id: body.id }]);
  } finally {
    await env.db.$client.query('DROP FUNCTION log_change() CASCADE; DROP TABLE cancellation_audit');
  }
  const result = await env.db.$client.query('SELECT status, cancelled_at FROM reservations');
  expect(result.rows[0].status).toBe('CANCELLED');
  expect(result.rows[0].cancelled_at).toBeInstanceOf(Date);
});

test('concorrência entre cancelamento e nova tentativa mantém estado consistente', async () => {
  const id = await room();
  const existing = await book(id).expect(201);
  const [, replacement] = await Promise.all([
    cancel(existing.body.id).expect(204),
    book(id, second),
  ]);
  expect([201, 409]).toContain(replacement.status);
  const active = await api().get(reservations).query({ status: 'ACTIVE' }).expect(200);
  expect(active.body.data).toHaveLength(replacement.status === 201 ? 1 : 0);
});

test('concorrência no cadastro de nomes equivalentes', async () => {
  const responses = await Promise.all([
    api().post(rooms).send({ name: 'Marketing' }),
    api(second).post(rooms).send({ name: '  MARKETING  ' }),
  ]);
  expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
});

test('rejeita UUID inválido e corpo acima de 32 KiB', async () => {
  await api()
    .get(rooms + '/abc')
    .expect(400);
  await api()
    .get(reservations + '/abc')
    .expect(400);
  const response = await api()
    .post(rooms)
    .send({ name: 'x'.repeat(32768) })
    .expect(413);
  expect(response.body.code).toBe('PAYLOAD_TOO_LARGE');
});

test('última página não indica uma próxima página', async () => {
  await room('Azul');
  const id = await room('Verde');
  const result = await api().get(rooms).query({ page: 2, limit: 1 }).expect(200);
  expect(result.body.data).toEqual([expect.objectContaining({ id })]);
  expect(result.body.pagination).toEqual({ page: 2, limit: 1, hasNext: false });
});

test('filtros isolados respeitam os limites abertos da agenda', async () => {
  const created = await book(await room()).expect(201);
  const middle = '2024-02-29T11:00:00Z';
  for (const query of [{ from: middle }, { to: middle }]) {
    const response = await api().get(reservations).query(query).expect(200);
    expect(response.body.data).toEqual([created.body]);
  }
  for (const query of [{ from: period.endAt }, { to: period.startAt }]) {
    const response = await api().get(reservations).query(query).expect(200);
    expect(response.body.data).toEqual([]);
  }
});

test('concorrência com sobreposição parcial confirma apenas um intervalo', async () => {
  const roomId = await room();
  const responses = await Promise.all([
    book(roomId),
    api(second)
      .post(reservations)
      .send({ ...period, roomId, startAt: '2024-02-29T11:00:00Z', endAt: '2024-02-29T13:00:00Z' }),
  ]);
  expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
  const agenda = await api().get(reservations).query({ roomId, status: 'ACTIVE' }).expect(200);
  expect(agenda.body.data).toEqual([responses.find((r) => r.status === 201)?.body]);
});
