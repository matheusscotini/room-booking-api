import assert from 'node:assert/strict';
import { Rooms, RoomRepository } from '../src/rooms/application';
import { Reservations, ReservationRepository } from '../src/reservations/application';
import { newReservation } from '../src/reservations/domain';
import { write } from '../src/database/write';
import { paginationWindow, toPage } from '../src/core';

const rooms: RoomRepository = {
  create: jest.fn(async (name: string) => ({ name, id: 'A', createdAt: new Date() })),
  find: jest.fn(),
  list: jest.fn(),
};
const reservations: ReservationRepository = {
  create: jest.fn(),
  find: jest.fn(),
  list: jest.fn(),
  cancel: jest.fn(),
};

const input = {
  roomId: 'A',
  responsibleName: ' Ana ',
  startAt: new Date('2020-12-31T23:00Z'),
  endAt: new Date('2021-01-01T01:00Z'),
};

test('normaliza espaços e preserva a grafia da sala', async () => {
  const service = new Rooms(rooms);
  assert.equal((await service.create('  São    Paulo  ')).name, 'São Paulo');
  assert.equal((await service.create('A'.repeat(100))).name, 'A'.repeat(100));
});

for (const name of ['', '   ', 'A\u0000B', 'A'.repeat(101)]) {
  test('recusa sala inválida antes de persistir, tamanho ' + name.length, () => {
    assert.throws(() => new Rooms(rooms).create(name), { code: 'INVALID_INPUT' });
  });
}

for (const delta of [-1, 0, NaN]) {
  test('recusa intervalo inválido, diferença ' + delta, () => {
    const endAt = new Date(+input.startAt + delta);
    assert.throws(() => new Reservations(reservations).create({ ...input, endAt }), {
      code: 'INVALID_TIME_RANGE',
    });
  });
}

test('aceita um milissegundo e copia os instantes recebidos', () => {
  const startAt = new Date(0);
  const result = newReservation({ ...input, startAt, endAt: new Date(1) });
  startAt.setTime(3);
  assert.equal(+result.startAt, 0);
  assert.equal(+result.endAt, 1);
});

test('aceita datas históricas e virada do ano', async () => {
  assert.deepEqual(newReservation(input), { ...input, responsibleName: 'Ana' });
});

test('valida responsável', () => {
  for (const responsibleName of ['  ', 'A\u0000B', 'x'.repeat(151)]) {
    assert.throws(() => newReservation({ ...input, responsibleName }), { code: 'INVALID_INPUT' });
  }
});

test('paginação usa um registro extra e não o expõe', () => {
  const page = { page: 3, limit: 2 };
  assert.deepEqual(paginationWindow(page), { offset: 4, take: 3 });
  assert.deepEqual(toPage([1, 2, 3], page), {
    data: [1, 2],
    pagination: { ...page, hasNext: true },
  });
  assert.equal(toPage([1, 2], page).pagination.hasNext, false);
});

test('filtro com limites iguais é inválido', async () => {
  await assert.rejects(
    new Reservations(reservations).list({
      page: 1,
      limit: 20,
      from: input.startAt,
      to: input.startAt,
    }),
    { code: 'INVALID_TIME_RANGE' },
  );
});

test('cancelamento repetido é aceito, reativação é recusada', async () => {
  const service = new Reservations({ ...reservations, cancel: async () => 'already-cancelled' });
  await service.cancel('A', 'CANCELLED');
  await assert.rejects(service.cancel('A', 'ACTIVE'), { code: 'INVALID_STATUS_CHANGE' });
});

test('ausência de registro é diferente de cancelamento repetido', async () => {
  const service = new Reservations({ ...reservations, cancel: async () => 'missing' });
  await assert.rejects(service.cancel('A', 'CANCELLED'), { code: 'RESERVATION_NOT_FOUND' });
});

for (const code of ['40001', '40P01']) {
  test('repete uma transação abortada por ' + code, async () => {
    let attempts = 0;
    const result = await write(async () => {
      if (++attempts === 1) throw { cause: { code } };
      return 'ok';
    });
    assert.equal(result, 'ok');
    assert.equal(attempts, 2);
  });
}

test('encerra após três tentativas', async () => {
  let attempts = 0;
  await assert.rejects(
    write(async () => {
      attempts++;
      throw { code: '40P01' };
    }),
    { code: 'TRANSACTION_RETRY_EXHAUSTED' },
  );
  assert.equal(attempts, 3);
});

test('não repete escrita com resultado incerto nem traduz constraints desconhecidas', async () => {
  for (const code of ['ECONNRESET', '23505', '23P01']) {
    let count = 0;
    const error = Object.assign(new Error(), { code, constraint: 'other' });
    await assert.rejects(
      write(async () => {
        count++;
        throw error;
      }),
      (err) => err === error,
    );
    assert.equal(count, 1);
  }
});

test('traduz apenas o conflito de horário identificado', async () => {
  await assert.rejects(
    write(async () => {
      throw { cause: { code: '23P01', constraint: 'ex_room_period' } };
    }),
    { code: 'RESERVATION_TIME_CONFLICT' },
  );
});
