import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { DATABASE } from '../src/database/connection';
import { ArgumentsHost, BadRequestException } from '@nestjs/common';
import { apiDocument, inputValidation } from '../src/http/configure';
import { CreateReservation, CreateRoom, PageQuery } from '../src/http/dto';
import { ProblemsFilter } from '../src/http/problems';
import { logger } from '../src/logger';
import { randomUUID } from 'node:crypto';

const pipe = inputValidation();
const booking = {
  roomId: randomUUID(),
  startAt: '2030-01-01T09:00:00Z',
  endAt: '2030-01-01T10:00:00Z',
  responsibleName: 'Ana',
};

test('rejeita caracteres nulos antes de persistir', async () => {
  await expect(
    pipe.transform({ name: 'A\u0000B' }, { type: 'body', metatype: CreateRoom }),
  ).rejects.toThrow(BadRequestException);
  await expect(
    pipe.transform(
      { ...booking, responsibleName: 'A\u0000B' },
      { type: 'body', metatype: CreateReservation },
    ),
  ).rejects.toThrow(BadRequestException);
});
test('explica por que o cliente não pode definir o status inicial', async () => {
  await expect(
    pipe.transform({ ...booking, status: 'ACTIVE' }, { type: 'body', metatype: CreateReservation }),
  ).rejects.toMatchObject({
    response: {
      errors: [
        expect.objectContaining({
          field: 'status',
          message: 'Campo não permitido nesta operação.',
        }),
      ],
    },
  });
});
test.each(['0x10', '1e2', '1.5', '-1', '0', ''])('recusa paginação inválida "%s"', async (page) => {
  await expect(pipe.transform({ page }, { type: 'query', metatype: PageQuery })).rejects.toThrow(
    BadRequestException,
  );
});
test('converte números decimais e preserva padrões de paginação', async () => {
  expect(await pipe.transform({ limit: '5' }, { type: 'query', metatype: PageQuery })).toEqual({
    page: 1,
    limit: 5,
  });
});
test.each([
  ['57014', 503],
  ['ECONNREFUSED', 503],
  ['XX000', 500],
] as const)('traduz a falha %s sem expor dados internos', (code, status) => {
  const res = {
    getHeader: () => 'request-id',
    status: jest.fn().mockReturnThis(),
    type: jest.fn().mockReturnThis(),
    json: jest.fn(),
  };
  const host = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
  const log = jest.spyOn(logger, 'error').mockImplementation(() => {});
  try {
    new ProblemsFilter().catch({ cause: { code, message: 'informação interna' } }, host);
    expect(res.status).toHaveBeenCalledWith(status);
    expect(res.type).toHaveBeenCalledWith('application/problem+json');
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status,
        requestId: 'request-id',
        code: status === 503 ? 'SERVICE_UNAVAILABLE' : 'INTERNAL_ERROR',
      }),
    );
    expect(JSON.stringify(res.json.mock.calls)).not.toContain('informação interna');
  } finally {
    log.mockRestore();
  }
});

test('OpenAPI documenta criação, conflito e cancelamento', async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(DATABASE)
    .useValue({ $client: { end: jest.fn() } })
    .compile();
  const app = module.createNestApplication();
  try {
    const { paths } = apiDocument(app);
    const post = paths['/api/v1/reservations']?.post;
    expect(post?.responses['201']).toBeDefined();
    expect(post?.responses['409']).toHaveProperty(['content', 'application/problem+json']);
    const patch = paths['/api/v1/reservations/{id}']?.patch;
    expect(patch?.requestBody).toHaveProperty(['content', 'application/merge-patch+json']);
    expect(patch?.responses['204']).toBeDefined();
  } finally {
    await app.close();
  }
});
