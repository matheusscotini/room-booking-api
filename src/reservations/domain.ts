import { BookingError, requiredName } from '../core';

export interface NewReservation {
  roomId: string;
  responsibleName: string;
  startAt: Date;
  endAt: Date;
}

export interface Reservation extends NewReservation {
  id: string;
  status: 'ACTIVE' | 'CANCELLED';
  createdAt: Date;
  cancelledAt: Date | null;
}

export function checkPeriod(start: Date, end: Date) {
  if (!(start < end)) throw new BookingError('INVALID_TIME_RANGE');
}

export function newReservation(input: NewReservation): NewReservation {
  checkPeriod(input.startAt, input.endAt);
  return {
    roomId: input.roomId,
    responsibleName: requiredName(input.responsibleName, 150),
    startAt: new Date(input.startAt),
    endAt: new Date(input.endAt),
  };
}
