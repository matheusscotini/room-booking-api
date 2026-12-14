export const messages = {
  INVALID_INPUT: 'Confira os campos informados.',
  INVALID_TIME_RANGE: 'O início deve ser anterior ao fim.',
  INVALID_STATUS_CHANGE: 'A única alteração permitida é cancelar a reserva.',
  ROOM_NAME_CONFLICT: 'Já existe uma sala com esse nome.',
  ROOM_NOT_FOUND: 'Sala não encontrada.',
  RESERVATION_NOT_FOUND: 'Reserva não encontrada.',
  RESERVATION_TIME_CONFLICT: 'A sala já possui uma reserva ativa no período solicitado.',
  TRANSACTION_RETRY_EXHAUSTED: 'Disputa temporária na gravação. Tente novamente.',
  SERVICE_UNAVAILABLE: 'Banco temporariamente indisponível.',
} as const;

export class BookingError extends Error {
  constructor(readonly code: keyof typeof messages) {
    super(messages[code]);
  }
}

export interface Pagination {
  page: number;
  limit: number;
}

export function paginationWindow({ page, limit }: Pagination) {
  return { offset: (page - 1) * limit, take: limit + 1 };
}

export function toPage<T>(rows: T[], { page, limit }: Pagination) {
  return { data: rows.slice(0, limit), pagination: { page, limit, hasNext: rows.length > limit } };
}

export function normalizeName(value: string) {
  return value.trim().replace(/\s+/gu, ' ');
}

export function requiredName(value: string, maxLength: number) {
  const name = normalizeName(value);
  if (!name || name.includes('\u0000') || [...name].length > maxLength)
    throw new BookingError('INVALID_INPUT');
  return name;
}
