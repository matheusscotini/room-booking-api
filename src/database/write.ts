import { BookingError } from '../core';

import { databaseFailure } from './errors';

// Cada operação é uma única instrução em autocommit. Nunca repetir um commit incerto.
export async function write<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      const { code, constraint } = databaseFailure(error);
      if (code === '23P01' && constraint === 'ex_room_period') {
        throw new BookingError('RESERVATION_TIME_CONFLICT');
      }
      if (code === '23505' && constraint === 'ux_rooms_name') {
        throw new BookingError('ROOM_NAME_CONFLICT');
      }
      if (code === '23503' && constraint === 'fk_reservations_room') {
        throw new BookingError('ROOM_NOT_FOUND');
      }
      if (code !== '40001' && code !== '40P01') throw error;
      if (attempt === 3) throw new BookingError('TRANSACTION_RETRY_EXHAUSTED');
      const delay = 25 * 2 ** (attempt - 1) + Math.random() * 20;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}

export function inserted<T>(rows: T[]): T {
  const row = rows[0];
  if (!row) throw new Error('INSERT sem retorno');
  return row;
}
