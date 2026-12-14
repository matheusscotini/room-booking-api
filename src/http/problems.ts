import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import type { Response } from 'express';
import { BookingError } from '../core';
import { logger } from '../logger';
import { databaseFailure, isUnavailable } from '../database/errors';

const statusByCode: Record<BookingError['code'], number> = {
  INVALID_INPUT: 400,
  INVALID_TIME_RANGE: 422,
  INVALID_STATUS_CHANGE: 422,
  ROOM_NAME_CONFLICT: 409,
  RESERVATION_TIME_CONFLICT: 409,
  ROOM_NOT_FOUND: 404,
  RESERVATION_NOT_FOUND: 404,
  TRANSACTION_RETRY_EXHAUSTED: 503,
  SERVICE_UNAVAILABLE: 503,
};

const errors: Record<number, [string, string]> = {
  400: ['INVALID_INPUT', 'Confira os campos e identificadores informados.'],
  404: ['NOT_FOUND', 'Endereço inexistente.'],
  413: ['PAYLOAD_TOO_LARGE', 'O corpo excede 32 KiB.'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Envie o corpo em JSON.'],
  500: ['INTERNAL_ERROR', 'Não foi possível concluir a operação.'],
  503: ['SERVICE_UNAVAILABLE', 'Serviço temporariamente indisponível.'],
};

@Catch()
export class ProblemsFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const db = databaseFailure(error);
    const unavailable = isUnavailable(db.code);
    let status = unavailable ? 503 : 500;
    let fields: unknown;
    if (error instanceof HttpException) {
      status = error.getStatus();
      const body = error.getResponse();
      if (typeof body === 'object' && 'errors' in body) fields = body.errors;
    }
    if (error instanceof BookingError) status = statusByCode[error.code];
    const [code, detail] =
      error instanceof BookingError
        ? [error.code, error.message]
        : (errors[status] ?? ['HTTP_ERROR', 'Verifique a requisição.']);
    if (status >= 500)
      logger.error({ requestId: res.getHeader('X-Request-Id'), code, dbCode: db.code });
    problem(res, status, code, detail, fields);
  }
}

export function problem(
  res: Response,
  status: number,
  code: string,
  detail: string,
  errors?: unknown,
) {
  res
    .status(status)
    .type('application/problem+json')
    .json({
      type: 'urn:room-booking:problem:' + code.toLowerCase().replaceAll('_', '-'),
      title: STATUS_CODES[status],
      status,
      detail,
      code,
      requestId: res.getHeader('X-Request-Id'),
      errors,
    });
}
