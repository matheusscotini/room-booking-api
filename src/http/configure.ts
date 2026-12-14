import { BadRequestException, INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import { json, Request, Response, NextFunction } from 'express';
import { logger } from '../logger';
import { problem, ProblemsFilter } from './problems';

function middleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.get('X-Request-Id') ?? '';
  const requestId = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(incoming)
    ? incoming
    : randomUUID();
  const start = performance.now();
  res.set('X-Request-Id', requestId).set('Cache-Control', 'no-store');
  res.on('finish', () =>
    logger.info({
      requestId,
      method: req.method,
      route: req.route?.path,
      status: res.statusCode,
      durationMs: Math.round(performance.now() - start),
    }),
  );
  next();
}

export function configure(app: INestApplication) {
  app.use(middleware);
  const parse = json({ limit: '32kb', type: ['application/json', 'application/merge-patch+json'] });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (!['POST', 'PATCH'].includes(req.method)) return next();
    const media = req.get('content-type')?.split(';')[0]?.trim().toLowerCase();
    const mergePatch = req.method === 'PATCH' && media === 'application/merge-patch+json';
    if (media !== 'application/json' && !mergePatch) {
      return problem(
        res,
        415,
        'UNSUPPORTED_MEDIA_TYPE',
        'Envie JSON no formato indicado na documentação.',
      );
    }
    parse(req, res, (error?: unknown) => {
      if (error && typeof error === 'object' && 'status' in error && error.status === 413)
        return problem(res, 413, 'PAYLOAD_TOO_LARGE', 'Limite de 32 KiB.');
      if (error) return problem(res, 400, 'MALFORMED_JSON', 'JSON inválido.');
      if (!req.body || Array.isArray(req.body)) {
        return problem(res, 400, 'INVALID_INPUT', 'Envie um objeto JSON.');
      }
      next();
    });
  });
  app.useGlobalPipes(inputValidation());
  app.useGlobalFilters(new ProblemsFilter());
  SwaggerModule.setup('docs', app, apiDocument(app));
}

export function apiDocument(app: INestApplication) {
  const config = new DocumentBuilder()
    .setTitle('Reservas de salas')
    .setDescription(
      'Cadastre uma sala e use o ID retornado para reservar. Datas com fuso explícito.',
    )
    .setVersion('1')
    .build();
  return SwaggerModule.createDocument(app, config);
}

function fieldHint(field: string) {
  switch (field) {
    case 'startAt':
    case 'endAt':
    case 'from':
    case 'to':
      return 'Informe uma data válida com segundos, fuso e no máximo três casas decimais.';
    case 'roomId':
      return 'Informe o UUID da sala.';
    case 'name':
      return 'Informe o nome da sala com 1 a 100 caracteres, sem caractere nulo.';
    case 'responsibleName':
      return 'Informe o responsável com 1 a 150 caracteres, sem caractere nulo.';
    case 'page':
      return 'Informe uma página inteira entre 1 e 2147483647.';
    case 'limit':
      return 'Informe um número inteiro de 1 a 100.';
    case 'status':
      return 'Confira os estados aceitos para esta operação.';
    default:
      return 'Campo não permitido.';
  }
}

export function inputValidation() {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: (issues) =>
      new BadRequestException({
        errors: issues.map((issue) => ({
          field: issue.property,
          reasons: Object.keys(issue.constraints ?? {}),
          message: issue.constraints?.whitelistValidation
            ? 'Campo não permitido nesta operação.'
            : fieldHint(issue.property),
        })),
      }),
  });
}
